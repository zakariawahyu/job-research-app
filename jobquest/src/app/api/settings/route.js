// POST /api/settings — crawl interval (minutes) for async crawling.

import { requireUser, json } from "@/lib/http.mjs";
import { setCrawlInterval } from "@/lib/store.mjs";

export const runtime = "nodejs";

export async function POST(request) {
  const uid = await requireUser();
  if (!uid) return json({ error: "belum login" }, 401);
  const body = await request.json().catch(() => null);
  if (!body || !body.interval_minutes) return json({ error: "interval_minutes wajib" }, 400);
  const v = await setCrawlInterval(uid, body.interval_minutes);
  return json({ ok: true, interval_minutes: v });
}
