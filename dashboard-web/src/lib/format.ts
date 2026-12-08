export const fmtNum = (n: number) => n.toLocaleString("en-IN");

export function fmtDateTime(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

/** wa.me link for an Indian number, or "" if it does not look like a mobile/landline. */
export function waLink(phone: string) {
  let d = phone.replace(/\D/g, "");
  if (d.length < 10) return "";
  d = "91" + d.slice(-10);
  return `https://wa.me/${d}`;
}

export function telLink(phone: string) {
  return "tel:" + phone.replace(/[^\d+]/g, "");
}

export function siteUrl(u: string) {
  return /^https?:\/\//i.test(u) ? u : `http://${u}`;
}
