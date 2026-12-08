"use client";

import { fmtNum } from "@/lib/format";
import type { Stats } from "@/lib/types";

/** Small panels: mails sent per day (last 14 days), leads per city, lead status breakdown. */
export function Insights({ stats }: { stats: Stats | null }) {
  if (!stats) return null;

  const days = stats.daily;
  const maxDay = Math.max(1, ...days.map((d) => d.sent));
  const maxCity = Math.max(1, ...stats.byCity.map((c) => c.total));

  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-700">Mails sent · last 14 days</h3>
        <div className="mt-4 flex h-28 items-end gap-1.5">
          {days.map((d) => (
            <div key={d.day} className="group relative flex flex-1 flex-col items-center justify-end">
              <span className="tabular mb-1 text-[10px] text-slate-500 opacity-0 group-hover:opacity-100">
                {d.sent}
              </span>
              <div
                className="w-full rounded-t bg-brand-500/85"
                style={{ height: `${(d.sent / maxDay) * 88}px`, minHeight: d.sent ? 3 : 1 }}
                title={`${d.day}: ${d.sent}`}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-slate-400">
          <span>{days[0]?.day.slice(5)}</span>
          <span>today</span>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-700">By city</h3>
        <ul className="mt-3 max-h-32 space-y-1.5 overflow-auto pr-1 text-sm">
          {stats.byCity.map((c) => (
            <li key={c.city} className="flex items-center gap-2">
              <span className="w-24 shrink-0 truncate text-slate-600">{c.city}</span>
              <div className="relative h-2 flex-1 rounded bg-slate-100">
                <div className="absolute inset-y-0 left-0 rounded bg-slate-300" style={{ width: `${(c.total / maxCity) * 100}%` }} />
                <div className="absolute inset-y-0 left-0 rounded bg-emerald-500" style={{ width: `${(c.sent / maxCity) * 100}%` }} />
              </div>
              <span className="tabular w-20 shrink-0 text-right text-xs text-slate-500">
                {fmtNum(c.sent)} / {fmtNum(c.total)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-700">Lead status</h3>
        {stats.byStatus.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">Abhi kisi lead ka status set nahi hai.</p>
        ) : (
          <ul className="mt-3 space-y-1.5 text-sm">
            {stats.byStatus.map((s) => (
              <li key={s.status} className="flex justify-between">
                <span className="text-slate-600">{s.status}</span>
                <span className="tabular font-medium">{fmtNum(s.count)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
