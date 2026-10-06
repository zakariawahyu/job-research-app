// POST /api/import — the bridge for the local browser pipeline (jobstreet and
// any portal the user sweeps with their logged-in Chrome). Body:
//   { platform: "jobstreet", pages: [ ...raw/jobstreet.json verbatim... ] }
// Auth: session cookie OR Authorization: Bearer <per-user api_key>
// (see job-apply/scripts/push_to_app.py).

import { requireUserByRequest, json } from "@/lib/http.mjs";
import { importRawPages } from "@/lib/store.mjs";

export const runtime = "nodejs";
export const maxDuration = 120;

const PLATFORMS = new Set(["jobstreet", "glints", "dealls", "kalibrr", "linkedin"]);

export async function POST(request) {
  const uid = await requireUserByRequest(request);
  if (!uid) return json({ error: "autentikasi diperlukan (login atau api_key)" }, 401);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "body harus JSON" }, 400);
  }
  const platform = String(body.platform || "").toLowerCase();
  if (!PLATFORMS.has(platform)) return json({ error: "platform tidak dikenal: " + platform }, 400);
  if (!Array.isArray(body.pages)) return json({ error: "pages harus array halaman sweep" }, 400);
  try {
    const r = await importRawPages(uid, platform, body.pages);
    return json({ ok: true, ...r });
  } catch (e) {
    return json({ error: String(e.message || e) }, 400);
  }
}
