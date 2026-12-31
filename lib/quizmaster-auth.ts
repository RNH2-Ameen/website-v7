const COOKIE_NAME = "cc_quizmaster";
const SESSION_SECONDS = 12 * 60 * 60;
const encoder = new TextEncoder();

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64url(value: string): Uint8Array | null {
  try {
    const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - value.length % 4) % 4);
    return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

async function signature(secret: string, expiresAt: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode("circuit-clash-quizmaster:" + expiresAt)));
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

export async function verifyQuizmasterSession(request: Request, secret?: string): Promise<string | null> {
  if (!secret) return null;
  const cookie = request.headers.get("Cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(COOKIE_NAME + "="));
  if (!cookie) return null;
  const token = cookie.slice(COOKIE_NAME.length + 1);
  const [expiresAt, suppliedSignature, extra] = token.split(".");
  if (!expiresAt || !suppliedSignature || extra !== undefined || !/^\d{13}$/.test(expiresAt)) return null;
  const expiry = Number(expiresAt);
  if (!Number.isSafeInteger(expiry) || expiry <= Date.now() || expiry > Date.now() + SESSION_SECONDS * 1000 + 60_000) return null;
  const supplied = fromBase64url(suppliedSignature);
  if (!supplied) return null;
  const expected = await signature(secret, expiresAt);
  return equalBytes(supplied, expected) ? "quizmaster" : null;
}

export async function createQuizmasterCookie(secret: string): Promise<string> {
  const expiresAt = String(Date.now() + SESSION_SECONDS * 1000);
  const signed = base64url(await signature(secret, expiresAt));
  return COOKIE_NAME + "=" + expiresAt + "." + signed + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + SESSION_SECONDS;
}

export function clearQuizmasterCookie(): string {
  return COOKIE_NAME + "=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
}

export async function verifyQuizmasterPassword(input: unknown, expected: string): Promise<boolean> {
  if (typeof input !== "string" || input.length > 1024) return false;
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(input)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  return equalBytes(new Uint8Array(a), new Uint8Array(b));
}
