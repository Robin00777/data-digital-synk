# DigitalSynk Leads Dashboard

Next.js 16 (App Router) + MongoDB Atlas dashboard for the school/coaching outreach.

## Run

```bash
npm install
npm run dev      # http://localhost:3100  (development)
npm run build && npm start   # production
```

Settings live in `.env.local`:

| Var | What |
|---|---|
| `MONGODB_URI` | Atlas connection string |
| `MONGODB_DB` | database name (default `digitalsynk`) |
| `DASHBOARD_PASSWORD` | login password |
| `AUTH_SECRET` | random string used to sign the login cookie |

## How data gets in

The Python scripts in the parent folder fill MongoDB:

- `python mongo_sync.py` – pushes `leads.xlsx`, `sent_log.csv`, bounces and unsubscribes into `leads`.
  Safe to re-run: dashboard remarks/status/notes are never overwritten.
- `python send_emails.py --send` – marks each lead `Sent` the moment its mail goes out, and bounced ones `Bounced`.

## Structure

```
src/
  proxy.ts                 login gate for every page + API (Next 16 "proxy" = old middleware)
  lib/
    types.ts               Lead shape, status lists  ← add fields / statuses here
    mongodb.ts             cached Mongo client
    leads.ts               queries: list, filter, stats, update
    auth.ts                password login, signed cookie
  app/
    page.tsx               dashboard page
    login/page.tsx
    api/leads              GET list (filters, paging, sort)
    api/leads/[id]         GET one, PATCH status / remark / note
    api/stats              cards + charts
    api/export             CSV of the current filter
  components/              Dashboard, StatCards, Insights, LeadsTable, LeadDrawer
```

## Lead document (`leads` collection)

```ts
{ key, name, type: "School" | "Coaching/College" | "Other", category, city, tier,
  email, phone, website, mapsLink, source,
  mail: { status: "Sent" | "Pending" | "Bounced" | "Unsubscribed" | "Skipped" | "No email", sentAt },
  leadStatus, remark, notes: [{ text, at }], createdAt, updatedAt }
```

## Ideas for next steps

- Team users (replace `lib/auth.ts` with Auth.js / Clerk) and "assigned to" per lead
- Send emails / WhatsApp from the dashboard (move `send_emails.py` logic to an API route + queue)
- Follow-up reminders (date field + "due today" filter)
- Deploy: push to GitHub → import in Vercel → add the 4 env vars → in Atlas allow `0.0.0.0/0`
