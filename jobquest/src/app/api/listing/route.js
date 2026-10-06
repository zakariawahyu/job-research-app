// POST /api/listing — tracking actions from the UI:
//   { key, status, notes? }  status: "" (auto) | applied | interview | offer |
//                            rejected | dismissed | shortlist | to-apply | backlog
//   { key, delete: true }    remove a row entirely

import { requireUser, json } from "@/lib/http.mjs";
import { setListingStatus, deleteListing } from "@/lib/store.mjs";

export const runtime = "nodejs";

export async function POST(request) {
  const uid = await requireUser();
  if (!uid) return json({ error: "belum login" }, 401);
  const body = await request.json().catch(() => null);
  if (!body || !body.key) return json({ error: "key wajib ada" }, 400);
  const key = String(body.key);
  if (body.delete) {
    await deleteListing(uid, key);
    return json({ ok: true });
  }
  const status = String(body.status || "");
  try {
    await setListingStatus(uid, key, status, body.notes);
    return json({ ok: true });
  } catch (e) {
    return json({ error: String(e.message || e) }, 400);
  }
}
