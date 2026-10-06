import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth.mjs";
import { getProfile, listListings, statusCounts } from "@/lib/store.mjs";
import ListingRow from "@/components/ListingRow";
import CrawlButton from "@/components/CrawlButton";

export const dynamic = "force-dynamic";

export default async function SuggestionsPage({ searchParams }) {
  const uid = await currentUserId();
  if (!uid) redirect("/login");
  const profile = await getProfile(uid);
  if (!profile) redirect("/app/onboarding");
  if (profile.status !== "confirmed") redirect("/app/profile?unconfirmed=1");

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const per = 40;
  const { rows, total } = await listListings(uid, { scope: "suggested", limit: per, offset: (page - 1) * per });
  const counts = await statusCounts(uid);
  const applied = counts.applied || 0;
  const open = (counts["to-apply"] || 0) + (counts.new || 0) + (counts.backlog || 0);

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "22px 0 4px" }}>
        <h1 style={{ margin: 0 }}>Saran untukmu</h1>
        <CrawlButton />
      </div>
      <div className="statline">
        <div className="stat"><b>{total}</b> disarankan (skor ≥ ambang, area allowlist)</div>
        <div className="stat"><b>{applied}</b> sudah dilamar</div>
        <div className="stat"><b>{open}</b> masih terbuka</div>
        <div className="stat"><b>{counts.excluded || 0}</b> tersaring keluar</div>
      </div>
      <p className="muted small" style={{ marginTop: -6 }}>
        Diurutkan berdasarkan skor kecocokan dengan CV-mu (peran EXIM, lokasi, level, gaji, kesegaran).
        Klik <b>Buka portal ↗</b> untuk melamar manual, lalu tandai statusnya di menu dropdown.
      </p>
      {rows.length === 0 && (
        <div className="panel" style={{ textAlign: "center", padding: 40 }}>
          <p>Belum ada saran. Crawl pertama mungkin masih jalan — tekan <b>Crawl sekarang</b> di atas.</p>
        </div>
      )}
      <div className="grid" style={{ gridTemplateColumns: "1fr" }}>
        {rows.map((r) => <ListingRow key={r.key} row={r} notes={r.notes || ""} />)}
      </div>
      <Pager page={page} per={per} total={total} />
    </>
  );
}

function Pager({ page, per, total }) {
  const pages = Math.ceil(total / per);
  if (pages <= 1) return null;
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 18, alignItems: "center" }}>
      {page > 1 && <a className="btn sm" href={`/app?page=${page - 1}`}>← Sebelumnya</a>}
      <span className="muted small">hal {page} / {pages}</span>
      {page < pages && <a className="btn sm" href={`/app?page=${page + 1}`}>Berikutnya →</a>}
    </div>
  );
}
