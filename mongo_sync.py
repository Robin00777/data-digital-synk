"""
Push local lead data into MongoDB (collection `leads`) for the Next.js dashboard.

  python mongo_sync.py            # full sync: leads.xlsx + india_schools.xlsx + sent_log.csv + bounces + unsubscribes

Safe to run again and again: business details are refreshed, but lead status, remarks
and notes typed in the dashboard are never overwritten.
send_emails.py also calls mark_sent() after every mail, so the dashboard stays live.
"""
import csv
import json
import os
import sys
from datetime import datetime, timezone

from openpyxl import load_workbook
from pymongo import MongoClient, UpdateOne

import send_emails as se

HERE = os.path.dirname(os.path.abspath(__file__))
TYPES = ["School", "Coaching/College", "Other"]
INDIA = os.path.join(HERE, "india_schools.xlsx")
# state of the NCR / tier-2 cities in leads.xlsx (that file has no State column)
CITY_STATE = {
    "Delhi": "Delhi", "Noida": "Uttar Pradesh", "Greater Noida": "Uttar Pradesh", "Ghaziabad": "Uttar Pradesh",
    "Meerut": "Uttar Pradesh", "Agra": "Uttar Pradesh", "Mathura": "Uttar Pradesh", "Aligarh": "Uttar Pradesh",
    "Moradabad": "Uttar Pradesh", "Gurugram": "Haryana", "Faridabad": "Haryana", "Panipat": "Haryana",
    "Sonipat": "Haryana", "Rohtak": "Haryana", "Karnal": "Haryana", "Ambala": "Haryana", "Hisar": "Haryana",
    "Jaipur": "Rajasthan", "Alwar": "Rajasthan",
    "Bhiwadi": "Rajasthan", "Tapukara": "Rajasthan", "Tijara": "Rajasthan", "Chandigarh": "Chandigarh", "Dehradun": "Uttarakhand",
}
_client = None


def col():
    global _client
    se.load_env()
    uri = os.environ.get("MONGODB_URI")
    if not uri:
        return None
    if _client is None:
        _client = MongoClient(uri, serverSelectionTimeoutMS=15000)
    c = _client[os.environ.get("MONGODB_DB", "digitalsynk")]["leads"]
    return c


def ensure_indexes(c):
    c.create_index("key", unique=True)
    for f in ("type", "city", "state", "district", "mail.status", "leadStatus", "mail.sentAt", "updatedAt"):
        c.create_index(f)


def lead_key(email, name, city):
    return email or f"{name}|{city}".lower()


def ist_to_utc(s):
    """sent_log times are local (IST) without timezone."""
    d = datetime.fromisoformat(s)
    if d.tzinfo is None:
        d = d.astimezone()  # local machine timezone
    return d.astimezone(timezone.utc)


def mark_sent(email, when=None):
    """Called by send_emails.py right after a mail goes out."""
    try:
        c = col()
        if c is None:
            return
        now = datetime.now(timezone.utc)
        c.update_one(
            {"key": email.lower()},
            {
                "$set": {"mail": {"status": "Sent", "sentAt": when or now}, "updatedAt": now},
                "$push": {"notes": {"text": "Email sent", "at": (when or now).isoformat()}},
            },
        )
    except Exception as e:
        print("      (mongo update failed:", str(e)[:80], ")")


def mark_status(emails, status):
    c = col()
    if c is None or not emails:
        return 0
    r = c.update_many({"key": {"$in": [e.lower() for e in emails]}, "mail.status": {"$ne": status}},
                      {"$set": {"mail.status": status, "updatedAt": datetime.now(timezone.utc)}})
    return r.modified_count


