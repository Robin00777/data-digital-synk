"""
Send outreach emails to the leads in leads.xlsx (sheet "Email Leads").

Setup: copy .env.example to .env and fill SMTP_PASSWORD.
Edit email_template.txt (first line = Subject:).

Usage:
  python send_emails.py                 # DRY RUN: shows what would be sent, sends nothing
  python send_emails.py --test you@x.com  # send ONE sample email to yourself
  python send_emails.py --send          # really send to schools/coaching (DAILY_LIMIT)
  python send_emails.py --send --business   # WhatsApp-automation mail to clinics, hotels,
                                            # restaurants, salons, gyms, real estate, shops
                                            # (BUSINESS_DAILY_LIMIT, separate from schools)

Safety:
  - sent_log.csv remembers who was mailed -> nobody gets a 2nd email.
  - unsubscribed.txt: put one email per line -> they are never mailed.
  - random 3-7 min gap between mails (MIN_GAP_SEC/MAX_GAP_SEC in .env) + daily limit.
"""
import argparse
import csv
import os
import random
import re
import smtplib
import ssl
import sys
import time
from datetime import date, datetime
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid

from openpyxl import load_workbook

HERE = os.path.dirname(os.path.abspath(__file__))
SENT_LOG = os.path.join(HERE, "sent_log.csv")
UNSUB = os.path.join(HERE, "unsubscribed.txt")
EXTRA_LEAD_FILES = ["leads_bhiwadi.xlsx", "leads_ncr_biz.xlsx", "leads_biz_cities.xlsx", "india_schools.xlsx"]
NO_MX = os.path.join(HERE, "no_mail_server.txt")  # emails whose domain has no mail server - skipped forever


def load_env():
    path = os.path.join(HERE, ".env")
    if not os.path.exists(path):
        sys.exit("Missing .env file - copy .env.example to .env and fill it.")
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())


EDU_CATEGORY_WORDS = ("school", "college", "coaching", "kindergarten", "preschool", "educational",
                      "university", "tutor", "institute")


SKIP_EMAIL_ENDINGS = (".ac.in", ".gov.in", ".nic.in", ".edu", ".gov", ".res.in", ".mil.in")
SKIP_NAME_WORDS = ("university", "iit ", "aiims", "government", "govt", "sarvodaya", "kendriya vidyalaya",
                   "municipal", "ndmc", "mcd ", "delhi school of economics")


# placeholder / broken addresses left on website templates - they only bounce
JUNK_EMAIL = re.compile(
    r"%|\.(png|jpe?g|webp|gif|svg|js|css)$|hostingersite\.com$|wixpress|sentry"
    r"|@(example|company|yourcompany|yourdomain|domain|mysite|yoursite|yourmail|youremail|email)\."
    r"|^(example|user|name|email|your|yourname|youremail|test|abc|xyz|noreply|no-reply)@")


def should_skip(email, lead):
    if JUNK_EMAIL.search(email):
        return True
    name = f" {str(lead.get('Name') or '').lower()} "
    return email.endswith(SKIP_EMAIL_ENDINGS) or any(w in name for w in SKIP_NAME_WORDS)


_MX_CACHE = {}


def has_mail_server(email):
    """True if the email's domain has an MX record (otherwise it will surely bounce)."""
    import subprocess
    dom = email.split("@")[-1]
    if dom in ("gmail.com", "yahoo.com", "yahoo.co.in", "hotmail.com", "outlook.com", "rediffmail.com"):
        return True
    if dom not in _MX_CACHE:
        try:
            out = subprocess.run(["nslookup", "-type=mx", dom, "8.8.8.8"], capture_output=True,
                                 text=True, timeout=15).stdout
            _MX_CACHE[dom] = "mail exchanger" in out
        except Exception:
            _MX_CACHE[dom] = True
    return _MX_CACHE[dom]


