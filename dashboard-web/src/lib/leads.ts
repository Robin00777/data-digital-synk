import "server-only";
import { ObjectId, type Filter, type WithId } from "mongodb";
import { leadsCol } from "./mongodb";
import {
  LEAD_STATUSES,
  LEAD_TYPES,
  MAIL_STATUSES,
  POSITIVE_STATUSES,
  type Lead,
  type LeadDoc,
  type LeadQuery,
  type LeadStatus,
  type Stats,
} from "./types";

const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function parseQuery(sp: URLSearchParams): LeadQuery {
  const num = (k: string, d: number) => Math.max(1, Number(sp.get(k)) || d);
  return {
    q: sp.get("q")?.trim() || "",
    type: (sp.get("type") as LeadQuery["type"]) || "all",
    city: sp.get("city") || "",
    state: sp.get("state") || "",
    district: sp.get("district") || "",
    mail: (sp.get("mail") as LeadQuery["mail"]) || "",
    status: (sp.get("status") as LeadQuery["status"]) || undefined,
    hasPhone: sp.get("hasPhone") === "1",
    hasEmail: sp.get("hasEmail") === "1",
    sort: (sp.get("sort") as LeadQuery["sort"]) || "sentAt",
    dir: sp.get("dir") === "1" ? 1 : -1,
    page: num("page", 1),
    pageSize: Math.min(200, num("pageSize", 50)),
  };
}

export function buildFilter(q: LeadQuery): Filter<LeadDoc> {
  const f: Filter<LeadDoc> = {};
  if (q.type === "edu") f.type = { $in: ["School", "Coaching/College"] };
  else if (q.type && q.type !== "all" && (LEAD_TYPES as readonly string[]).includes(q.type)) f.type = q.type;
  if (q.city) f.city = q.city;
  if (q.state) f.state = q.state;
  if (q.district) f.district = q.district;
  if (q.mail && (MAIL_STATUSES as readonly string[]).includes(q.mail)) f["mail.status"] = q.mail;
  if (q.status === "none") f.leadStatus = { $in: ["", null as unknown as LeadStatus] };
  else if (q.status && (LEAD_STATUSES as readonly string[]).includes(q.status)) f.leadStatus = q.status;
  if (q.hasPhone) f.phone = { $nin: ["", null as unknown as string] };
  if (q.hasEmail) f.email = { $nin: ["", null as unknown as string] };
  if (q.q) {
    const rx = new RegExp(escapeRx(q.q), "i");
    f.$or = [{ name: rx }, { email: rx }, { phone: rx }, { remark: rx }, { category: rx }, { city: rx }, { pincode: rx }];
  }
  return f;
}

export function toLead(d: WithId<LeadDoc>): Lead {
  return {
    ...d,
    id: d._id.toString(),
    mail: { status: d.mail?.status ?? "No email", sentAt: d.mail?.sentAt ? new Date(d.mail.sentAt).toISOString() : null },
    updatedAt: d.updatedAt ? new Date(d.updatedAt).toISOString() : "",
    notes: d.notes ?? [],
    leadStatus: d.leadStatus ?? "",
    state: d.state ?? "",
    district: d.district ?? d.city ?? "",
    pincode: d.pincode ?? "",
    remark: d.remark ?? "",
  } as Lead;
}

export async function listLeads(q: LeadQuery) {
  const col = await leadsCol();
  const filter = buildFilter(q);
  const sortField = { sentAt: "mail.sentAt", name: "name", city: "district", updatedAt: "updatedAt" }[q.sort ?? "sentAt"];
  const page = q.page ?? 1;
  const size = q.pageSize ?? 50;
  const [docs, total] = await Promise.all([
    col
      .find(filter, { projection: { notes: 0 } })
      .sort({ [sortField]: q.dir ?? -1, name: 1 })
      .skip((page - 1) * size)
      .limit(size)
      .toArray(),
    col.countDocuments(filter),
  ]);
  return { rows: docs.map((d) => toLead({ ...d, notes: [] })), total, page, pageSize: size };
}

export async function getLead(id: string) {
  const col = await leadsCol();
  const d = await col.findOne({ _id: new ObjectId(id) });
  return d ? toLead(d) : null;
}

