"""
All-India schools / coaching / colleges from OpenStreetMap, state -> district wise,
then emails from their websites.

  python collect_india.py                    # all states
  python collect_india.py --states IN-GA IN-HR
  python collect_india.py --no-crawl         # skip website email crawl

Output: india_schools.xlsx  (sheets: All Businesses, Email Leads, State Summary)
Resumable: every district is cached in cache/india/<state>/<district>.json,
re-running only fetches what is missing.
"""
import argparse
import json
import os
import random
import re
import subprocess
import sys
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

from collect_leads import crawl_emails, clean_emails, SKIP_SITE_DOMAINS

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache", "india")
CRAWL_CACHE = os.path.join(HERE, "cache", "crawl_emails.json")
UA = {"User-Agent": "local-leads-script/1.0"}
# overpass-api.de (+ lz4/z) banned this IP permanently - never use it again
# private.coffee answers but its area database is broken -> only kumi works for area() queries
MIRRORS = [
    "https://overpass.kumi.systems/api/interpreter",
]

# OSM relation id of every state / UT (admin_level 4)
STATES = {
    "IN-AN": (2025855, "Andaman and Nicobar Islands"), "IN-AP": (2022095, "Andhra Pradesh"),
    "IN-AR": (2027346, "Arunachal Pradesh"), "IN-AS": (2025886, "Assam"), "IN-BR": (1958982, "Bihar"),
    "IN-CH": (1942809, "Chandigarh"), "IN-CG": (1972004, "Chhattisgarh"),
    "IN-DH": (1952530, "Dadra and Nagar Haveli and Daman and Diu"), "IN-DL": (1942586, "Delhi"),
    "IN-GA": (11251493, "Goa"), "IN-GJ": (1949080, "Gujarat"), "IN-HR": (1942601, "Haryana"),
    "IN-HP": (364186, "Himachal Pradesh"), "IN-JK": (1943188, "Jammu and Kashmir"),
    "IN-JH": (1960191, "Jharkhand"), "IN-KA": (2019939, "Karnataka"), "IN-KL": (2018151, "Kerala"),
    "IN-LA": (5515045, "Ladakh"), "IN-LD": (2027460, "Lakshadweep"), "IN-MP": (1950071, "Madhya Pradesh"),
    "IN-MH": (1950884, "Maharashtra"), "IN-MN": (2027869, "Manipur"), "IN-ML": (2027521, "Meghalaya"),
    "IN-MZ": (2029046, "Mizoram"), "IN-NL": (2027973, "Nagaland"), "IN-OD": (1984022, "Odisha"),
    "IN-PY": (107001, "Puducherry"), "IN-PB": (1942686, "Punjab"), "IN-RJ": (1942920, "Rajasthan"),
    "IN-SK": (1791324, "Sikkim"), "IN-TN": (96905, "Tamil Nadu"), "IN-TS": (3250963, "Telangana"),
    "IN-TR": (2026458, "Tripura"), "IN-UP": (1942587, "Uttar Pradesh"), "IN-UK": (9987086, "Uttarakhand"),
    "IN-WB": (1960177, "West Bengal"),
}

CATEGORY = {
    "school": "School", "kindergarten": "Kindergarten", "college": "College",
    "prep_school": "Coaching Centre", "training": "Training Institute",
    "educational_institution": "Educational Institute",
}
EDU_FILTER = '[~"^(amenity|office)$"~"^(school|kindergarten|college|prep_school|training|educational_institution)$"]["name"]'
AREA = 3600000000  # OSM relation id -> Overpass area id


def overpass(query, tries=8):
    last = ""
    for attempt in range(tries):
        url = MIRRORS[attempt % len(MIRRORS)]
        try:
            r = requests.post(url, data={"data": query}, headers=UA, timeout=900)
            if r.status_code == 200 and r.text.lstrip().startswith("{"):
                time.sleep(2)  # be polite to the public servers
                return r.json()["elements"]
            last = f"{r.status_code} {re.sub(r'<[^>]+>', ' ', r.text)[:120]}"
        except Exception as e:
            last = str(e)[:120]
        time.sleep(min(10 * (attempt + 1), 60) + random.random() * 5)
    raise RuntimeError(f"overpass failed: {last}")


