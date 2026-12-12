"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MetaLeadDrawer, PLATFORMS, phoneLinks } from "./MetaLeadDrawer";
import { fmtDateTime, fmtNum } from "@/lib/format";
import { LEAD_STATUSES, POSITIVE_STATUSES } from "@/lib/types";
import type { MetaLead, MetaResponse } from "@/lib/meta-types";

export type MetaPatch = { leadStatus?: string; remark?: string; note?: string };

const CONTACT_KEYS = ["full_name", "first_name", "last_name", "email", "work_email", "phone_number", "work_phone_number", "city"];
const istDay = (d: string | Date) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

async function load(force: boolean): Promise<MetaResponse | "unauthorized" | { error: string }> {
  try {
    const r = await fetch(`/api/meta/leads${force ? "?force=1" : ""}`);
    return r.status === 401 ? "unauthorized" : await r.json();
  } catch (e) {
    return { error: (e as Error).message };
  }
}

function exportCsv(leads: MetaLead[]) {
  const labels = [...new Set(leads.flatMap((l) => l.answers.map((a) => a.label)))];
  const head = ["Date", ...labels, "Campaign", "Ad set", "Ad", "Form", "Platform", "Status", "Remark"];
  const rows = leads.map((l) => [
    fmtDateTime(l.createdAt),
    ...labels.map((x) => l.answers.find((a) => a.label === x)?.value ?? ""),
    l.campaignName,
    l.adsetName,
    l.adName,
    l.formName,
    PLATFORMS[l.platform] ?? l.platform,
    l.leadStatus,
    l.remark,
  ]);
  // Form answers come from strangers: stop Excel from running a value like "=HYPERLINK(...)" as a formula.
  const cell = (v: string) => `"${(/^[=@\t\r-]|^\+(?![\d\s()-]+$)/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const blob = new Blob(["\uFEFF" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `meta_leads_${istDay(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function MetaLeads() {
  const router = useRouter();
  const [data, setData] = useState<MetaResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [campaign, setCampaign] = useState("");
  const [status, setStatus] = useState("");

  const apply = useCallback(
    (r: Awaited<ReturnType<typeof load>>) => {
      if (r === "unauthorized") return router.push("/login");
      if ("error" in r) return setError(r.error);
      setError("");
      setData(r);
    },
    [router],
  );

  // Load now, then look for new leads every minute (not while someone is typing).
  useEffect(() => {
    let alive = true;
    const run = () => load(false).then((r) => alive && apply(r));
    run();
    const t = setInterval(() => {
      if (!["TEXTAREA", "INPUT", "SELECT"].includes(document.activeElement?.tagName ?? "")) run();
    }, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [apply]);

  async function refresh() {
    setBusy(true);
    apply(await load(true));
    setBusy(false);
  }

  const update = useCallback(async (id: string, patch: MetaPatch) => {
    const res = await fetch(`/api/meta/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error("save failed");
    const saved: MetaLead = await res.json();
    setData((d) => d && { ...d, leads: d.leads.map((l) => (l.id === id ? saved : l)) });
  }, []);
  const close = useCallback(() => setOpenId(null), []);

  const leads = useMemo(() => data?.leads ?? [], [data]);
  const campaigns = useMemo(() => [...new Set(leads.map((l) => l.campaignName).filter(Boolean))].sort(), [leads]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return leads.filter(
      (l) =>
        (!campaign || l.campaignName === campaign) &&
        (!status || (status === "none" ? !l.leadStatus : l.leadStatus === status)) &&
        (!needle || [...l.answers.map((a) => a.value), l.remark, l.adName].join(" ").toLowerCase().includes(needle)),
    );
  }, [leads, q, campaign, status]);

  const today = data?.syncedAt ? istDay(data.syncedAt) : "";
  const cards = [
    { label: "Total leads", value: leads.length },
    { label: "Today", value: leads.filter((l) => istDay(l.createdAt) === today).length },
    { label: "Not contacted yet", value: leads.filter((l) => !l.leadStatus).length },
    { label: "Interested+", value: leads.filter((l) => POSITIVE_STATUSES.includes(l.leadStatus)).length },
  ];
  const open = leads.find((l) => l.id === openId) ?? null;
  const sel = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500";

  return (
    <div>
      <header className="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white/90 px-6 py-3 backdrop-blur">
        <div className="mr-auto">
          <h1 className="text-base font-semibold leading-tight">Meta Leads</h1>
          <p className="text-xs text-slate-500">
            Facebook / Instagram ads{data?.syncedAt && ` · last checked ${fmtDateTime(data.syncedAt)}`}
          </p>
        </div>
        <button
          onClick={() => exportCsv(shown)}
          disabled={!shown.length}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:border-brand-500 hover:text-brand-600 disabled:opacity-40"
        >
          Export CSV
        </button>
        <button onClick={refresh} disabled={busy} className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm text-white hover:bg-brand-700 disabled:opacity-60">
          {busy ? "Checking…" : "Refresh"}
        </button>
      </header>

      <main className="mx-auto max-w-[1600px] space-y-4 px-6 py-5">
        {(error || data?.syncError) && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error ? `Data load nahi hua: ${error}` : `Meta se naye leads nahi aa paye (purane neeche hain): ${data?.syncError}`}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cards.map((c) => (
            <div key={c.label} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="tabular text-2xl font-semibold">{data ? fmtNum(c.value) : "…"}</div>
              <div className="mt-0.5 text-xs uppercase tracking-wide text-slate-500">{c.label}</div>
            </div>
          ))}
        </div>

        {!!data?.forms.length && (
          <section className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
            <h2 className="font-semibold text-slate-700">Lead forms</h2>
            <ul className="mt-1.5 space-y-1">
              {data.forms.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-x-3">
                  <span className="text-slate-700">{f.name}</span>
                  <span className={`text-xs ${f.status === "ACTIVE" ? "text-emerald-700" : "text-slate-400"}`}>{f.status}</span>
                  <span className="tabular text-xs text-slate-500">{fmtNum(f.leadsCount)} leads on Meta</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search naam, mobile, email, city…" className={`${sel} min-w-[240px] flex-1`} />
          <select aria-label="Campaign" value={campaign} onChange={(e) => setCampaign(e.target.value)} className={sel}>
            <option value="">All campaigns</option>
            {campaigns.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select aria-label="Lead status" value={status} onChange={(e) => setStatus(e.target.value)} className={sel}>
            <option value="">Any status</option>
            <option value="none">Not contacted yet</option>
            {LEAD_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <span className="tabular text-sm text-slate-500">{fmtNum(shown.length)} leads</span>
        </div>

        <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[1150px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-500">
                {["Received", "Name", "Contact", "Answers", "Campaign / Ad", "Status", "Remarks"].map((h) => (
                  <th key={h} className="whitespace-nowrap px-3 py-2.5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((l) => (
                <Row key={`${l.id}:${l.updatedAt}`} lead={l} onOpen={() => setOpenId(l.id)} onUpdate={update} />
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={7} className="px-3 py-16 text-center text-slate-400">
                    {!data && !error
                      ? "Loading…"
                      : leads.length
                        ? "Is filter mein koi lead nahi hai."
                        : "Abhi tak kisi ne form nahi bhara. Nayi lead aate hi yahan dikhegi."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>

      {open && <MetaLeadDrawer key={open.id} lead={open} onClose={close} onUpdate={update} />}
    </div>
  );
}

function Row({ lead: l, onOpen, onUpdate }: { lead: MetaLead; onOpen: () => void; onUpdate: (id: string, p: MetaPatch) => Promise<void> }) {
  const [remark, setRemark] = useState(l.remark);
  const [failed, setFailed] = useState(false);
  const { tel, wa } = phoneLinks(l.phone);
  const save = (p: MetaPatch) => onUpdate(l.id, p).then(() => setFailed(false), () => setFailed(true));

  return (
    <tr className="border-b border-slate-100 align-top hover:bg-slate-50/70">
      <td className="tabular whitespace-nowrap px-3 py-2.5 text-xs text-slate-500">{fmtDateTime(l.createdAt)}</td>
      <td className="px-3 py-2.5">
        <button onClick={onOpen} className="text-left font-medium text-slate-900 hover:text-brand-600">
          {l.name || "(no name)"}
        </button>
        <div className="text-xs text-slate-500">{l.city}</div>
      </td>
      <td className="px-3 py-2.5">
        {l.phone && (
          <div className="flex items-center gap-2 whitespace-nowrap">
            <a href={tel} className="tabular hover:text-brand-600">{l.phone}</a>
            <a href={wa} target="_blank" rel="noreferrer" className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100">
              WhatsApp
            </a>
          </div>
        )}
        {l.email && (
          <a href={`mailto:${l.email}`} className="break-all text-xs text-brand-600 hover:underline">{l.email}</a>
        )}
      </td>
      <td className="max-w-[280px] px-3 py-2.5 text-xs">
        {l.answers
          .filter((a) => !CONTACT_KEYS.includes(a.key))
          .map((a) => (
            <div key={a.key} title={a.label} className="text-slate-700">
              {a.value}
            </div>
          ))}
      </td>
      <td className="max-w-[220px] px-3 py-2.5 text-xs">
        <div className="text-slate-700">{l.campaignName || (l.isOrganic ? "Organic" : "—")}</div>
        <div className="text-slate-500">{l.adName}</div>
        <div className="text-slate-400">{PLATFORMS[l.platform] ?? l.platform}</div>
      </td>
      <td className="px-3 py-2.5">
        <select
          aria-label="Lead status"
          value={l.leadStatus}
          onChange={(e) => save({ leadStatus: e.target.value })}
          className="rounded-md border border-slate-200 bg-white px-2 py-1 outline-none focus:border-brand-500"
        >
          <option value="">—</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </td>
      <td className="min-w-[220px] px-3 py-2">
        <textarea
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          onBlur={() => remark !== l.remark && save({ remark })}
          placeholder="Remark likho..."
          rows={1}
          className="w-full resize-y rounded-md border border-slate-200 px-2 py-1 outline-none focus:border-brand-500"
        />
        {failed && <div className="text-[11px] text-red-600">save failed</div>}
      </td>
    </tr>
  );
}
