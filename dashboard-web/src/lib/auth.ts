// Minimal password login: a signed, expiring session cookie (HMAC-SHA256, Web Crypto).
// Works in proxy and route handlers. Swap for a real auth provider when adding team users.

export const SESSION_COOKIE = "ds_session";
const MAX_AGE_SEC = 60 * 60 * 24 * 14; // 14 days

const enc = new TextEncoder();

async function hmac(data: string): Promise<string> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return Buffer.from(sig).toString("base64url");
}

export async function createSession(): Promise<{ value: string; maxAge: number }> {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SEC;
  const payload = `admin.${exp}`;
  return { value: `${payload}.${await hmac(payload)}`, maxAge: MAX_AGE_SEC };
}

export async function verifySession(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const i = token.lastIndexOf(".");
  if (i < 0) return false;
  const payload = token.slice(0, i);
  const sig = token.slice(i + 1);
  const exp = Number(payload.split(".")[1]);
  if (!exp || exp < Date.now() / 1000) return false;
  const expected = await hmac(payload);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let k = 0; k < sig.length; k++) diff |= sig.charCodeAt(k) ^ expected.charCodeAt(k);
  return diff === 0;
}

export function checkPassword(pw: string): boolean {
  const real = process.env.DASHBOARD_PASSWORD || "";
  if (!real || pw.length !== real.length) return false;
  let diff = 0;
  for (let k = 0; k < pw.length; k++) diff |= pw.charCodeAt(k) ^ real.charCodeAt(k);
  return diff === 0;
}
