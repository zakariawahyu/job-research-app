import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth.mjs";
import { listListings, statusCounts } from "@/lib/store.mjs";
import ListingRow from "@/components/ListingRow";

export const dynamic = "force-dynamic";

export default async function TrackingPage({ searchParams }) {
  const uid = await currentUserId();
  if (!uid) redirect("/login");
  const sp = await searchParams;
  const status = ["applied", "interview", "offer", "rejected", "shortlist", "dismissed"].includes(sp.status)
    ? sp.status : "";

  const { rows, total } = await listListings(uid, status
    ? { scope: "all", status, limit: 200 }
    : { scope: "tracked", limit: 200 });
  const counts = await statusCounts(uid);

  const stages = [
    ["", "Semua dilacak"],
    ["applied", "Dilamar"], ["interview", "Interview"], ["offer", "Offer"],
    ["rejected", "Ditolak"], ["shortlist", "Shortlist"], ["dismissed", "Lewati"],
  ];

  return (
    <>
      <h1 style={{ marginTop: 22 }}>Tracking lamaran</h1>
      <p className="muted small">
        Setiap loker yang kamu tandai statusnya muncul di sini. Status “otomatis” berarti
        belum kamu sentuh — sistem yang mengisi (to-apply / backlog / excluded).
      </p>
      <div className="toolbar">
        {stages.map(([v, label]) => (
          <a key={v || "all"} className={"btn sm" + (status === v ? " primary" : "")}
             href={"/app/tracking" + (v ? `?status=${v}` : "")}>{label}</a>
        ))}
      </div>
      <div className="grid" style={{ gridTemplateColumns: "1fr" }}>
        {rows.length === 0 && (
          <div className="panel" style={{ textAlign: "center", padding: 40 }}>
            Belum ada yang dilacak. Buka <a href="/app" style={{ color: "var(--accent)" }}>Saran</a>,
            klik portal tujuan, lalu pilih status di dropdown.
          </div>
        )}
        {rows.map((r) => <ListingRow key={r.key} row={r} showRank={false} notes={r.notes || ""} />)}
      </div>
    </>
  );
}
