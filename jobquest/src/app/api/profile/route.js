// POST /api/profile — save the (edited/confirmed) profile JSON from the UI.
// On confirm/save the whole listing pool re-scores from stored cards; no crawl.

import { requireUser, json } from "@/lib/http.mjs";
import { saveProfile, rescoreFromStored } from "@/lib/store.mjs";
import { validate } from "@/lib/profile.mjs";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request) {
  const uid = await requireUser();
  if (!uid) return json({ error: "belum login" }, 401);
  let profile;
  try {
    profile = await request.json();
  } catch {
    return json({ error: "body harus JSON profil" }, 400);
  }
  if (!profile || typeof profile !== "object" || profile.version !== 1) {
    return json({ error: "bukan profile.json version 1" }, 400);
  }
  const problems = await saveProfile(uid, profile);
  const rescore = await rescoreFromStored(uid, profile);
  return json({ ok: true, problems, rescored: rescore.rows.length });
}

export async function GET() {
  const uid = await requireUser();
  if (!uid) return json({ error: "belum login" }, 401);
  const { getProfile } = await import("@/lib/store.mjs");
  const profile = await getProfile(uid);
  return json({ profile, problems: profile ? validate(profile) : ["belum ada profil"] });
}
