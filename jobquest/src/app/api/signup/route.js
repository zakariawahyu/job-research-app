import { hashPassword, setSessionCookie } from "@/lib/auth.mjs";
import { createUser, findUserByEmail } from "@/lib/store.mjs";
import { json } from "@/lib/http.mjs";

export const runtime = "nodejs";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "body harus JSON" }, 400);
  }
  const email = String(body.email || "").toLowerCase().trim();
  const password = String(body.password || "");
  const name = String(body.name || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: "email tidak valid" }, 400);
  if (password.length < 8) return json({ error: "password minimal 8 karakter" }, 400);
  if (await findUserByEmail(email)) return json({ error: "email sudah terdaftar" }, 409);

  const id = await createUser(email, name, password);
  await setSessionCookie(id);
  return json({ ok: true, userId: id });
}
