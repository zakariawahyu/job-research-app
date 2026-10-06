"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Onboarding({ hasProfile }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(hasProfile);

  async function upload(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const fd = new FormData();
    const file = e.currentTarget.cv.files[0];
    if (!file) { setBusy(false); setErr("Pilih file CV dulu (.pdf/.docx/.txt)"); return; }
    fd.append("cv", file);
    const res = await fetch("/api/cv", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(data.error || "gagal unggah"); return; }
    setDone(true);
    router.refresh();
  }

  return (
    <div style={{ maxWidth: 640, margin: "5vh auto" }}>
      <h1>Mulai di sini</h1>
      <p className="muted">
        1) unggah CV → profilmu diturunkan otomatis (keyword EXIM, lokasi, pengalaman).
        2) lengkapi gaji target & area di halaman Profil CV, lalu <b>Konfirmasi</b>.
        3) crawl jalan otomatis berkala — loker tersaring &amp; terskor untukmu.
      </p>
      <div className="panel">
        {done ? (<>
            <div className="notice ok">CV sudah terbaca. Lengkapi &amp; konfirmasi profil untuk mulai.</div>
            <a className="btn primary" href="/app/profile">Lanjut ke Profil CV →</a>
          </>
        ) : (
          <form onSubmit={upload}>
            <label>CV (PDF / DOCX / TXT — maks 5 MB)</label>
            <input name="cv" type="file" accept=".pdf,.docx,.txt,.md" required />
            <div style={{ marginTop: 14 }}>
              <button className="btn primary" disabled={busy}>{busy ? "Membaca CV…" : "Unggah & analisis CV"}</button>
            </div>
            {err && <div className="notice bad">{err}</div>}
          </form>
        )}
      </div>
      {hasProfile && (
        <p className="small muted">
          CV lama? Profil tersimpan bisa langsung diedit di <a href="/app/profile" style={{ color: "var(--accent)" }}>Profil CV</a>.
        </p>
      )}
    </div>
  );
}
