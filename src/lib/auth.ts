// Single-user password gate. Runs in middleware (edge runtime), so Web Crypto only.

export const SESSION_COOKIE = "tp_session";

export function authEnabled(): boolean {
  return Boolean(process.env.APP_PASSWORD);
}

let cached: { password: string; token: string } | null = null;

/** Cookie value: PBKDF2 of the password, so a leaked cookie doesn't reveal it. Changes when the password does. */
export async function sessionToken(): Promise<string> {
  const password = process.env.APP_PASSWORD ?? "";
  if (cached?.password === password) return cached.token;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode("travel-planner/session/v1"), iterations: 210_000 },
    key,
    256,
  );
  const token = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
  cached = { password, token };
  return token;
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
