export const LEAD_TYPES = ["School", "Coaching/College", "Other"] as const;
export type LeadType = (typeof LEAD_TYPES)[number];

export const MAIL_STATUSES = ["Sent", "Pending", "Bounced", "Unsubscribed", "Skipped", "No email"] as const;
export type MailStatus = (typeof MAIL_STATUSES)[number];

export const LEAD_STATUSES = [
  "Interested",
  "Call back",
  "Follow up",
  "Meeting fixed",
  "Quotation sent",
  "Converted",
  "Not interested",
  "Wrong number",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number] | "";

/** Statuses that count as a "warm" lead on the dashboard. */
export const POSITIVE_STATUSES: LeadStatus[] = ["Interested", "Meeting fixed", "Quotation sent", "Converted"];

export interface Note {
  text: string;
  at: string; // ISO date
}

/** Lead document as stored in MongoDB collection `leads`. */
export interface LeadDoc {
  key: string; // email, or "name|city" when there is no email
  name: string;
  type: LeadType;
  category: string;
  city: string;
  state: string;
  district: string;
  pincode: string;
  tier: string;
  email: string;
  phone: string;
  website: string;
  mapsLink: string;
  source: string;
  mail: { status: MailStatus; sentAt: Date | null };
  leadStatus: LeadStatus;
  remark: string;
  notes: Note[];
  createdAt: Date;
  updatedAt: Date;
}

/** Lead as sent to the browser. */
export interface Lead extends Omit<LeadDoc, "mail" | "createdAt" | "updatedAt"> {
  id: string;
  mail: { status: MailStatus; sentAt: string | null };
  updatedAt: string;
}

export interface LeadQuery {
  q?: string;
  type?: "edu" | LeadType | "all";
  city?: string;
  state?: string;
  district?: string;
  mail?: MailStatus | "";
  status?: LeadStatus | "none";
  hasPhone?: boolean;
  hasEmail?: boolean;
  sort?: "sentAt" | "name" | "city" | "updatedAt";
  dir?: 1 | -1;
  page?: number;
  pageSize?: number;
}

export interface Stats {
  total: number;
  withEmail: number;
  withPhone: number;
  sent: number;
  sentToday: number;
  pending: number;
  bounced: number;
  warm: number;
  /** States (no state picked) or the districts of the picked state. */
  geoLevel: "state" | "district";
  geo: { name: string; total: number; withEmail: number; sent: number }[];
  byStatus: { status: string; count: number }[];
  daily: { day: string; sent: number }[];
}
