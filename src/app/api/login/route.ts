import { NextResponse } from "next/server";
import { SESSION_COOKIE, safeEqual, sessionToken } from "@/lib/auth";

// One user, one server: a process-wide limit on wrong guesses is enough to stop brute force.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;
const failures: number[] = [];

/** A path on this site to return to. "//evil.com", "/\\evil.com" and absolute URLs all fall back to "/". */
function safePath(next: string): string {
  const base = "http://same.invalid";
  try {
    const url = new URL(next, base);
    if (next.startsWith("/") && url.origin === base) return url.pathname + url.search;
  } catch {
    // not a URL at all
  }
  return "/";
}

/** Redirect to a path on this site. Relative on purpose: behind a proxy, req.url carries the server's own host. */
function seeOther(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

export async function POST(req: Request) {
  const form = await req.formData();
  const password = String(form.get("password") ?? "");
  const safeNext = safePath(String(form.get("next") ?? "/"));
  const fail = (code: string) =>
    seeOther(`/login?error=${code}&next=${encodeURIComponent(safeNext)}`);

  const now = Date.now();
  while (failures.length && now - failures[0] > WINDOW_MS) failures.shift();
  if (failures.length >= MAX_FAILURES) return fail("locked");

  if (!process.env.APP_PASSWORD || !safeEqual(password, process.env.APP_PASSWORD)) {
    failures.push(now);
    await new Promise((r) => setTimeout(r, 500));
    return fail("1");
  }
  const res = seeOther(safeNext);
  res.cookies.set(SESSION_COOKIE, await sessionToken(), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
