// POST /api/crawl — manual "Crawl sekarang". Crawls ONE portal per click
// (rotating), mirroring the cron's stagger so the request stays inside the
// free-tier function timeout. Repeated clicks (or waiting for cron) cover
// every portal; the first-ever crawl seeds from query 0.

import { requireUser, json } from "@/lib/http.mjs";
import { runUserCrawl } from "@/lib/store.mjs";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST() {
  const uid = await requireUser();
  if (!uid) return json({ error: "belum login" }, 401);
  try {
    const r = await runUserCrawl(uid, { stagger: true });
    return json({ ok: true, platform: r.platform, added: r.added, total: r.total, seen: r.seen, errors: r.errors });
  } catch (e) {
    return json({ error: String(e.message || e) }, 400);
  }
}
