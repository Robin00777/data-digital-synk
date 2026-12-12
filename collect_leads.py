"""
Local business lead collector -> Excel sheet.

Sources:
  1. OpenStreetMap (Overpass API)  - free, no key. Gives name, phone, email, website, address.
  2. Google Places API (New)       - optional, set env GOOGLE_API_KEY. Better coverage.
  3. Business websites             - crawled (home + contact/about pages) to find emails.

Usage:
  python collect_leads.py                      # all cities in config.py
  python collect_leads.py --cities Meerut Agra # only some cities
  python collect_leads.py --no-crawl           # skip website email crawl
"""
import argparse
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

from config import CITIES, OSM_CATEGORIES, GOOGLE_QUERIES, GOOGLE_EDU_QUERIES, GOOGLE_BIZ_QUERIES

OVERPASS_URLS = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
OVERPASS_UA = {"User-Agent": "local-leads-script/1.0"}
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"}
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,10}")
BAD_EMAIL_PARTS = ("example.", "sentry", "wixpress", "domain.com", "email.com", "yourname",
                   "@2x", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", "u003e", "godaddy",
                   "noreply", "no-reply", "test@", "user@", "name@")
CONTACT_HINTS = ("contact", "about", "reach", "enquiry", "inquiry", "support")
SKIP_SITE_DOMAINS = ("facebook.com", "instagram.com", "justdial.com", "zomato.com", "swiggy.com",
                     "google.com", "goo.gl", "wa.me", "whatsapp.com", "youtube.com", "linkedin.com",
                     "twitter.com", "x.com", "indiamart.com", "sulekha.com", "magicpin.in")


# ---------------------------------------------------------------- OpenStreetMap
def tag_to_category():
    m = {}
    for cat, tags in OSM_CATEGORIES.items():
        for k, v in tags:
            m[(k, v)] = cat
    return m


CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache")


def overpass_queries(lat, lon, radius_km):
    """One small query per OSM key (amenity, shop, ...) using a value regex."""
    r = int(radius_km * 1000)
    by_key = {}
    for tags in OSM_CATEGORIES.values():
        for k, v in tags:
            by_key.setdefault(k, []).append(v)
    for k, vals in by_key.items():
        rx = "|".join(sorted(set(vals)))
        yield k, (f'[out:json][timeout:180];nwr["{k}"~"^({rx})$"]["name"]'
                  f'(around:{r},{lat},{lon});out center tags;')


def run_overpass(q):
    for attempt in range(6):
        for url in OVERPASS_URLS:
            try:
                resp = requests.post(url, data={"data": q}, headers=OVERPASS_UA, timeout=240)
                if resp.status_code == 200 and resp.text.lstrip().startswith("{"):
                    j = resp.json()
                    if "runtime error" not in j.get("remark", ""):
                        return j
                    print(f"    {url.split('/')[2]}: {j['remark'][:80]}")
                else:
                    print(f"    {url.split('/')[2]} -> {resp.status_code}")
            except Exception as e:
                print(f"    {url.split('/')[2]} error: {e.__class__.__name__}")
        wait = 30 * (attempt + 1)
        print(f"    retry in {wait}s")
        time.sleep(wait)
    return None


def fetch_osm(city, lat, lon, radius_km, tier):
    import json
    os.makedirs(CACHE_DIR, exist_ok=True)
    cache = os.path.join(CACHE_DIR, f"osm_{city.replace(' ', '_')}.json")
    if os.path.exists(cache):
        data = json.load(open(cache, encoding="utf-8"))
    else:
        elements, ok = [], True
        for key, q in overpass_queries(lat, lon, radius_km):
            j = run_overpass(q)
            if j is None:
                print(f"  !! {city}/{key}: OpenStreetMap failed")
                ok = False
                continue
            elements += j.get("elements", [])
            time.sleep(2)
        data = {"elements": elements}
        if ok:
            json.dump(data, open(cache, "w", encoding="utf-8"))

    t2c = tag_to_category()
    rows = []
    for el in data.get("elements", []):
        t = el.get("tags", {})
        cat = next((t2c[(k, t[k])] for k in ("amenity", "shop", "leisure", "tourism", "office", "healthcare")
                    if k in t and (k, t[k]) in t2c), "Other")
        addr = ", ".join(x for x in [t.get("addr:housenumber"), t.get("addr:street"),
                                     t.get("addr:suburb") or t.get("addr:place"),
                                     t.get("addr:city"), t.get("addr:postcode")] if x)
        rows.append({
            "Name": t.get("name", "").strip(),
            "Category": cat,
            "City": city,
            "Tier": tier,
            "Phone": t.get("phone") or t.get("contact:phone") or t.get("contact:mobile") or "",
            "Email": t.get("email") or t.get("contact:email") or "",
            "Website": t.get("website") or t.get("contact:website") or t.get("url") or "",
            "Address": addr,
            "Rating": "",
            "Reviews": "",
            "Maps Link": f"https://www.openstreetmap.org/{el['type']}/{el['id']}",
            "Source": "OpenStreetMap",
        })
    return rows


