// jobquest/src/lib/auth.mjs — password hashing + stateless session cookie.
//
// scrypt (node:crypto) for hashing; sessions are HMAC-SHA256 signed JSON
// (JWT-compatible header/payload shape) stored in an httpOnly cookie. No
// third-party auth: works identically on Vercel and locally, nothing to pay for.

import { scrypt, randomBytes, timingSafeEqual, createHmac } from "node:crypto";
import { cookies } from "next/headers";

const SCRYPT_KEYLEN = 64;
export const SESSION_COOKIE = "jq_session";

function scryptAsync(password, salt, keylen) {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, (err, derived) =>
      err ? reject(err) : resolve(derived),
    );
  });
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `scrypt:${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [scheme, saltHex, keyHex] = String(stored).split(":");
    if (scheme !== "scrypt") return false;
    const salt = Buffer.from(saltHex, "hex");
    const want = Buffer.from(keyHex, "hex");
    const got = await scryptAsync(password, salt, want.length);
    return timingSafeEqual(want, got);
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ token

function secret() {
  return process.env.AUTH_SECRET || "jobquest-dev-secret-change-me";
}

function b64url(buf) {
  return Buffer.from(buf).toString("base64url");
}

export function signSession(payload) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac("sha256", secret()).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

export function verifySession(token) {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const want = createHmac("sha256", secret()).update(`${parts[0]}.${parts[1]}`).digest();
  let got;
  try {
    got = Buffer.from(parts[2], "base64url");
  } catch {
    return null;
  }
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString());
    if (typeof payload.exp === "number" && payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function sessionCookieOptions(maxAgeSeconds = 60 * 60 * 24 * 30) {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export async function setSessionCookie(userId) {
  const token = signSession({ uid: userId, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30 });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions());
}

export async function clearSessionCookie() {
  (await cookies()).set(SESSION_COOKIE, "", sessionCookieOptions(-1));
}

export async function currentUserId() {
  const store = await cookies();
  const payload = verifySession(store.get(SESSION_COOKIE)?.value);
  return payload && typeof payload.uid === "number" ? payload.uid : null;
}

/** Cron / import guard: shared-secret bearer check (never trusts a bare caller). */
export function bearerOk(request, envName) {
  const expected = process.env[envName];
  if (!expected) return true; // not configured (local dev) -> open
  const header = request.headers.get("authorization") || "";
  return header === `Bearer ${expected}`;
}