def districts(code, rel_id):
    path = os.path.join(CACHE, code, "_districts.json")
    if os.path.exists(path):
        return json.load(open(path, encoding="utf-8"))
    els = overpass(f'[out:json][timeout:300];area({AREA + rel_id})->.st;'
                   f'rel(area.st)["boundary"="administrative"]["admin_level"="5"];out tags;')
    ds = sorted({(e["id"], e["tags"].get("name:en") or e["tags"].get("name", "")) for e in els},
                key=lambda x: x[1])
    os.makedirs(os.path.dirname(path), exist_ok=True)
    json.dump(ds, open(path, "w", encoding="utf-8"))
    return ds


def fetch_district(code, rel_id, name):
    path = os.path.join(CACHE, code, f"{rel_id}.json")
    if os.path.exists(path):
        return json.load(open(path, encoding="utf-8"))
    els = overpass(f"[out:json][timeout:900];area({AREA + rel_id})->.a;nwr(area.a){EDU_FILTER};out center tags;")
    json.dump(els, open(path, "w", encoding="utf-8"))
    return els


def latin(s):
    return bool(s) and sum(c.isascii() for c in s) / len(s) > 0.8


def to_row(e, state, district):
    t = e["tags"]
    name = t.get("name", "")
    if not latin(name) and latin(t.get("name:en", "")):
        name = t["name:en"]
    kind = t.get("amenity") if t.get("amenity") in CATEGORY else t.get("office")
    email = ", ".join(sorted(set(clean_emails(t.get("email", "") + " " + t.get("contact:email", "")))))
    phone = t.get("phone") or t.get("contact:phone") or t.get("contact:mobile") or t.get("mobile") or ""
    site = t.get("website") or t.get("contact:website") or t.get("url") or ""
    addr = ", ".join(x for x in (t.get("addr:housenumber"), t.get("addr:street"), t.get("addr:suburb"),
                                 t.get("addr:city")) if x)
    return {
        "Name": name.strip(), "Category": CATEGORY.get(kind, "School"),
        "State": state, "District": district,
        "City": t.get("addr:city") or t.get("addr:district") or district,
        "Pincode": t.get("addr:postcode", ""), "Tier": "",
        "Phone": phone, "Email": email, "Email Source": "Listing" if email else "",
        "Website": site, "Address": addr,
        "Maps Link": f"https://www.openstreetmap.org/{e['type']}/{e['id']}",
        "Source": "OpenStreetMap", "_id": f"{e['type']}/{e['id']}",
    }


def sync_dashboard():
    """Push everything to the dashboard (separate process, so no Excel file stays locked)."""
    r = subprocess.run([sys.executable, os.path.join(HERE, "mongo_sync.py")], capture_output=True,
                       text=True, encoding="utf-8", errors="ignore")
    if r.returncode:
        print("  (dashboard sync failed, will retry after the next state:", r.stderr.strip()[-150:], ")")
    else:
        print("  dashboard updated")


def collect(codes, on_state=None):
    rows, seen, seen_name = [], set(), set()
    for code in codes:
        rel_id, state = STATES[code]
        try:
            ds = districts(code, rel_id)
        except RuntimeError as e:
            print(f"! {state}: {e}")
            continue
        if not ds:
            ds = [(rel_id, state)]  # no districts in OSM: take the whole state
        n0 = len(rows)
        with ThreadPoolExecutor(max_workers=2) as ex:
            futs = {ex.submit(fetch_district, code, did, dname): dname for did, dname in ds}
            for f in as_completed(futs):
                dname = futs[f]
                try:
                    els = f.result()
                except RuntimeError as e:
                    print(f"  ! {state} / {dname}: {e}  (re-run later to retry)")
                    continue
                print(f"    {state} / {dname}: {len(els)}")
                for e in els:
                    r = to_row(e, state, dname)
                    nk = (r["Name"].lower(), dname)
                    if not r["Name"] or r["_id"] in seen or nk in seen_name:
                        continue
                    seen.add(r["_id"])
                    seen_name.add(nk)
                    rows.append(r)
        print(f"> {state}: {len(ds)} districts, {len(rows) - n0} institutions")
        if on_state:
            on_state(rows, rows[n0:])
    return rows


