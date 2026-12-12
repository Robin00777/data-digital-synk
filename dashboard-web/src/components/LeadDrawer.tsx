"use client";

import { useEffect, useState } from "react";
import { MailBadge } from "./StatusBadge";
import { fmtDateTime, siteUrl, telLink, waLink } from "@/lib/format";
import type { Lead } from "@/lib/types";

/** Side panel with full lead details and the notes/activity history. */
export function LeadDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const [lead, setLead] = useState<Lead | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    fetch(`/api/leads/${id}`)
      .then((r) => r.json())
      .then((d) => alive && setLead(d));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      alive = false;
      setLead(null);
      window.removeEventListener("keydown", esc);
    };
  }, [id, onClose]);

  async function addNote() {
    if (!id || !note.trim()) return;
    setBusy(true);
    const res = await fetch(`/api/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note }),
    });
    setBusy(false);
    if (res.ok) {
      setLead(await res.json());
      setNote("");
      onChanged();
    }
  }

  if (!id) return null;
  const wa = lead?.phone ? waLink(lead.phone) : "";

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/20" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-md flex-col overflow-hidden bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">{lead?.name ?? "Loading…"}</h2>
            {lead && (
              <p className="mt-0.5 text-sm text-slate-500">
                {lead.type} · {lead.category} · {[lead.city, lead.district !== lead.city && lead.district, lead.state, lead.pincode].filter(Boolean).join(", ")}
              </p>
            )}
          </div>
          <button onClick={onClose} className="rounded-md px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            ✕
          </button>
        </header>

        {lead && (
          <div className="flex-1 space-y-5 overflow-auto px-5 py-4 text-sm">
            <dl className="grid grid-cols-[90px_1fr] gap-x-3 gap-y-2">
              <dt className="text-slate-500">Email</dt>
              <dd className="break-all">
                {lead.email ? (
                  <a className="text-brand-600 hover:underline" href={`mailto:${lead.email}`}>
                    {lead.email}
                  </a>
                ) : (
                  "—"
                )}
              </dd>
              <dt className="text-slate-500">Mobile</dt>
              <dd className="flex items-center gap-2">
                {lead.phone ? (
                  <>
                    <a className="tabular hover:text-brand-600" href={telLink(lead.phone)}>
                      {lead.phone}
                    </a>
                    {wa && (
                      <a href={wa} target="_blank" rel="noreferrer" className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-700">
                        WhatsApp
                      </a>
                    )}
                  </>
                ) : (
                  "—"
                )}
              </dd>
              <dt className="text-slate-500">Mail</dt>
              <dd className="flex items-center gap-2">
                <MailBadge status={lead.mail.status} />
                <span className="text-xs text-slate-500">{fmtDateTime(lead.mail.sentAt)}</span>
              </dd>
              <dt className="text-slate-500">Status</dt>
              <dd>{lead.leadStatus || "—"}</dd>
              <dt className="text-slate-500">Website</dt>
              <dd className="break-all">
                {lead.website ? (
                  <a className="text-brand-600 hover:underline" href={siteUrl(lead.website)} target="_blank" rel="noreferrer">
                    {lead.website}
                  </a>
                ) : (
                  "—"
                )}
              </dd>
              {lead.mapsLink && (
                <>
                  <dt className="text-slate-500">Map</dt>
                  <dd>
                    <a className="text-brand-600 hover:underline" href={lead.mapsLink} target="_blank" rel="noreferrer">
                      Open map
                    </a>
                  </dd>
                </>
              )}
              <dt className="text-slate-500">Source</dt>
              <dd className="text-slate-600">{lead.source}</dd>
            </dl>

            <section>
              <h3 className="mb-2 font-semibold text-slate-700">Add note</h3>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                placeholder="Call kiya, principal se baat hui, demo Monday ko..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
              <button
                onClick={addNote}
                disabled={busy || !note.trim()}
                className="mt-2 rounded-lg bg-brand-600 px-3 py-1.5 text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {busy ? "Saving…" : "Save note"}
              </button>
            </section>

            <section>
              <h3 className="mb-2 font-semibold text-slate-700">History</h3>
              {lead.notes.length === 0 ? (
                <p className="text-slate-400">Abhi koi note nahi.</p>
              ) : (
                <ol className="space-y-3 border-l border-slate-200 pl-4">
                  {[...lead.notes].reverse().map((n, i) => (
                    <li key={i} className="relative">
                      <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-slate-300" />
                      <p className="whitespace-pre-wrap text-slate-800">{n.text}</p>
                      <p className="text-xs text-slate-400">{fmtDateTime(n.at)}</p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}