# ---------------------------------------------------------------- Google Places (optional)
GOOGLE_QUOTA_OVER = False


def fetch_google(city, lat, lon, radius_km, tier, key, edu=False, biz=False):
    """Returns rows. Full cache (all categories) also covers --edu runs."""
    global GOOGLE_QUOTA_OVER
    import json
    os.makedirs(CACHE_DIR, exist_ok=True)
    slug = city.replace(' ', '_')
    full = os.path.join(CACHE_DIR, f"google_{slug}.json")
    edu_cache = os.path.join(CACHE_DIR, f"google_{'biz' if biz else 'edu'}_{slug}.json")
    for c in ([full, edu_cache] if edu or biz else [full]):
        if os.path.exists(c):
            return json.load(open(c, encoding="utf-8"))
    if GOOGLE_QUOTA_OVER:
        return []
    rows, ok = _fetch_google(city, lat, lon, radius_km, tier, key,
                             GOOGLE_BIZ_QUERIES if biz else GOOGLE_EDU_QUERIES if edu else GOOGLE_QUERIES)
    if not ok:
        GOOGLE_QUOTA_OVER = True
    if rows and ok:  # cache only complete results (not quota-limited ones)
        json.dump(rows, open(edu_cache if edu or biz else full, "w", encoding="utf-8"))
    return rows


def _fetch_google(city, lat, lon, radius_km, tier, key, queries):
    url = "https://places.googleapis.com/v1/places:searchText"
    fields = ("places.displayName,places.formattedAddress,places.nationalPhoneNumber,"
              "places.websiteUri,places.rating,places.userRatingCount,places.googleMapsUri,"
              "places.primaryTypeDisplayName,places.businessStatus,nextPageToken")
    headers = {"X-Goog-Api-Key": key, "X-Goog-FieldMask": fields, "Content-Type": "application/json"}
    rows, ok = [], True
    for q in queries:
        if not ok:
            break
        body = {"textQuery": f"{q} in {city}", "pageSize": 20,
                "locationBias": {"circle": {"center": {"latitude": lat, "longitude": lon},
                                            "radius": min(radius_km * 1000, 50000)}}}
        for _ in range(3):  # up to 60 results per query
            r = requests.post(url, json=body, headers=headers, timeout=30)
            if r.status_code != 200:
                print(f"    google '{q}' -> {r.status_code} {r.text[:150]}")
                if r.status_code == 429:
                    print("    Google daily quota over - skipping Google for now")
                    ok = False
                break
            j = r.json()
            for p in j.get("places", []):
                if p.get("businessStatus") not in (None, "OPERATIONAL"):
                    continue
                rows.append({
                    "Name": p.get("displayName", {}).get("text", ""),
                    "Category": p.get("primaryTypeDisplayName", {}).get("text", q.title()),
                    "City": city, "Tier": tier,
                    "Phone": p.get("nationalPhoneNumber", ""),
                    "Email": "",
                    "Website": p.get("websiteUri", ""),
                    "Address": p.get("formattedAddress", ""),
                    "Rating": p.get("rating", ""),
                    "Reviews": p.get("userRatingCount", ""),
                    "Maps Link": p.get("googleMapsUri", ""),
                    "Source": "Google Places",
                })
            tok = j.get("nextPageToken")
            if not tok:
                break
            body["pageToken"] = tok
            time.sleep(2)
    return rows, ok


