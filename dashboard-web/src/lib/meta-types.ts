import type { LeadStatus, Note } from "./types";

/** One answer of the lead form, with the question as the person saw it. */
export interface MetaAnswer {
  key: string;
  label: string;
  value: string;
}

/** Lead from a Facebook / Instagram lead ad (collection `meta_leads`, _id = Meta lead id). */
export interface MetaLeadDoc {
  _id: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  answers: MetaAnswer[];
  formId: string;
  formName: string;
  campaignId: string;
  campaignName: string;
  adsetId: string;
  adsetName: string;
  adId: string;
  adName: string;
  platform: string;
  isOrganic: boolean;
  createdAt: Date;
  leadStatus: LeadStatus;
  remark: string;
  notes: Note[];
  updatedAt: Date;
}

export interface MetaLead extends Omit<MetaLeadDoc, "_id" | "createdAt" | "updatedAt"> {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface MetaForm {
  id: string;
  name: string;
  status: string;
  leadsCount: number;
}

export interface MetaResponse {
  leads: MetaLead[];
  forms: MetaForm[];
  syncedAt: string | null;
  /** Set when Meta could not be reached (e.g. expired token); saved leads are still returned. */
  syncError: string;
}
