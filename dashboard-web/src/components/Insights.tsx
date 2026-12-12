"use client";

import { fmtNum } from "@/lib/format";
import type { Stats } from "@/lib/types";

/** Mails per day, state -> district drill-down, lead status breakdown. */
export function Insights({
  stats,
  state,
  district,
  onPick,
  onBack,
}: {
  stats: Stats | null;
  state: string;
  district: string;
  onPick: (level: Stats["geoLevel"], name: string) => void;
  onBack: () => void;
}) {
  if (!stats) return null;

  const days = stats.daily;
  const maxDay = Math.max(1, ...days.map((d) => d.sent));
  const maxGeo = Math.max(1, ...stats.geo.map((g) => g.total));
  const title = district ? `${district}, ${state}` : state ? `Districts in ${state}` : "State-wise";

  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_1.6fr_1fr]">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-700">Mails sent · last 14 days</h3>
        <div className="mt-4 flex h-40 items-end gap-1.5">
          {days.map((d) => (
            <div key={d.day} className="group relative flex flex-1 flex-col items-center justify-end">
              <span className="tabular mb-1 text-[10px] text-slate-500 opacity-0 group-hover:opacity-100">
                {d.sent}
              </span>
              <div
                className="w-full rounded-t bg-brand-500/85"
                style={{ height: `${(d.sent / maxDay) * 130}px`, minHeight: d.sent ? 3 : 1 }}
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
        <div className="flex items-center gap-2">
          {state && (
            <button onClick={onBack} className="rounded border border-slate-200 px-1.5 text-xs text-slate-500 hover:border-brand-500 hover:text-brand-600">
              ← back
            </button>
          )}
          <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
          <span className="ml-auto flex items-center gap-3 text-[11px] text-slate-400">
            <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-slate-300" />total</span>
            <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-brand-500" />email</span>
            <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-emerald-500" />sent</span>
          </span>
        </div>
        <div className="mt-2 grid grid-cols-[1fr_auto_auto_auto] gap-x-3 border-b border-slate-100 pb-1 text-[11px] uppercase tracking-wide text-slate-400">
          <span>{stats.geoLevel === "state" ? "State" : "District"}</span>
          <span className="w-14 text-right">Total</span>
          <span className="w-14 text-right">Email</span>
          <span className="w-12 text-right">Sent</span>
        </div>
        <ul className="max-h-44 overflow-auto pr-1 text-sm">
          {stats.geo.map((g) => {
            const clickable = !district && g.name !== "Unknown";
            return (
              <li key={g.name}>
                <button
                  disabled={!clickable}
                  onClick={() => onPick(stats.geoLevel, g.name)}
                  className={`grid w-full grid-cols-[1fr_auto_auto_auto] items-center gap-x-3 rounded px-1 py-1 text-left ${clickable ? "hover:bg-slate-50" : ""}`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-slate-700">{g.name}</span>
                    <span className="relative mt-0.5 block h-1.5 rounded bg-slate-100">
                      <span className="absolute inset-y-0 left-0 rounded bg-slate-300" style={{ width: `${(g.total / maxGeo) * 100}%` }} />
                      <span className="absolute inset-y-0 left-0 rounded bg-brand-500" style={{ width: `${(g.withEmail / maxGeo) * 100}%` }} />
                      <span className="absolute inset-y-0 left-0 rounded bg-emerald-500" style={{ width: `${(g.sent / maxGeo) * 100}%` }} />
                    </span>
                  </span>
                  <span className="tabular w-14 text-right text-slate-600">{fmtNum(g.total)}</span>
                  <span className="tabular w-14 text-right text-brand-600">{fmtNum(g.withEmail)}</span>
                  <span className="tabular w-12 text-right text-emerald-700">{fmtNum(g.sent)}</span>
                </button>
              </li>
            );
          })}
          {stats.geo.length === 0 && <li className="py-6 text-center text-slate-400">No data</li>}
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
