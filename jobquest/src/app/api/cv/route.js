// POST /api/cv — multipart CV upload (pdf/docx/txt/md) -> derived draft profile.
// GET  /api/cv — download the current profile.json (pipeline contract compatible).

import { requireUser, json } from "@/lib/http.mjs";
import { buildProfileFromCv } from "@/lib/cvparse.mjs";
import { getProfile, saveProfile, rescoreFromStored } from "@/lib/store.mjs";
import { createHash } from "node:crypto";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request) {
  const uid = await requireUser();
  if (!uid) return json({ error: "belum login" }, 401);
  const form = await request.formData().catch(() => null);
  const file = form && form.get("cv");
  if (!file || typeof file.arrayBuffer !== "function") return json({ error: "lampirkan file CV (field 'cv')" }, 400);
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length > 5_000_000) return json({ error: "CV terlalu besar (maks 5 MB)" }, 400);
  try {
    const sha = createHash("sha256").update(buf).digest("hex");
    const profile = await buildProfileFromCv(buf, file.name || "cv.txt", sha);
    delete profile._cv_text;
    const problems = await saveProfile(uid, profile);
    // existing stored listings get re-scored against the new lexicon (no network)
    const rescore = await rescoreFromStored(uid, profile);
    return json({ ok: true, problems: problems.length, rescored: rescore.rows.length });
  } catch (e) {
    return json({ error: String(e.message || e) }, 400);
  }
}

export async function GET() {
  const uid = await requireUser();
  if (!uid) return json({ error: "belum login" }, 401);
  const profile = await getProfile(uid);
  if (!profile) return json({ error: "belum ada profil" }, 404);
  return new Response(JSON.stringify(profile, null, 2), {
    headers: { "content-type": "application/json", "content-disposition": 'attachment; filename="profile.json"' },
  });
}
