"use client";

import { fmtNum } from "@/lib/format";
import type { MailStatus, Stats } from "@/lib/types";

type Card = { label: string; value: number; hint?: string; mail?: MailStatus | ""; tone?: string };

export function StatCards({
  stats,
  activeMail,
  onPick,
}: {
  stats: Stats | null;
  activeMail: string;
  onPick: (mail: MailStatus | "") => void;
}) {
  const s = stats;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
  const cards: Card[] = [
    { label: "Total leads", value: s?.total ?? 0, mail: "" },
    { label: "With email", value: s?.withEmail ?? 0, hint: pct(s?.withEmail ?? 0, s?.total ?? 0) },
    { label: "Mails sent", value: s?.sent ?? 0, mail: "Sent", tone: "text-emerald-700" },
    { label: "Sent today", value: s?.sentToday ?? 0, mail: "Sent", tone: "text-emerald-700" },
    { label: "Pending", value: s?.pending ?? 0, mail: "Pending", tone: "text-amber-700" },
    { label: "Bounced", value: s?.bounced ?? 0, mail: "Bounced", tone: "text-red-700" },
    { label: "With mobile", value: s?.withPhone ?? 0, hint: pct(s?.withPhone ?? 0, s?.total ?? 0) },
    { label: "Interested+", value: s?.warm ?? 0, tone: "text-brand-600" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
      {cards.map((c) => {
        const clickable = c.mail !== undefined;
        const active = clickable && c.mail === activeMail && c.mail !== "";
        return (
          <button
            key={c.label}
            type="button"
            disabled={!clickable}
            onClick={() => clickable && onPick(c.mail === activeMail ? "" : (c.mail as MailStatus | ""))}
            className={`rounded-xl border bg-white px-4 py-3 text-left transition ${
              active ? "border-brand-500 ring-2 ring-brand-100" : "border-slate-200"
            } ${clickable ? "hover:border-brand-500" : "cursor-default"}`}
          >
            <div className={`tabular text-2xl font-semibold ${c.tone ?? ""}`}>{s ? fmtNum(c.value) : "…"}</div>
            <div className="mt-0.5 flex items-center justify-between text-xs uppercase tracking-wide text-slate-500">
              <span>{c.label}</span>
              {c.hint && <span className="normal-case tracking-normal text-slate-400">{c.hint}</span>}
            </div>
          </button>
        );
      })}
    </div>
  );
}