def bounced_emails():
    """Addresses that bounced earlier (read from the mailbox)."""
    import imaplib, re
    out = set()
    try:
        M = imaplib.IMAP4_SSL(os.environ["SMTP_HOST"], 993)
        M.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        M.select("INBOX", readonly=True)
        _, ids = M.search(None, "FROM", "MAILER-DAEMON")
        for i in ids[0].split():
            _, d = M.fetch(i, "(BODY.PEEK[TEXT])")
            m = re.search(r"Final-Recipient: rfc822;\s*(\S+)", d[0][1].decode(errors="ignore"))
            if m:
                out.add(m.group(1).lower())
        M.logout()
    except Exception as e:
        print("  (could not read bounces:", e, ")")
    return out


def edu_rank(lead):
    """0 = school, 1 = college/coaching, 2 = everything else."""
    cat = str(lead.get("Category") or "").lower()
    name = str(lead.get("Name") or "").lower()
    if "school" in cat or "kindergarten" in cat or "preschool" in cat or "school" in name:
        return 0
    if any(w in cat for w in EDU_CATEGORY_WORDS):
        return 1
    return 2


def is_school(lead):
    return edu_rank(lead) < 2


# business type -> the WhatsApp automation benefit written in the mail (first match wins)
BENEFITS = [
    (("dental", "dentist", "clinic", "doctor", "hospital", "medical", "health", "skin", "pharmacy", "diagnostic", "lab"),
     "Appointment booking and reminders on WhatsApp, report/prescription sharing and follow-up messages - fewer no-shows and fewer calls at the reception"),
    (("real estate", "property", "builder"),
     "Instant 24x7 replies to property enquiries, brochure sharing, site-visit scheduling and automatic follow-ups so no lead goes cold"),
    (("salon", "beauty", "spa", "hair", "cosmetic", "makeup"),
     "Appointment booking and reminders, repeat-visit reminders and birthday/festival offers to your clients"),
    (("gym", "fitness", "yoga"),
     "Membership renewal reminders, free-trial bookings and offers to old members to bring them back"),
    (("hotel", "guest", "homestay", "hostel", "resort", "lodge"),
     "Instant replies to room enquiries, booking confirmations, check-in details and Google review requests after checkout"),
    (("restaurant", "cafe", "bakery", "cake", "pastry", "bar", "food", "sweet", "dhaba"),
     "Orders and table bookings on WhatsApp, menu sharing, order-ready alerts and festival offers to your regular customers"),
    (("car", "bike", "auto", "garage"),
     "Service-due reminders, booking confirmations and vehicle-ready alerts to your customers"),
    (("jewel", "clothing", "boutique", "retail", "store", "shop", "fashion", "furniture", "electronics", "optical"),
     "New arrivals and catalog sharing, order updates and offers sent to your whole customer list on WhatsApp"),
    (("travel", "tour"),
     "Instant replies to trip enquiries, itinerary and payment reminders, and offers to past travellers"),
    (("consult", "service", "agency", "insurance", "ca ", "lawyer", "advocate"),
     "Instant replies to enquiries, appointment scheduling and automatic follow-ups with every lead"),
]


def benefit(lead):
    cat = f" {str(lead.get('Category') or '').lower()} {str(lead.get('Name') or '').lower()} "
    for words, text in BENEFITS:
        if any(w in cat for w in words):
            return text
    return ""


def load_template(school=False):
    fn = {True: "email_template_school.txt", False: "email_template.txt",
          "whatsapp": "email_template_whatsapp.txt"}[school]
    lines = open(os.path.join(HERE, fn), encoding="utf-8").read().splitlines()
    subject = lines[0].replace("Subject:", "").strip()
    body = "\n".join(lines[1:]).strip()
    return subject, body


def load_leads(path):
    wb = load_workbook(path, read_only=True)
    rows = list(wb["Email Leads"].iter_rows(values_only=True))
    wb.close()  # otherwise Windows keeps the file locked while mails are going out
    head = rows[0]
    return [dict(zip(head, r)) for r in rows[1:]]


