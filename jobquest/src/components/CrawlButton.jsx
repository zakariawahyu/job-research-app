"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CrawlButton() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const router = useRouter();

  async function crawl() {
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/crawl", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg(data.error || "gagal crawl"); return; }
    setMsg(`${data.platform}: +${data.added} baru dari ${data.seen} card`);

  }

  return (
    <span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}>
      <button className="btn" onClick={crawl} disabled={busy}>
        {busy ? "Meng-crawl…" : "⟳ Crawl sekarang"}
      </button>
      {msg && <span className="muted small">{msg}</span>}
    </span>
  );
}
