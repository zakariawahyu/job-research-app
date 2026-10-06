import { setSessionCookie } from "@/lib/auth.mjs";
import { login } from "@/lib/store.mjs";
import { json } from "@/lib/http.mjs";

export const runtime = "nodejs";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "body harus JSON" }, 400);
  }
  const u = await login(body.email, body.password);
  if (!u) return json({ error: "email/password salah" }, 401);
  await setSessionCookie(Number(u.id));
  return json({ ok: true });
}
