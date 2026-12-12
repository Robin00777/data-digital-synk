import "server-only";
import type { Collection } from "mongodb";
import { db } from "./mongodb";
import { LEAD_STATUSES, type LeadStatus } from "./types";
import type { MetaAnswer, MetaForm, MetaLead, MetaLeadDoc, MetaResponse } from "./meta-types";

const BASE = process.env.META_GRAPH_URL || "https://graph.facebook.com";
const VERSION = process.env.META_GRAPH_VERSION || "v27.0";
const SYNC_EVERY_MS = 45_000;
const MAX_PAGES = 50;

interface GraphPage<T> {
  data: T[];
  paging?: { next?: string; cursors?: { after?: string } };
}
interface GraphQuestion {
  key: string;
  label?: string;
  type?: string;
  options?: { key: string; value: string }[];
}
interface GraphForm {
  id: string;
  name: string;
  status: string;
  leads_count?: number;
  questions?: GraphQuestion[];
}
interface GraphLead {
  id: string;
  created_time: string;
  campaign_id?: string;
  campaign_name?: string;
  adset_id?: string;
  adset_name?: string;
  ad_id?: string;
  ad_name?: string;
  platform?: string;
  is_organic?: boolean;
  field_data?: { name: string; values: string[] }[];
}

async function metaCol(): Promise<Collection<MetaLeadDoc>> {
  return (await db()).collection<MetaLeadDoc>("meta_leads");
}

/** Reads every page of a Graph API list. The token goes in a header so it never ends up in a URL or log. */
async function graphList<T>(path: string, params: Record<string, string>): Promise<T[]> {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) throw new Error("META_ACCESS_TOKEN is not set");
  const out: T[] = [];
  let after = "";
  for (let i = 0; i < MAX_PAGES; i++) {
    const qs = new URLSearchParams({ ...params, limit: "100", ...(after ? { after } : {}) });
    const res = await fetch(`${BASE}/${VERSION}/${path}?${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json()) as GraphPage<T> & { error?: { message: string } };
    if (body.error) throw new Error(body.error.message);
    out.push(...(body.data ?? []));
    after = body.paging?.next ? (body.paging.cursors?.after ?? "") : "";
    if (!after) break;
  }
  return out;
}

/** Turn Meta's raw field_data into readable answers, in the order of the form. */
function readAnswers(lead: GraphLead, form: GraphForm): MetaAnswer[] {
  const questions = new Map((form.questions ?? []).map((q) => [q.key, q]));
  return (lead.field_data ?? []).map((f) => {
    const q = questions.get(f.name);
    const value = f.values.map((v) => q?.options?.find((o) => o.key === v)?.value ?? v).join(", ");
    return { key: f.name, label: q?.label || f.name.replace(/_/g, " "), value };
  });
}

function toFields(lead: GraphLead, form: GraphForm) {
  const answers = readAnswers(lead, form);
  const pick = (...keys: string[]) => keys.map((k) => answers.find((a) => a.key === k)?.value).find(Boolean) ?? "";
  return {
    name: pick("full_name") || [pick("first_name"), pick("last_name")].filter(Boolean).join(" "),
    phone: pick("phone_number", "work_phone_number"),
    email: pick("email", "work_email"),
    city: pick("city"),
    answers,
    formId: form.id,
    formName: form.name,
    campaignId: lead.campaign_id ?? "",
    campaignName: lead.campaign_name ?? "",
    adsetId: lead.adset_id ?? "",
    adsetName: lead.adset_name ?? "",
    adId: lead.ad_id ?? "",
    adName: lead.ad_name ?? "",
    platform: lead.platform ?? "",
    isOrganic: lead.is_organic ?? false,
    createdAt: new Date(lead.created_time),
  };
}

let last: { at: number; forms: MetaForm[]; error: string } | null = null;
let running: Promise<void> | null = null;

/** Copy new leads from Meta into MongoDB. Status, remark and notes are never overwritten. */
async function runSync() {
  try {
    const pageId = process.env.META_PAGE_ID;
    if (!pageId) throw new Error("META_PAGE_ID is not set");
    const forms = await graphList<GraphForm>(`${pageId}/leadgen_forms`, {
      fields: "id,name,status,leads_count,questions",
    });
    const col = await metaCol();
    for (const form of forms) {
      const leads = await graphList<GraphLead>(`${form.id}/leads`, {
        fields:
          "id,created_time,campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,platform,is_organic,field_data",
      });
      if (!leads.length) continue;
      const now = new Date();
      await col.bulkWrite(
        leads.map((l) => ({
          updateOne: {
            filter: { _id: l.id },
            update: {
              $set: toFields(l, form),
              $setOnInsert: { leadStatus: "" as LeadStatus, remark: "", notes: [], updatedAt: now },
            },
            upsert: true,
          },
        })),
        { ordered: false },
      );
    }
    last = {
      at: Date.now(),
      error: "",
      forms: forms.map((f) => ({ id: f.id, name: f.name, status: f.status, leadsCount: f.leads_count ?? 0 })),
    };
  } catch (e) {
    last = { at: Date.now(), forms: last?.forms ?? [], error: (e as Error).message };
  }
}

function toMetaLead({ _id, ...d }: MetaLeadDoc): MetaLead {
  return { ...d, id: _id, createdAt: d.createdAt.toISOString(), updatedAt: d.updatedAt.toISOString() };
}

export async function getMetaLeads(force: boolean): Promise<MetaResponse> {
  if (force || !last || Date.now() - last.at > SYNC_EVERY_MS) {
    running ??= runSync().finally(() => {
      running = null;
    });
    await running;
  }
  const docs = await (await metaCol()).find().sort({ createdAt: -1 }).limit(5000).toArray();
  return {
    leads: docs.map(toMetaLead),
    forms: last?.forms ?? [],
    syncedAt: last ? new Date(last.at).toISOString() : null,
    syncError: last?.error ?? "",
  };
}

export async function updateMetaLead(id: string, patch: { leadStatus?: string; remark?: string; note?: string }) {
  const now = new Date();
  const set: Partial<MetaLeadDoc> = { updatedAt: now };
  const notes: string[] = [];
  if (typeof patch.note === "string" && patch.note.trim()) notes.push(patch.note.trim().slice(0, 2000));
  if (patch.leadStatus !== undefined) {
    if (patch.leadStatus && !(LEAD_STATUSES as readonly string[]).includes(patch.leadStatus))
      throw new Error("Invalid status");
    set.leadStatus = patch.leadStatus as LeadStatus;
    notes.push(`Status → ${patch.leadStatus || "none"}`);
  }
  if (patch.remark !== undefined) set.remark = String(patch.remark).slice(0, 2000);

  const d = await (await metaCol()).findOneAndUpdate(
    { _id: id },
    {
      $set: set,
      ...(notes.length ? { $push: { notes: { $each: notes.map((text) => ({ text, at: now.toISOString() })) } } } : {}),
    },
    { returnDocument: "after" },
  );
  return d ? toMetaLead(d) : null;
}
