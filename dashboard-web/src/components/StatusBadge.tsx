import type { MailStatus } from "@/lib/types";

const STYLES: Record<MailStatus, string> = {
  Sent: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  Pending: "bg-amber-50 text-amber-700 ring-amber-600/20",
  Bounced: "bg-red-50 text-red-700 ring-red-600/20",
  Unsubscribed: "bg-red-50 text-red-700 ring-red-600/20",
  Skipped: "bg-slate-100 text-slate-600 ring-slate-500/20",
  "No email": "bg-slate-100 text-slate-500 ring-slate-500/20",
};

export function MailBadge({ status }: { status: MailStatus }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STYLES[status] ?? STYLES["No email"]}`}
    >
      {status}
    </span>
  );
}