def crawl(rows):
    cache = json.load(open(CRAWL_CACHE, encoding="utf-8")) if os.path.exists(CRAWL_CACHE) else {}
    todo = []
    for r in rows:
        if r["Website"] and not r["Email"]:
            if r["Website"] in cache:
                if cache[r["Website"]]:
                    r["Email"], r["Email Source"] = cache[r["Website"]], "Website"
            elif not any(d in r["Website"] for d in SKIP_SITE_DOMAINS):
                todo.append(r)
    print(f"Crawling {len(todo)} websites for emails ({len(cache)} in cache) ...")
    done = 0
    with ThreadPoolExecutor(max_workers=16) as ex:
        futs = {ex.submit(crawl_emails, r["Website"]): r for r in todo}
        for f in as_completed(futs):
            done += 1
            try:
                em = f.result()
            except Exception:
                em = ""
            cache[futs[f]["Website"]] = em
            if em:
                futs[f]["Email"], futs[f]["Email Source"] = em, "Website"
            if done % 200 == 0:
                print(f"    {done}/{len(todo)}  emails so far: {sum(1 for r in rows if r['Email'])}")
                json.dump(cache, open(CRAWL_CACHE, "w", encoding="utf-8"))
    json.dump(cache, open(CRAWL_CACHE, "w", encoding="utf-8"))


COLS = ["Name", "Category", "State", "District", "City", "Pincode", "Tier", "Phone", "Email",
        "Email Source", "Website", "Address", "Maps Link", "Source"]


def save(rows, path):
    wb = Workbook()
    head_fill = PatternFill("solid", fgColor="1F4E78")

    def sheet(ws, data):
        ws.append(COLS)
        for c in ws[1]:
            c.font, c.fill = Font(bold=True, color="FFFFFF"), head_fill
        for r in data:
            ws.append([r.get(c, "") for c in COLS])
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        for col, w in zip("ABCDEFGHIJKLMN", (40, 18, 22, 22, 18, 9, 7, 16, 32, 10, 34, 40, 40, 14)):
            ws.column_dimensions[col].width = w

    ws = wb.active
    ws.title = "All Businesses"
    sheet(ws, rows)
    sheet(wb.create_sheet("Email Leads"), [r for r in rows if r["Email"]])

    ws = wb.create_sheet("State Summary")
    ws.append(["State", "Districts", "Institutions", "Schools", "With email", "With phone", "With website"])
    for c in ws[1]:
        c.font, c.fill = Font(bold=True, color="FFFFFF"), head_fill
    by = defaultdict(list)
    for r in rows:
        by[r["State"]].append(r)
    for st in sorted(by, key=lambda s: -len(by[s])):
        rs = by[st]
        ws.append([st, len({r["District"] for r in rs}), len(rs),
                   sum(r["Category"] in ("School", "Kindergarten") for r in rs),
                   sum(bool(r["Email"]) for r in rs), sum(bool(r["Phone"]) for r in rs),
                   sum(bool(r["Website"]) for r in rs)])
    ws.column_dimensions["A"].width = 40
    wb.save(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--states", nargs="*", help="state codes, e.g. IN-DL IN-UP (default: all)")
    ap.add_argument("--no-crawl", action="store_true")
    ap.add_argument("--out", default="india_schools.xlsx")
    args = ap.parse_args()

    codes = args.states or sorted(STATES, key=lambda c: STATES[c][1])
    out = os.path.join(HERE, args.out)

    def on_state(all_rows, new_rows):  # state done: emails -> Excel -> dashboard
        if args.no_crawl or not new_rows:
            return
        try:
            crawl(new_rows)
            save(all_rows, out)
        except Exception as e:  # e.g. the Excel file is open
            print("  (could not save yet:", str(e)[:120], ")")
            return
        sync_dashboard()

    rows = collect(codes, on_state)
    rows.sort(key=lambda r: (r["State"], r["District"], r["Category"], r["Name"]))
    save(rows, out)
    c = Counter(r["State"] for r in rows if r["Email"])
    print(f"\nSaved {args.out}: {len(rows)} institutions in {len({r['State'] for r in rows})} states, "
          f"{sum(1 for r in rows if r['Email'])} with email, {sum(1 for r in rows if r['Phone'])} with phone")
    print("Emails by state:", dict(c.most_common()))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
