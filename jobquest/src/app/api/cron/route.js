// GET /api/cron — Vercel Cron calls this every 30 minutes (vercel.json).
// Crawls every user whose own interval has elapsed. Each tick does ONE
// platform per user (rotation) under a hard time budget, so a Hobby-tier
// 60-second function never gets killed mid-crawl; all four portals are
// covered within four ticks.

import { bearerOk } from "@/lib/auth.mjs";
import { dueUserIds, runUserCrawl } from "@/lib/store.mjs";
import { json } from "@/lib/http.mjs";

export const runtime = "nodejs";
export const maxDuration = 60;

const BUDGET_MS = 45000;

export async function GET(request) {
  if (!bearerOk(request, "CRON_SECRET")) return json({ error: "unauthorized" }, 401);
  const deadline = Date.now() + BUDGET_MS;
  const due = await dueUserIds();
  const results = [];
  for (const uid of due) {
    if (Date.now() > deadline) { results.push({ user: uid, skipped: "time budget" }); continue; }
    try {
      const r = await runUserCrawl(uid, { stagger: true });
      results.push({ user: uid, added: r.added, total: r.total, errors: r.errors.length });
    } catch (e) {
      results.push({ user: uid, error: String(e.message || e).slice(0, 300) });
    }
  }
  return json({ ok: true, due: due.length, results });
}
