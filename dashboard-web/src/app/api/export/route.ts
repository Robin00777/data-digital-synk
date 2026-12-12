import { type NextRequest } from "next/server";
import { buildFilter, parseQuery } from "@/lib/leads";
import { leadsCol } from "@/lib/mongodb";

const COLS = [
  ["Name", "name"],
  ["Type", "type"],
  ["Category", "category"],
  ["State", "state"],
  ["District", "district"],
  ["City", "city"],
  ["Pincode", "pincode"],
  ["Email", "email"],
  ["Mobile", "phone"],
  ["Mail status", "mail.status"],
  ["Sent at", "mail.sentAt"],
  ["Lead status", "leadStatus"],
  ["Remark", "remark"],
  ["Website", "website"],
  ["Maps", "mapsLink"],
] as const;

function get(o: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], o);
}

export async function GET(request: NextRequest) {
  const q = parseQuery(request.nextUrl.searchParams);
  const col = await leadsCol();
  const docs = await col.find(buildFilter(q), { projection: { notes: 0 } }).sort({ state: 1, district: 1, name: 1 }).toArray();
  const cell = (v: unknown) => {
    const s = v instanceof Date ? v.toISOString().slice(0, 16).replace("T", " ") : String(v ?? "");
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [COLS.map(([h]) => h).join(",")].concat(
    docs.map((d) => COLS.map(([, p]) => cell(get(d as unknown as Record<string, unknown>, p))).join(",")),
  );
  return new Response("﻿" + lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads_${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