export async function updateLead(id: string, patch: { leadStatus?: string; remark?: string; note?: string }) {
  const col = await leadsCol();
  const now = new Date();
  const set: Partial<LeadDoc> = { updatedAt: now };
  if (patch.leadStatus !== undefined) {
    if (patch.leadStatus && !(LEAD_STATUSES as readonly string[]).includes(patch.leadStatus))
      throw new Error("Invalid status");
    set.leadStatus = patch.leadStatus as LeadStatus;
  }
  if (patch.remark !== undefined) set.remark = String(patch.remark).slice(0, 2000);

  const notes: string[] = [];
  if (patch.note?.trim()) notes.push(patch.note.trim().slice(0, 2000));
  if (patch.leadStatus !== undefined) notes.push(`Status → ${patch.leadStatus || "none"}`);

  const d = await col.findOneAndUpdate(
    { _id: new ObjectId(id) },
    {
      $set: set,
      ...(notes.length ? { $push: { notes: { $each: notes.map((text) => ({ text, at: now.toISOString() })) } } } : {}),
    },
    { returnDocument: "after" },
  );
  return d ? toLead(d) : null;
}

export async function getStats(q: LeadQuery): Promise<Stats> {
  const col = await leadsCol();
  const base = buildFilter({ type: q.type, city: q.city, state: q.state, district: q.district });
  const geoLevel: Stats["geoLevel"] = q.state ? "district" : "state";
  // Day boundaries in India time, whatever timezone the server runs in.
  const IST = 330 * 60000;
  const DAY = 86400000;
  const startOfDay = new Date(Math.floor((Date.now() + IST) / DAY) * DAY - IST);
  const since = new Date(startOfDay.getTime() - 13 * DAY);

  const [agg] = await col
    .aggregate<{
      totals: Omit<Stats, "geo" | "geoLevel" | "byStatus" | "daily">[];
      geo: Stats["geo"];
      byStatus: Stats["byStatus"];
      daily: Stats["daily"];
    }>([
      { $match: base },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                withEmail: { $sum: { $cond: [{ $gt: ["$email", ""] }, 1, 0] } },
                withPhone: { $sum: { $cond: [{ $gt: ["$phone", ""] }, 1, 0] } },
                sent: { $sum: { $cond: [{ $eq: ["$mail.status", "Sent"] }, 1, 0] } },
                sentToday: {
                  $sum: {
                    $cond: [
                      { $and: [{ $eq: ["$mail.status", "Sent"] }, { $gte: ["$mail.sentAt", startOfDay] }] },
                      1,
                      0,
                    ],
                  },
                },
                pending: { $sum: { $cond: [{ $eq: ["$mail.status", "Pending"] }, 1, 0] } },
                bounced: { $sum: { $cond: [{ $eq: ["$mail.status", "Bounced"] }, 1, 0] } },
                warm: { $sum: { $cond: [{ $in: ["$leadStatus", POSITIVE_STATUSES] }, 1, 0] } },
              },
            },
            { $project: { _id: 0 } },
          ],
          geo: [
            {
              $group: {
                _id: { $ifNull: [`$${geoLevel}`, "Unknown"] },
                total: { $sum: 1 },
                withEmail: { $sum: { $cond: [{ $gt: ["$email", ""] }, 1, 0] } },
                sent: { $sum: { $cond: [{ $eq: ["$mail.status", "Sent"] }, 1, 0] } },
              },
            },
            { $sort: { total: -1 } },
            { $project: { _id: 0, name: "$_id", total: 1, withEmail: 1, sent: 1 } },
          ],
          byStatus: [
            { $match: { leadStatus: { $nin: ["", null] } } },
            { $group: { _id: "$leadStatus", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $project: { _id: 0, status: "$_id", count: 1 } },
          ],
          daily: [
            { $match: { "mail.status": "Sent", "mail.sentAt": { $gte: since } } },
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m-%d", date: "$mail.sentAt", timezone: "Asia/Kolkata" } },
                sent: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
            { $project: { _id: 0, day: "$_id", sent: 1 } },
          ],
        },
      },
    ])
    .toArray();

  const t = agg?.totals[0] ?? {
    total: 0,
    withEmail: 0,
    withPhone: 0,
    sent: 0,
    sentToday: 0,
    pending: 0,
    bounced: 0,
    warm: 0,
  };
  // Always return 14 consecutive days (oldest first), zero-filled.
  const daily: Stats["daily"] = [];
  for (let i = 0; i < 14; i++) {
    const day = new Date(since.getTime() + IST + i * DAY).toISOString().slice(0, 10);
    daily.push({ day, sent: agg?.daily.find((d) => d.day === day)?.sent ?? 0 });
  }
  return { ...t, geoLevel, geo: agg?.geo ?? [], byStatus: agg?.byStatus ?? [], daily };
}

/** Dropdown options: every state, and the districts of the picked state. */
export async function listGeo(state?: string): Promise<{ states: string[]; districts: string[] }> {
  const col = await leadsCol();
  const [states, districts] = await Promise.all([
    col.distinct("state"),
    state ? col.distinct("district", { state }) : Promise.resolve([] as string[]),
  ]);
  const clean = (a: unknown[]) => (a.filter(Boolean) as string[]).sort();
  return { states: clean(states), districts: clean(districts) };
}
