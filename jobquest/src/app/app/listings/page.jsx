import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth.mjs";
import { listListings } from "@/lib/store.mjs";
import ListingRow from "@/components/ListingRow";

export const dynamic = "force-dynamic";

const SCOPES = [
  ["all", "Semua"],
  ["suggested", "Saran (to-apply)"],
  ["allowlist", "Area prioritas"],
  ["outside", "Jakarta lain / luar DKI"],
  ["backlog", "Backlog"],
  ["excluded", "Tersaring keluar"],
  ["gone", "Hilang (gone)"],
];
const PLATFORMS = ["glints", "dealls", "kalibrr", "linkedin", "jobstreet"];

export default async function ListingsPage({ searchParams }) {
  const uid = await currentUserId();
  if (!uid) redirect("/login");
  const sp = await searchParams;
  const scope = SCOPES.some(([v]) => v === sp.scope) ? sp.scope : "all";
  const platform = PLATFORMS.includes(sp.platform) ? sp.platform : "";
  const search = String(sp.q || "").slice(0, 80);
  const page = Math.max(1, Number(sp.page) || 1);
  const per = 50;

  const { rows, total } = await listListings(uid, { scope, platform, search, limit: per, offset: (page - 1) * per });

  const qs = (over) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({
      scope: over.scope ?? scope, platform: over.platform ?? platform, q: over.search ?? search,
    })) if (v) p.set(k, String(v));
    p.set("page", String(over.page ?? page));
    return "/app/listings?" + p.toString();
  };

  return (
    <>
      <h1 style={{ marginTop: 22 }}>Semua loker <span className="muted small">({total})</span></h1>
      <form method="get" action="/app/listings" className="toolbar">
        <select name="scope" defaultValue={scope}>
          {SCOPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select name="platform" defaultValue={platform}>
          <option value="">semua portal</option>
          {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <input name="q" placeholder="cari judul / perusahaan / lokasi…" defaultValue={search} style={{ flex: 1 }} />
        <button className="btn sm">Filter</button>
      </form>
      <div className="grid" style={{ gridTemplateColumns: "1fr" }}>
        {rows.map((r) => <ListingRow key={r.key} row={r} showRank={false} notes={r.notes || ""} />)}
        {rows.length === 0 && <div className="panel muted" style={{ textAlign: "center", padding: 30 }}>kosong — coba filter lain atau jalankan crawl</div>}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 18, alignItems: "center" }}>
        {page > 1 && <a className="btn sm" href={qs({ page: page - 1 })}>←</a>}
        <span className="muted small">hal {page} / {Math.max(1, Math.ceil(total / per))}</span>
        {page * per < total && <a className="btn sm" href={qs({ page: page + 1 })}>→</a>}
      </div>
    </>
  );
}
