// Shared route guards: session -> userId, or per-user API key (local importer).

import { currentUserId } from "@/lib/auth.mjs";
import { migrate } from "@/lib/db.mjs";
import { queryOne } from "@/lib/db.mjs";

export async function requireUser() {
  await migrate();
  const uid = await currentUserId();
  if (!uid) return null;
  return uid;
}

export async function requireUserByRequest(request) {
  await migrate();
  // 1. session cookie (the web UI)
  const uid = await currentUserId();
  if (uid) return uid;
  // 2. Authorization: Bearer <api_key> (job-apply/scripts/push_to_app.py)
  const auth = request.headers.get("authorization") || "";
  const m = /^Bearer\s+([a-f0-9]{24,})$/i.exec(auth);
  if (m) {
    const row = await queryOne("SELECT id FROM users WHERE api_key = ?", [m[1]]);
    if (row) return Number(row.id);
  }
  return null;
}

export function json(data, status = 200) {
  return Response.json(data, { status });
}
