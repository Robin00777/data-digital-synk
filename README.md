# data-digital-synk

DigitalSynk lead collection, email outreach and leads dashboard.

- `collect_leads.py` – collect businesses (OpenStreetMap + Google Places) and crawl emails into `leads.xlsx`
- `send_emails.py` – slow, safe outreach to schools/coaching (daily limit, random gaps, no resends)
- `mongo_sync.py` – push leads + send status to MongoDB
- `dashboard-web/` – Next.js dashboard (see its README)

Copy `.env.example` to `.env` and fill in your own values.
