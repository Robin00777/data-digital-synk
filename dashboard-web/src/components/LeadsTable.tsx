"use client";

import { useState } from "react";
import { MailBadge } from "./StatusBadge";
import { fmtDateTime, siteUrl, telLink, waLink } from "@/lib/format";
import { LEAD_STATUSES, type Lead } from "@/lib/types";

export type SortKey = "sentAt" | "name" | "city" | "updatedAt";

function Th({
  k,
  sort,
  dir,
  onSort,
  children,
  className = "",
}: {
  k?: SortKey;
  sort: SortKey;
  dir: 1 | -1;
  onSort: (k: SortKey) => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <th
      onClick={k ? () => onSort(k) : undefined}
      className={`sticky top-0 z-10 whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-semibold text-slate-500 ${k ? "cursor-pointer select-none hover:text-slate-800" : ""} ${className}`}
    >
      {children}
      {k && sort === k && <span className="ml-1">{dir === -1 ? "↓" : "↑"}</span>}
    </th>
  );
}

export function LeadsTable({
  rows,
  loading,
  sort,
  dir,
  onSort,
  onOpen,
  onUpdate,
}: {
  rows: Lead[];
  loading: boolean;
  sort: SortKey;
  dir: 1 | -1;
  onSort: (k: SortKey) => void;
  onOpen: (lead: Lead) => void;
  onUpdate: (id: string, patch: { leadStatus?: string; remark?: string }) => Promise<void>;
}) {
  return (
    <div className="relative overflow-auto rounded-xl border border-slate-200 bg-white" style={{ maxHeight: "calc(100vh - 230px)" }}>
      {loading && <div className="absolute inset-x-0 top-0 z-20 h-0.5 animate-pulse bg-brand-500" />}
      <table className="w-full min-w-[1200px] border-collapse text-sm">
        <thead>
          <tr>
            <Th sort={sort} dir={dir} onSort={onSort} k="name">School / Business</Th>
            <Th sort={sort} dir={dir} onSort={onSort} k="city">Location</Th>
            <Th sort={sort} dir={dir} onSort={onSort}>Email</Th>
            <Th sort={sort} dir={dir} onSort={onSort}>Mobile</Th>
            <Th sort={sort} dir={dir} onSort={onSort}>Mail</Th>
            <Th sort={sort} dir={dir} onSort={onSort} k="sentAt">Sent on</Th>
            <Th sort={sort} dir={dir} onSort={onSort}>Lead status</Th>
            <Th sort={sort} dir={dir} onSort={onSort} k="updatedAt" className="w-[300px]">Remarks</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Row key={`${r.id}:${r.updatedAt}`} lead={r} onOpen={onOpen} onUpdate={onUpdate} />
          ))}
          {!loading && rows.length === 0 && (
            <tr>
              <td colSpan={8} className="px-3 py-16 text-center text-slate-400">
                Koi lead nahi mili. Filters badal kar dekho.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Row({
  lead: r,
  onOpen,
  onUpdate,
}: {
  lead: Lead;
  onOpen: (lead: Lead) => void;
  onUpdate: (id: string, patch: { leadStatus?: string; remark?: string }) => Promise<void>;
}) {
  const [remark, setRemark] = useState(r.remark);
  const [state, setState] = useState<"" | "saving" | "saved" | "error">("");
  const wa = r.phone ? waLink(r.phone) : "";

  async function save(patch: { leadStatus?: string; remark?: string }) {
    setState("saving");
    try {
      await onUpdate(r.id, patch);
      setState("saved");
      setTimeout(() => setState(""), 1800);
    } catch {
      setState("error");
    }
  }

  return (
    <tr className="group border-b border-slate-100 align-top hover:bg-slate-50/70">
      <td className="max-w-[280px] px-3 py-2.5">
        <button onClick={() => onOpen(r)} className="text-left font-medium text-slate-900 hover:text-brand-600">
          {r.name}
        </button>
        <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-slate-500">
          <span>{r.type}</span>
          {r.category && <span>· {r.category}</span>}
          {r.website && (
            <a className="text-brand-600 hover:underline" href={siteUrl(r.website)} target="_blank" rel="noreferrer">
              · website
            </a>
          )}
          {r.mapsLink && (
            <a className="text-brand-600 hover:underline" href={r.mapsLink} target="_blank" rel="noreferrer">
              · map
            </a>
          )}
        </div>
      </td>
      <td className="whitespace-nowrap px-3 py-2.5">
        <div className="text-slate-700">{r.district || r.city}</div>
        <div className="text-xs text-slate-400">
          {r.state}
          {r.pincode && ` · ${r.pincode}`}
        </div>
      </td>
      <td className="px-3 py-2.5">
        {r.email ? (
          <a href={`mailto:${r.email}`} className="break-all text-brand-600 hover:underline">
            {r.email}
          </a>
        ) : (
          <span className="text-slate-300">—</span>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2.5">
        {r.phone ? (
          <div className="flex items-center gap-2">
            <a href={telLink(r.phone)} className="tabular text-slate-800 hover:text-brand-600">
              {r.phone}
            </a>
            {wa && (
              <a
                href={wa}
                target="_blank"
                rel="noreferrer"
                className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
              >
                WhatsApp
              </a>
            )}
          </div>
        ) : (
          <span className="text-slate-300">—</span>
        )}
      </td>
      <td className="px-3 py-2.5">
        <MailBadge status={r.mail.status} />
      </td>
      <td className="tabular whitespace-nowrap px-3 py-2.5 text-xs text-slate-500">{fmtDateTime(r.mail.sentAt)}</td>
      <td className="px-3 py-2.5">
        <select
          defaultValue={r.leadStatus}
          onChange={(e) => save({ leadStatus: e.target.value })}
          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm outline-none focus:border-brand-500"
        >
          <option value="">—</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </td>
      <td className="px-3 py-2">
        <textarea
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          onBlur={() => remark !== r.remark && save({ remark })}
          placeholder="Remark likho..."
          rows={1}
          className="w-full resize-y rounded-md border border-slate-200 px-2 py-1 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <div className="h-3.5 text-[11px]">
          {state === "saving" && <span className="text-slate-400">saving…</span>}
          {state === "saved" && <span className="text-emerald-600">saved ✓</span>}
          {state === "error" && <span className="text-red-600">save failed</span>}
        </div>
      </td>
    </tr>
  );
}
