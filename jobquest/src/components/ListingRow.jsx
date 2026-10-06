"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const PLATFORM_LABEL = {
  glints: "Glints", dealls: "Dealls", kalibrr: "Kalibrr", linkedin: "LinkedIn", jobstreet: "JobStreet",
};

export const STATUS_CHOICES = [
  ["", "— (otomatis)"],
  ["applied", "Dilamar"],
  ["interview", "Interview"],
  ["offer", "Offer"],
  ["rejected", "Ditolak"],
  ["shortlist", "Shortlist"],
  ["dismissed", "Lewati"],
];

const STATUS_LABEL = Object.fromEntries(STATUS_CHOICES);

export function StatusBadge({ status }) {
  const cls = status ? `st-${status}` : "st-backlog";
  return <span className={`status-pill ${cls}`}>{STATUS_LABEL[status] || status}</span>;
}

function scoreClass(s) {
  return s >= 80 ? "s-high" : s >= 60 ? "s-mid" : "s-low";
}

function fmtSalary(min, max, text) {
  if (min && max && min !== max) return `Rp ${(min / 1e6).toFixed(1)}–${(max / 1e6).toFixed(1)}jt`;
  if (min || max) return `Rp ${((max || min) / 1e6).toFixed(1)}jt`;
  return text || "gaji tidak ditulis";
}

export default function ListingRow({ row, showRank = true, notes: initialNotes = "" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState(initialNotes);
  const [pending, start] = useTransition();

  function setStatus(status) {
    start(async () => {
      await fetch("/api/listing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: row.key, status }),
      });
      router.refresh();
    });
  }

  function saveNotes() {
    start(async () => {
      await fetch("/api/listing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: row.key, status: row.user_status || row.status, notes }),
      });
      router.refresh();
    });
  }

  return (
    <div className="row-card" style={{ opacity: pending ? 0.6 : 1 }}>
      {showRank && row.rank > 0 && <div className="score mono" title="Peringkat saran"># {row.rank}</div>}
      <div className={"score mono " + scoreClass(row.score)} title="Skor relevansi (0–100)">{row.score}</div>
      <div className="grow">
        <h3>{row.title}</h3>
        <div className="meta">
          {row.company} · {row.location || "lokasi?"} · {fmtSalary(row.salary_min, row.salary_max, row.salary_text)}
          {row.posted_age_days != null && ` · ${row.posted_age_days} hari lalu`}
        </div>
        <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span className={"chip plat-" + row.platform}>{PLATFORM_LABEL[row.platform] || row.platform}</span>
          <span className={"chip scope " + row.scope}>{row.scope}</span>
          {row.seniority && <span className="chip">{row.seniority}</span>}
          {row.also_on && <span className="chip" title="Juga tayang di portal lain">juga: {row.also_on}</span>}
          <StatusBadge status={row.user_status || row.status} />
          <button className="btn sm" style={{ marginLeft: "auto" }} onClick={() => setOpen(!open)}>
            {open ? "sembunyian skor" : "kenapa skor ini?"}
          </button>
        </div>
        {open && (
          <div className="small muted" style={{ marginTop: 8, whiteSpace: "pre-wrap" }}>
            {row.score_reasons}{row.auto_reason ? `\n[${row.auto_reason}]` : ""}
          </div>
        )}
        {open && (
          <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
            <input placeholder="catatan (tanggal lamar, kontak…)" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button className="btn sm" onClick={saveNotes}>Simpan</button>
          </div>
        )}
      </div>
      <div className="actions">
        <a
          className="btn primary sm"
          href={row.apply_url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          style={{ justifyContent: "center" }}
        >
          Buka {PLATFORM_LABEL[row.platform] || row.platform} ↗
        </a>
        <select
          value={row.user_status || ""}
          onChange={(e) => setStatus(e.target.value)}
          style={{ fontSize: 12.5 }}
        >
          {STATUS_CHOICES.map(([v, l]) => <option key={v} value={v}>{v === "" ? l : "✓ " + l}</option>)}
        </select>
      </div>
    </div>
  );
}