# ---------------------------------------------------------------- Website email crawl
def clean_emails(text):
    out = set()
    for e in EMAIL_RE.findall(text):
        e = e.strip(".").lower()
        if any(b in e for b in BAD_EMAIL_PARTS) or len(e) > 60:
            continue
        out.add(e)
    return out


def normalize_url(u):
    u = u.strip()
    if not u:
        return ""
    if not u.startswith("http"):
        u = "http://" + u
    return u


def crawl_emails(site):
    site = normalize_url(site)
    if not site or any(d in urlparse(site).netloc for d in SKIP_SITE_DOMAINS):
        return ""
    found, visited = set(), set()
    queue = [site]
    while queue and len(visited) < 4:
        url = queue.pop(0)
        if url in visited:
            continue
        visited.add(url)
        try:
            r = requests.get(url, headers=UA, timeout=12, allow_redirects=True)
            if "text/html" not in r.headers.get("Content-Type", ""):
                continue
            html = r.text
        except Exception:
            continue
        soup = BeautifulSoup(html, "html.parser")
        for a in soup.select('a[href^="mailto:"]'):
            found |= clean_emails(a["href"][7:].split("?")[0])
        found |= clean_emails(soup.get_text(" ") + " " + html[:300000])
        if len(visited) == 1:  # from homepage, queue contact/about pages
            base = urlparse(r.url).netloc
            for a in soup.find_all("a", href=True):
                href = urljoin(r.url, a["href"])
                if urlparse(href).netloc == base and any(h in href.lower() for h in CONTACT_HINTS):
                    if href not in queue:
                        queue.append(href)
        if found:
            break
    # prefer emails on the business's own domain
    dom = urlparse(site).netloc.replace("www.", "")
    ranked = sorted(found, key=lambda e: (dom.split(".")[0] not in e, len(e)))
    return ", ".join(ranked[:3])


# ---------------------------------------------------------------- helpers
def norm_phone(p):
    d = re.sub(r"\D", "", str(p).split(";")[0])
    return d[-10:] if len(d) >= 10 else ""


def dedupe(rows):
    seen, out = {}, []
    for r in rows:
        if not r["Name"]:
            continue
        key = (re.sub(r"\W", "", r["Name"].lower()), r["City"])
        ph = norm_phone(r["Phone"])
        k2 = ("ph", ph) if ph else None
        hit = seen.get(key) or (seen.get(k2) if k2 else None)
        if hit is not None:
            for f in ("Phone", "Email", "Website", "Address", "Rating", "Reviews"):
                if not hit[f] and r[f]:
                    hit[f] = r[f]
            if r["Source"] not in hit["Source"]:
                hit["Source"] += " + " + r["Source"]
            continue
        seen[key] = r
        if k2:
            seen[k2] = r
        out.append(r)
    return out


COLUMNS = ["Name", "Category", "City", "Tier", "Phone", "Email", "Email Source", "Website",
           "Has Website", "Address", "Rating", "Reviews", "Maps Link", "Source"]


def write_sheet(ws, rows):
    ws.append(COLUMNS)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="1F4E78")
    for r in rows:
        ws.append([r.get(c, "") for c in COLUMNS])
    widths = {"Name": 34, "Category": 16, "City": 13, "Tier": 7, "Phone": 18, "Email": 34,
              "Email Source": 14, "Website": 34, "Has Website": 11, "Address": 45, "Rating": 7,
              "Reviews": 8, "Maps Link": 40, "Source": 20}
    for i, c in enumerate(COLUMNS, 1):
        ws.column_dimensions[get_column_letter(i)].width = widths.get(c, 15)
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions


