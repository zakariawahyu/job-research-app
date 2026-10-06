"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const INTERVALS = [
  [180, "3 jam"], [360, "6 jam"], [720, "12 jam"], [1440, "harian"], [4320, "3 harian"], [10080, "mingguan"],
];

export default function SettingsForm({ interval, apiKey, lastCrawl, nextCrawl, lastError, runs }) {
  const router = useRouter();
  const [sel, setSel] = useState(interval);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function save() {
    setBusy(true);
    await fetch("/api/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ interval_minutes: sel }),
    });
    setBusy(false);
    router.refresh();
  }

  return (
    <>
      <div className="panel" style={{ maxWidth: 620 }}>
        <h3 style={{ marginTop: 0 }}>Crawl berkala (asinkron)</h3>
        <p className="muted small">
          Aplikasi di-host dengan cron tiap 30 menit; setiap user di-crawl ulang hanya bila
          interval miliknya sendiri sudah lewat. Setiap crawl mengambil rotasi slice keyword
          berikutnya, sehingga seluruh set keyword tercakup dalam beberapa hari.
        </p>
        <label>Interval crawl-mu</label>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select value={sel} onChange={(e) => setSel(Number(e.target.value))} style={{ width: 220 }}>
            {INTERVALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="btn primary" onClick={save} disabled={busy}>{busy ? "…" : "Simpan"}</button>
        </div>
        <dl className="kv" style={{ marginTop: 14 }}>
          <dt>Crawl terakhir</dt><dd>{lastCrawl || "(belum pernah)"}</dd>
          <dt>Jadwal berikutnya</dt><dd>{nextCrawl || "(cron akan segera mengambil)"}</dd>
          <dt>Error terakhir</dt><dd className={lastError ? "st-rejected" : ""}>{lastError || "—"}</dd>
        </dl>
      </div>

      <div className="panel" style={{ maxWidth: 620, marginTop: 14 }}>
        <h3 style={{ marginTop: 0 }}>API key (impor JobStreet dari pipeline lokal)</h3>
        <p className="muted small">
          JobStreet memblokir fetch dari server (401/403). Jalankan sweep lokal seperti biasa,
          lalu dorong hasilnya: <code>python3 job-apply/scripts/push_to_app.py --base https://appmu.vercel.app --key &lt;key&gt;</code>
        </p>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input readOnly value={apiKey} style={{ fontFamily: "ui-monospace, monospace", fontSize: 13 }} onFocus={(e) => e.target.select()} />
          <button className="btn sm" onClick={() => { navigator.clipboard.writeText(apiKey); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
            {copied ? "✓" : "salin"}
          </button>
        </div>
      </div>

      <div className="panel" style={{ maxWidth: 920, marginTop: 14 }}>
        <h3 style={{ marginTop: 0 }}>Riwayat crawl</h3>
        <table className="log">
          <thead>
            <tr><th>mulai</th><th>status</th><th>portal</th><th>card dilihat</th><th>baris baru</th><th>error</th></tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <td className="mono">{r.started_at.slice(0, 16).replace("T", " ")}</td>
                <td>{r.status}</td>
                <td>{r.platforms}</td>
                <td className="mono">{r.cards_seen}</td>
                <td className="mono">{r.cards_added}</td>
                <td className="muted small">{r.error || ""}</td>
              </tr>
            ))}
            {runs.length === 0 && <tr><td colSpan={6} className="muted">belum ada crawl</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
