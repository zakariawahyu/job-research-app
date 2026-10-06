"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function ListField({ label, hint, value, onChange }) {
  return (
    <div>
      <label>{label}</label>
      {hint && <div className="muted small" style={{ marginTop: -2 }}>{hint}</div>}
      <textarea
        rows={Math.min(6, Math.max(2, (value || []).length))}
        defaultValue={(value || []).join(", ")}
        onBlur={(e) => onChange(e.target.value.split(",").map((s) => s.trim()).filter(Boolean))}
        style={{ fontFamily: "inherit" }}
      />
    </div>
  );
}

export default function ProfileEditor({ profile: initial, problems, checklist }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [jsonMode, setJsonMode] = useState(false);
  const [jsonText, setJsonText] = useState(JSON.stringify(initial, null, 1));
  const confirmed = p.status === "confirmed";

  const set = (patch) => setP((old) => ({ ...old, ...patch }));
  const setIn = (path, value) =>
    setP((old) => {
      const next = structuredClone(old);
      let node = next;
      const keys = path.split(".");
      for (const k of keys.slice(0, -1)) node = node[k];
      node[keys[keys.length - 1]] = value;
      return next;
    });
  const leafVal = (path) => path.split(".").reduce((o, k) => (o == null ? null : o[k]), p)?.value ?? "";
  const setLeaf = (path, value) => setIn(path, { value, source: "user", evidence: null });

  async function save({ confirm = false } = {}) {
    setBusy(true);
    setMsg(null);
    let body = p;
    if (jsonMode) {
      try {
        body = JSON.parse(jsonText);
      } catch {
        setBusy(false);
        setMsg({ bad: "JSON tidak valid — periksa dulu." });
        return;
      }
    }
    body = { ...body, status: confirm ? "confirmed" : "draft" };
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg({ bad: data.error || "gagal simpan" }); return; }
    if (confirm && data.problems?.length) {
      setMsg({ bad: `Belum bisa konfirmasi — ${data.problems.length} field wajib masih kosong.`, problems: data.problems });
    } else {
      setP(body);
      setMsg({ ok: confirm ? "Profil dikonfirmasi — daftar loker dinilai ulang." : "Tersimpan sebagai draft." });
    }
    router.refresh();
  }

  return (
    <>
      {msg?.bad && <div className="notice bad">{msg.bad}{msg.problems && <div className="small" style={{ marginTop: 6 }}>{msg.problems.map((x) => <div key={x}>• {x}</div>)}</div>}</div>}
      {msg?.ok && <div className="notice ok">{msg.ok}</div>}

      <div style={{ display: "flex", gap: 8, margin: "14px 0" }}>
        <button className={"btn sm" + (!confirmed ? " primary" : "")} onClick={() => save({ confirm: false })} disabled={busy}>
          {busy ? "Menyimpan…" : "Simpan draf"}
        </button>
        <button className={"btn sm" + (confirmed ? " primary" : " ok")} onClick={() => save({ confirm: true })} disabled={busy}>
          ✓ Konfirmasi profil{confirmed ? " (tersimpan)" : ""}
        </button>
        <button className="btn sm" onClick={() => { setJsonMode(!jsonMode); setJsonText(JSON.stringify(p, null, 1)); }}>
          {jsonMode ? "mode formulir" : "mode JSON"}
        </button>
        <a className="btn sm" href="/api/cv" style={{ marginLeft: "auto" }}>↓ unduh profile.json</a>
      </div>

      {!confirmed && problems.length > 0 && (
        <div className="notice">
          <b>{problems.length} hal masih menghalangi konfirmasi:</b>
          <div className="small" style={{ marginTop: 4, maxHeight: 120, overflow: "auto" }}>
            {problems.slice(0, 20).map((x) => <div key={x}>• {x}</div>)}
          </div>
        </div>
      )}

      {jsonMode ? (
        <textarea rows={24} value={jsonText} onChange={(e) => setJsonText(e.target.value)} style={{ fontFamily: "ui-monospace, monospace", fontSize: 12.5 }} />
      ) : (
        <div className="grid cols-2">
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Identitas</h3>
            <label>Nama</label><input value={leafVal("candidate.name")} onChange={(e) => setLeaf("candidate.name", e.target.value)} />
            <label>Email</label><input value={leafVal("candidate.email")} onChange={(e) => setLeaf("candidate.email", e.target.value)} />
            <label>Telepon</label><input value={leafVal("candidate.phone")} onChange={(e) => setLeaf("candidate.phone", e.target.value)} />
            <label>LinkedIn</label><input value={leafVal("candidate.linkedin")} onChange={(e) => setLeaf("candidate.linkedin", e.target.value)} />
          </div>

          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Gaji target (IDR)</h3>
            <label>Minimal</label>
            <input type="number" value={p.salary.min ?? ""} onChange={(e) => setIn("salary", { ...p.salary, min: Number(e.target.value) || null })} />
            <label>Maksimal</label>
            <input type="number" value={p.salary.max ?? ""} onChange={(e) => setIn("salary", { ...p.salary, max: Number(e.target.value) || null })} />
            <label>Masih wajar sampai</label>
            <input type="number" value={p.salary.max_reasonable ?? ""} onChange={(e) => setIn("salary", { ...p.salary, max_reasonable: Number(e.target.value) || null })} />
            <p className="muted small" style={{ marginBottom: 0 }}>
              Contoh: 7.000.000 / 9.000.000 / 12.000.000. Skor gaji penuh bila range lowongan overlap dengan window ini.
            </p>
          </div>

          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Lokasi</h3>
            <ListField label="Kota yang diterima" hint="normal; mis. jakarta selatan, jakarta timur"
              value={p.geo.cities} onChange={(v) => setIn("geo", { ...p.geo, cities: v })} />
            <ListField label="Kecamatan prioritas (skor penuh)" value={p.geo.suburbs}
              onChange={(v) => setIn("geo", { ...p.geo, suburbs: v })} />
            <ListField label="Kota DKI lain (skor sebagian)" value={p.geo.other_cities}
              onChange={(v) => setIn("geo", { ...p.geo, other_cities: v })} />
            <ListField label="Pola lokasi yang dikecualikan" value={p.geo.exclude_patterns}
              onChange={(v) => setIn("geo", { ...p.geo, exclude_patterns: v })} />
          </div>

          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Kata kunci peran</h3>
            <ListField label="Strong (EXIM/shipping)" hint="kecocokan di judul = skor peran maksimal"
              value={p.role.strong_keywords} onChange={(v) => setIn("role", { ...p.role, strong_keywords: v })} />
            <ListField label="Weak (logistik/admin pendukung)" value={p.role.weak_keywords}
              onChange={(v) => setIn("role", { ...p.role, weak_keywords: v })} />
            <details style={{ marginTop: 8 }}>
              <summary className="muted small">Checklist field milikmu ({checklist.length})</summary>
              <table className="log">
                <tbody>
                  {checklist.map((c) => (
                    <tr key={c.path}>
                      <td className={c.empty ? "" : "muted"}>{c.empty ? "☐" : "☑"} {c.path}</td>
                      <td className="mono">{c.shown}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </div>
        </div>
      )}
    </>
  );
}