def full_sync(leads_path=os.path.join(HERE, "leads.xlsx")):
    c = col()
    if c is None:
        sys.exit("MONGODB_URI missing in .env")
    ensure_indexes(c)

    sent = {}
    if os.path.exists(se.SENT_LOG):
        for r in csv.DictReader(open(se.SENT_LOG, encoding="utf-8")):
            sent[r["email"].lower()] = ist_to_utc(r["time"])
    bounced = se.bounced_emails()
    unsub = se.unsubscribed()
    old_remarks = {}
    rp = os.path.join(HERE, "remarks.json")
    if os.path.exists(rp):
        old_remarks = json.load(open(rp, encoding="utf-8"))

    now = datetime.now(timezone.utc)
    ops, seen, osm_seen = [], set(), set()

    def rows_of(path):
        if not os.path.exists(path):
            return
        ws = load_workbook(path, read_only=True)["All Businesses"]
        it = ws.iter_rows(values_only=True)
        head = next(it)
        for row in it:
            yield dict(zip(head, row))

    def all_rows():
        for r in list(rows_of(leads_path)) + list(rows_of(os.path.join(HERE, "leads_bhiwadi.xlsx"))) + list(rows_of(os.path.join(HERE, "leads_ncr_biz.xlsx"))) + list(rows_of(os.path.join(HERE, "leads_biz_cities.xlsx"))):
            osm_seen.add(str(r.get("Maps Link") or ""))
            r.setdefault("State", CITY_STATE.get(str(r.get("City") or ""), ""))
            r.setdefault("District", r.get("City"))
            yield r
        for r in rows_of(INDIA):  # all-India file: skip places already in leads.xlsx
            if str(r.get("Maps Link") or "") not in osm_seen:
                yield r

    for r in all_rows():
        name = str(r.get("Name") or "").strip()
        if not name:
            continue
        city = str(r.get("City") or "")
        email = str(r.get("Email") or "").split(",")[0].strip().lower()
        key = lead_key(email, name, city)
        if key in seen:
            continue
        seen.add(key)

        if email in bounced:
            mail = {"status": "Bounced", "sentAt": sent.get(email)}
        elif email in unsub:
            mail = {"status": "Unsubscribed", "sentAt": sent.get(email)}
        elif email in sent:
            mail = {"status": "Sent", "sentAt": sent[email]}
        elif email and se.should_skip(email, r):
            mail = {"status": "Skipped", "sentAt": None}
        elif email:
            mail = {"status": "Pending", "sentAt": None}
        else:
            mail = {"status": "No email", "sentAt": None}

        data = {
            "name": name,
            "type": TYPES[se.edu_rank(r)],
            "category": str(r.get("Category") or ""),
            "city": city,
            "state": str(r.get("State") or ""),
            "district": str(r.get("District") or city),
            "pincode": str(r.get("Pincode") or ""),
            "tier": str(r.get("Tier") or ""),
            "email": email,
            "phone": str(r.get("Phone") or "").split(";")[0].strip(),
            "website": str(r.get("Website") or ""),
            "mapsLink": str(r.get("Maps Link") or ""),
            "source": str(r.get("Source") or ""),
            "mail": mail,
        }
        on_insert = {"key": key, "leadStatus": "", "remark": "", "notes": [], "createdAt": now, "updatedAt": now}
        old = old_remarks.get(key)
        if old:  # carry over remarks typed in the old local dashboard
            on_insert.update(leadStatus=old.get("status", ""), remark=old.get("remark", ""))
        if mail["sentAt"]:
            on_insert["notes"] = [{"text": "Email sent", "at": mail["sentAt"].isoformat()}]
        ops.append(UpdateOne({"key": key}, {"$set": data, "$setOnInsert": on_insert}, upsert=True))

    done = 0
    for i in range(0, len(ops), 1000):
        res = c.bulk_write(ops[i:i + 1000], ordered=False)
        done += res.upserted_count + res.modified_count
        print(f"  {min(i + 1000, len(ops))}/{len(ops)}")
    print(f"Synced {len(ops)} leads to MongoDB ({c.database.name}.leads)")
    by = {s: c.count_documents({"mail.status": s, "type": {"$ne": "Other"}}) for s in ("Sent", "Pending", "Bounced")}
    print("Schools+coaching:", by)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    full_sync()
