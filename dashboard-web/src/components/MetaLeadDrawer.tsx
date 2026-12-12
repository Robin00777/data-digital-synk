"use client";

import { useEffect, useState } from "react";
import { fmtDateTime, telLink, waLink } from "@/lib/format";
import type { MetaLead } from "@/lib/meta-types";

export const PLATFORMS: Record<string, string> = { fb: "Facebook", ig: "Instagram", msg: "Messenger", wa: "WhatsApp" };

/** Meta numbers normally carry a country code (+91…), so keep it instead of assuming India. */
export function phoneLinks(phone: string) {
  return { tel: telLink(phone), wa: phone.startsWith("+") ? `https://wa.me/${phone.replace(/\D/g, "")}` : waLink(phone) };
}

/** Side panel: every form answer, where the lead came from, notes and history. */
export function MetaLeadDrawer({
  lead,
  onClose,
  onUpdate,
}: {
  lead: MetaLead;
  onClose: () => void;
  onUpdate: (id: string, patch: { note: string }) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [state, setState] = useState<"" | "saving" | "error">("");

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  async function addNote() {
    setState("saving");
    try {
      await onUpdate(lead.id, { note });
      setNote("");
      setState("");
    } catch {
      setState("error");
    }
  }

  const { tel, wa } = phoneLinks(lead.phone);
  const source: [string, string][] = [
    ["Campaign", lead.campaignName],
    ["Ad set", lead.adsetName],
    ["Ad", lead.adName],
    ["Form", lead.formName],
    ["Platform", PLATFORMS[lead.platform] ?? lead.platform],
    ["Type", lead.isOrganic ? "Organic" : "Paid ad"],
    ["Received", fmtDateTime(lead.createdAt)],
    ["Lead ID", lead.id],
  ];

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/20" onClick={onClose} />
      <aside role="dialog" aria-label="Lead details" className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">{lead.name || "(no name)"}</h2>
            <p className="text-sm text-slate-500">{[lead.city, lead.leadStatus].filter(Boolean).join(" · ")}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-md px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            ✕
          </button>
        </header>
        <div className="flex-1 space-y-5 overflow-auto px-5 py-4 text-sm">
          {lead.phone && (
            <div className="flex gap-2">
              <a href={tel} className="rounded-lg bg-brand-600 px-3 py-1.5 text-white hover:bg-brand-700">Call</a>
              <a href={wa} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-white hover:bg-emerald-700">WhatsApp</a>
            </div>
          )}
          <section>
            <h3 className="mb-2 font-semibold text-slate-700">Form answers</h3>
            <dl className="space-y-2">
              {lead.answers.map((a) => (
                <div key={a.key}>
                  <dt className="text-xs text-slate-500">{a.label}</dt>
                  <dd className="break-words text-slate-800">{a.value || "—"}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section>
            <h3 className="mb-2 font-semibold text-slate-700">Ad details</h3>
            <dl className="grid grid-cols-[90px_1fr] gap-x-3 gap-y-1.5">
              {source.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="break-words">{v || "—"}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section>
            <h3 className="mb-2 font-semibold text-slate-700">Add note</h3>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="Call kiya, demo Monday ko..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-brand-500"
            />
            <button onClick={addNote} disabled={state === "saving" || !note.trim()} className="mt-2 rounded-lg bg-brand-600 px-3 py-1.5 text-white hover:bg-brand-700 disabled:opacity-50">
              {state === "saving" ? "Saving…" : "Save note"}
            </button>
            {state === "error" && <span className="ml-2 text-xs text-red-600">save failed</span>}
          </section>
          <section>
            <h3 className="mb-2 font-semibold text-slate-700">History</h3>
            {!lead.notes.length && <p className="text-slate-400">Abhi koi note nahi.</p>}
            <ol className="space-y-3">
              {[...lead.notes].reverse().map((n, i) => (
                <li key={i}>
                  <p className="whitespace-pre-wrap">{n.text}</p>
                  <p className="text-xs text-slate-400">{fmtDateTime(n.at)}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </aside>
    </div>
  );
}