def already_sent():
    s = set()
    if os.path.exists(SENT_LOG):
        for r in csv.DictReader(open(SENT_LOG, encoding="utf-8")):
            s.add(r["email"].lower())
    return s


def sent_today(edu=True):
    """Mails sent today to schools/coaching (edu=True) or to other businesses (edu=False)."""
    if not os.path.exists(SENT_LOG):
        return 0
    today = date.today().isoformat()
    return sum(1 for r in csv.DictReader(open(SENT_LOG, encoding="utf-8"))
               if r["time"].startswith(today)
               and is_school({"Category": r.get("category"), "Name": r.get("name")}) == edu)


def no_mx():
    if not os.path.exists(NO_MX):
        return set()
    return {l.strip().lower() for l in open(NO_MX, encoding="utf-8") if l.strip()}


def unsubscribed():
    if not os.path.exists(UNSUB):
        return set()
    return {l.strip().lower() for l in open(UNSUB, encoding="utf-8") if l.strip()}


def log_sent(email, lead):
    new = not os.path.exists(SENT_LOG)
    with open(SENT_LOG, "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["time", "email", "name", "city", "category"])
        w.writerow([datetime.now().isoformat(timespec="seconds"), email,
                    lead.get("Name"), lead.get("City"), lead.get("Category")])


def fill(text, lead):
    vals = {"name": lead.get("Name") or "there", "city": lead.get("City") or "",
            "category": (lead.get("Category") or "business").lower(),
            "benefit": benefit(lead) or "Booking/order confirmations and reminders sent automatically to every customer"}
    for k, v in vals.items():
        text = text.replace("{" + k + "}", str(v))
    return text


def build(to, subject, body):
    m = EmailMessage()
    m["From"] = formataddr((os.environ.get("FROM_NAME", ""), os.environ["SMTP_USER"]))
    m["To"] = to
    m["Subject"] = subject
    m["Date"] = formatdate(localtime=True)
    m["Reply-To"] = os.environ["SMTP_USER"]
    m["Message-ID"] = make_msgid(domain=os.environ["SMTP_USER"].split("@")[1])
    m["List-Unsubscribe"] = f"<mailto:{os.environ['SMTP_USER']}?subject=unsubscribe>"
    m.set_content(body)
    return m


def save_to_sent(msg, when=None):
    """Put a copy of the sent mail in the mailbox's Sent folder (IMAP APPEND)."""
    import imaplib
    try:
        M = imaplib.IMAP4_SSL(os.environ["SMTP_HOST"], 993)
        M.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        M.append("INBOX.Sent", r"\Seen", imaplib.Time2Internaldate(when or time.time()), msg.as_bytes())
        M.logout()
    except Exception as e:
        print("      (could not save to Sent:", e, ")")


def connect():
    ctx = ssl.create_default_context()
    s = smtplib.SMTP_SSL(os.environ["SMTP_HOST"], int(os.environ.get("SMTP_PORT", 465)), context=ctx, timeout=60)
    s.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
    return s


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--send", action="store_true", help="really send emails")
    ap.add_argument("--test", metavar="EMAIL", help="send one sample to this address")
    ap.add_argument("--leads", default="leads.xlsx")
    ap.add_argument("--all", action="store_true", help="include non-education businesses too")
    ap.add_argument("--business", action="store_true",
                    help="WhatsApp-automation mail to clinics/hotels/restaurants/salons/gyms/real estate/shops")
    args = ap.parse_args()

    load_env()
    templates = {False: load_template(False), True: load_template(True), "whatsapp": load_template("whatsapp")}

    def render(lead):
        subj, body = templates["whatsapp" if args.business else is_school(lead)]
        return fill(subj, lead), fill(body, lead)
    limit = int(os.environ.get("BUSINESS_DAILY_LIMIT" if args.business else "DAILY_LIMIT", 50))

    if args.test:
        lead = {"Name": "Sample Public School", "City": "Meerut", "Category": "School"}
        s = connect()
        s.send_message(build(args.test, *render(lead)))
        s.quit()
        print(f"Test email sent to {args.test}")
        return

    bounced = bounced_emails()
    skip = already_sent() | unsubscribed() | bounced | no_mx()
    try:  # keep the online dashboard in sync (optional)
        import mongo_sync
        n = mongo_sync.mark_status(bounced, "Bounced")
        if n:
            print(f"Dashboard: marked {n} bounced")
    except Exception as e:
        mongo_sync = None
        print("Dashboard sync off:", str(e)[:80])
    queue, seen = [], set()
    leads = load_leads(args.leads)
    for extra in EXTRA_LEAD_FILES:  # extra towns + all-India schools
        path = os.path.join(HERE, extra)
        if os.path.exists(path):
            leads += load_leads(path)
    for lead in leads:
        email = str(lead.get("Email") or "").split(",")[0].strip().lower().removeprefix("mailto:")
        if email and email not in skip and email not in seen and not should_skip(email, lead):
            seen.add(email)
            queue.append((email, lead))

    if args.business:  # businesses where WhatsApp automation clearly helps
        queue = [q for q in queue if not is_school(q[1]) and benefit(q[1])]
        rank = lambda lead: next(i for i, (w, _) in enumerate(BENEFITS) if benefit(lead) == _)
    elif not args.all:
        queue = [q for q in queue if is_school(q[1])]  # default: only schools + coaching/college
    # NCR list first (it has a Tier), then the rest of India; schools before coaching/college
    # PRIORITY_CITIES (.env) first, then the NCR list (it has a Tier), then the rest of India;
    # schools before coaching/college inside each group
    prio = [c.strip().lower() for c in os.environ.get("PRIORITY_CITIES", "").split(",") if c.strip()]

    def order(x):
        city = str(x[1].get("City") or "").lower()
        p = prio.index(city) if city in prio else len(prio)
        if args.business:  # clinics, real estate, salons... first (see BENEFITS order)
            return (0 if x[1].get("Tier") else 1, rank(x[1]))
        return (p, 0 if x[1].get("Tier") else 1, edu_rank(x[1]))
    queue.sort(key=order)
    remaining = max(0, limit - sent_today(edu=not args.business))
    print(f"Pending leads: {len(queue)} | daily limit {limit}, left today: {remaining}")

    if not args.send:
        queue = queue[:remaining]
        for email, lead in queue[:10]:
            tag = "SCHOOL" if is_school(lead) else "other"
            print(f"  would send -> {email:40} [{tag}] {lead.get('Name')} ({lead.get('City')})")
        print("\nDRY RUN. Sample email:\n" + "-" * 60)
        if queue:
            subj, body = render(queue[0][1])
            print("Subject:", subj)
            print(body)
        print("-" * 60 + "\nRun with --send to actually send.")
        return

    s = connect()
    sent = 0
    for email, lead in queue:
        if sent >= remaining:
            break
        if not has_mail_server(email):
            print(f"  skip (no mail server) {email}")
            with open(NO_MX, "a", encoding="utf-8") as f:
                f.write(email + "\n")
            continue
        if sent:  # gap before every mail except the first
            gap = random.randint(int(os.environ.get("MIN_GAP_SEC", 180)), int(os.environ.get("MAX_GAP_SEC", 420)))
            print(f"      next in {gap // 60}m {gap % 60}s")
            time.sleep(gap)
        msg = build(email, *render(lead))
        try:
            s.send_message(msg)
        except smtplib.SMTPServerDisconnected:
            s = connect()
            s.send_message(msg)
        except smtplib.SMTPRecipientsRefused:
            print(f"  refused {email}")
            log_sent(email, lead)
            continue
        log_sent(email, lead)
        save_to_sent(msg)
        if mongo_sync:
            mongo_sync.mark_sent(email)
        sent += 1
        print(f"  [{sent}/{remaining}] sent -> {email}")
    s.quit()
    print("Done.")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
