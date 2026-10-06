# JobQuest — pelacak loker dengan saran berbasis CV

Web app (Next.js 15, deploy gratis di Vercel) yang menggantikan `listings.csv`
manual: daftar **per user**, **crawl asinkron berkala** dari 4 job portal dari
server, **skor relevansi sesuai CV** (port 1:1 pipeline `job-apply/`), tombol
langsung ke portal untuk melamar manual, lalu **tracking status** per loker
(dilamar / interview / offer / ditolak / …).

## Requirement → implementasi

| # | Requirement | Di mana |
|---|---|---|
| 1 | Deploy gratis + simpan data per user | Vercel (free) + Postgres Neon/Supabase free (`DATABASE_URL`); tanpa itu jalan di SQLite lokal. Semua tabel dikunci `user_id`. |
| 2 | Framework bebas asal ada tempat deploy gratis | Next.js App Router; `vercel.json` sudah ada. |
| 3 | Crawl asinkron per rentang waktu | Vercel Cron (`*/30 * * * *` → `GET /api/cron`) + interval per-user sendiri (6 jam…1 minggu) di Pengaturan. Tiap tick crawl **satu portal** (rotasi) agar aman di bawah limit 60s Hobby; 4 tick = semua portal. Tombol manual juga stagger (klik berulang = portal berikutnya). |
| 4 | Tiap user crawl datanya sendiri | `runUserCrawl(userId)`; rotasi query per user; cron melewatkan user yang belum jatuh tempo. |
| 5 | Saran sesuai CV | Unggah CV (PDF/DOCX/TXT) → `profile.json` diturunkan otomatis (port `profile_from_cv.py`); seluruh mesin skor `build_listings.py` dipindah ke `src/lib/core.mjs`. |
| 6 | Banyak portal + tracking | Glints, Dealls, Kalibrr, LinkedIn (hosted) + JobStreet (impor lokal). Halaman Tracking = semua loker yang diberi status. |
| 7 | Klik → ke job portal | Tombol “Buka portal ↗” (target=_blank) di tiap kartu. |
| 8 | Tandai sudah dilamar | Dropdown status per kartu; status user **menang atas** status otomatis, dan tetap bertahan setelah crawl ulang; listing yang hilang jadi `gone`, tidak pernah terhapus. |

## Menjalankan lokal

```bash
npm install
npm run dev            # http://localhost:3000 — DB: .data/jobquest.db (node:sqlite, nol setup)
```

Auth: daftar → unggah CV → **Konfirmasi profil** → **Crawl sekarang**.

## Deploy ke Vercel (gratis)

1. `vercel` import repo ini (root = folder `jobquest/`).
2. Env vars (Project Settings → Environment Variables):
   - `AUTH_SECRET` — string acak panjang.
   - `DATABASE_URL` — Postgres free tier, mis. Neon: `postgresql://…?sslmode=require`.
     (Tanpa ini deploy gagal? Tidak — tapi tanpa Postgres tiap deploy = DB kosong;
     Neon/Supabase wajib agar data user bertahan.)
   - `CRON_SECRET` — isi dengan “Vercel Cron Secret” bawaan platform agar
     `/api/cron` terkunci.
3. `vercel.json` sudah mendeklarasikan cron `*/30 * * * *`; aktif otomatis
   setelah deploy (butuh plan apa pun termasuk Hobby).

## Jembatan pipeline lokal (JobStreet)

JobStreet memblokir fetch dari server (401/403) — portal ini tetap dilayani
pipeline browser lokal:

```bash
# sweep seperti biasa: chrome.sh + adapters/jobstreet.js + sweep.js -> raw/jobstreet.json
python3 ../job-apply/scripts/push_to_app.py --base http://localhost:3000 --key <API_KEY>
```

`API_KEY` ada di halaman Pengaturan tiap user; `POST /api/import` menerima
format `raw/<platform>.json` apa adanya (bisa juga untuk portal lain agar
memakai login Chrome user sendiri).

## Rapi tapi jujur

- Skor/dedupe/tracker identik dengan `job-apply/scripts/build_listings.py` —
  terbukti: replay `raw/*.json` tanggal 14 Sep mereproduksi top-40
  `listings.csv` referensi (rank & skor, 0 selisih). Regresinya ikut dipindah
  ke `src/lib/core.test.mjs` (`npm test`).
- Portal hosted kena rate-limit WAF bila di-spam (Glints pernah 403 saat
  development); crawler punya break-after-3-blocks + rotasi, jadi crawl tetap
  selesai untuk portal lainnya.
- Cron Vercel = interval minimum 30 menit di free tier; crawl pertama tiap user
  otomatis dimulai oleh cron tick berikutnya (`next_crawl_at` kosong = due).

## Struktur

```
src/lib/      core.mjs (skor/dedupe/tracker) · crawl.mjs (fetcher per portal) ·
              store.mjs (DB) · db.mjs (sqlite|pg) · auth.mjs · profile.mjs ·
              cvparse.mjs · lexicon.mjs · http.mjs
src/app/      /login /signup /app/{onboarding,app,listings,tracking,profile,settings}
              /api/{signup,login,logout,cv,profile,import,crawl,cron,listing,settings}
src/components ListingRow · ProfileEditor · SettingsForm · Onboarding · AuthForm · Nav
vercel.json   cron */30
```
