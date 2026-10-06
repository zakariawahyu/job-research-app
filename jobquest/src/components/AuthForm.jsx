"use client";

import { useState } from "react";

export default function AuthForm({ mode }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const signup = mode === "signup";

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const fd = new FormData(e.currentTarget);
    const body = Object.fromEntries(fd.entries());
    const res = await fetch(signup ? "/api/signup" : "/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      location.href = signup ? "/app/onboarding" : "/app";
      return;
    }
    setErr(data.error || "gagal");
  }

  return (
    <div className="auth-card panel">
      <h1>{signup ? "Buat akun" : "JobQuest"}</h1>
      <p className="muted small">
        Loker dari Glints, Dealls, Kalibrr, LinkedIn + JobStreet (via impor lokal) —
        dinilai otomatis sesuai CV-mu.
      </p>
      <form onSubmit={onSubmit}>
        {signup && (
          <>
            <label>Nama</label>
            <input name="name" placeholder="Nama kamu" />
          </>
        )}
        <label>Email</label>
        <input name="email" type="email" required autoFocus placeholder="kamu@email.com" />
        <label>Password {signup && "(min. 8 karakter)"}</label>
        <input name="password" type="password" required minLength={signup ? 8 : undefined} />
        <div style={{ marginTop: 16 }}>
          <button className="btn primary" disabled={busy} style={{ width: "100%", justifyContent: "center" }}>
            {busy ? "Menunggu…" : signup ? "Daftar" : "Masuk"}
          </button>
        </div>
        {err && <div className="notice bad">{err}</div>}
      </form>
      <p className="small muted" style={{ marginTop: 16 }}>
        {signup ? (
          <>Sudah punya akun? <a href="/login" style={{ color: "var(--accent)" }}>Masuk</a></>
        ) : (
          <>Belum punya akun? <a href="/signup" style={{ color: "var(--accent)" }}>Daftar gratis</a></>
        )}
      </p>
    </div>
  );
}