def save_excel(rows, path):
    wb = Workbook()
    ws = wb.active
    ws.title = "Email Leads"
    write_sheet(ws, [r for r in rows if r["Email"]])
    write_sheet(wb.create_sheet("No Website (Call-WhatsApp)"),
                [r for r in rows if r["Has Website"] == "No" and norm_phone(r["Phone"])])
    write_sheet(wb.create_sheet("All Businesses"), rows)

    s = wb.create_sheet("Summary")
    s.append(["City", "Tier", "Total", "With Email", "With Phone", "No Website"])
    for c in s[1]:
        c.font = Font(bold=True)
    for city, (_, _, _, tier) in CITIES.items():
        cr = [r for r in rows if r["City"] == city]
        if cr:
            s.append([city, tier, len(cr), sum(1 for r in cr if r["Email"]),
                      sum(1 for r in cr if norm_phone(r["Phone"])),
                      sum(1 for r in cr if r["Has Website"] == "No")])
    s.append([])
    s.append(["TOTAL", "", len(rows), sum(1 for r in rows if r["Email"]),
              sum(1 for r in rows if norm_phone(r["Phone"])),
              sum(1 for r in rows if r["Has Website"] == "No")])
    s.column_dimensions["A"].width = 16
    wb.save(path)


# ---------------------------------------------------------------- main
def load_env():
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


def main():
    load_env()
    ap = argparse.ArgumentParser()
    ap.add_argument("--cities", nargs="*", help="subset of cities from config.py")
    ap.add_argument("--no-crawl", action="store_true", help="skip website email crawling")
    ap.add_argument("--out", default="leads.xlsx")
    ap.add_argument("--edu", action="store_true", help="Google: only school/coaching searches (saves quota)")
    ap.add_argument("--biz", action="store_true", help="Google: only clinic/real estate/salon/gym/hotel/restaurant")
    args = ap.parse_args()

    cities = {c: CITIES[c] for c in (args.cities or CITIES)}
    gkey = os.environ.get("GOOGLE_API_KEY", "").strip()
    print(f"Cities: {len(cities)} | Google Places: {'ON' if gkey else 'OFF (set GOOGLE_API_KEY)'}")

    rows = []
    for city, (lat, lon, rad, tier) in cities.items():
        print(f"> {city} ({tier})")
        osm = fetch_osm(city, lat, lon, rad, tier)
        print(f"    OpenStreetMap: {len(osm)}")
        rows += osm
        if gkey:
            g = fetch_google(city, lat, lon, rad, tier, gkey, edu=args.edu, biz=args.biz)
            print(f"    Google Places: {len(g)}")
            rows += g
        time.sleep(3)

    rows = dedupe(rows)
    for r in rows:
        r["Email Source"] = "Listing" if r["Email"] else ""
        if r["Website"] and any(d in r["Website"] for d in SKIP_SITE_DOMAINS):
            r["Has Website"] = "No (social only)"
        else:
            r["Has Website"] = "Yes" if r["Website"] else "No"
        if r["Has Website"] == "No (social only)":
            r["Has Website"] = "No"

    if not args.no_crawl:
        import json
        ccache_path = os.path.join(CACHE_DIR, "crawl_emails.json")
        ccache = json.load(open(ccache_path, encoding="utf-8")) if os.path.exists(ccache_path) else {}
        todo = []
        for r in rows:
            if r["Website"] and not r["Email"]:
                if r["Website"] in ccache:
                    if ccache[r["Website"]]:
                        r["Email"], r["Email Source"] = ccache[r["Website"]], "Website"
                else:
                    todo.append(r)
        print(f"Crawling {len(todo)} websites for emails ({len(ccache)} already in cache) ...")
        done = 0
        with ThreadPoolExecutor(max_workers=16) as ex:
            futs = {ex.submit(crawl_emails, r["Website"]): r for r in todo}
            for f in as_completed(futs):
                done += 1
                try:
                    em = f.result()
                except Exception:
                    em = ""
                ccache[futs[f]["Website"]] = em
                if em:
                    futs[f]["Email"] = em
                    futs[f]["Email Source"] = "Website"
                if done % 100 == 0:
                    print(f"    {done}/{len(todo)}")
                    json.dump(ccache, open(ccache_path, "w", encoding="utf-8"))
        json.dump(ccache, open(ccache_path, "w", encoding="utf-8"))

    rows.sort(key=lambda r: (r["Tier"], r["City"], r["Category"], r["Name"]))
    save_excel(rows, args.out)
    print(f"\nSaved {args.out}: {len(rows)} businesses, "
          f"{sum(1 for r in rows if r['Email'])} with email, "
          f"{sum(1 for r in rows if r['Has Website'] == 'No')} without website.")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
