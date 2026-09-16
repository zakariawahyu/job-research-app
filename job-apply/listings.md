# Daftar Lokasi Kerja — listing matang + URL lamaran

Digenerate: 2026-09-16 · sumber: jobstreet, glints, dealls, kalibrr, linkedin (headless, publik).
Total unik setelah dedupe: **2057** · siap dilamar: **40** · backlog relevan: **477** · dikecualikan: **501**.

## Cara pakai

- **Deliverable ada di `listings.csv`.** Kolom `apply_url` adalah portal lamaran; sisanya data listing matang. Tidak ada proses apply di sistem ini — Anda yang melamar manual.
- File ini laporan urutan skor. Untuk bekerja, pakai CSV-nya.
- Kolom `status`, `notes`, `first_seen`, `last_seen` adalah tracker hidup Anda. Script hanya mengelola `to-apply` / `backlog` / `excluded` / `gone`; status lain (mis. `applied`, `interview`) milik Anda dan **dipertahankan** saat script dijalankan ulang.
- `auto_reason` diisi ulang script setiap kali dijalankan (alasan pengecualian atau alasan backlog). `notes` tidak pernah disentuh script — itu milik Anda.
- Baris yang sudah Anda tandai tapi tidak muncul lagi di crawl terakhir tetap disimpan: status dipertahankan, `rank` dikosongkan, dan `auto_reason` menjelaskan alasannya. Riwayat lamaran tidak hilang.
- `also_on` menandai lowongan yang sama tampil juga di portal lain — dedupe sudah memilih jalur apply terpendek. `dupe_cards` adalah diagnostik: satu lowongan bisa muncul di beberapa query keyword, jadi angka besar berarti tumpang tindih query, bukan beberapa iklan berbeda.

## Pipeline

Semua skrip stdlib-only. Prasyarat dicek oleh `bash scripts/env_check.sh` (python3 >= 3.10, google-chrome, node, pdftotext).

1. **Profil** — taruh CV di `inbox/`, lalu turunkan profil:
   `python3 scripts/profile_from_cv.py inbox/<cv>.pdf`
   Skrip mencetak checklist field yang tidak bisa datang dari CV (gaji, area, exclusion). Isi di `profile.json`, lalu konfirmasi: `python3 scripts/profile_from_cv.py inbox/<cv>.pdf --confirm`.
   Lihat query yang akan dijalankan: `python3 scripts/profile_from_cv.py --print-queries glints`.
   Opsional — CV versi ATS: `bash scripts/build_cv.sh` merender `cv/CV_Yunanda_Lesta_S_2026.pdf` dari master HTML (2 halaman, keyword ATS lengkap, satu entri `Present`). Pakai CV itu sebagai argumen `profile_from_cv.py` bila ingin istilah yang tidak ada di CV asli ikut masuk profil. Aturan ATS dan temuannya ada di `cv-analysis.md`.
2. **Sweep** — tiap portal ke `raw/<platform>.json`, lewat driver bersama + adapter per portal. Adapter yang tersedia: jobstreet, glints, dealls, kalibrr, linkedin.
   ```js
   const q = JSON.parse(read("/tmp/q.json"));   // dari profile_lib.queries_for(profile, 'glints')
   const driver  = read("job-apply/scripts/sweep.js");
   const adapter = read("job-apply/scripts/adapters/glints.js");
   await tab.run(adapter + "\n" + driver + "\nreturn await sweep(" +
     JSON.stringify({platform: "glints", queries: q, outpath: "job-apply/raw/glints.json"}) + ");",
     {timeout: 900});
   ```
   Ekspor query profil ke `/tmp/q.json`:
   `python3 -c "import sys,json; sys.path.insert(0,'scripts'); import profile_lib as pl; json.dump(pl.queries_for(pl.load('profile.json'),'glints'), open('/tmp/q.json','w'))"`
   Tambahkan `dryRun: true` untuk hanya mencetak URL tanpa crawl. `retries`/`readyMs`/`delayMs` bisa di-override di objek config.
3. **Listing matang** — `python3 scripts/build_listings.py` (opsi `--profile`, `--raw`, `--out`, `--today`). Menulis `listings.csv` (deliverable + tracker hidup) dan `listings.md` (laporan urutan skor).
4. **Lamaran dilakukan manual oleh Anda** lewat kolom `apply_url`. Sistem tidak mengisi form, tidak mengirim apa pun, dan tidak membuat surat lamaran.

Sesi login platform (bila portal memintanya): `bash scripts/chrome.sh <platform> <port> [url]` menyimpan user-data-dir di `profile/<platform>/`, lalu di-attach lewat CDP.

Uji regresi pipeline (8 kasus, stdlib, tanpa jaringan): `python3 scripts/test_pipeline.py`. Tiap kasus memaku satu bug yang pernah terjadi — term tak-termatchable, requirement non-ASCII, `PART_TIME`, token pendek di tengah kata, dedupe posting tanpa nama perusahaan, jalur apply terpendek, dan kontrak tracker (status/notes bertahan, baris hilang tidak dibuang).

## Definisi cakupan lokasi

- **allowlist**: cawang, kramat jati, tebet, pancoran, kalibata, setiabudi, kuningan, mampang, pasar minggu, kebayoran, jatinegara, matraman, rawamangun, pasar rebo, ciracas, pesanggrahan, cilandak, gatot subroto, casablanca, duren tiga, menteng dalam, pela muda, karet, sudirman, tb simatupang, simprug, cililitan, cawang baru, kramatjati — plus kota jakarta selatan, jakarta timur, south jakarta, east jakarta.
- Portal yang hanya mengekspos kota (bukan kecamatan) dinilai di level kota; kecamatan dipakai bila tersedia.

## Skor tertinggi (40 siap dilamar, urut turun)

| # | Skor | Platform | Perusahaan | Posisi | Lokasi | Gaji | Umur | URL |
|---|---|---|---|---|---|---|---|---|
| 1 | 100 | jobstreet | (tidak dicantumkan) | Export & Import Specialist | Jakarta Selatan, Jakarta Raya | Rp 10.000.000 – Rp 14.000.000 per month | 2 hari | https://id.jobstreet.com/id/job/94578074 |
| 2 | 100 | jobstreet | PT Mangga Dua | Staff export import | Jakarta Timur, Jakarta Raya | - | 2 hari | https://id.jobstreet.com/id/job/94583841 |
| 3 | 100 | jobstreet | PT Prime Freight Indonesia | CUSTOMER SERVICE OCEAN IMPORT STAFF | Jakarta Selatan, Jakarta Raya | - | 10 hari | https://id.jobstreet.com/id/job/94399256 |
| 4 | 100 | jobstreet | PT Prime Freight Indonesia | CUSTOMER SERVICE OCEAN EXPORT STAFF | Jakarta Selatan, Jakarta Raya | - | 10 hari | https://id.jobstreet.com/id/job/94395609 |
| 5 | 100 | jobstreet | PT SITC Indonesia | Commercial Staff (Shipping Line) | Jakarta Selatan, Jakarta Raya | - | 10 hari | https://id.jobstreet.com/id/job/94394728 |
| 6 | 100 | glints | PT. Riya Pasifik Nabati | LOGISTICS STAFF EXPORT IMPORT | Jakarta Selatan, DKI Jakarta | Rp 10.000.000 – Rp 12.000.000 | 3 hari | https://glints.com/id/opportunities/jobs/logistics-staff-export-import/10be0c38-cf92-4748-b7b8-76119a821262 |
| 7 | 100 | glints | PT.ANUGERAH LOGISTIC AND TRADING | Staff Import | Jakarta Selatan, DKI Jakarta | Gaji Tidak Ditampilkan | 12 hari | https://glints.com/id/opportunities/jobs/staff-import/07147ba5-9798-4c3b-896d-97ac8e358f43 |
| 8 | 100 | glints | Rumah Peran | Personal Assistant (Agribusiness & Export-Import Specialist) | Jakarta Selatan, DKI Jakarta | Rp 5.500.000 – Rp 7.500.000 | 3 hari | https://glints.com/id/opportunities/jobs/personal-assistant-agribusiness-and-export-import-specialist/095fd836-c667-40ac-bb40-f519bd0aeb23 |
| 9 | 96 | glints | PT Bangun Mitra Jaya | Staff Purchasing ( EXIM) | Jakarta Timur, DKI Jakarta | Gaji Tidak Ditampilkan | 25 hari | https://glints.com/id/opportunities/jobs/staff-purchasing-exim/3bab64ac-f2d7-4ac8-bf93-4645d86f413b |
| 10 | 96 | glints | PT Fidelitas Alfa Omega | Logistic, Import & Transportation Officer | Jakarta Selatan, DKI Jakarta | Rp 6.500.000 – Rp 8.500.000 | 21 hari | https://glints.com/id/opportunities/jobs/logistic-import-and-transportation-officer/1aa20e27-8bca-495f-abbc-bdf5b940ea86 |
| 11 | 96 | jobstreet | PT GLORY OCEAN LOGISTICS | Export Import Staff | Jakarta Selatan, Jakarta Raya | Rp 8.000.000 – Rp 12.000.000 per month | 19 hari | https://id.jobstreet.com/id/job/94205734 |
| 12 | 96 | jobstreet | PT Seiwa Logistics Indonesia | IMPORT - SENIOR STAFF | Jakarta Timur, Jakarta Raya | Rp 6.500.000 – Rp 8.500.000 per month | 18 hari | https://id.jobstreet.com/id/job/94211055 |
| 13 | 95 | jobstreet | PT AWOT GLOBAL LOGISTICS INDONESIA | Export Import Air Freight | Jakarta Selatan, Jakarta Raya | - | 14 hari | https://id.jobstreet.com/id/job/94300449 |
| 14 | 95 | glints | PT MULTIMODA GUNA MANDIRI | PIB Drafter | Jakarta Timur, DKI Jakarta | Rp 7.000.000 – Rp 7.500.000 | 6 hari | https://glints.com/id/opportunities/jobs/pib-drafter/fa03693d-c9a9-4834-ba28-48dfd5197912 |
| 15 | 95 | glints | PT Mega Kharisma Makmur | Purchasing Supervisor (Import & Procurement) | Jakarta Selatan, DKI Jakarta | Gaji Tidak Ditampilkan | 10 hari | https://glints.com/id/opportunities/jobs/purchasing-supervisor-import-and-procurement/352a0de0-1aa2-4be3-8f70-4970c5d748fd |
| 16 | 95 | glints | PT Merdis International | import supervisor | Jakarta Timur, DKI Jakarta | Rp 7.000.000 – Rp 9.000.000 | 7 hari | https://glints.com/id/opportunities/jobs/import-supervisor/17cb2d33-50ad-4d60-8cda-b0819869d03d |
| 17 | 95 | glints | PT PERMATA GARUDA LOGISTIK | PPJK Kepabeanan | Jakarta Timur, DKI Jakarta | Rp 8.000.000 – Rp 12.000.000 | 3 hari | https://glints.com/id/opportunities/jobs/ppjk-kepabeanan/e1ef166c-4cff-4afe-a424-82c83e1da13f |
| 18 | 95 | glints | PT Prima Globalindo Logistik | PPJK Kepabeanan | Jakarta Timur, DKI Jakarta | Rp 8.000.000 – Rp 12.000.000 | 3 hari | https://glints.com/id/opportunities/jobs/ppjk-kepabeanan/4e2539b7-c9a2-44f6-b63f-cd6b55e4d986 |
| 19 | 95 | kalibrr | PT TIBEKA LOGISTIK INDONESIA (Waresix) | Vendor Management for Domestic Freight & Container | South Jakarta, Indonesia | Gaji Tidak Diumumkan | 11 hari | https://www.kalibrr.com/c/pt-tibeka-logistik-indonesia-waresix/jobs/271908/vendor-management-for-domestic-freight-container |
| 20 | 95 | jobstreet | PT TVS SCS Indonesia | Procurement SPV – Freight Forwarding | Jakarta Selatan, Jakarta Raya | Rp 10.000.000 – Rp 15.000.000 per month | 4 hari | https://id.jobstreet.com/id/job/94528271 |
| 21 | 95 | glints | PT. Riya Pasifik Nabati | PROCUREMENT EXPORT IMPORT (SUPERVISOR/SPECIALIST) | Jakarta Selatan, DKI Jakarta | Rp 10.000.000 – Rp 12.000.000 | 11 hari | https://glints.com/id/opportunities/jobs/procurement-export-import-supervisor-specialist/dd36848a-4caf-41d0-ab91-97de97dccc4d |
| 22 | 95 | jobstreet | PT. Worldwide Logistics Indonesia Transport | Ocean Export Booking & Billing Coordinator | Jakarta Selatan, Jakarta Raya | Rp 8.000.000 – Rp 9.000.000 per month | 6 hari | https://id.jobstreet.com/id/job/94465832 |
| 23 | 93 | glints | EPL GROUP | Logistic & Export Import Staff | Jakarta Selatan, DKI Jakarta | Rp 5.500.000 – Rp 6.500.000 | 3 hari | https://glints.com/id/opportunities/jobs/logistic-and-export-import-staff/e6284989-d6a8-46e1-9796-36acc0ea8d41 |
| 24 | 92 | jobstreet | PT Timuraya Tunggal | Purchasing Staff | Jakarta Selatan, Jakarta Raya | - | 3 hari | https://id.jobstreet.com/id/job/94565437 |
| 25 | 88 | dealls | FACETOLOGY | Logistic Admin | Jakarta Selatan | - | 25 hari | https://dealls.com/loker/logistic-admin-3~facetology |
| 26 | 87 | glints | PT BARA EXPRESSINDO LOGISTICS | Vendor Manajemen Ekspedisi | Tebet, Jakarta Selatan | - | 334 hari | https://glints.com/id/opportunities/jobs/vendor-manajemen-ekspedisi/c0b23da0-fdb0-4c80-8d41-c72246d43e61 |
| 27 | 87 | glints | TOPWORLD DESEN GLOBAL | EMKL / Customs Clearance Supervisor | Jakarta Selatan, DKI Jakarta | Rp 7.500.000 – Rp 8.000.000 | 33 hari | https://glints.com/id/opportunities/jobs/emkl-customs-clearance-supervisor/298a97cf-e254-405d-9061-fa8ecdc6ea79 |
| 28 | 85 | jobstreet | CV THL PLASTIK | Stok Kontrol & Administrasi Logistik | Jakarta Timur, Jakarta Raya | - | 5 hari | https://id.jobstreet.com/id/job/94495936 |
| 29 | 85 | glints | Jagat Satwa Nusantara | Merchandise & Warehouse Staff | Cipayung, Jakarta Timur | - | 4 hari | https://glints.com/id/opportunities/jobs/merchandise-and-warehouse-staff/580d8010-5ec2-4cba-8007-d44e3f8f4972 |
| 30 | 85 | dealls | PT Akasha Wira International, Tbk | Supply Chain Management Staff | Jakarta Selatan | - | 14 hari | https://dealls.com/loker/supply-chain-management-staff-1~pt-akasha-wira-international-tbk |
| 31 | 85 | jobstreet | PT Energy Logistics | Manager CS Exim | Jakarta Selatan, Jakarta Raya | - | 12 hari | https://id.jobstreet.com/id/job/94331392 |
| 32 | 85 | jobstreet | PT Keyence Indonesia | Logistic Staff | Jakarta Selatan, Jakarta Raya | Rp 6,000,000 per month | 11 hari | https://id.jobstreet.com/id/job/94372384 |
| 33 | 85 | jobstreet | PT LINTAS MARITIM INDONESIA | Purchasing Staff | Jakarta Selatan, Jakarta Raya | - | 12 hari | https://id.jobstreet.com/id/job/94342448 |
| 34 | 85 | glints | PT Prima Intiniaga Medika | Staff Gudang Popok | Kebayoran Lama, Jakarta Selatan | - | 14 hari | https://glints.com/id/opportunities/jobs/staff-gudang-popok/f985a005-729b-4dad-a6f8-7fb631d2e21d |
| 35 | 85 | jobstreet | PT Sasco Indonesia | LOGISTIC ASSISTANT | Jakarta Selatan, Jakarta Raya | - | 12 hari | https://id.jobstreet.com/id/job/94242835 |
| 36 | 85 | jobstreet | PT Secom Indonesia | Supply Chain Staff | Jakarta Selatan, Jakarta Raya | - | 11 hari | https://id.jobstreet.com/id/job/94369604 |
| 37 | 85 | glints | PT Sehati Jaya Abadi Gemilang | Senior Purchasing Staff | Jakarta Selatan, DKI Jakarta | Rp 5.729.876 – Rp 6.500.000 | 7 hari | https://glints.com/id/opportunities/jobs/senior-purchasing-staff/51ac9bfa-efad-4c4b-9eef-0cb43ceedef9 |
| 38 | 85 | glints | PT Triton Global Maritim | Purchasing & Logistic Officer | Jagakarsa, Jakarta Selatan | Rp 5.800.000 – Rp 7.500.000 | 6 hari | https://glints.com/id/opportunities/jobs/purchasing-and-logistic-officer/56446ed6-530f-47b6-a954-ee53a7086a95 |
| 39 | 85 | jobstreet | PT TÜV SÜD INDONESIA | Project Manager – Import Inspection / TPI | Jakarta Selatan, Jakarta Raya | - | 3 hari | https://id.jobstreet.com/id/job/94568386 |
| 40 | 85 | jobstreet | PT. ESCO Teknologi Integrasi | Import & Logistic Ast. Manager | Jakarta Selatan, Jakarta Raya | - | 2 hari | https://id.jobstreet.com/id/job/94571783 |

## Rincian skor

### 1. Export & Import Specialist — (tidak dicantumkan) (100)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: Rp 10.000.000 – Rp 14.000.000 per month · Umur: 2 hari
- URL: https://id.jobstreet.com/id/job/94578074
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: 10-14 jt (overlap 7-9 jt) · kesegaran: 2 hari · industri: logistik/EXIM/trading
- Dedupe: 19 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 2. Staff export import — PT Mangga Dua (100)
- Platform: jobstreet
- Lokasi: Jakarta Timur, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 2 hari
- URL: https://id.jobstreet.com/id/job/94583841
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Timur, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 2 hari · industri: logistik/EXIM/trading
- Dedupe: 25 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 3. CUSTOMER SERVICE OCEAN IMPORT STAFF — PT Prime Freight Indonesia (100)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 10 hari
- URL: https://id.jobstreet.com/id/job/94399256
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 10 hari · industri: logistik/EXIM/trading
- Dedupe: 23 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 4. CUSTOMER SERVICE OCEAN EXPORT STAFF — PT Prime Freight Indonesia (100)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 10 hari
- URL: https://id.jobstreet.com/id/job/94395609
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 10 hari · industri: logistik/EXIM/trading
- Dedupe: 9 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 5. Commercial Staff (Shipping Line) — PT SITC Indonesia (100)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 10 hari
- URL: https://id.jobstreet.com/id/job/94394728
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 10 hari · industri: logistik/EXIM/trading
- Dedupe: 9 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 6. LOGISTICS STAFF EXPORT IMPORT — PT. Riya Pasifik Nabati (100)
- Platform: glints
- Lokasi: Jakarta Selatan, DKI Jakarta · Gaji: Rp 10.000.000 – Rp 12.000.000 · Umur: 3 hari
- URL: https://glints.com/id/opportunities/jobs/logistics-staff-export-import/10be0c38-cf92-4748-b7b8-76119a821262
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, DKI Jakarta (kota allowlist) · level: staff/officer/specialist · gaji: 10-12 jt (overlap 7-9 jt) · kesegaran: 3 hari · industri: logistik/EXIM/trading
- Dedupe: 19 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 7. Staff Import — PT.ANUGERAH LOGISTIC AND TRADING (100)
- Platform: glints
- Lokasi: Jakarta Selatan, DKI Jakarta · Gaji: Gaji Tidak Ditampilkan · Umur: 12 hari
- URL: https://glints.com/id/opportunities/jobs/staff-import/07147ba5-9798-4c3b-896d-97ac8e358f43
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, DKI Jakarta (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 12 hari · industri: logistik/EXIM/trading
- Dedupe: 13 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 8. Personal Assistant (Agribusiness & Export-Import Specialist) — Rumah Peran (100)
- Platform: glints
- Lokasi: Jakarta Selatan, DKI Jakarta · Gaji: Rp 5.500.000 – Rp 7.500.000 · Umur: 3 hari
- URL: https://glints.com/id/opportunities/jobs/personal-assistant-agribusiness-and-export-import-specialist/095fd836-c667-40ac-bb40-f519bd0aeb23
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, DKI Jakarta (kota allowlist) · level: staff/officer/specialist · gaji: 6-8 jt (overlap 7-9 jt) · kesegaran: 3 hari · industri: logistik/EXIM/trading
- Dedupe: 12 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 9. Staff Purchasing ( EXIM) — PT Bangun Mitra Jaya (96)
- Platform: glints
- Lokasi: Jakarta Timur, DKI Jakarta · Gaji: Gaji Tidak Ditampilkan · Umur: 25 hari
- URL: https://glints.com/id/opportunities/jobs/staff-purchasing-exim/3bab64ac-f2d7-4ac8-bf93-4645d86f413b
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Timur, DKI Jakarta (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 25 hari · industri: logistik/EXIM/trading
- Dedupe: 16 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 10. Logistic, Import & Transportation Officer — PT Fidelitas Alfa Omega (96)
- Platform: glints
- Lokasi: Jakarta Selatan, DKI Jakarta · Gaji: Rp 6.500.000 – Rp 8.500.000 · Umur: 21 hari
- URL: https://glints.com/id/opportunities/jobs/logistic-import-and-transportation-officer/1aa20e27-8bca-495f-abbc-bdf5b940ea86
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, DKI Jakarta (kota allowlist) · level: staff/officer/specialist · gaji: 6-8 jt (overlap 7-9 jt) · kesegaran: 21 hari · industri: logistik/EXIM/trading
- Dedupe: 10 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 11. Export Import Staff — PT GLORY OCEAN LOGISTICS (96)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: Rp 8.000.000 – Rp 12.000.000 per month · Umur: 19 hari
- URL: https://id.jobstreet.com/id/job/94205734
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: 8-12 jt (overlap 7-9 jt) · kesegaran: 19 hari · industri: logistik/EXIM/trading
- Dedupe: 17 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 12. IMPORT - SENIOR STAFF — PT Seiwa Logistics Indonesia (96)
- Platform: jobstreet
- Lokasi: Jakarta Timur, Jakarta Raya · Gaji: Rp 6.500.000 – Rp 8.500.000 per month · Umur: 18 hari
- URL: https://id.jobstreet.com/id/job/94211055
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Timur, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: 6-8 jt (overlap 7-9 jt) · kesegaran: 18 hari · industri: logistik/EXIM/trading
- Dedupe: 16 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 13. Export Import Air Freight — PT AWOT GLOBAL LOGISTICS INDONESIA (95)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 14 hari
- URL: https://id.jobstreet.com/id/job/94300449
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: tidak eksplisit, asumsi staff · gaji: tidak dicantumkan · kesegaran: 14 hari · industri: logistik/EXIM/trading
- Dedupe: 7 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 14. PIB Drafter — PT MULTIMODA GUNA MANDIRI (95)
- Platform: glints
- Lokasi: Jakarta Timur, DKI Jakarta · Gaji: Rp 7.000.000 – Rp 7.500.000 · Umur: 6 hari
- URL: https://glints.com/id/opportunities/jobs/pib-drafter/fa03693d-c9a9-4834-ba28-48dfd5197912
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Timur, DKI Jakarta (kota allowlist) · level: tidak eksplisit, asumsi staff · gaji: 7-8 jt (overlap 7-9 jt) · kesegaran: 6 hari · industri: logistik/EXIM/trading
- Dedupe: 9 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 15. Purchasing Supervisor (Import & Procurement) — PT Mega Kharisma Makmur (95)
- Platform: glints
- Lokasi: Jakarta Selatan, DKI Jakarta · Gaji: Gaji Tidak Ditampilkan · Umur: 10 hari
- URL: https://glints.com/id/opportunities/jobs/purchasing-supervisor-import-and-procurement/352a0de0-1aa2-4be3-8f70-4970c5d748fd
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, DKI Jakarta (kota allowlist) · level: supervisor/asst manager · gaji: tidak dicantumkan · kesegaran: 10 hari · industri: logistik/EXIM/trading
- Dedupe: 11 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 16. import supervisor — PT Merdis International (95)
- Platform: glints
- Lokasi: Jakarta Timur, DKI Jakarta · Gaji: Rp 7.000.000 – Rp 9.000.000 · Umur: 7 hari
- URL: https://glints.com/id/opportunities/jobs/import-supervisor/17cb2d33-50ad-4d60-8cda-b0819869d03d
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Timur, DKI Jakarta (kota allowlist) · level: supervisor/asst manager · gaji: 7-9 jt (overlap 7-9 jt) · kesegaran: 7 hari · industri: logistik/EXIM/trading
- Dedupe: 20 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 17. PPJK Kepabeanan — PT PERMATA GARUDA LOGISTIK (95)
- Platform: glints
- Lokasi: Jakarta Timur, DKI Jakarta · Gaji: Rp 8.000.000 – Rp 12.000.000 · Umur: 3 hari
- URL: https://glints.com/id/opportunities/jobs/ppjk-kepabeanan/e1ef166c-4cff-4afe-a424-82c83e1da13f
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Timur, DKI Jakarta (kota allowlist) · level: tidak eksplisit, asumsi staff · gaji: 8-12 jt (overlap 7-9 jt) · kesegaran: 3 hari · industri: logistik/EXIM/trading
- Dedupe: 19 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 18. PPJK Kepabeanan — PT Prima Globalindo Logistik (95)
- Platform: glints
- Lokasi: Jakarta Timur, DKI Jakarta · Gaji: Rp 8.000.000 – Rp 12.000.000 · Umur: 3 hari
- URL: https://glints.com/id/opportunities/jobs/ppjk-kepabeanan/4e2539b7-c9a2-44f6-b63f-cd6b55e4d986
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Timur, DKI Jakarta (kota allowlist) · level: tidak eksplisit, asumsi staff · gaji: 8-12 jt (overlap 7-9 jt) · kesegaran: 3 hari · industri: logistik/EXIM/trading
- Dedupe: 19 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 19. Vendor Management for Domestic Freight & Container — PT TIBEKA LOGISTIK INDONESIA (Waresix) (95)
- Platform: kalibrr
- Lokasi: South Jakarta, Indonesia · Gaji: Gaji Tidak Diumumkan · Umur: 11 hari
- URL: https://www.kalibrr.com/c/pt-tibeka-logistik-indonesia-waresix/jobs/271908/vendor-management-for-domestic-freight-container
- Skor: peran: keyword EXIM di judul · lokasi: South Jakarta, Indonesia (kota allowlist) · level: tidak eksplisit, asumsi staff · gaji: tidak dicantumkan · kesegaran: 11 hari · industri: logistik/EXIM/trading
- Dedupe: 8 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 20. Procurement SPV – Freight Forwarding — PT TVS SCS Indonesia (95)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: Rp 10.000.000 – Rp 15.000.000 per month · Umur: 4 hari
- URL: https://id.jobstreet.com/id/job/94528271
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: supervisor/asst manager · gaji: 10-15 jt (overlap 7-9 jt) · kesegaran: 4 hari · industri: logistik/EXIM/trading
- Dedupe: 12 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 21. PROCUREMENT EXPORT IMPORT (SUPERVISOR/SPECIALIST) — PT. Riya Pasifik Nabati (95)
- Platform: glints
- Lokasi: Jakarta Selatan, DKI Jakarta · Gaji: Rp 10.000.000 – Rp 12.000.000 · Umur: 11 hari
- URL: https://glints.com/id/opportunities/jobs/procurement-export-import-supervisor-specialist/dd36848a-4caf-41d0-ab91-97de97dccc4d
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, DKI Jakarta (kota allowlist) · level: supervisor/asst manager · gaji: 10-12 jt (overlap 7-9 jt) · kesegaran: 11 hari · industri: logistik/EXIM/trading
- Dedupe: 17 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 22. Ocean Export Booking & Billing Coordinator — PT. Worldwide Logistics Indonesia Transport (95)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: Rp 8.000.000 – Rp 9.000.000 per month · Umur: 6 hari
- URL: https://id.jobstreet.com/id/job/94465832
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: supervisor/asst manager · gaji: 8-9 jt (overlap 7-9 jt) · kesegaran: 6 hari · industri: logistik/EXIM/trading
- Dedupe: 8 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 23. Logistic & Export Import Staff — EPL GROUP (93)
- Platform: glints
- Lokasi: Jakarta Selatan, DKI Jakarta · Gaji: Rp 5.500.000 – Rp 6.500.000 · Umur: 3 hari
- URL: https://glints.com/id/opportunities/jobs/logistic-and-export-import-staff/e6284989-d6a8-46e1-9796-36acc0ea8d41
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, DKI Jakarta (kota allowlist) · level: staff/officer/specialist · gaji: 6-6 jt di bawah target · kesegaran: 3 hari · industri: logistik/EXIM/trading
- Dedupe: 13 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 24. Purchasing Staff — PT Timuraya Tunggal (92)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 3 hari
- URL: https://id.jobstreet.com/id/job/94565437
- Skor: peran: judul logistik/admin + deskripsi EXIM · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 3 hari · industri: logistik/EXIM/trading
- Dedupe: 6 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 25. Logistic Admin — FACETOLOGY (88)
- Platform: dealls · juga di: linkedin
- Lokasi: Jakarta Selatan · Gaji: tidak dicantumkan · Umur: 25 hari
- URL: https://dealls.com/loker/logistic-admin-3~facetology
- Skor: peran: judul logistik/admin + deskripsi EXIM · lokasi: Jakarta Selatan (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 25 hari · industri: logistik/EXIM/trading
- Dedupe: 11 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query) · juga di portal: linkedin

### 26. Vendor Manajemen Ekspedisi — PT BARA EXPRESSINDO LOGISTICS (87)
- Platform: glints
- Lokasi: Tebet, Jakarta Selatan · Gaji: tidak dicantumkan · Umur: 334 hari
- URL: https://glints.com/id/opportunities/jobs/vendor-manajemen-ekspedisi/c0b23da0-fdb0-4c80-8d41-c72246d43e61
- Skor: peran: keyword EXIM di judul · lokasi: Tebet, Jakarta Selatan (allowlist kecamatan) · level: tidak eksplisit, asumsi staff · gaji: tidak dicantumkan · kesegaran: 334 hari · industri: logistik/EXIM/trading
- Dedupe: 4 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 27. EMKL / Customs Clearance Supervisor — TOPWORLD DESEN GLOBAL (87)
- Platform: glints
- Lokasi: Jakarta Selatan, DKI Jakarta · Gaji: Rp 7.500.000 – Rp 8.000.000 · Umur: 33 hari
- URL: https://glints.com/id/opportunities/jobs/emkl-customs-clearance-supervisor/298a97cf-e254-405d-9061-fa8ecdc6ea79
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, DKI Jakarta (kota allowlist) · level: supervisor/asst manager · gaji: 8-8 jt (overlap 7-9 jt) · kesegaran: 33 hari · industri: logistik/EXIM/trading
- Dedupe: 12 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 28. Stok Kontrol & Administrasi Logistik — CV THL PLASTIK (85)
- Platform: jobstreet
- Lokasi: Jakarta Timur, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 5 hari
- URL: https://id.jobstreet.com/id/job/94495936
- Skor: peran: logistik/admin (tanpa istilah EXIM) · lokasi: Jakarta Timur, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 5 hari · industri: logistik/EXIM/trading

### 29. Merchandise & Warehouse Staff — Jagat Satwa Nusantara (85)
- Platform: glints
- Lokasi: Cipayung, Jakarta Timur · Gaji: tidak dicantumkan · Umur: 4 hari
- URL: https://glints.com/id/opportunities/jobs/merchandise-and-warehouse-staff/580d8010-5ec2-4cba-8007-d44e3f8f4972
- Skor: peran: logistik/admin (tanpa istilah EXIM) · lokasi: Cipayung, Jakarta Timur (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 4 hari · industri: logistik/EXIM/trading
- Dedupe: 9 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 30. Supply Chain Management Staff — PT Akasha Wira International, Tbk (85)
- Platform: dealls · juga di: linkedin
- Lokasi: Jakarta Selatan · Gaji: tidak dicantumkan · Umur: 14 hari
- URL: https://dealls.com/loker/supply-chain-management-staff-1~pt-akasha-wira-international-tbk
- Skor: peran: logistik/admin (tanpa istilah EXIM) · lokasi: Jakarta Selatan (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 14 hari · industri: logistik/EXIM/trading
- Dedupe: 18 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query) · juga di portal: linkedin

### 31. Manager CS Exim — PT Energy Logistics (85)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 12 hari
- URL: https://id.jobstreet.com/id/job/94331392
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: manager/head · gaji: tidak dicantumkan · kesegaran: 12 hari · industri: logistik/EXIM/trading

### 32. Logistic Staff — PT Keyence Indonesia (85)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: Rp 6,000,000 per month · Umur: 11 hari
- URL: https://id.jobstreet.com/id/job/94372384
- Skor: peran: judul logistik/admin + deskripsi EXIM · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: 6-6 jt di bawah target · kesegaran: 11 hari · industri: logistik/EXIM/trading
- Dedupe: 14 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 33. Purchasing Staff — PT LINTAS MARITIM INDONESIA (85)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 12 hari
- URL: https://id.jobstreet.com/id/job/94342448
- Skor: peran: logistik/admin (tanpa istilah EXIM) · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 12 hari · industri: logistik/EXIM/trading
- Dedupe: 7 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 34. Staff Gudang Popok — PT Prima Intiniaga Medika (85)
- Platform: glints
- Lokasi: Kebayoran Lama, Jakarta Selatan · Gaji: tidak dicantumkan · Umur: 14 hari
- URL: https://glints.com/id/opportunities/jobs/staff-gudang-popok/f985a005-729b-4dad-a6f8-7fb631d2e21d
- Skor: peran: logistik/admin (tanpa istilah EXIM) · lokasi: Kebayoran Lama, Jakarta Selatan (allowlist kecamatan) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 14 hari · industri: logistik/EXIM/trading
- Dedupe: 3 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 35. LOGISTIC ASSISTANT — PT Sasco Indonesia (85)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 12 hari
- URL: https://id.jobstreet.com/id/job/94242835
- Skor: peran: logistik/admin (tanpa istilah EXIM) · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 12 hari · industri: logistik/EXIM/trading

### 36. Supply Chain Staff — PT Secom Indonesia (85)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 11 hari
- URL: https://id.jobstreet.com/id/job/94369604
- Skor: peran: logistik/admin (tanpa istilah EXIM) · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: staff/officer/specialist · gaji: tidak dicantumkan · kesegaran: 11 hari · industri: logistik/EXIM/trading
- Dedupe: 2 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 37. Senior Purchasing Staff — PT Sehati Jaya Abadi Gemilang (85)
- Platform: glints
- Lokasi: Jakarta Selatan, DKI Jakarta · Gaji: Rp 5.729.876 – Rp 6.500.000 · Umur: 7 hari
- URL: https://glints.com/id/opportunities/jobs/senior-purchasing-staff/51ac9bfa-efad-4c4b-9eef-0cb43ceedef9
- Skor: peran: judul logistik/admin + deskripsi EXIM · lokasi: Jakarta Selatan, DKI Jakarta (kota allowlist) · level: staff/officer/specialist · gaji: 6-6 jt di bawah target · kesegaran: 7 hari · industri: logistik/EXIM/trading
- Dedupe: 8 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 38. Purchasing & Logistic Officer — PT Triton Global Maritim (85)
- Platform: glints
- Lokasi: Jagakarsa, Jakarta Selatan · Gaji: Rp 5.800.000 – Rp 7.500.000 · Umur: 6 hari
- URL: https://glints.com/id/opportunities/jobs/purchasing-and-logistic-officer/56446ed6-530f-47b6-a954-ee53a7086a95
- Skor: peran: logistik/admin (tanpa istilah EXIM) · lokasi: Jagakarsa, Jakarta Selatan (kota allowlist) · level: staff/officer/specialist · gaji: 6-8 jt (overlap 7-9 jt) · kesegaran: 6 hari · industri: logistik/EXIM/trading
- Dedupe: 4 kartu hasil crawl digabung ke baris ini (satu lowongan muncul di beberapa query)

### 39. Project Manager – Import Inspection / TPI — PT TÜV SÜD INDONESIA (85)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 3 hari
- URL: https://id.jobstreet.com/id/job/94568386
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: manager/head · gaji: tidak dicantumkan · kesegaran: 3 hari · industri: logistik/EXIM/trading

### 40. Import & Logistic Ast. Manager — PT. ESCO Teknologi Integrasi (85)
- Platform: jobstreet
- Lokasi: Jakarta Selatan, Jakarta Raya · Gaji: tidak dicantumkan · Umur: 2 hari
- URL: https://id.jobstreet.com/id/job/94571783
- Skor: peran: keyword EXIM di judul · lokasi: Jakarta Selatan, Jakarta Raya (kota allowlist) · level: manager/head · gaji: tidak dicantumkan · kesegaran: 2 hari · industri: logistik/EXIM/trading


## Relevan tapi di luar allowlist lokasi — backlog

Relevan secara peran, lokasi di luar definisi operasional allowlist.

| Perusahaan | Posisi | Lokasi | Skor | URL |
|---|---|---|---|---|
| (tidak dicantumkan) | Export Import Specialist | Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94568050 |
| DSV - Global Transport and Logistics | Broker Assistant (Implant), Sea Freight Export, Jakarta | Jakarta, Jakarta, Indonesia | 85 | https://id.linkedin.com/jobs/view/broker-assistant-implant-sea-freight-export-jakarta-at-dsv-global-transport-and-logistics-4436500505 |
| FJ CARGO INTERNATIONAL | Staff Ekspor, Impor, & Kepabeanan | Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94519537 |
| FTL Gym | Procurement & Import Officer | Jakarta, Indonesia | 85 | https://id.linkedin.com/jobs/view/procurement-import-officer-at-ftl-gym-4464836698 |
| Kawan Lama Group | Purchasing Import Officer (Temporary) | West Jakarta, Jakarta, Indonesia | 85 | https://id.linkedin.com/jobs/view/purchasing-import-officer-temporary-at-kawan-lama-group-4458885335 |
| PT Berkat Sumber Rizki | Import & Logistic Staff | Kemayoran, Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94514188 |
| PT Berkat Sumber Rizki | Logistics & Import Officer | Kemayoran, Jakarta Pusat | 85 | https://glints.com/id/opportunities/jobs/logistics-and-import-officer/f91e927b-4656-46c3-a79a-26c89f3dce07 |
| PT Fantasi Anekagelas Internasional | Expor& Impor Staff | Palmerah, Jakarta Barat | 85 | https://glints.com/id/opportunities/jobs/expor-and-impor-staff/fdad1606-61db-4e62-9fc0-c3442f867b9a |
| PT Garuda Unggul Nasional | Operation Staff (Shipping Agency) | Tanjung Priok, Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94536816 |
| PT Karya Prima Pacific (Jakarta) | Customer Service Export Import Staff | Jakarta Utara, Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94555034 |
| PT Kurhanz Trans | EXIM STAFF | Kalideres, Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94454676 |
| PT MERO Sekawan Jaya | Purchasing Export Import Staff | Jakarta Utara, Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94485006 |
| PT On Time Express | Pricing Executive ( Freight Forwarding ) | Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94497234 |
| PT Snow Village Indonesia | Customs Clearance Officer | Cengkareng, Jakarta Barat | 85 | https://glints.com/id/opportunities/jobs/customs-clearance-officer/053059b2-d149-4a2d-b041-c5e45365ac6a |
| PT Sumber Nusantara Trading | AHLI KEPABEANAN / STAFF KEPABEANAN (报关员） | Penjaringan, Jakarta Utara | 85 | https://glints.com/id/opportunities/jobs/ahli-kepabeanan-staff-kepabeanan/8579bdb3-bcfb-4207-96e7-2a214e3bed3c |
| PT THI LOGISTICS INDONESIA | Finance Staff (Freight Forwarding / Logistics) | Jakarta Barat, DKI Jakarta | 85 | https://glints.com/id/opportunities/jobs/finance-staff-freight-forwarding-logistics/b6444783-c6a4-4661-9b0a-700201c96154 |
| PT TYS Consultation Group | Export Import Staff | Kalideres, Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94524292 |
| PT. KIKIJAYA AIRCONINDO | Export Impor Staff | Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94589832 |
| PT. Maximos Global Logistik | Operation Ocean Freight Staff | Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94388026 |
| PT. Mitra Sinar Kedumas | Staff Perizinan Impor (PI) | Kelapa Gading, Jakarta Utara | 85 | https://glints.com/id/opportunities/jobs/staff-perizinan-impor-pi/01f23a9e-64c9-4da5-910e-4555c8a9ed62 |
| PT. TPINC TRADING JAKARTA | Senior Export-Import Staff (Garment Industry) | Jakarta Utara, Jakarta Raya | 85 | https://id.jobstreet.com/id/job/94470029 |
| PUTRA BANGSINGJA PERKASA | Staff Import | Kemayoran, Jakarta Pusat | 85 | https://glints.com/id/opportunities/jobs/staff-import/9f3f893c-9586-4e94-aed6-a84f28fcae72 |
| TCL Industries | Import Staff | Grogol Petamburan, Jakarta Barat | 85 | https://glints.com/id/opportunities/jobs/import-staff/5667e580-a631-4658-8e2c-16c6cebee79d |
| (tidak dicantumkan) | Import Specialist | Jakarta Raya | 81 | https://id.jobstreet.com/id/job/94291270 |
| MIKALINDO BAKTI CEMERLANG | STAFF EXPORT - IMPORT | Jakarta Barat, Jakarta Raya | 81 | https://id.jobstreet.com/id/job/94238778 |
| PT ARGO BAN NUSANTARA | Staff Operasional Ekspor & Logistik | Jakarta Raya | 81 | https://id.jobstreet.com/id/job/94217436 |
| PT Navitasys Technology Indonesia | PPJK Staff Export Import | Jakarta Barat, DKI Jakarta | 81 | https://glints.com/id/opportunities/jobs/ppjk-staff-export-import/736d7da0-9be8-4aaa-a161-22a746162d39 |
| PT Sun Logistics | Export-Import (DO Specialist) | Jakarta Utara, DKI Jakarta | 81 | https://glints.com/id/opportunities/jobs/export-import-do-specialist/aadaafe6-a339-4d00-a66c-74284cecc21c |
| PT Sun Logistics | Junior Export-Import (Document Specialist) | Jakarta Utara, DKI Jakarta | 81 | https://glints.com/id/opportunities/jobs/junior-export-import-document-specialist/f0394f7b-3682-4383-a3ba-78621b3585e8 |
| PT. ALPEN FOOD INDUSTRY | EXIM Staff | Jakarta Utara, Jakarta Raya | 81 | https://id.jobstreet.com/id/job/93858568 |
| Pt. Makmur Berkat Solusi | PPJK Officer | Tanjung Priok, Jakarta Utara | 81 | https://glints.com/id/opportunities/jobs/ppjk-officer/846e87a9-f9fe-43e6-82fc-5b6ccd70fd21 |
| CV PLUS LESTARI RAKYAT | Spesialis Dokumen Ekspor-Impor | Tanjung Priok, Jakarta Utara | 80 | https://glints.com/id/opportunities/jobs/spesialis-dokumen-ekspor-impor/0fe0aed2-fd0c-46cc-8458-2de46944cdef |
| DSV - Global Transport and Logistics | Customer Service Agent, Sea Freight Import, Jakarta | Jakarta, Jakarta, Indonesia | 80 | https://id.linkedin.com/jobs/view/customer-service-agent-sea-freight-import-jakarta-at-dsv-global-transport-and-logistics-4462941477 |
| GFS - Global Freight Services | Supervisor – Operations (Customs Brokerage) | Jakarta, Jakarta, Indonesia | 80 | https://id.linkedin.com/jobs/view/supervisor-%E2%80%93-operations-customs-brokerage-at-gfs-global-freight-services-4459520759 |
| GNV Consulting Services | Senior Customs | Jakarta Raya | 80 | https://id.jobstreet.com/id/job/94549277 |
| Harapan Trans | Spesialis Dokumen Ekspor-Impor | Kebon Jeruk, Jakarta Barat | 80 | https://glints.com/id/opportunities/jobs/spesialis-dokumen-ekspor-impor/cef157e1-f06d-4694-b927-6bfb2e1bb6dc |
| J&T Cargo Indonesia (PT Global Yimi Cargo) | Freight Forward Supervisor | Jakarta, Jakarta, Indonesia | 80 | https://id.linkedin.com/jobs/view/freight-forward-supervisor-at-j-t-cargo-indonesia-pt-global-yimi-cargo-4461979361 |
| LUXASIA | Import Intern | Jakarta, Jakarta, Indonesia | 80 | https://id.linkedin.com/jobs/view/import-intern-at-luxasia-4438894241 |
| PT AMAN LANGGENG SENTOSA | Import Merchandiser (Fashion) | Palmerah, Jakarta Barat | 80 | https://glints.com/id/opportunities/jobs/import-merchandiser-fashion/98bb401a-cff4-4965-8790-17b0a399b365 |
| PT Astra International Tbk | Purchasing & Importation Associate - TRIATRA | Jakarta, Jakarta, Indonesia | 80 | https://id.linkedin.com/jobs/view/purchasing-importation-associate-triatra-at-pt-astra-international-tbk-4465013564 |
| PT BANGUNPERKASA ADHITAMASENTRA | Export Coordinator | Jakarta Barat, Jakarta Raya | 80 | https://id.jobstreet.com/id/job/94359329 |
| PT Dgl Expedisi Indonesia | Customer Service - Ocean Exports | Jakarta Utara, Jakarta Raya | 80 | https://id.jobstreet.com/id/job/94392164 |
| PT Global Jet Express | Customs Clearance Supervisor | Jakarta Utara, Jakarta Raya | 80 | https://id.jobstreet.com/id/job/94365158 |
| PT Kintetsu World Express Indonesia | Documents Forwarding (Sea Export) | Jakarta Utara, Jakarta Raya | 80 | https://id.jobstreet.com/id/job/94313629 |
| PT Obor Indonesia | LOGISTIC EXPORT/IMPORT | Jakarta Barat, Jakarta Raya | 80 | https://id.jobstreet.com/id/job/94492826 |
| PT Oriental Logistics Indonesia | Supervisor PPJK | Jakarta Utara, Jakarta Raya | 80 | https://id.jobstreet.com/id/job/94397130 |
| PT. Korinus | export impor | Tanjung Priok, Jakarta Utara | 80 | https://glints.com/id/opportunities/jobs/export-impor/ee1f8676-637b-4577-b0be-50a317129f37 |
| PT. Navi Arah Vanadium | PPJK Export Perishable | Kalideres, Jakarta Barat | 80 | https://glints.com/id/opportunities/jobs/ppjk-export-perishable/57827865-bd1e-4027-899a-a018f4f6aa67 |
| PT. Shengfa Pratama Jaya | Supply Chain Export Import | Jakarta Utara, DKI Jakarta | 80 | https://glints.com/id/opportunities/jobs/supply-chain-export-import/877f58a8-7fc6-4cf9-92d5-c35cd7b572b5 |
| PT. Unirack Indonesia Sakti | Staf PPJK | Penjaringan, Jakarta Utara | 80 | https://glints.com/id/opportunities/jobs/staf-ppjk/fa525828-5c07-4a03-99b3-1effa06de464 |
| Aramex | Senior Customs Officer | Jakarta, Jakarta, Indonesia | 79 | https://id.linkedin.com/jobs/view/senior-customs-officer-at-aramex-4459113630 |
| UPS | Freight Senior Officer | Gambir, Jakarta, Indonesia | 79 | https://id.linkedin.com/jobs/view/freight-senior-officer-at-ups-4452199898 |
| PT Buntu Lesen Utama | FREIGHT FORWARDING EXPORT IMPORT DOCUMENT STAFF | Jakarta Utara, DKI Jakarta | 78 | https://glints.com/id/opportunities/jobs/freight-forwarding-export-import-document-staff/2b28d752-a8a7-45b1-9c2f-2d08c76590e1 |
| PT Citra Perdana Putra | Staff Dokumen Ekspor-Impor | Cengkareng, Jakarta Barat | 78 | https://glints.com/id/opportunities/jobs/staff-dokumen-ekspor-impor/a8ceeebc-25d1-4060-b96a-c568ad10ea86 |
| PT JASON LOGISTIC INDONESIA | Export Import Staff | Jakarta Utara, DKI Jakarta | 78 | https://glints.com/id/opportunities/jobs/export-import-staff/067b9a67-0d97-4e26-bb1a-29897fa8f6d5 |
| PT Kramat Motor Jakarta | Purchasing Import Staff | Jakarta Raya | 78 | https://id.jobstreet.com/id/job/94590784 |
| PT Wijaya Megah Abadi | Staff Perizinan Import | Cengkareng, Jakarta Barat | 78 | https://glints.com/id/opportunities/jobs/staff-perizinan-import/b00c68f0-f5b3-454a-9b24-ac15c3afcd27 |
| PT. Berkat Cipta Logistics Surabaya | CS Admin Exim | Jakarta Utara, DKI Jakarta | 78 | https://glints.com/id/opportunities/jobs/cs-admin-exim/9aab0d3d-2977-426c-b3d7-09a6a629fd3f |
| PT. Brothersindo Saudara Emas | Staff Import Purchasing | Kemayoran, Jakarta Pusat | 78 | https://glints.com/id/opportunities/jobs/staff-import-purchasing/bee50997-3ccd-4078-a15e-4a2593cad092 |
| PT. King Freight Logistics Indonesia | EMKL - EXPORT IMPORT CUSTOM CLEARANCE STAFF (JAKARTA) | Jakarta Utara, DKI Jakarta | 78 | https://glints.com/id/opportunities/jobs/emkl-export-import-custom-clearance-staff-jakarta/45cbda20-03d5-452b-aac7-4ed489b92fac |
| PT. Silk Route Trade Services Indonesia | Export-Import Document Specialist | Jakarta Utara, DKI Jakarta | 78 | https://glints.com/id/opportunities/jobs/export-import-document-specialist/8a32a4ba-8309-43db-a32a-6e2bb6dc2cd1 |
| Pt Kurhanz Trans | Import Staff | Kalideres, Jakarta Barat | 78 | https://glints.com/id/opportunities/jobs/import-staff/2f6df65d-444b-419a-8c90-1fdddbf3f193 |
| Pt Kurhanz Trans | Export Staff | Kalideres, Jakarta Barat | 78 | https://glints.com/id/opportunities/jobs/export-staff/d45d6b10-b9b6-4805-8ea4-d61256b4804a |
| Pt Mahakarya Sukses Indonesia | Import Staff | Penjaringan, Jakarta Utara | 78 | https://glints.com/id/opportunities/jobs/import-staff/64a9daa0-d1fa-471d-9c37-1887e863c8df |
| MSC Mediterranean Shipping Company | Logistics Officer - Call Center | Jakarta, Indonesia | 77 | https://id.linkedin.com/jobs/view/logistics-officer-call-center-at-msc-mediterranean-shipping-company-4457902659 |
| PT Manusia Takdir Langit (MATALA) | ekspor import staff | Penjaringan, Jakarta Utara | 77 | https://glints.com/id/opportunities/jobs/ekspor-import-staff/6abb776e-008e-4156-a3b8-17191e3316f1 |
| PT. Trialam Fasade | Admin Export & Import | Jakarta Barat, DKI Jakarta | 77 | https://glints.com/id/opportunities/jobs/admin-export-and-import/56a387b1-6bce-4993-a773-6b0a0add75ae |
| Sinar Mulia Logistic | Staff Ahli HS Code | Cengkareng, Jakarta Barat | 77 | https://glints.com/id/opportunities/jobs/staff-ahli-hs-code/9e3d7b9e-c9fc-41b1-9184-e244e2a65ab7 |
| Madani Trenggana Sumapala | Purchasing Import | Kembangan, Jakarta Barat | 76 | https://glints.com/id/opportunities/jobs/purchasing-import/8cf22ce3-c22a-4f72-b449-e09f6e22197a |
| PT Cross Freight Global Indonesia | Customer Service - Air Freight | Jakarta Pusat, Jakarta Raya | 76 | https://id.jobstreet.com/id/job/94232378 |
| PT GLOBAL ALPHA LOGISTICS | SUPERVISOR PPJK (MUST HAVE PPJK LICENSE) | Jakarta Utara, Jakarta Raya | 76 | https://id.jobstreet.com/id/job/94239958 |
| PT Sunxin Exim Indonesia | Staff PPJK IMPORT | Grogol Petamburan, Jakarta Barat | 76 | https://glints.com/id/opportunities/jobs/staff-ppjk-import/a521825d-4981-4b1d-b0bc-1b158c28c6b7 |
| Aramex | Operations Team Member (Customs Clearance) | Jakarta, Jakarta, Indonesia | 74 | https://id.linkedin.com/jobs/view/operations-team-member-customs-clearance-at-aramex-4459106821 |
| PERSEROAN TERBATAS - BADAN SHINE TRUSTINDO LOGISTIK | Staff Ekspor | Grogol Petamburan, Jakarta Barat | 74 | https://glints.com/id/opportunities/jobs/staff-ekspor/b2a944c2-24d1-4f4e-82d4-b7e58efbeabe |
| PT Astra International Tbk | Custom Clearance - TSM | Jakarta, Jakarta, Indonesia | 74 | https://id.linkedin.com/jobs/view/custom-clearance-tsm-at-pt-astra-international-tbk-4465031480 |
| PT Wijaya Megah Abadi | admin dokumen import | Cengkareng, Jakarta Barat | 74 | https://glints.com/id/opportunities/jobs/admin-dokumen-import/cf79d911-b8d2-476a-a47b-e8d6417664b7 |
| PT. CENTAURUS CHEMICALS | Admin Import | Kembangan, Jakarta Barat | 74 | https://glints.com/id/opportunities/jobs/admin-import/08c777ba-71df-45ce-a3fd-fdc51d79c937 |
| PT. Mulia Maju Indonesia | ADMIN IMPORT | Cengkareng, Jakarta Barat | 74 | https://glints.com/id/opportunities/jobs/admin-import/11cb5468-b6c8-4066-b119-0682df9bc1cd |
| Kece Group | Operasional Import | Penjaringan, Jakarta Utara | 73 | https://glints.com/id/opportunities/jobs/operasional-import/d1b96390-0533-4803-bf10-4449868d8b53 |
| PT Lintas Sekawan Mandiri | Driver Ekspedisi | Grogol Petamburan, Jakarta Barat | 73 | https://glints.com/id/opportunities/jobs/driver-ekspedisi/a3ab7f19-aee3-487c-a609-e751243ea53b |

## Relevan tapi di luar DKI — backlog

Di luar DKI; hanya backlog. Total: 2.

| Perusahaan | Posisi | Lokasi | Skor | URL |
|---|---|---|---|---|
| LG Electronics | Export Import Staff | Cibitung, West Java, Indonesia | 75 | https://id.linkedin.com/jobs/view/export-import-staff-at-lg-electronics-4460942939 |
| Pou Chen Group Indonesia | Export Import Staff - Pekalongan Area | Pekalongan Regency | 75 | https://dealls.com/loker/export-import-staff-pekalongan-area~pou-chen-group-indonesia |

## Tidak relevan untuk kandidat (peran di bawah ambang) — backlog

Judul/deskripsi bukan fungsi dokumentasi & administrasi EXIM. Total: 1039.

| Perusahaan | Posisi | Lokasi | Skor | URL |
|---|---|---|---|---|
| (tidak dicantumkan) | Management Inventory Staff | Jakarta Selatan, Jakarta Raya | 80 | https://id.jobstreet.com/id/job/94411894 |
| Freight Forwarding Jakarta | Audit Staff | South Jakarta, Indonesia | 80 | https://www.kalibrr.com/c/pt-bca-finance/jobs/270731/audit-staff-2 |
| Logistics | HCGA Staff | South Jakarta, Indonesia | 80 | https://www.kalibrr.com/c/waste4change-1/jobs/264184/hcga-staff |
| PT LINKWIDE INTERNASIONAL INDONESIA | Sales Executive – Freight Forwarding | Jakarta Timur, DKI Jakarta | 80 | https://glints.com/id/opportunities/jobs/sales-executive-freight-forwarding/e8c2002e-12bd-49d0-addd-69fe2db42070 |
| PT Solusi Aman Transport | Sales Executive (Shipping Line) | Jakarta Selatan, DKI Jakarta | 80 | https://glints.com/id/opportunities/jobs/sales-executive-shipping-line/59245278-2935-4aae-8f40-0d71ca140033 |
| PT TVS SCS Indonesia | Field Sales Executive Forwarding | Jakarta Selatan, Jakarta Raya | 80 | https://id.jobstreet.com/id/job/94584919 |
| Alatas Group | sales logistic | Cipayung, Jakarta Timur | 75 | https://glints.com/id/opportunities/jobs/sales-logistic/46b4c97a-8d4c-4d73-9b9c-2340bf801d2a |
| Logistics | Customer Service | South Jakarta, Indonesia | 75 | https://www.kalibrr.com/c/kst/jobs/268004/customer-service-9 |
| PT AZK Internasional Indonesia | Marketing / Sales – Logistics & Freight Forwarding | Jakarta Timur, DKI Jakarta | 75 | https://glints.com/id/opportunities/jobs/marketing-sales-logistics-and-freight-forwarding/53c23545-8f9a-474e-be3b-1c39b6ff2fbd |
| PT Esystem Solutions Indonesia | Project Coordinator | Jakarta Selatan, DKI Jakarta | 75 | https://glints.com/id/opportunities/jobs/project-coordinator/7f3f1cd0-2247-477d-99db-67399f038f28 |
| CV. Berkat Bintang Sejati | Staff Marketing Export | Jakarta Selatan, DKI Jakarta | 74 | https://glints.com/id/opportunities/jobs/staff-marketing-export/c1413307-d707-4400-b778-798163b3722f |
| Korindo Group | Administration Sales | Pancoran, Jakarta Raya | 74 | https://id.jobstreet.com/id/job/94368723 |
| Shipping Officer | PPIC Officer | South Jakarta, Indonesia | 74 | https://www.kalibrr.com/c/kompas-gramedia/jobs/270904/ppic-officer-26 |
| PT Seiwa Logistics Indonesia | Finance Accounting Staff | Jakarta Timur, Jakarta Raya | 73 | https://id.jobstreet.com/id/job/94555532 |
| Dealls (YC W22) | HRIS Implementation & Customer Success Specialist | Jakarta Selatan | 70 | https://dealls.com/loker/hris-implementation-and-customer-success~dealls-yc-w22 |
| Operasional Impor | HCGA Staff | South Jakarta, Indonesia | 70 | https://www.kalibrr.com/c/waste4change-1/jobs/264184/hcga-staff |
| PT ARSIS NAWASENA AMERTA | Tender Officer | Jakarta Selatan, DKI Jakarta | 70 | https://glints.com/id/opportunities/jobs/tender-officer/3dee9adc-37bb-4090-b86b-e625e987762a |
| PT Garudafood Putra Putri Jaya | Inventory Optimization Officer (Modern Trade Channel) | Jakarta Selatan, Jakarta Raya | 70 | https://id.jobstreet.com/id/job/94551335 |
| PT LOGISTEED Indonesia | Transport Management Staff | Jakarta Selatan, Jakarta Raya | 70 | https://id.jobstreet.com/id/job/94496255 |
| PT Suzuki Indomobil Motor | Corporate Planning Staff | Jakarta Timur, Jakarta Raya | 70 | https://id.jobstreet.com/id/job/94512683 |
| PT Yapindo Transportama (PCP Express) | Business Process Control Specialist | Jakarta Timur, DKI Jakarta | 70 | https://glints.com/id/opportunities/jobs/business-process-control-specialist/c174720d-7256-4704-b89b-f1ec3cd2c8c0 |
| PT. AKASHA WIRA INTERNATIONAL,Tbk. | Procurement Officer (Marketing, Event & Merchandise) | Jagakarsa, Jakarta Selatan | 70 | https://glints.com/id/opportunities/jobs/procurement-officer-marketing-event-and-merchandise/ee2ecd7c-fb86-4a2f-9b92-4d4c9bc1e3ea |
| PT Darma Sarana Niaga | Marketing Communication (Marcomm) | Setiabudi, Jakarta Selatan | 68 | https://glints.com/id/opportunities/jobs/marketing-communication-marcomm/7e0160cd-4a0b-4fe7-a2a7-75a8fa8b21a6 |
| PT Hogo Shipping Indonesia | Sales Logistik (Freight Forwarder) | Jakarta Timur, Jakarta Raya | 68 | https://id.jobstreet.com/id/job/94385658 |
| PT Visi Logistik Indonesia | SALES LOGISTIK B2B | Jakarta Timur, DKI Jakarta | 68 | https://glints.com/id/opportunities/jobs/sales-logistik-b2b/74dd4c69-9de3-4729-9ad9-8c9f978708cf |
| CV Sumber Alodie Utama | Driver | Jakarta Timur, DKI Jakarta | 67 | https://glints.com/id/opportunities/jobs/driver/9498e6ea-ae20-49e1-9be4-13f0e1eeb404 |
| Hang Tuah | Marketing Communication – Operational Officer | Setiabudi, Jakarta Selatan | 67 | https://glints.com/id/opportunities/jobs/marketing-communication-operational-officer/6bc9ea02-7d88-49ad-872a-31a75feaf76a |
| LUHUR SATRIA SEJATI KENCANA | DRIVER TAXI LISTRIK | Jakarta Timur, DKI Jakarta | 67 | https://glints.com/id/opportunities/jobs/driver-taxi-listrik/21cdcdd0-85b5-4c18-afe5-90c79b7849c9 |
| PT ALADDIN INDONESIA | Sales Representative & Administrasi | Jakarta Timur, DKI Jakarta | 67 | https://glints.com/id/opportunities/jobs/sales-representative-and-administrasi/231e9243-4b97-498a-bb9f-b1b31bdca313 |
| PT Talenta Eksekutif Asia | Ocean Freight Sales Asst. Mgr (Logistics) Chinese Speaker (#642) | Setiabudi, Jakarta Selatan | 67 | https://glints.com/id/opportunities/jobs/ocean-freight-sales-asst-mgr-logistics-chinese-speaker-642/b05d7af0-7f7f-453c-8bde-de3e52d676da |
| PT. Dutagriya Sarana | Admin Sales & Logistic (Maternity leave) | Kebayoran Baru, Jakarta Selatan | 67 | https://glints.com/id/opportunities/jobs/admin-sales-and-logistic-maternity-leave/74fee0b4-8efc-48c6-8e2a-c4445b5b208e |
| Logistics Staff | Audit Staff | South Jakarta, Indonesia | 66 | https://www.kalibrr.com/c/pt-bca-finance/jobs/270731/audit-staff-2 |
| Logistics Staff | HCGA Staff | South Jakarta, Indonesia | 66 | https://www.kalibrr.com/c/waste4change-1/jobs/264184/hcga-staff |
| Logistics Staff | Accounting Staff | South Jakarta, Indonesia | 66 | https://www.kalibrr.com/c/28grup/jobs/272213/accounting-staff-4 |
| PT ALTRAK 1978 | Parts Officer | Jakarta Selatan, Jakarta Raya | 66 | https://id.jobstreet.com/id/job/94608325 |
| PT CIPTA MAPAN LOGISTIK (LINC GROUP - member of PT LAUTAN LUAS, Tbk.) | VENDOR MANAGEMENT STAFF | Jakarta Selatan, Jakarta Raya | 66 | https://id.jobstreet.com/id/job/94604412 |
| PT Ueno Container Logistics | Sales Executive | Jakarta Selatan, DKI Jakarta | 66 | https://glints.com/id/opportunities/jobs/sales-executive/920689c7-06ea-4904-8bd4-34721d449b89 |
| Pt Baraka Sarana Tama | STAFF AUDIT | Jakarta Timur, DKI Jakarta | 66 | https://glints.com/id/opportunities/jobs/staff-audit/b9eabbeb-9061-4c63-b2b4-86fa56411e22 |
| Talenta Hutama Indonesia | Microsoft System Administrator | Kebayoran Baru, Jakarta Selatan | 66 | https://glints.com/id/opportunities/jobs/microsoft-system-administrator/cf9a0713-7b56-4ef5-9c45-88a0832bb5e1 |
| Bluebird Halim | GRATIS! LOWONGAN DRIVER ONLINE JAKARTA TIMUR, FULL DITRAINING | Jakarta Timur, DKI Jakarta | 65 | https://glints.com/id/opportunities/jobs/gratis-lowongan-driver-online-jakarta-timur-full-ditraining/dcf4f7b1-6f13-41c6-b53a-7dfd4f3824b5 |
| Cititrans | Staf Jalur | Mampang Prapatan, Jakarta Selatan | 65 | https://glints.com/id/opportunities/jobs/staf-jalur/f00193a8-bbd0-4f5d-b42e-789ba8754ad0 |
| PT ANGGARAKSA INTERNASIONAL MULTIMODA | Customer Service & Operations - Jakarta Selatan | Jakarta Selatan, Jakarta Raya | 65 | https://id.jobstreet.com/id/job/94543164 |
| PT Goautama Sinarbatuah | Admin Kapal | Jakarta Barat, Jakarta Raya | 65 | https://id.jobstreet.com/id/job/94567550 |
| PT Jaringan Operasional Bisnis (JOBID) | KURIR & DRIVER SPX-BEKASI,JAKARTA,KARAWANG | Jakarta Selatan, DKI Jakarta | 65 | https://glints.com/id/opportunities/jobs/kurir-and-driver-spx-bekasi-jakarta-karawang/fdb4d59c-6b81-4b93-b73b-6844f449d642 |
| PT Karis (Karyawan Indonesia Sejahtera) | Back-end Developer | Jakarta Timur, DKI Jakarta | 65 | https://glints.com/id/opportunities/jobs/back-end-developer/755501a2-13cd-4845-bf66-46c23ab677e0 |
| PT Karis (Karyawan Indonesia Sejahtera) | Internal Audit | Ciracas, Jakarta Timur | 65 | https://glints.com/id/opportunities/jobs/internal-audit/4584731e-0147-4b35-b770-9de9b5bc3dca |
| PT Rantai Dingin Asia | Transport Analyst Supervisor | Jakarta Timur, DKI Jakarta | 65 | https://glints.com/id/opportunities/jobs/transport-analyst-supervisor/cd5a17fa-237e-4fa4-a768-ad789be5783e |
| Agent & Co (Contact Center Services) | Sales Officer - Jakarta Selatan | Kebayoran Baru, Jakarta Selatan | 64 | https://glints.com/id/opportunities/jobs/sales-officer-jakarta-selatan/410bf40f-8380-4e44-874b-8482de76f7b4 |
| College of Contract Management United Kingdom | Mail Server Administrator / IT Systems Engineer | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/mail-server-administrator-it-systems-engineer/68f099eb-9703-427e-bd84-6a4a7aa76ba9 |
| EBC Financial Group | KOL Channel Development Specialist | South Jakarta, Jakarta, Indonesia | 64 | https://id.linkedin.com/jobs/view/kol-channel-development-specialist-at-ebc-financial-group-4451613929 |
| EBC Financial Group | Business Support Executive - Trilingual | South Jakarta, Jakarta, Indonesia | 64 | https://id.linkedin.com/jobs/view/business-support-executive-trilingual-at-ebc-financial-group-4414477263 |
| Epilog Creative | Finance Officer | Kebayoran Lama, Jakarta Selatan | 64 | https://glints.com/id/opportunities/jobs/finance-officer/d93ddd00-3180-40a7-9b84-50b3db72bafb |
| Firda Fashion | Admin CS Tiktok | Tebet, Jakarta Selatan | 64 | https://glints.com/id/opportunities/jobs/admin-cs-tiktok/3a522795-a46c-433c-9a0a-756ffb82bbb7 |
| HEYMON AVE | Admin Finance & Operations | Cilandak, Jakarta Selatan | 64 | https://glints.com/id/opportunities/jobs/admin-finance-and-operations/d09abe39-d7bf-4e13-9fcc-957703cd54b7 |
| Indonesia International Institute For Life Sciences | Social Media Officer | Jakarta Timur, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/social-media-officer/58d20e28-8ff2-4073-8f7b-4e28af58e882 |
| Indonesia Stock Exchange | Information Security Officer | Jakarta Selatan, Indonesia | 64 | https://www.kalibrr.com/c/indonesia-stock-exchange/jobs/272230/information-security-officer |
| Kumparan | Brand Communication Officer | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/brand-communication-officer/8cda6bd6-b4b2-44f5-b529-d4399dff8f02 |
| LSP Gatensi Karya Konstruksi | Admin Sertifikasi | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/admin-sertifikasi/73f0c36a-1bab-4e11-bfe4-9f0f58414834 |
| Laluna Flowers | Admin Sales | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/admin-sales/57e09ed3-ba7e-43df-96d5-030a66e5a57f |
| Lecker's Playground | Kitchen Staff | Mampang Prapatan, Jakarta Selatan | 64 | https://glints.com/id/opportunities/jobs/kitchen-staff/a7a0cfc5-9d1e-4f35-95a3-1e0050f73a88 |
| Marga Nusantara Jaya | Demand Planning Officer | East Jakarta, Indonesia | 64 | https://www.kalibrr.com/c/mnj/jobs/272297/demand-planning-officer |
| Meratus Group | Commercial Specialist | South Jakarta, Jakarta, Indonesia | 64 | https://id.linkedin.com/jobs/view/commercial-specialist-at-meratus-group-4462597289 |
| Mumustore | Legal Officer | Jakarta Timur, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/legal-officer/44d40c61-fe3b-4f7c-888e-30ae0093a83c |
| OttoDigital Group | Compliance Officer | Jakarta Selatan, Indonesia | 64 | https://www.kalibrr.com/c/otto-digital/jobs/271788/compliance-officer |
| PT Casa Decorindo | HRD Staff | Jakarta Timur, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/hrd-staff/f57d506c-ca99-4e1c-87b0-d8a4eb4150e5 |
| PT Drivexo Hub Indonesia | Sales Staff | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/sales-staff/44140f1d-ccc0-4b04-b404-c89b6c9aa0d5 |
| PT Genius Partners Indonesia | Guest Relations Officer | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/guest-relations-officer/ca82eb06-7dc9-4e77-9001-5c70a6b3bb52 |
| PT Inovasi Informatika Indonesia | PostgreSQL Database Administrator | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/postgresql-database-administrator/97f696c6-3a28-41db-8ce0-1cc30d6253df |
| PT Japan Asia Consultants | VISA Staff | Jakarta Selatan, Jakarta Raya | 64 | https://id.jobstreet.com/id/job/94365806 |
| PT Kalbe Farma, Tbk | Legal Officer | East Jakarta, Jakarta, Indonesia | 64 | https://id.linkedin.com/jobs/view/legal-officer-at-pt-kalbe-farma-tbk-4464876372 |
| PT Kalbe Farma, Tbk | Organizational Development Specialist | East Jakarta, Jakarta, Indonesia | 64 | https://id.linkedin.com/jobs/view/organizational-development-specialist-at-pt-kalbe-farma-tbk-4462952211 |
| PT Mekar Investama Teknologi | Accounting Officer | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/accounting-officer/977fa6d3-da4e-4411-b680-72290e8a1713 |
| PT NTT Indonesia Technology | Tax Admin | Tebet, Jakarta Selatan | 64 | https://glints.com/id/opportunities/jobs/tax-admin/c4ab8c9c-1c4b-4c77-b260-6d78220f26a3 |
| PT Nagapasa Nusantara Grup | Staff HRD | Kebayoran Baru, Jakarta Selatan | 64 | https://glints.com/id/opportunities/jobs/staff-hrd/238cb7a9-9b55-468c-b03b-1a40ea98ca2e |
| PT Niterra Mobility Indonesia | Sales Staff | Ciracas, Jakarta Timur | 64 | https://glints.com/id/opportunities/jobs/sales-staff/027b0b8e-f8aa-4917-bba1-5f12b0902eb2 |
| PT PETRO ONE INDONESIA | Sales Admin | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/sales-admin/f3d32bbd-7336-43cf-b8ec-624a43e95846 |
| PT Pacific Niaga Pratama | Admin Coach | Jakarta Timur, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/admin-coach/52be8660-a1a4-496f-9bdd-59190c0e278f |
| PT Stars Global Resources Indonesia | Officer Catalouger & Demand Formulator | South Jakarta, Indonesia | 64 | https://www.kalibrr.com/c/pt-stars-global-resources-indonesia/jobs/272249/officer-catalouger-demand-formulator |
| PT TIBEKA LOGISTIK INDONESIA (Waresix) | Business Development Executive | Jakarta Selatan, Indonesia | 64 | https://www.kalibrr.com/c/pt-tibeka-logistik-indonesia-waresix/jobs/271439/business-development-executive-3 |
| PT Talenta Eksekutif Asia | Translator & Administrative Assistant (Chinese English Indonesian) | Pancoran Mas, West Java, Indonesia | 64 | https://id.linkedin.com/jobs/view/translator-administrative-assistant-chinese-english-indonesian-at-pt-talenta-eksekutif-asia-4463236821 |
| PT. CHUBB LIFE INSURANCE INDONESIA | Anti-Money Laundering Officer | Setiabudi, Jakarta Selatan | 64 | https://glints.com/id/opportunities/jobs/anti-money-laundering-officer/3bd36584-792a-4587-b6f3-2b0bdfecd923 |
| PT. Daewoong Group Indonesia | Regulatory Affairs Staff | Jakarta Selatan, Jakarta Raya | 64 | https://id.jobstreet.com/id/job/94555371 |
| PT. Indomobil Finance Indonesia (IMFI) | Operation Finance Staff | Jakarta Timur, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/operation-finance-staff/af129ee1-b9f2-4e19-b189-82ff38741096 |
| PT. Permodalan Nasional Madani (Persero) | ESG Officer | South Jakarta, Jakarta, Indonesia | 64 | https://id.linkedin.com/jobs/view/esg-officer-at-pt-permodalan-nasional-madani-persero-4462567668 |
| PT. SUVARNA LAND | Civil staff | Jakarta Timur, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/civil-staff/a799b252-3459-4d11-8b84-1ab414fc4530 |
| PT. Sinar Mitra Sepadan Finance (SMS Finance) | Litigation Officer | South Jakarta, Indonesia | 64 | https://www.kalibrr.com/c/pt-sinar-mitra-sepadan-finance-smsfinance/jobs/270621/litigation-officer-6 |
| PT. Telexindo Bizmart | Environmental Admin Support | Setiabudi, Jakarta Selatan | 64 | https://glints.com/id/opportunities/jobs/environmental-admin-support/8c5b8586-16d2-410e-bc89-8cce37672abc |
| PT. Tesco Indomaritim | Sales Senior Executive | South Jakarta, Indonesia | 64 | https://www.kalibrr.com/c/pt-tesco-indomaritim/jobs/270060/sales-senior-executive |
| PT. Transafe Dharma Persada | Staff Marketing | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/staff-marketing/386870ad-dc81-40d3-80a1-775f9e268835 |
| PT. Wijara Nagatsupazki | Junior Finance & Accounting Officer | Jakarta Timur, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/junior-finance-and-accounting-officer/5a8916cb-cccb-4172-87e2-fe58ff62c2cf |
| Prismas Jamintara | GA Senior Staff | South Jakarta, Indonesia | 64 | https://www.kalibrr.com/c/prismas-jamintara/jobs/271900/ga-senior-staff |
| Prismas Jamintara | B2B Sales Executive | South Jakarta, Indonesia | 64 | https://www.kalibrr.com/c/prismas-jamintara/jobs/267960/b2b-sales-executive |
| Pt IDPay Asia Jaya | Legal Officer | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/legal-officer/a7538ddd-893a-4e47-9563-44224729927b |
| Pt Linkit360 | Staff AR | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/staff-ar/0d4b9f94-5d7d-46ea-ac0a-333f0c6e19ef |
| Pt Linkit360 | Ads Specialist | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/ads-specialist/d3498881-fae0-4de4-a371-512952f57d6b |
| Pt. Empore Hezer Tama | IT Compliance Officer | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/it-compliance-officer/208a8b75-325b-4b2e-bdbc-0ffe17892683 |
| Pt. Panen Maya | Social Media Officer | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/social-media-officer/ef106122-04c8-4d95-a3c2-488c98ba81f6 |
| RecruitFirst | Staff Maintenance/ Staff FMSGA | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/staff-maintenance-staff-fmsga/ca4bd613-941a-4016-900f-fd6a46cfb7a8 |
| Sembilan Kreasi Indonesia | Admin Merchandise | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/admin-merchandise/88cbb183-4fa2-40f6-8f9c-0f79962b994d |
| Taewoong Logistics Co., Ltd. | Sales Marketing Executive | South Jakarta, Jakarta, Indonesia | 64 | https://id.linkedin.com/jobs/view/sales-marketing-executive-at-taewoong-logistics-co-ltd-4458865518 |
| WOM Finance (Jakarta Timur) | CREDIT MARKETING OFFICER MOTOR BARU | Jakarta Timur, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/credit-marketing-officer-motor-baru/872de6a9-ce52-494d-9c48-104856590a73 |
| WOM Finance (Jakarta Timur) | CREDIT MARKETING OFFICER SYARIAH (EMASKU DAN HAJIKU) | Duren Sawit, Jakarta Timur | 64 | https://glints.com/id/opportunities/jobs/credit-marketing-officer-syariah-emasku-dan-hajiku/549610f1-0224-466a-8846-b56bc0f0f4a8 |
| Wesco | Administrator - Operations | South Jakarta, Jakarta, Indonesia | 64 | https://id.linkedin.com/jobs/view/administrator-operations-at-wesco-4464097015 |
| YAYASAN INSPIRASI SEMESTA NAGARI | Legal Staff | Jakarta Selatan, DKI Jakarta | 64 | https://glints.com/id/opportunities/jobs/legal-staff/041de50b-c50c-4cca-91a8-389688945061 |
| (tidak dicantumkan) | STAFF PEMBELIAN | Jakarta Selatan, Jakarta Raya | 63 | https://id.jobstreet.com/id/job/94452998 |
| Koperasi Jasa Karyawan PT. CIMB Niaga Auto Finance Sejahtera | Credit Marketing Officer & Field Collection Kalimalang | Jakarta Timur, DKI Jakarta | 63 | https://glints.com/id/opportunities/jobs/credit-marketing-officer-and-field-collection-kalimalang/d5f5004d-49fb-493e-9d98-06dd9f888a31 |
| PT Virya Hasil Bhumi | Operations Specialist | Jakarta Selatan, Jakarta Raya | 63 | https://id.jobstreet.com/id/job/94430049 |
| FACETOLOGY | Demand Planner Senior Specialist | Jakarta Selatan | 62 | https://dealls.com/loker/demand-planner-sr-specialist-1~facetology |
| PT Utama Globalindo Cargo | SALES EXECUTIVE | Jakarta Selatan, DKI Jakarta | 62 | https://glints.com/id/opportunities/jobs/sales-executive/8f18ac76-8dca-428e-8338-d069cd94485b |
| J&T Cargo Indonesia (PT Global Yimi Cargo) | EDI Staff | Jakarta Utara, DKI Jakarta | 61 | https://glints.com/id/opportunities/jobs/edi-staff/5168f7ee-86e5-4f35-afb2-42b1a7ff47c0 |
| Logistics Staff | Customer Service | South Jakarta, Indonesia | 61 | https://www.kalibrr.com/c/kst/jobs/268004/customer-service-9 |
| PT Travira Air | STORE KEEPER | Jakarta Timur, Jakarta Raya | 61 | https://id.jobstreet.com/id/job/94606373 |
| Papandayan Cargo | General Affair | Duren Sawit, Jakarta Timur | 61 | https://glints.com/id/opportunities/jobs/general-affair/0011a36a-9ee4-4931-a0a0-52d210d3d58e |
| AKRUA Consulting | Tax Staff | Mampang Prapatan, Jakarta Selatan | 60 | https://glints.com/id/opportunities/jobs/tax-staff/259bca79-15df-421f-8002-9d2930f8c840 |
| B Clinic Slimming & Aesthetic | Business Operation Officer | Kebayoran Lama, Jakarta Selatan | 60 | https://glints.com/id/opportunities/jobs/business-operation-officer/8cc13cf6-139e-4e35-9ab2-1b49dc495f7e |
| CV. MILLE EKSPRES INDONESIA | Sales Consultant (Pengiriman Import) | Kembangan, Jakarta Barat | 60 | https://glints.com/id/opportunities/jobs/sales-consultant-pengiriman-import/5dae10ea-03b8-4f64-b7f1-20618a8b5d53 |
| Global Putra International, PT | Corporate Marketing - Freight Forwarding | Jakarta Pusat, Jakarta Raya | 60 | https://id.jobstreet.com/id/job/94571390 |
| Hukumonline.com | IT - Project Management Officer | Pasar Minggu, Jakarta Selatan | 60 | https://glints.com/id/opportunities/jobs/it-project-management-officer/dc0b3da8-4675-49df-b7b9-e00502b38afb |
| Kepabeanan Customs | Customer Service | Jakarta Barat, Indonesia | 60 | https://www.kalibrr.com/c/kst/jobs/268004/customer-service-9 |
| Kitabisa | Staff Business & Admin Support Bancassurance | South Jakarta, Indonesia | 60 | https://www.kalibrr.com/c/kitabisa-com/jobs/271229/staff-business-admin-support-bancassurance |

## Dikecualikan otomatis (tidak dilamar)

| Perusahaan | Posisi | Lokasi | Skor | Alasan | URL |
|---|---|---|---|---|---|
| Precision Logistik International (Cakung) | EXPORT IMPORT STAFF | Jakarta Timur, Jakarta Raya | 100 | nama perusahaan/area menyebut lokasi di luar cakupan (Precision Logistik International (Cakung)) | https://id.jobstreet.com/id/job/94570097 |
| Pt. Sinotrans Csc Indonesia | Freight Forwarding Staff | Jakarta Selatan, DKI Jakarta | 100 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/freight-forwarding-staff/e51a96bc-c6cf-4d0b-bbc5-a7a8e6309109 |
| Batu Karang Group | Shipping Operation Staff | Jakarta Selatan, Jakarta Raya | 96 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94109682 |
| PT CENTURY DISTRIBUTION SYSTEMS INDONESIA | EXPORT STAFF (Sea Freight) | Jakarta Selatan, Jakarta Raya | 96 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94042343 |
| PT. Henwa Internasional Logistik | Staff Document Export Import | Jakarta Selatan, Jakarta Raya | 96 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94135415 |
| PT Evergreen Shipping Agency Indonesia | CUSTOMER SERVICE EXPORT | Jakarta Selatan, Jakarta Raya | 91 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94042888 |
| PT F1 Logix Indonesia | Export Import Intern | Jakarta Selatan, DKI Jakarta | 88 | internship disyaratkan | https://glints.com/id/opportunities/jobs/export-import-intern/88e2c4d5-1862-4625-b0c5-ed9669b84b79 |
| Pt. Sinotrans Csc Indonesia | Project Logistics Staff (Project Cargo) | Setiabudi, Jakarta Selatan | 88 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/project-logistics-staff-project-cargo/1444f339-794b-44db-a11e-f2bcc652aabf |
| PT Ega Tekelindo Prima | PURCHASING IMPORT STAFF (Mandarin Speaker) | Jakarta Pusat, Jakarta Raya | 85 | mandarin disyaratkan | https://id.jobstreet.com/id/job/94580108 |
| PT Gree Electric Appliances Indonesia | Import Staff (Mandarin Speaker) | Jakarta Utara | 85 | mandarin disyaratkan | https://dealls.com/loker/import-staff-6~pt-gree-electric-appliances-indonesia |
| PT. Mitra Sinar Kedumas | IMPORT SPECIALIST - MANDARIN SPEAKER | Kelapa Gading, Jakarta Utara | 85 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/import-specialist-mandarin-speaker/abfc33d3-3a04-4543-96b2-f60db89531b3 |
| PT Indonesia Nusantara Logistik | TEAM LEADER FREELANCE FREIGHT FORWARDING (WFH/WFA) | Jakarta Timur, DKI Jakarta | 84 | part-time disyaratkan | https://glints.com/id/opportunities/jobs/team-leader-freelance-freight-forwarding-wfh-wfa/028ad30d-a1f4-4503-9e1f-dbc304b55042 |
| Al Izhar Pondok Labu | Senior Staff Purchasing/Procurement | Jakarta Selatan, Jakarta Raya | 81 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94047990 |
| JPA Recruitment | EXPORT IMPORT OFFICER MANDARIN (BISA MANDARIN LANGSUNG CHAT) | Penjaringan, Jakarta Utara | 81 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/export-import-officer-mandarin-bisa-mandarin-langsung-chat/4d36fc6a-2c8d-4d6e-bae8-4c983e72f541 |
| PT AWOT GLOBAL LOGISTICS INDONESIA | Ocean Export Manager | Jakarta Selatan, Jakarta Raya | 81 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94122901 |
| PT Anekatrans Persada Indonesia | MOVING OPERATION STAFF (EXPORT - IMPORT) | Jakarta Raya | 81 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94079060 |
| PT KMI Wire and Cable Tbk | Export Import Staff | Cakung, Jakarta Raya | 81 | lokasi di luar cakupan (Cakung, Jakarta Raya) | https://id.jobstreet.com/id/job/94212032 |
| PT. MAG TRADA INDONESIA | Vice GM Assistant for Warehouse & Export Import (Mandarin Speaker) | Jakarta Selatan, Jakarta Raya | 80 | mandarin disyaratkan | https://id.jobstreet.com/id/job/94515309 |
| PT. Riya Pasifik Nabati | PROCUREMENT MANDARIN | Kebayoran Baru, Jakarta Selatan | 80 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/procurement-mandarin/51b2cf38-1bd8-4934-b569-4ed4a147e301 |
| Wilmar Group | Supply Chain & Logistic Supervisor | Jakarta Selatan, Jakarta Raya | 80 | mandarin disyaratkan | https://id.jobstreet.com/id/job/94354020 |
| PT Bimaruna Jaya (Korindo Group) | STAFF INVOICE (Forwarding) | Cakung, Jakarta Raya | 78 | lokasi di luar cakupan (Cakung, Jakarta Raya) | https://id.jobstreet.com/id/job/94341170 |
| Sispo | Warehouse & Operations Staff | Pancoran, Jakarta Selatan | 78 | part-time disyaratkan | https://glints.com/id/opportunities/jobs/warehouse-and-operations-staff/3f5dc431-031e-4675-bdd2-d9803af5e625 |
| J&T Cargo Indonesia (PT Global Yimi Cargo) | Export Import Staff (Mandarin Speaker) | Jakarta Utara, DKI Jakarta | 77 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/export-import-staff-mandarin-speaker/5a6fb4db-3f07-421c-8a45-22633b56306c |
| PT. ULAM NUSANTARA ABADI | EXPORT SPV /  EXPORT ASST MANAGER | Jakarta Selatan, DKI Jakarta | 77 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/export-spv-export-asst-manager/cab6f650-6d73-46b0-99ee-9652e73c85ee |
| PT Darya Varia Laboratoria, Tbk | Internship - Material Planning (Supply Chain) | Jakarta Selatan, Jakarta Raya | 76 | internship disyaratkan; lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94055514 |
| PT Translog Bumi Indonesia | CS IMPORT FREIGHT FORWARDING | Cipayung, Jakarta Raya | 76 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/93996568 |
| Dental Theory Clinic | Staff Administrasi | Cakung, Jakarta Timur | 75 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/staff-administrasi/9edb08a1-e45b-4864-8c8b-6045eec98cd9 |
| Murotech Indonesia, PT | Staff Export - Import | West Karawang, West Java, Indonesia | 75 | lokasi di luar cakupan (West Karawang, West Java, Indonesia) | https://id.linkedin.com/jobs/view/staff-export-import-at-murotech-indonesia-pt-4462201197 |
| PT Indo Taichen Textile Industry | Export Import Staff | Tangerang, Banten | 75 | lokasi di luar cakupan (Tangerang, Banten) | https://id.jobstreet.com/id/job/94543254 |
| PT TIANSHI INDONESIA LOGISTICS | Finance & Accounting Staff Logistics | Jakarta Selatan, Jakarta Raya | 75 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94075339 |
| PT Wahyu Abadi | Purchasing Senior Officer | Jakarta Selatan, Jakarta Raya | 75 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94055529 |
| PT YOFC International Indonesia | Staff Logistic - Export Import | Karawang, Jawa Barat | 75 | lokasi di luar cakupan (Karawang, Jawa Barat) | https://id.jobstreet.com/id/job/94410501 |
| Haniori Jaya | ADMIN DOKUMEN IMPORT | Jakarta Barat, Jakarta Raya | 74 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94043256 |
| Logisly | Control Tower Exim (Cakung) | Cakung, Jakarta, Indonesia | 74 | lokasi di luar cakupan (Cakung, Jakarta, Indonesia) | https://id.linkedin.com/jobs/view/control-tower-exim-cakung-at-logisly-4463808226 |
| PT Kuliner Kreasindo Inovasi | Freelance Packing Gudang | Cipayung, Jakarta Timur | 74 | part-time disyaratkan | https://glints.com/id/opportunities/jobs/freelance-packing-gudang/3f335716-e77a-470e-a363-7a1e28264ae0 |
| Sinar Mas Agribusiness and Food | Procurement Intern | Jakarta Selatan | 74 | internship disyaratkan | https://dealls.com/loker/procurement-fertilizer-and-fuel-energy~pt-smart-tbk |
| PT Bimaruna Jaya (Korindo Group) | PRICING (CS) Forwarding Export | Cakung, Jakarta Raya | 73 | lokasi di luar cakupan (Cakung, Jakarta Raya) | https://id.jobstreet.com/id/job/94452499 |
| PT EGI RESOURCES | Purchasing, Procrurement, expeditor Junior Manager | Jakarta Selatan, Jakarta Raya | 73 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94064127 |
| PT. Aneka Segar Makmur | SUPPLY CHAIN & WAREHOUSE | Cakung, Jakarta Timur | 73 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/supply-chain-and-warehouse/00fb2fda-ba79-48d2-9137-57483df9b289 |
| Vilo | Part Timer Driver Logistik | Jakarta Selatan, DKI Jakarta | 73 | part-time disyaratkan | https://glints.com/id/opportunities/jobs/part-timer-driver-logistik/f63f3d1f-2ae6-4c87-9093-4ed0cf12d109 |
| Anteraja | Intern Procurement & Vendor Management | Jakarta Selatan | 72 | internship disyaratkan | https://dealls.com/loker/intern-procurement-and-vendor-management~anteraja |
| PT MAG Trada Indonesia | GM Assistant for Warehouse & Regulatory Dept (Mandarin Speaker) | Jakarta Selatan, DKI Jakarta | 72 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/gm-assistant-for-warehouse-and-regulatory-dept-mandarin-speaker/81e8b123-4744-4432-86f7-ee5ea4d85cea |
| PT Catur Mitra Sejati Sentosa ( Mitra10 ) | Import Specialist | Tangerang, Banten | 71 | lokasi di luar cakupan (Tangerang, Banten) | https://id.jobstreet.com/id/job/94491985 |
| PT. Berkat Citrani Mitra Sejati | PURCHASING & IMPORT STAFF | Bekasi, Jawa Barat | 71 | lowongan ditandai segera ditutup/closed; lokasi di luar cakupan (Bekasi, Jawa Barat) | https://id.jobstreet.com/id/job/94000807 |
| Cikarang Inland Port, Cikarang | Supervisor Logistic Solution (PPJK) | Cikarang | 70 | lokasi di luar cakupan (Cikarang) | https://id.jobstreet.com/id/job/94566027 |
| DHL Supply Chain | Transport Operation Executive (Mandarin Speaker) | DHL Supply Chain | Jakarta, Indonesia | 70 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/transport-operation-executive-mandarin-speaker-dhl-supply-chain-at-dhl-supply-chain-4462355987 |
| PT Askara Internal | Exim Leader | Bekasi, Jawa Barat | 70 | lokasi di luar cakupan (Bekasi, Jawa Barat) | https://id.jobstreet.com/id/job/94415326 |
| PT Lyus Jaya Sentosa | PURCHASING STAFF | Cakung, Jakarta Timur | 70 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/purchasing-staff/3c5afc90-0402-4571-96fa-9557baeed0cb |
| PT Frina Lestari Nusantara (FLN) | EXIM Staff | North Cikarang, West Java, Indonesia | 69 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (North Cikarang, West Java, Indonesia) | https://id.linkedin.com/jobs/view/exim-staff-at-pt-frina-lestari-nusantara-fln-4463243809 |
| PT Multi Citra Rasa | EXIM Specialist | Cibitung, Jawa Barat | 69 | lokasi di luar allowlist dan skor <70 | https://id.jobstreet.com/id/job/94336246 |
| SF Indonesia | Logistics Sales & Operation Supervisor (Mandarin Speaker) | South Jakarta, Jakarta, Indonesia | 69 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/logistics-sales-operation-supervisor-mandarin-speaker-at-sf-indonesia-4462791462 |
| PT Asietex Sinar Indopratama | STAFF EXIM | Cikampek, Jawa Barat | 68 | lokasi di luar allowlist dan skor <70 | https://id.jobstreet.com/id/job/94576960 |
| PT Mejuso Marga Multidaya | admin gudang | Pulogadung, Jakarta Timur | 68 | lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/admin-gudang/175e4d24-fac3-45af-9840-76dcf225b3d3 |
| PT Graha Karya Informasi | Document Filing Intern | Jakarta Selatan, DKI Jakarta | 67 | internship disyaratkan | https://glints.com/id/opportunities/jobs/document-filing-intern/bc5767fb-c0c9-4c80-a58e-1ff4cd5efe34 |
| PT SURYA ABADI JAYATRANS | Marketing Freight Forwarding | Cakung, Jakarta Timur | 67 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/marketing-freight-forwarding/a6c5cce9-fdac-4da0-8946-e6da4cad2347 |
| PT. Asiatrust Technovima Qualiti | Magang - Procurement | Pancoran, Jakarta Selatan | 67 | internship disyaratkan | https://glints.com/id/opportunities/jobs/magang-procurement/c45591db-9665-4167-997d-908945cb053f |
| (tidak dicantumkan) | Logistic Officer | Jakarta Utara, Jakarta Raya | 66 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94092269 |
| PT Anugerah Citra Walet Indonesia | SPV Export Import 进出口主管 | Kabupaten Bogor, Jawa Barat | 66 | mandarin disyaratkan; lowongan ditandai segera ditutup/closed; lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kabupaten Bogor, Jawa Barat) | https://id.jobstreet.com/id/job/94135102 |
| PT Matsya Qualitas Indonesia | Supply Chain Specialist | Jakarta Utara, Jakarta Raya | 66 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94017302 |
| PT. Evo Manufacturing Indonesia | Export Import Supervisor | Palembang, Indonesia | 66 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/269368/export-import-supervisor |
| PT. Laysander Technology | Purchasing Import | Tangerang, Indonesia | 66 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/pt-laysander-technology/jobs/271945/purchasing-import |
| Pt. Tiga Pilar Familia | Regulatory Affairs & Export Import Compliance Manager | Jakarta Utara, DKI Jakarta | 66 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/regulatory-affairs-and-export-import-compliance-manager/5ee789b8-8745-4c42-b8fd-95a60b4ff566 |
| PT Cipta Krida Bahari | Lead of Warehouse Jakarta | Cakung, Jakarta Raya | 65 | lokasi di luar cakupan (Cakung, Jakarta Raya) | https://id.jobstreet.com/id/job/94542091 |
| PT. KIMIA FARMA, TBK | Internship Logistic & Transportation - Kimia Farma Trading & Distribution (KFTD) | Jakarta Metropolitan Area | 65 | internship disyaratkan | https://id.linkedin.com/jobs/view/internship-logistic-transportation-kimia-farma-trading-distribution-kftd-at-pt-kimia-farma-tbk-4465644092 |
| PT. SIRKA INTEGRA MEDIKA | Procurement Intern | Kebayoran Baru, Jakarta Selatan | 65 | internship disyaratkan | https://glints.com/id/opportunities/jobs/procurement-intern/bf116f31-f073-466b-b3e1-c0178d26a5c3 |
| BLUE OCEAN NETWORK | Bisnis Administrasi Asuransi | Jakarta Utara, DKI Jakarta | 64 | part-time disyaratkan | https://glints.com/id/opportunities/jobs/bisnis-administrasi-asuransi/616a9444-bfbe-492b-bdfc-4de743b9aa0c |
| Baro Jaya Indonesia | Executive Assistant & Office Admin Staff | Cakung, Jakarta Timur | 64 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/executive-assistant-and-office-admin-staff/46964b71-6dc9-4853-8482-765cd535bf71 |
| Cairo Food | Staff Accounting & Tax | Pulogadung, Jakarta Timur | 64 | lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/staff-accounting-and-tax/70024c70-2d8e-44fc-bf44-390821d16917 |
| Dea Mirabelle | Admin Gudang | Cakung, Jakarta Timur | 64 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/admin-gudang/666f9785-6c99-42ee-b17d-8ef895a7e6c0 |
| FedEx | Bonded Zone Clearance - Intern | Tangerang, Banten, Indonesia | 64 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/bonded-zone-clearance-intern-at-fedex-4453683037 |
| Lebry | Staff Operasional Paruh Waktu (Part-Time) | Jakarta Selatan, DKI Jakarta | 64 | part-time disyaratkan | https://glints.com/id/opportunities/jobs/staff-operasional-paruh-waktu-part-time/b8aaff47-f287-4b9c-91a9-c22c606f1e5e |
| Mediaini | Admin Kantor (MAGANG) | Cilandak, Jakarta Selatan | 64 | internship disyaratkan | https://glints.com/id/opportunities/jobs/admin-kantor-magang/4dd6715b-6578-4ae6-a9e0-6a3beef80f33 |
| PT KUNKWAN MANDARIN INDONESIA | Brand Officer | Jakarta Selatan, DKI Jakarta | 64 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/brand-officer/f232da8b-fefb-45f4-a086-a9d3ac587cc9 |
| PT Sen Karya Cemerlang | Purchasing Staff (Mandarin Speaker) | Cengkareng, Jakarta, Indonesia | 64 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/purchasing-staff-mandarin-speaker-at-pt-sen-karya-cemerlang-4462919473 |
| SF Indonesia | Mandarin Specialist (Express Industry) | South Jakarta, Jakarta, Indonesia | 64 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/mandarin-specialist-express-industry-at-sf-indonesia-4463233609 |
| XCMG Group | Purchasing Specialist (Mandarin Speaker) | North Jakarta, Jakarta, Indonesia | 64 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/purchasing-specialist-mandarin-speaker-at-xcmg-group-4454978145 |
| 海钡人力 HireBox Human Resource | Administrasi mandarin speaker 行政 | Jakarta Metropolitan Area | 64 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/administrasi-mandarin-speaker-%E8%A1%8C%E6%94%BF-at-%E6%B5%B7%E9%92%A1%E4%BA%BA%E5%8A%9B-hirebox-human-resource-4464839861 |
| 海钡人力 HireBox Human Resource | Administrasi Mandarin | Jakarta, Indonesia | 64 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/administrasi-mandarin-at-%E6%B5%B7%E9%92%A1%E4%BA%BA%E5%8A%9B-hirebox-human-resource-4464505126 |
| Mitra Dagang Madani | Internship Operasional Minimarket (Madani Mart) | Jakarta Selatan, DKI Jakarta | 63 | internship disyaratkan | https://glints.com/id/opportunities/jobs/internship-operasional-minimarket-madani-mart/20a24102-cd31-4247-a877-0eb1ebdd8e31 |
| PT Lestari Jaya Raya Group - LJR Logistics | Staff Paramedic | Cakung, Jakarta Timur | 63 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/staff-paramedic/ff7255a8-242b-422f-a003-3e6e812922c6 |
| PT Mutiara Asia Makmur | Purchasing Proyek | Pulogadung, Jakarta Timur | 63 | lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/purchasing-proyek/bdbcf3de-4659-4f58-8e01-5398697a1346 |
| Abc Express | Logistics Administration Intern | Jakarta Pusat, DKI Jakarta | 62 | internship disyaratkan | https://glints.com/id/opportunities/jobs/logistics-administration-intern/b7096753-af31-4709-b090-1f45c782cb34 |
| PT Sunxin Exim Indonesia | Legal Officer Mandarin Speaker | Jakarta Barat, DKI Jakarta | 61 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/legal-officer-mandarin-speaker/213c9080-1d43-44d6-927e-8381c80496e5 |
| PT. EAST INDO FAIR TRADING (YAVA) | Logistic Supervisor | Pulo Gadung, Jakarta Raya | 61 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94073736 |
| PT.AIMIX Group Indonesia | After-Sales & Inventory Coordinator | Jakarta Timur, Jakarta Raya | 61 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94054082 |
| W3GG | Part-Time: Logistics & Operation Crew Jabodetabek | Menteng, Jakarta Pusat | 61 | part-time disyaratkan | https://glints.com/id/opportunities/jobs/part-time-logistics-and-operation-crew-jabodetabek/5cdee2e5-4355-46c4-80b0-c3e156dcf7d6 |
| DHL Supply Chain | Transport Planner & Network Executive | DHL Supply Chain | Cikarang Barat, West Java, Indonesia | 60 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cikarang Barat, West Java, Indonesia) | https://id.linkedin.com/jobs/view/transport-planner-network-executive-dhl-supply-chain-at-dhl-supply-chain-4442996417 |
| PT Anugerah Tangkas Transportindo | Sales Support (Forwarding) | Jakarta Barat, DKI Jakarta | 60 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/sales-support-forwarding/23d85bc6-9672-42b3-b9cc-2f03de6d1f6a |
| PT. Mowilex | Logistics & Transportation Procurement Officer | Kecamatan Cikande, Banten, Indonesia | 60 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/logistics-transportation-procurement-officer-at-pt-mowilex-4458369571 |
| SF Indonesia | Customer Service Custom Clearance - Mandarin Speaker | Kota Tangerang, Banten, Indonesia | 60 | mandarin disyaratkan; lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/customer-service-custom-clearance-mandarin-speaker-at-sf-indonesia-4455486857 |
| Universitas Ciputra | Purchasing Officer (KOTA MAKASSAR) | Makassar | 60 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/purchasing-officer-12~universitas-ciputra-surabaya |
| Vectorlabs Indonesia | Import & Export Staff (Surabaya) | Surabaya | 60 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/export-and-import-staff-surabaya~vectorlabscoid |
| CV PLUS LESTARI RAKYAT | PURCHASING MANDARIN SPEACIALIST | Tanjung Priok, Jakarta Utara | 59 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/purchasing-mandarin-speacialist/a0e4b380-2138-41da-8827-c8374a87751d |
| J&T Express | Purchasing (Mandarin Speaker) | North Jakarta, Jakarta, Indonesia | 59 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/purchasing-mandarin-speaker-at-j-t-express-4459590391 |
| Marka Digital | Social Media Strategist | Cakung, Jakarta Timur | 59 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/social-media-strategist/49af0c56-d5c4-47eb-a003-0a74c2c49202 |
| PT Bank SMBC Indonesia Tbk | Financial Operations Control Intern | South Jakarta, Indonesia | 59 | internship disyaratkan; part-time disyaratkan | https://www.kalibrr.com/c/btpn/jobs/272143/financial-operations-control-intern |
| PT K Line Logistics Indonesia | Customer Service Air Export (Temporary for Maternity Leave) | Tangerang, Banten | 59 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten) | https://id.jobstreet.com/id/job/94607371 |
| PT Krama Yudha Ratu Motor | Manager Procurement | Cakung, Jakarta Timur | 59 | butuh pengalaman 10+ tahun; lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/manager-procurement/f6476fec-63f4-4820-9f5b-fe8970702653 |
| PT Kreasiboga Primatama | Staf PPIC | Cakung, Jakarta Timur | 59 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/staf-ppic/526e43c5-8c5d-475b-8992-7ed4925825f2 |
| PT Sigma Global Teknologi | Quality Assurance Intern | Setiabudi, Jakarta Selatan | 59 | internship disyaratkan | https://glints.com/id/opportunities/jobs/quality-assurance-intern/91524056-9bee-4f93-9d1e-8af341b25608 |
| PT Sinergi Performa Cipta | Factory Finance Manager - Supply Chain Finance Manufacturing | Jakarta Timur, DKI Jakarta | 59 | butuh pengalaman 10+ tahun | https://glints.com/id/opportunities/jobs/factory-finance-manager-supply-chain-finance-manufacturing/006cea3e-af38-454d-bbe1-d2f31cafa7a6 |
| Xingyun Group | Logistic Operations Supervisor (Mandarin Speaker) | North Jakarta, Jakarta, Indonesia | 59 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/logistic-operations-supervisor-mandarin-speaker-at-xingyun-group-4462131294 |
| Candea Studio | Admin | Jakarta Timur, DKI Jakarta | 57 | internship disyaratkan | https://glints.com/id/opportunities/jobs/admin/faf2fba2-03c5-439e-a1e2-d8b5bc999052 |
| Jakarta Teknologi Utama | Admin Sales E-commerce | Cakung, Jakarta Timur | 57 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/admin-sales-e-commerce/fcc7a25c-64a2-4ce7-ae9e-08e0f9bfebf7 |
| KMNC Group Rawamangun | STAFF HRD & LEGAL | Pulogadung, Jakarta Timur | 57 | lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/staff-hrd-and-legal/7b701465-d104-4a4c-aeb5-49913673c8c1 |
| Movus Technologies Indonesia | Sales Admin Internship | Cakung, Jakarta Timur | 57 | internship disyaratkan; lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/sales-admin-internship/1d8b7bbc-cd89-48d8-82f4-43d2ccb348eb |
| PT Gas Terus Asia | Admin Marketing Internship | Jakarta Timur, DKI Jakarta | 57 | internship disyaratkan | https://glints.com/id/opportunities/jobs/admin-marketing-internship/ec3eff25-bb9e-4710-9a73-fa6f04a2b211 |
| PT Karoten Asia Pasifik | Social Media Specialist | Pulogadung, Jakarta Timur | 57 | lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/social-media-specialist/a880b399-a5b0-455e-ad8a-d5b376f16adc |
| PT Karya Biru Inovasi (Birufinery) | Agronomy Sales Officer Jawa Tengah | Pulogadung, Jakarta Timur | 57 | lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/agronomy-sales-officer-jawa-tengah/64a6c7ad-c6f8-4333-b732-441b09aee42f |
| PT Smart Multi Finance | Personal Admin (Intern) | Pulogadung, Jakarta Timur | 57 | internship disyaratkan; lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/personal-admin-intern/4711951f-3f33-450b-9d3f-8e7dddcf36bd |
| PT Sunxin Exim Indonesia | Admin Mandarin | Jakarta Barat, DKI Jakarta | 57 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/admin-mandarin/a37749e6-a3b2-4cce-8ec3-27b75dadef68 |
| PT Talenta Eksekutif Asia | Air Freight Sales Manager (Logistics) (#646) | Jakarta Selatan, DKI Jakarta | 57 | butuh pengalaman 10+ tahun | https://glints.com/id/opportunities/jobs/air-freight-sales-manager-logistics-646/6487431d-472b-4c1c-ae43-6d34dddfef30 |
| PT Talenta Eksekutif Asia | Ocean Freight Sales Manager (Logistics) Surabaya (#644) | Jakarta Selatan, DKI Jakarta | 57 | butuh pengalaman 10+ tahun | https://glints.com/id/opportunities/jobs/ocean-freight-sales-manager-logistics-surabaya-644/b5a91ffa-3bd1-42bd-9970-902c78e5f6b8 |
| PT. Sakal Sopo Komunika | Admin Project Intern | Cilandak, Jakarta Selatan | 57 | internship disyaratkan | https://glints.com/id/opportunities/jobs/admin-project-intern/29114178-ed3e-479d-8f0f-72edcec4fa4f |
| PT.LIO ANUGRAH PERDANA | Finance,Tax & Admin | Pulogadung, Jakarta Timur | 57 | lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/finance-tax-and-admin/4f99de35-3340-4a68-a68b-58f5a165858d |
| Sinar Mas Agribusiness and Food | Procurement Logistics Intern | Jakarta Pusat | 57 | internship disyaratkan | https://dealls.com/loker/procurement-logistics-intern~pt-smart-tbk |
| Office skincare | Asisten mandarin/translator | Jakarta Selatan, DKI Jakarta | 56 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/asisten-mandarin-translator/388da621-8ca2-4635-a5d0-7de56b323317 |
| PT Belitang Panen Raya | Senior Accounting Staff | Cakung, Jakarta Timur | 56 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/senior-accounting-staff/509c4b9e-ee36-4eb1-8284-c3d305ee2307 |
| PT Tri Perkasa Express | Sales Marketing Freight Forwarding Export-Import | Jakarta Utara, Jakarta Raya | 56 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94096650 |
| PT VICTORY RETAILINDO | Staff Purchasing | Bekasi, Jawa Barat | 56 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, Jawa Barat) | https://id.jobstreet.com/id/job/94601844 |
| AICines Inc | Business Analytics | South Jakarta, Indonesia | 55 | internship disyaratkan | https://www.kalibrr.com/c/aicines-inc-1/jobs/271576/business-analytics |
| AICines Inc | Software QA Test Engineer | South Jakarta, Indonesia | 55 | internship disyaratkan | https://www.kalibrr.com/c/aicines-inc-1/jobs/271580/software-qa-test-engineer |
| AICines Inc | Software Development Engineering Web | South Jakarta, Indonesia | 55 | internship disyaratkan | https://www.kalibrr.com/c/aicines-inc-1/jobs/271579/software-development-engineering-web |
| Astro Technologies Indonesia | Procurement Intern | West Jakarta, Indonesia | 55 | internship disyaratkan | https://www.kalibrr.com/c/astro-technologies-indonesia/jobs/271686/procurement-intern-2 |
| Asuransi Astra | Asuransi Astra Internship Mahasiswa Aktif | South Jakarta, Indonesia | 55 | internship disyaratkan | https://www.kalibrr.com/c/pt-asuransi-astra-buana/jobs/269493/asuransi-astra-internship-mahasiswa-aktif |
| Hukumonline.com | Intern Customer Success | Pasar Minggu, Jakarta Selatan | 55 | internship disyaratkan | https://glints.com/id/opportunities/jobs/intern-customer-success/235f6e6e-a494-443a-a19d-4badd006e629 |
| PERSOL APAC | Freight Forwarding Sales Executive | Bekasi, West Java, Indonesia | 55 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/freight-forwarding-sales-executive-at-persol-apac-4463233565 |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Purchasing Mandarin Speaker | West Jakarta, Indonesia | 55 | mandarin disyaratkan | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/270422/purchasing-mandarin-speaker |
| PT Cipta Krida Bahari | Section Head Warehouse Jakarta | Cakung, Jakarta Raya | 55 | lokasi di luar cakupan (Cakung, Jakarta Raya) | https://id.jobstreet.com/id/job/94542519 |
| PT Krakatau Posco | Sales [Mandarin Speaker] | Jakarta Selatan, Indonesia | 55 | mandarin disyaratkan | https://www.kalibrr.com/c/pt-krakatau-posco/jobs/270039/sales-mandarin-speaker |
| The Arnott's Group | Warehouse & Logistic Team Leader | Bekasi, West Java, Indonesia | 55 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/warehouse-logistic-team-leader-at-the-arnott-s-group-4456852685 |
| Givaudan | Senior Warehouse Assistant | Depok, West Java, Indonesia | 54 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Depok, West Java, Indonesia) | https://id.linkedin.com/jobs/view/senior-warehouse-assistant-at-givaudan-4436325023 |
| Givaudan | Warehouse Assistant | Bekasi, West Java, Indonesia | 54 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/warehouse-assistant-at-givaudan-4463338335 |
| Global Talent Source | Custom Documentation Clerk (Authorized Economic Operator) | Cikarang Barat, West Java, Indonesia | 54 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cikarang Barat, West Java, Indonesia) | https://id.linkedin.com/jobs/view/custom-documentation-clerk-authorized-economic-operator-at-global-talent-source-4463322727 |
| Hempel A/S | Planning and Purchasing Executive | Bekasi, West Java, Indonesia | 54 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/planning-and-purchasing-executive-at-hempel-a-s-4438082078 |
| Itron, Inc. | Logistics Specialist | Cilamaya Wetan, West Java, Indonesia | 54 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/logistics-specialist-at-itron-inc-4465024565 |
| JPA Recruitment | Sales Logistik Mandarin | Jakarta Utara, DKI Jakarta | 54 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/sales-logistik-mandarin/235f46e2-c623-4819-a371-ed882aa4db04 |
| Oriental Sheet Piling/ArcelorMittal | Warehouse Operator | Tangerang, Banten, Indonesia | 54 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/warehouse-operator-at-oriental-sheet-piling-arcelormittal-4461149496 |
| PT Frina Lestari Nusantara (FLN) | Purchasing Staff | North Cikarang, West Java, Indonesia | 54 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (North Cikarang, West Java, Indonesia) | https://id.linkedin.com/jobs/view/purchasing-staff-at-pt-frina-lestari-nusantara-fln-4457677344 |
| PT PHC Indonesia | Purchasing Staff | Bekasi, West Java, Indonesia | 54 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/purchasing-staff-at-pt-phc-indonesia-4452991448 |
| PT. KARYA MEGAH INTERNUSA | KURIR MOTOR JNT EXPRESS ALL JAKARTA | Cakung, Jakarta Timur | 54 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/kurir-motor-jnt-express-all-jakarta/f832df13-d434-4643-a88a-a8ea7b262838 |
| Pt Sarwa Manggalla Raya | Operations & Supply Chain Intern | Jakarta Utara, DKI Jakarta | 54 | internship disyaratkan | https://glints.com/id/opportunities/jobs/operations-and-supply-chain-intern/4cd1c28d-6590-4448-b03f-527554c0a323 |
| Siloam Hospitals Group | Procurement Staff | Kecamatan Karawaci, Banten, Indonesia | 54 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/procurement-staff-at-siloam-hospitals-group-4463412887 |
| W3GG | W3GG Is Hiring: Part-Time Sales & Freelance Logistic | Jakarta, Indonesia | 54 | part-time disyaratkan | https://id.linkedin.com/jobs/view/w3gg-is-hiring-part-time-sales-freelance-logistic-at-w3gg-4446294566 |
| Daddy superclean | Administrator HR | Cakung, Jakarta Timur | 53 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/administrator-hr/121cb8c1-740c-4cdf-840c-fe9b0c16f924 |
| PT China Trading Indonesia | Internship Program (Mandarin Speaker) | Penjaringan, Jakarta Utara | 53 | mandarin disyaratkan; internship disyaratkan | https://glints.com/id/opportunities/jobs/internship-program-mandarin-speaker/752df701-05fc-46fe-a718-ba53b5278090 |
| PT Utamakan Usaha Aku | Admin Finance | Cakung, Jakarta Timur | 53 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/admin-finance/7f3fa73f-4823-4869-ae46-3bd853efb8a5 |
| PT. Dimensi Cipta Mandiri | Admin Finance | Cakung, Jakarta Timur | 53 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/admin-finance/d0a70cb4-e555-4ab0-bc88-ca434d6b9fb4 |
| RD Motorcars - Rayhan R*** | Admin Sales / Marketing | Jakarta Timur, DKI Jakarta | 53 | part-time disyaratkan | https://glints.com/id/opportunities/jobs/admin-sales-marketing/4be35a79-8df4-4942-829e-248b4ab7af3d |
| AIZEN INDONESIA | Product Operation Support Internship | Jakarta Selatan, DKI Jakarta | 52 | internship disyaratkan | https://glints.com/id/opportunities/jobs/product-operation-support-internship/ff480d5f-dff1-48c3-ac8e-6b227610604d |
| Mayomi | Family Massage & Wellness | General Affairs intern | Pasar Minggu, Jakarta Selatan | 52 | internship disyaratkan | https://glints.com/id/opportunities/jobs/general-affairs-intern/50e38224-7376-4ed2-888d-9f73803fc06d |
| Orang Tua Group | Warehouse Staff (Admin) - Serang | Serang | 52 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Serang) | https://dealls.com/loker/admin-staff-office-staff-admin-1~pt-cs2-pola-sehat |
| PT Asa Ren Global Nusantara | QA Engineer Intern | Jakarta Selatan, DKI Jakarta | 52 | internship disyaratkan | https://glints.com/id/opportunities/jobs/qa-engineer-intern/0d23d253-0c17-4ca9-ad60-4e05baf57ddc |
| PT Bhakti Satria Persada | Anggota Security | Pulogadung, Jakarta Timur | 52 | lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/anggota-security/a027e478-bde4-4fcd-a139-0ca22f27a6ae |
| PT DWI PRATAMA MANDIRI | Salesman | Pulogadung, Jakarta Timur | 52 | lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/salesman/97d63401-c9da-4e48-81aa-859d892d3d89 |
| PT Jelajah Tujuh Benua | Visa & Document Internship | Jakarta Barat, DKI Jakarta | 52 | internship disyaratkan | https://glints.com/id/opportunities/jobs/visa-and-document-internship/176f4a32-ec64-4180-83aa-1b28d588ecdd |
| PT Sunxin Exim Indonesia | Finance & Accounting TAX Mandarin Speaker | Jakarta Barat, DKI Jakarta | 52 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/finance-and-accounting-tax-mandarin-speaker/10d08331-0410-49a7-ad25-93072a44adae |
| Export Import Jakarta | Audit Staff | Palembang, Indonesia | 51 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-bca-finance/jobs/270731/audit-staff-2 |
| Export Import Staff | Audit Staff | Palembang, Indonesia | 51 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-bca-finance/jobs/270731/audit-staff-2 |
| Export Import Staff | HCGA Staff | Palembang, Indonesia | 51 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/waste4change-1/jobs/264184/hcga-staff |
| Export Import Staff | Accounting Staff | Palembang, Indonesia | 51 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/28grup/jobs/272213/accounting-staff-4 |
| Orang Tua Group | Logistic Supervisor - Karawang | Karawang Regency | 51 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Karawang Regency) | https://dealls.com/loker/logistic-supervisor-karawang~pt-cs2-pola-sehat |
| PT. Sinar Suria Mitragraha | Driver Direksi | Cakung, Jakarta Timur | 51 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/driver-direksi/d7d35fb8-0ea3-49e1-ac3a-8383574719f0 |
| PT. Smile Lab | Translator Mandarin | Jakarta Selatan, DKI Jakarta | 51 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/translator-mandarin/4ad4f704-37e6-4214-a2f1-b3977dd56d93 |
| Prima Citra Internusa | Crew Store | Pulogadung, Jakarta Timur | 51 | lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/crew-store/86c64bda-6386-4895-8295-67428bf9ed8d |
| Pt. Dua Berlian | IT SUPERVISOR | Pulogadung, Jakarta Timur | 51 | lokasi di luar cakupan (Pulogadung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/it-supervisor/bac813c1-2917-4a72-82bf-e2e59f956ca3 |
| Staff Export Import | Audit Staff | Palembang, Indonesia | 51 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-bca-finance/jobs/270731/audit-staff-2 |
| Staff Export Import | HCGA Staff | Palembang, Indonesia | 51 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/waste4change-1/jobs/264184/hcga-staff |
| Staff Export Import | Accounting Staff | Palembang, Indonesia | 51 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/28grup/jobs/272213/accounting-staff-4 |
| PT BFI Finance Indonesia Tbk | Business Administration Internship | Tangerang, Indonesia | 50 | internship disyaratkan; lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/bfifinance/jobs/270641/business-administration-internship |
| PT Krakatau Posco | Material and Facility Procurement Staff | Cilegon, Indonesia | 50 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cilegon, Indonesia) | https://www.kalibrr.com/c/pt-krakatau-posco/jobs/270038/material-and-facility-procurement-staff |
| PT Suryamas Lumisindo Dwidaya | Magang Supply Chain | Jakarta Pusat, DKI Jakarta | 50 | internship disyaratkan | https://glints.com/id/opportunities/jobs/magang-supply-chain/18874190-cf09-4fa8-b6bd-3f033073dd8e |
| Sandimas Group | Staf MAGANG | Penjaringan, Jakarta Utara | 50 | internship disyaratkan | https://glints.com/id/opportunities/jobs/staf-magang/47b34165-85a7-4afb-a6fa-8af282618815 |
| (tidak dicantumkan) | Driver Operasional | Jatisampurna, Jawa Barat | 49 | lokasi di luar allowlist dan skor <70 | https://id.jobstreet.com/id/job/94495472 |
| Akulaku Group | Localization Specialist (Mandarin Speaker) | Jakarta, Jakarta, Indonesia | 49 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/localization-specialist-mandarin-speaker-at-akulaku-group-4464108776 |
| Blink Beauty Clinic | Admin | Jakarta Selatan, DKI Jakarta | 49 | internship disyaratkan | https://glints.com/id/opportunities/jobs/admin/119f91e7-9697-4774-850b-f30bd8710f89 |
| Damen | Technical Documentalist | West Karawang, West Java, Indonesia | 49 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (West Karawang, West Java, Indonesia) | https://id.linkedin.com/jobs/view/technical-documentalist-at-damen-4464634266 |
| Dekoruma | Logistic Supervisor | Cikarang Barat, West Java, Indonesia | 49 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cikarang Barat, West Java, Indonesia) | https://id.linkedin.com/jobs/view/logistic-supervisor-at-dekoruma-4462773898 |
| Doo Group | Chinese Translator & Business Assistant 中文商务助理 | Jakarta, Jakarta, Indonesia | 49 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/chinese-translator-business-assistant-%E4%B8%AD%E6%96%87%E5%95%86%E5%8A%A1%E5%8A%A9%E7%90%86-at-doo-group-4462257226 |
| Ginee - Global Intelligence and E-commerce Engine | Operation Specialist [Mandarin Speaker] | Kelapa Gading, Jakarta, Indonesia | 49 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/operation-specialist-mandarin-speaker-at-ginee-global-intelligence-and-e-commerce-engine-4441935955 |
| J&T Cargo Indonesia (PT Global Yimi Cargo) | Project Specialist (Mandarin Speaker) - Cilincing | Jakarta, Jakarta, Indonesia | 49 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/project-specialist-mandarin-speaker-cilincing-at-j-t-cargo-indonesia-pt-global-yimi-cargo-4464891212 |
| J&T Cargo Indonesia (PT Global Yimi Cargo) | Quality Improvement Specialist (Mandarin Speaker) | Jakarta, Jakarta, Indonesia | 49 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/quality-improvement-specialist-mandarin-speaker-at-j-t-cargo-indonesia-pt-global-yimi-cargo-4464890211 |
| Kanara | Brand and Supply Chain Controller Supervisor | Kota Tangerang Selatan, Banten, Indonesia | 49 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/brand-and-supply-chain-controller-supervisor-at-kanara-4453076477 |
| MANZUN Intelligent | Mandarin Translator & Sales Assistant | Jakarta, Indonesia | 49 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/mandarin-translator-sales-assistant-at-manzun-intelligent-4465179793 |
| Melon Branding Agency | Staff HRD & General Affair | Cakung, Jakarta Timur | 49 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/staff-hrd-and-general-affair/5445ce13-f262-4975-8c70-380d8cc0b7d6 |
| PT Lyus Jaya Sentosa | ADMIN PENJUALAN / FINANCE | Cakung, Jakarta Timur | 49 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/admin-penjualan-finance/ffc6a0db-8967-4048-b92b-3171bb3fd0ee |
| PT Mahawirya Makmur Sentosa - Barapi Meat & Grill | Admin Finance | Jakarta Selatan, DKI Jakarta | 49 | internship disyaratkan | https://glints.com/id/opportunities/jobs/admin-finance/5411174c-ac3c-4088-9699-19f664e6a27d |
| PT SAVIR KEMILAU INDONESIA | Warehouse Manager (Beauty Company : Iswhite Bodycare & Naisday Parfume) | Cakung, Jakarta Raya | 49 | lokasi di luar cakupan (Cakung, Jakarta Raya) | https://id.jobstreet.com/id/job/94421571 |
| PT. BERSAMA DUAENAM JAYA COMPUTINDO | Admin Sosial Media | Pasar Rebo, Jakarta Timur | 49 | internship disyaratkan | https://glints.com/id/opportunities/jobs/admin-sosial-media/afa2ffe5-8424-4c75-8ea5-945bafd23cbd |
| Pop Joy Indonesia | Admin Specialist (Mandarin Speaker) | Jakarta Metropolitan Area | 49 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/admin-specialist-mandarin-speaker-at-pop-joy-indonesia-4463247101 |
| Pt. Ivonesia Solusi Data (ivosights) | Admin Data Cleansing (Admin Stream) INTERN | Jakarta Selatan, DKI Jakarta | 49 | internship disyaratkan | https://glints.com/id/opportunities/jobs/admin-data-cleansing-admin-stream-intern/b80ef113-eab0-4180-8cc0-99a67729dbb8 |
| Siam Laundry & Cafe | Laundry Staff | Cakung, Jakarta Timur | 49 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/laundry-staff/f5f28f72-c470-4787-a5d6-054616c22fc8 |
| Valeo | Supply Chain Scheduler | Bekasi, West Java, Indonesia | 49 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/supply-chain-scheduler-at-valeo-4372728806 |
| PKBM NARA KREATIF | Kakak Pengajar (Paruh Waktu) | Jakarta Timur, DKI Jakarta | 48 | part-time disyaratkan | https://glints.com/id/opportunities/jobs/kakak-pengajar-paruh-waktu/bd49b26d-e388-43d3-863c-6ed4119f1651 |
| SINAR SAKTI INTERNASIONAL | HRGA Internship | Cakung, Jakarta Timur | 48 | internship disyaratkan; lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/hrga-internship/ba4ef32e-c314-43a5-95c1-737edbea5faf |
| Arya Noble | Purchasing Specialist (Marketing) | Cikarang | 47 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cikarang) | https://dealls.com/loker/purchasing-specialist-marketing~arya-noble |
| Arya Noble | Sourcing Procurement Officer | Cikarang | 46 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cikarang) | https://dealls.com/loker/sourcing-procurement-officer-1~arya-noble |
| Customs Clearance | Customer Service | Tangerang, Indonesia | 46 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/kst/jobs/268004/customer-service-9 |
| GreenSM Indonesia | Operations Supervisor (Expansion City) | Indonesia | 46 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/operations-supervisor-expansion-city-1~pt-xanhsm-green-and-smart |
| Administrasi Ekspor | HCGA Staff | Tangerang, Indonesia | 45 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/waste4change-1/jobs/264184/hcga-staff |
| Dekoruma | Warehouse Team Leader | Manado, Indonesia | 45 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/dekoruma/jobs/272263/warehouse-team-leader-3 |
| PT Aplus Pacific | Accounting Staff | Jakarta Barat, Jakarta Raya | 45 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94119270 |
| PT Sekar Bumi Tbk | Warehouse Supervisor | Tangerang, Indonesia | 45 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/pt-sekar-bumi-tbk-bumi-pangan-group/jobs/272125/warehouse-supervisor |
| PT TIBEKA LOGISTIK INDONESIA (Waresix) | Support Officer for Domestic Containerized Transportation | Surabaya, Indonesia | 45 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-tibeka-logistik-indonesia-waresix/jobs/271774/support-officer-for-domestic-containerized-transportation |
| PT. Evo Manufacturing Indonesia | Procurement Supervisor | Palembang, Indonesia | 45 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/271400/procurement-supervisor-2 |
| Pou Chen Group Indonesia | Warehouse Staff - Pekalongan (Factory) | Pekalongan Regency | 45 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/warehouse-staff-pekalongan-factory~pou-chen-group-indonesia |
| Prysmian | Supply Chain Distribution and Warehouse Assistant Manager. | Cikampek, West Java, Indonesia | 45 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/supply-chain-distribution-and-warehouse-assistant-manager-at-prysmian-4427901981 |
| DASKA Consulting | Mandarin Translator | Gambir, Jakarta, Indonesia | 44 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/mandarin-translator-at-daska-consulting-4464191239 |
| Geekhunter | Chief Operating Officer | Jakarta Timur, DKI Jakarta | 44 | butuh pengalaman 10+ tahun | https://glints.com/id/opportunities/jobs/chief-operating-officer/e17d234b-6263-4e45-9a2e-0476f9f02f0b |
| J&T Cargo Indonesia (PT Global Yimi Cargo) | Quality Management Supervisor (Mandarin Speaker) | Jakarta, Jakarta, Indonesia | 44 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/quality-management-supervisor-mandarin-speaker-at-j-t-cargo-indonesia-pt-global-yimi-cargo-4462929250 |
| MR.DIY Indonesia | Deputy Head of Warehouse | Bekasi Regency | 44 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi Regency) | https://dealls.com/loker/deputy-head-of-warehouse~mr-diy-indonesia |
| PT Bank Digital BCA (BCA Digital) | Customer Acquisition Internship (Bali) | Jakarta | 44 | internship disyaratkan | https://dealls.com/loker/customer-acquisition-internship-bali~pt-bank-digital-bca |
| PT FedEx Express International | Gateway Operations Intern | Cengkareng, Jakarta Raya | 44 | part-time disyaratkan | https://id.jobstreet.com/id/job/94527806 |
| PT Huasheng Construction Indonesia | Mandarin Translator | Grogol Petamburan, Jakarta, Indonesia | 44 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/mandarin-translator-at-pt-huasheng-construction-indonesia-4455610604 |
| PT. Global Jet Express (J&T Express) | Mandarin Speaker | Jakarta, Indonesia | 44 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/mandarin-speaker-at-pt-global-jet-express-j-t-express-4464186890 |
| Pou Chen Group Indonesia | Purchasing - Pekalongan (Factory) | Pekalongan | 44 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/purchasing-pekalongan-factory~pou-chen-group-indonesia |
| Roona | Staf Eyelash Extension | Cakung, Jakarta Timur | 44 | lokasi di luar cakupan (Cakung, Jakarta Timur) | https://glints.com/id/opportunities/jobs/staf-eyelash-extension/2e900bbf-a181-4247-86f8-0e62d62306fb |
| 海钡人力 HireBox Human Resource | 普通话翻译员 Penerjemah Bahasa Mandarin | Jakarta, Indonesia | 44 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/%E6%99%AE%E9%80%9A%E8%AF%9D%E7%BF%BB%E8%AF%91%E5%91%98-penerjemah-bahasa-mandarin-at-%E6%B5%B7%E9%92%A1%E4%BA%BA%E5%8A%9B-hirebox-human-resource-4459771446 |
| PT JAYAINDO TIGA LOGISTIK | Sales Marketing JTExpres | Tanjung Priok, Jakarta Utara | 43 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/sales-marketing-jtexpres/6a00cb0a-c87c-40df-bb4d-d08d9cd5145b |
| Akulaku Group | Customer Service Trainer & Product Support (Mandarin Speaker) | Jakarta | 42 | mandarin disyaratkan | https://dealls.com/loker/customer-service-trainer-and-product~akulaku-group |
| Sinar Mulia Logistic | Translator Mandarin | Cengkareng, Jakarta Barat | 42 | mandarin disyaratkan | https://glints.com/id/opportunities/jobs/translator-mandarin/0d9ebbc8-44ea-4dff-ad7f-fe5162104d79 |
| A.P. Moller - Maersk | Assistant I - Transport | Bekasi, West Java, Indonesia | 41 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/assistant-i-transport-at-a-p-moller-maersk-4467044262 |
| Kalbe Nutritionals (PT Sanghiang Perkasa) | Warehouse RM | Karawang Regency | 41 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Karawang Regency) | https://dealls.com/loker/warehouse-rm-minor-helper~kalbe-nutritionals-pt-sanghiang-perkasa |
| Anteraja | Staging Store Coordinator - Manado | Manado | 40 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/staging-store-coordinator-manado~anteraja |
| Anteraja | Staging Store Coordinator - Makassar | Makassar | 40 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/staging-store-coordinator-makassar~anteraja |
| Astro Technologies Indonesia | Freelance Finance Operations | West Jakarta, Indonesia | 40 | part-time disyaratkan | https://www.kalibrr.com/c/astro-technologies-indonesia/jobs/270094/freelance-finance-operations-3 |
| Astro Technologies Indonesia | Supply & Operations Planning Internship | West Jakarta, Indonesia | 40 | internship disyaratkan | https://www.kalibrr.com/c/astro-technologies-indonesia/jobs/272147/supply-operations-planning-internship |
| Astro Technologies Indonesia | Freelance Videographer | West Jakarta, Indonesia | 40 | part-time disyaratkan | https://www.kalibrr.com/c/astro-technologies-indonesia/jobs/271951/freelance-videographer |
| Bulkmatic Transport Company | CDL A Driver/ 4x4 | West Karawang, West Java, Indonesia | 40 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (West Karawang, West Java, Indonesia) | https://id.linkedin.com/jobs/view/cdl-a-driver-4x4-at-bulkmatic-transport-company-4463429208 |
| Exim | Store Associate | Tangerang, Indonesia | 40 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/howel-and-co/jobs/272381/store-associate-8 |
| Kepabeanan | Store Associate | Tangerang, Indonesia | 40 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/howel-and-co/jobs/272381/store-associate-8 |
| Kompas Gramedia | Solution Analyst Intern | West Jakarta, Indonesia | 40 | internship disyaratkan | https://www.kalibrr.com/c/kompas-gramedia/jobs/270180/solution-analyst-intern |
| Kompas Gramedia | Video Editor | Freelance | Jakarta | Jakarta Pusat, Indonesia | 40 | internship disyaratkan; part-time disyaratkan | https://www.kalibrr.com/c/kompas-gramedia/jobs/269940/video-editor-freelance-jakarta |
| Ppjk | Store Associate | Tangerang, Indonesia | 40 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/howel-and-co/jobs/272381/store-associate-8 |
| SUN Education Group | Part Time English Teacher Project Based | West Jakarta, Indonesia | 40 | part-time disyaratkan | https://www.kalibrr.com/c/sun-education/jobs/271916/part-time-english-teacher-project-based |
| TOKOEE | Part Time Host Livestream | Penjaringan, Jakarta Utara | 40 | part-time disyaratkan | https://glints.com/id/opportunities/jobs/part-time-host-livestream/5e2d15dc-aabf-4df7-a4b8-228953c84dda |
| ANTARESTAR | Purchasing Manager | Bekasi | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi) | https://dealls.com/loker/purchasing-manager-5~antarestar |
| Air Liquide | Bulk Supply Chain Manager | Cilegon, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cilegon, Banten, Indonesia) | https://id.linkedin.com/jobs/view/bulk-supply-chain-manager-at-air-liquide-4455591347 |
| Anteraja | Operator Forklift | Bandung | 39 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/operator-forklift-2~anteraja |
| Avery Dennison | Senior Customer Service Executive | Bekasi, West Java, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/senior-customer-service-executive-at-avery-dennison-4466001415 |
| Brink’s Inc | Control Tower Admin | Lebak, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/control-tower-admin-at-brink%E2%80%99s-inc-4436298890 |
| Brink’s Inc | CPC Control Admin | Lebak, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/cpc-control-admin-at-brink%E2%80%99s-inc-4457507881 |
| COTG INDONESIA (7COSIA) | Purchase Specialist | Tangerang, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/purchase-specialist-at-cotg-indonesia-7cosia-4463004338 |
| Cititrans | Departure Operation Staff | Bandung, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/cititrans/jobs/270532/departure-operation-staff |
| Danareksa. | Business Planning Officer at PT Kawasan Industri Wijayakusuma member of PT Danareksa Persero | Semarang, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/danareksa/jobs/271432/business-planning-officer-at-pt-kawasan-industri-wijayakusuma-member-of-pt-danareksa-persero |
| Daya Inspirasi Bangsa | Account Officer | Tangerang, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/account-officer-at-daya-inspirasi-bangsa-4464841573 |
| Ganesha Work | Operator Manufaktur | Surabaya, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/ganesha-work/jobs/270209/operator-manufaktur |
| Hino Finance Indonesia | Account Officer Tangerang | Tangerang, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/hino-finance-indonesia/jobs/269405/account-officer-tangerang-3 |
| Hino Finance Indonesia | Account Officer Semarang | Semarang, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/hino-finance-indonesia/jobs/267569/account-officer-semarang-4 |
| Indonesia Stock Exchange | Regional Staff IDX Representative Office of Lampung | Bandar Lampung, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/indonesia-stock-exchange/jobs/266062/regional-staff-idx-representative-office-of-lampung |
| Indonesia Stock Exchange | Regional Staff IDX Representative Office of West Kalimantan | Pontianak, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/indonesia-stock-exchange/jobs/270272/regional-staff-idx-representative-office-of-west-kalimantan |
| Indonesia Stock Exchange | Regional Staff [Temporary] IDX Representative Office of Aceh | Banda Aceh, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/indonesia-stock-exchange/jobs/270012/regional-staff-temporary-idx-representative-office-of-aceh |
| JAC Recruitment | Liaison Officer - Japanese Speaker | North Cikarang, West Java, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (North Cikarang, West Java, Indonesia) | https://id.linkedin.com/jobs/view/liaison-officer-japanese-speaker-at-jac-recruitment-4464879080 |
| Kanara | Affiliate Marketing Specialist | Kota Tangerang Selatan, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/affiliate-marketing-specialist-at-kanara-4463743114 |
| Mamikos | Hospitality Assistant Lead [Yogyakarta] | Sleman, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-git-gow-ayo/jobs/272014/hospitality-assistant-lead-yogyakarta-2 |
| PT Akhdani Reka Solusi | Finance Staff | Bandung, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-akhdani-reka-solusi/jobs/267599/finance-staff |
| PT Bahana Andalan Pasti | Sales Admin FnB | Cilegon, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cilegon, Indonesia) | https://www.kalibrr.com/c/pt-bahana-andalan-pasti/jobs/271605/sales-admin-fnb |
| PT INDOMOBIL PRIMA NIAGA | Admin Aftersales Service Tobelo | North Halmahera, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-indomobil-prima-niaga/jobs/271473/admin-aftersales-service-tobelo |
| PT JIHE PERUSAHAAN PERDAGANGAN | Mandarin Translator & Personal Assistant | Tangerang, Banten, Indonesia | 39 | mandarin disyaratkan; lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/mandarin-translator-personal-assistant-at-pt-jihe-perusahaan-perdagangan-4452795351 |
| PT Lautan Luas Tbk | Logistics Manager | Tangerang, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/logistics-manager-at-pt-lautan-luas-tbk-4463182234 |
| PT Stars Global Resources Indonesia | Farm Data Officer | Manado, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-stars-global-resources-indonesia/jobs/270457/farm-data-officer |
| PT TIGA WARNA PRIMER | Admin Sales (Mandarin Speaker) | Tangerang, Banten, Indonesia | 39 | mandarin disyaratkan; lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/admin-sales-mandarin-speaker-at-pt-tiga-warna-primer-4462652105 |
| PT. Cosmax Indonesia | Marketing & Business Develoment Staff | Surabaya, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-cosmax-indonesia/jobs/268267/marketing-business-develoment-staff |
| PT. Evo Manufacturing Indonesia | Sales & Marketing Senior Staff | Tangerang, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/sales-marketing-senior-staff-at-pt-evo-manufacturing-indonesia-4460982279 |
| PT. Sewu Segar Nusantara | Head of Logistic Excellence | Tangerang, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/head-of-logistic-excellence-at-pt-sewu-segar-nusantara-4463586710 |
| PT. Softex Indonesia | Assistant Project Admin | Kota Tangerang Selatan, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/assistant-project-admin-at-pt-softex-indonesia-4463582971 |
| Permata Bank | Trade Finance Operations - Officer | Kota Tangerang Selatan, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/trade-finance-operations-officer-at-permata-bank-4457907181 |
| Sika | Senior. Production Planner & Admin | Cileungsi, West Java, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/senior-production-planner-admin-at-sika-4459254465 |
| Toyota Astra Financial Services | Sales Officer Bali | Denpasar, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/toyota-astra-financial-services/jobs/270357/sales-officer-bali |
| Toyota Astra Financial Services | Sales Officer Surabaya | Surabaya, Indonesia | 39 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/toyota-astra-financial-services/jobs/272130/sales-officer-surabaya |
| Waste4Change | Maintenance Officer | Bekasi Kota, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi Kota, Indonesia) | https://www.kalibrr.com/c/waste4change-1/jobs/270226/maintenance-officer-2 |
| ofi Indonesia | Assistant Warehouse Manager | Tangerang, Banten, Indonesia | 39 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/assistant-warehouse-manager-at-ofi-indonesia-4464308231 |
| GLOBAL PHOTO RENTAL | Admin | Jakarta Pusat, DKI Jakarta | 38 | internship disyaratkan | https://glints.com/id/opportunities/jobs/admin/a9c6f225-b5e9-416a-ab10-49dfd4888eee |
| PT Jeje Harapan Transindo | Transport Operation Staff | Bekasi | 37 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi) | https://dealls.com/loker/transport-operation-staff~pt-jeje-harapan-transindo |
| AstraPay | Customer Relationship Management Intern | Central Jakarta, Indonesia | 36 | internship disyaratkan | https://www.kalibrr.com/c/astrapay/jobs/249648/customer-relationship-management-intern |
| PT UNZA VITALIS (a business unit of Wipro Customer Care) | Content Creator - Internship | Jakarta Barat | 36 | internship disyaratkan | https://dealls.com/loker/content-creator-internship-14~wiprounzaid |
| Vidio | Customer Relationship Management Intern | Jakarta | 36 | internship disyaratkan | https://dealls.com/loker/customer-relationship-management-intern-2~vidiodotcom |
| (tidak dicantumkan) | APAC Demand Planning | Jakarta Raya | 35 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/93998554 |
| Bank Universal BPR | Policy Procedure Officer | South Tangerang, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (South Tangerang, Indonesia) | https://www.kalibrr.com/c/bankuniversalbpr/jobs/271843/policy-procedure-officer |
| Hino Finance Indonesia | Account Officer Surabaya | Surabaya, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/hino-finance-indonesia/jobs/265826/account-officer-surabaya-4 |
| KLAMBY | MERCHANDISE ALLOCATION, SENIOR STAFF | Tangerang, Banten, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/merchandise-allocation-senior-staff-at-klamby-4465489791 |
| Kompas Gramedia | HRD Officer | Purwakarta, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/216629/hrd-officer-4 |
| Kompas Gramedia | Finance & Accounting Officer | Purwakarta Regency, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/271239/finance-accounting-officer-18 |
| Kompas Gramedia | Admission Officer at Multimedia Nusantara School | Tangerang, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/kompas-gramedia/jobs/244907/admission-officer-at-multimedia-nusantara-school |
| Kompas Gramedia | Building Management Administrative Assistant at Multimedia Nusantara School | Tangerang, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/kompas-gramedia/jobs/269773/building-management-administrative-assistant-at-multimedia-nusantara-school |
| Kompas Gramedia | Branch Marketing Officer Solo | ELTI | Surakarta, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/271734/branch-marketing-officer-solo-elti-2 |
| PT BFI Finance Indonesia Tbk | Business Relation Officer | Denpasar, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/bfifinance/jobs/270562/business-relation-officer |
| PT BFI Finance Indonesia Tbk | Operation Support Staff | Tangerang, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/bfifinance/jobs/248854/operation-support-staff-4 |
| PT BFI Finance Indonesia Tbk | Staff Penagihan Branch Pasuruan | Pasuruan, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/bfifinance/jobs/271284/staff-penagihan-branch-pasuruan-2 |
| PT BFI Finance Indonesia Tbk | Staff Penagihan Branch Semarang | Semarang, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/bfifinance/jobs/265569/staff-penagihan-branch-semarang |
| PT BFI Finance Indonesia Tbk | Marketing Staff Branch Solo | Surakarta, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/bfifinance/jobs/271968/marketing-staff-branch-solo |
| PT BFI Finance Indonesia Tbk | Staff Penagihan Branch Malang | Malang, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/bfifinance/jobs/271285/staff-penagihan-branch-malang |
| PT BFI Finance Indonesia Tbk | Customer Relationship Executive Branch Semarang | Semarang, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/bfifinance/jobs/271177/customer-relationship-executive-branch-semarang |
| PT BFI Finance Indonesia Tbk | Customer Relationship Executive Branch Yogyakarta | Yogyakarta, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/bfifinance/jobs/272103/customer-relationship-executive-branch-yogyakarta-2 |
| PT BFI Finance Indonesia Tbk | Customer Relationship Executive Cabang Cibubur | Bekasi, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, Indonesia) | https://www.kalibrr.com/c/bfifinance/jobs/267669/customer-relationship-executive-cabang-cibubur |
| PT BFI Finance Indonesia Tbk | Admin Operations Specialist | Tangerang, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/bfifinance/jobs/272414/admin-operations-specialist |
| PT BFI Finance Indonesia Tbk | Centralized Operation Specialist | Tangerang, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/bfifinance/jobs/271913/centralized-operation-specialist |
| PT BFI Finance Indonesia Tbk | Human Capital Business Partner Specialist | Bekasi, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, Indonesia) | https://www.kalibrr.com/c/bfifinance/jobs/271246/human-capital-business-partner-specialist-4 |
| PT BFI Finance Indonesia Tbk | Executive Assistant | Tangerang, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/bfifinance/jobs/272243/executive-assistant |
| PT Bank OCBC NISP, Tbk | Card Operation Officer | Tangerang, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/pt-bank-ocbc-nisp-tbk/jobs/268022/card-operation-officer |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Microsoft Dynamics AX Developer Specialist | Tangerang Regency, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang Regency, Indonesia) | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/270423/microsoft-dynamics-ax-developer-specialist |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Sales Executive Restaurant | Tangerang, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/272011/sales-executive-restaurant-2 |
| PT Infokes Indonesia | IT Infrastructure Administrator | Bandung, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-infokes-indonesia/jobs/272204/it-infrastructure-administrator-2 |
| PT Jeje Harapan Transindo | Vendor Sourcing | Bekasi | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi) | https://dealls.com/loker/vendor-sourcing~pt-jeje-harapan-transindo |
| PT Krakatau Posco | Accounting Staff | Cilegon, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cilegon, Indonesia) | https://www.kalibrr.com/c/pt-krakatau-posco/jobs/270031/accounting-staff |
| PT Pantja Artha Niaga | Admin Staff | Denpasar, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-panen-artha-nusa/jobs/270078/admin-staff |
| PT Pantja Artha Niaga | Sales Executive Alcohol | Denpasar, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-panen-artha-nusa/jobs/270007/sales-executive-alcohol |
| PT Sekar Bumi Tbk | Asset Management Specialist | Tangerang Kabupaten, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang Kabupaten, Indonesia) | https://www.kalibrr.com/c/pt-sekar-bumi-tbk-bumi-pangan-group/jobs/271853/asset-management-specialist |
| PT Serendipity Consulting Indonesia | Accounting Staff | Tangerang Kota, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang Kota, Indonesia) | https://www.kalibrr.com/c/pt-serendipity-consulting-indonesia/jobs/271231/accounting-staff |
| PT. Evo Manufacturing Indonesia | PERSONNEL STAFF | Palembang, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/272214/personnel-staff |
| PT. Evo Manufacturing Indonesia | Paramedic Staff | Banyu Asin, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/272323/paramedic-staff |
| PT. Evo Manufacturing Indonesia | Accounting Senior Staff | Palembang, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/271396/accounting-senior-staff-2 |
| PT. Evo Manufacturing Indonesia | Building Maintenance Staff | Banyu Asin, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/271467/building-maintenance-staff |
| PT. Evo Manufacturing Indonesia | Admin Sales Area Bali | Denpasar, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/272025/admin-sales-area-bali |
| PT. Laysander Technology | Business Development Officer | Medan, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-laysander-technology/jobs/271930/business-development-officer-5 |
| PT. Prima Karya Sarana Sejahtera | Relationship Officer | Cirebon, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-prima-karya-sarana-sejahtera/jobs/271508/relationship-officer-4 |
| PT. Suryaraya Rubberindo Industries | FORKLIFT OPERATOR | Bogor, West Java, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bogor, West Java, Indonesia) | https://id.linkedin.com/jobs/view/forklift-operator-at-pt-suryaraya-rubberindo-industries-4466788242 |
| Panca Budi Tbk | Executive Secretary | Tangerang, Banten, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/executive-secretary-at-panca-budi-tbk-4455479973 |
| Permata Bank | Jr.Specialist, Data Stewards | Kota Tangerang Selatan, Banten, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/jr-specialist-data-stewards-at-permata-bank-4455607196 |
| Permata Bank | Staff Reporting | Kota Tangerang Selatan, Banten, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/staff-reporting-at-permata-bank-4455481997 |
| Reofast | Admin Assistant | Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/steel-up-pty-ltd/jobs/271680/admin-assistant-2 |
| SIRCLO | Senior Customer Service Development Executive | Tangerang Selatan | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang Selatan) | https://dealls.com/loker/senior-customer-service-development-executive~sirclo |
| Sahabat Coconut Oil | Field Sales Specialist | Tangerang, Banten, Indonesia | 35 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/field-sales-specialist-at-sahabat-coconut-oil-4464509252 |
| Triple Dot Architects | Staff PPIC | Desa Rumpin, West Java, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/staff-ppic-at-triple-dot-architects-4454711786 |
| Yard Financial Solutions | Tax Officer | Badung, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/yard-financial-solutions/jobs/271189/tax-officer |
| Yard Financial Solutions | Senior Tax Officer | Badung, Indonesia | 35 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/yard-financial-solutions/jobs/271876/senior-tax-officer-2 |
| Anteraja | Staging Store Leader - Baturetno | Wonogiri Regency | 34 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/staging-store-leader-baturetno~anteraja |
| B4B Solutions Inc. | Bookkeeper │ Australian Client | Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/clear-admin-people/jobs/271814/bookkeeper-australian-client |
| Boga Group | Daily Worker Training and Development | Tangerang, Indonesia | 34 | internship disyaratkan; lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/boga-group/jobs/271786/daily-worker-training-and-development |
| Brink’s Inc | Business Development Cargo | Lebak, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/business-development-cargo-at-brink%E2%80%99s-inc-4404889515 |
| Brink’s Inc | Messenger Lebak Bulus | Lebak, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/messenger-lebak-bulus-at-brink%E2%80%99s-inc-4453080866 |
| Dynapack Asia | Secretary | Tangerang, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/secretary-at-dynapack-asia-4464884283 |
| Dynapack Asia | Material Requirements Planner | Gunung Putri, West Java, Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/material-requirements-planner-at-dynapack-asia-4458949124 |
| Eka Jaya Group | Finance Supervisor | Tangerang, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/finance-supervisor-at-eka-jaya-group-4458387006 |
| FedEx | Gateway Ops Intern | Tangerang, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/gateway-ops-intern-at-fedex-4465657387 |
| GLOW FX BEAUTY | Graphic Designer | Kota Tangerang Selatan, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/graphic-designer-at-glow-fx-beauty-4465165023 |
| GlyphStudios, Inc. | Senior Software Developer | Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/glyphstudios-inc-1/jobs/76422/senior-software-developer |
| Godrej Consumer Products Limited | PPIC Supervisor | Gunung Putri, West Java, Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/ppic-supervisor-at-godrej-consumer-products-limited-4464881037 |
| HAVI | Demand Planner | Pondok Aren, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/demand-planner-at-havi-4465033103 |
| Himalaya Wellness Indonesia | PPIC Manager Mandarin Speaking (Based in Kelapa Gading) | Jakarta, Indonesia | 34 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/ppic-manager-mandarin-speaking-based-in-kelapa-gading-at-himalaya-wellness-indonesia-4465617840 |
| J&T Cargo Indonesia (PT Global Yimi Cargo) | Assistant Manager (Mandarin Speaker) - Cilincing | Jakarta, Jakarta, Indonesia | 34 | mandarin disyaratkan | https://id.linkedin.com/jobs/view/assistant-manager-mandarin-speaker-cilincing-at-j-t-cargo-indonesia-pt-global-yimi-cargo-4464891215 |
| JAC Recruitment | Sales Engineer - PLC | North Cikarang, West Java, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (North Cikarang, West Java, Indonesia) | https://id.linkedin.com/jobs/view/sales-engineer-plc-at-jac-recruitment-4464869194 |
| KPS Alarms, Inc | Administrative Support Staff | Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kps-alarms-inc/jobs/271792/administrative-support-staff |
| Kanara | Graphic Designer Beauty Category | Kota Tangerang Selatan, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/graphic-designer-beauty-category-at-kanara-4464469519 |
| LeapFroggr Inc. | Senior UX Designer | Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/leapfroggr-inc/jobs/244528/senior-ux-designer |
| LeapFroggr Inc. | Nurse Navigator | Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/leapfroggr-inc/jobs/271343/nurse-navigator |
| Mamikos | Business Development [Surabaya] | Surabaya, Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-git-gow-ayo/jobs/270784/business-development-surabaya-2 |
| PT Bahana Andalan Pasti | Sales Engineer SnP | Cilegon, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cilegon, Indonesia) | https://www.kalibrr.com/c/pt-bahana-andalan-pasti/jobs/271654/sales-engineer-snp |
| PT HUAMING POWER INDONESIA | Translator Mandarin | Central Cikarang, West Java, Indonesia | 34 | mandarin disyaratkan; lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Central Cikarang, West Java, Indonesia) | https://id.linkedin.com/jobs/view/translator-mandarin-at-pt-huaming-power-indonesia-4465180849 |
| PT INDOMOBIL PRIMA NIAGA | Finance and Accounting Coordinator | Sidoarjo, Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-indomobil-prima-niaga/jobs/270062/finance-and-accounting-coordinator |
| PT Jashen Mitra Sinergi | Sales Engineer | Tangerang Selatan, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang Selatan, Indonesia) | https://www.kalibrr.com/c/pt-jashen-mitra-sinergi/jobs/271561/sales-engineer |
| PT Jeje Harapan Transindo | Tax & Accounting | Bekasi, West Java, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/tax-accounting-at-pt-jeje-harapan-transindo-4465172006 |
| PT Krakatau Posco | Graduate Development Program | Cilegon, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cilegon, Banten, Indonesia) | https://id.linkedin.com/jobs/view/graduate-development-program-at-pt-krakatau-posco-4461504202 |
| PT Lion Super Indo | DC Fresh Receiving Supervisor (Distribution Center Cikarang) | Kecamatan Cikarang Selatan, West Java, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kecamatan Cikarang Selatan, West Java, Indonesia) | https://id.linkedin.com/jobs/view/dc-fresh-receiving-supervisor-distribution-center-cikarang-at-pt-lion-super-indo-4445487459 |
| PT PHC Indonesia | Mechanical Design Engineer | Bekasi, West Java, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/mechanical-design-engineer-at-pt-phc-indonesia-4455419321 |
| PT PHC Indonesia | Production Engineer | Bekasi, West Java, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/production-engineer-at-pt-phc-indonesia-4453201424 |
| PT Pondan Pangan Makmur Indonesia (PPMI) | Technical Baker Advisor | Tangerang, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/technical-baker-advisor-at-pt-pondan-pangan-makmur-indonesia-ppmi-4463850065 |
| PT Propan Raya ICC | Sales Protective Coating | Surabaya, Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-propan-raya-icc/jobs/272282/sales-protective-coating |
| PT Xing Han | Intern KOL / Affiliate Specialist - English Speaker | Jakarta Barat, DKI Jakarta | 34 | internship disyaratkan | https://glints.com/id/opportunities/jobs/intern-kol-affiliate-specialist-english-speaker/083a7cae-55ee-4fb9-8c51-633c251e9dbc |
| PT Zefa Valindo Jaya | Process Engineer | Bekasi Regency, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi Regency, Indonesia) | https://www.kalibrr.com/c/pt-zefa-valindo-jaya/jobs/272365/process-engineer |
| PT Zefa Valindo Jaya | Sales Engineer Water Treatment | Bekasi Regency, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi Regency, Indonesia) | https://www.kalibrr.com/c/pt-zefa-valindo-jaya/jobs/272364/sales-engineer-water-treatment |
| PT. Amalura Multi Dimensi | .Net Developer [Onsite at Yogyakarta] | Yogyakarta, Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-amalura-multi-dimensi/jobs/272127/net-developer-onsite-at-yogyakarta |
| PT. Dikai Technology Indonesia | BDM Key Account | Bekasi, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, Indonesia) | https://www.kalibrr.com/c/pt-dikai-technology-indonesia/jobs/272017/bdm-key-account |
| PT. Schlemmer Automotive Indonesia | Mandarin Speaker | Kecamatan Cikarang Selatan, West Java, Indonesia | 34 | mandarin disyaratkan; lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kecamatan Cikarang Selatan, West Java, Indonesia) | https://id.linkedin.com/jobs/view/mandarin-speaker-at-pt-schlemmer-automotive-indonesia-4463591360 |
| ProsperCity Group | Site Supervisor | Tangerang, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/prospercity-group/jobs/272152/site-supervisor |
| Royal Den Hartogh Logistics | Customer Service Representative | Tangerang, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/customer-service-representative-at-royal-den-hartogh-logistics-4460540227 |
| TRIPATRA | LOCAL CONTENT | Kota Tangerang Selatan, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/local-content-at-tripatra-4463014131 |
| Tada | Senior Accountant | Tangerang, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/senior-accountant-at-tada-4458934059 |
| Valeo | Customer Service Supervisor | Bekasi, West Java, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/customer-service-supervisor-at-valeo-4461795257 |
| Valeo | Buyer | Bekasi, West Java, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/buyer-at-valeo-4418775819 |
| Valeo | Project Buyer | Kecamatan Purwakarta, Banten, Indonesia | 34 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/project-buyer-at-valeo-4418761949 |
| Valmet | Purchaser | North Cikarang, West Java, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (North Cikarang, West Java, Indonesia) | https://id.linkedin.com/jobs/view/purchaser-at-valmet-4455259312 |
| Waste4Change | Fundraising & Sales Acquisition Lead | Bekasi Kota, Indonesia | 34 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi Kota, Indonesia) | https://www.kalibrr.com/c/waste4change-1/jobs/250967/fundraising-sales-acquisition-lead |
| BTPN Syariah | Community Officer Tangerang | Tangerang Kota, Indonesia | 32 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang Kota, Indonesia) | https://www.kalibrr.com/c/btpn-syariah/jobs/271662/community-officer-tangerang-2 |
| BTPN Syariah | Community Officer Lampung Tengah | Central Lampung, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272173/community-officer-lampung-tengah-2 |
| BTPN Syariah | Community Officer Cianjur | Cianjur, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272341/community-officer-cianjur-2 |
| BTPN Syariah | Community Officer Ciamis | Ciamis, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272086/community-officer-ciamis-3 |
| BTPN Syariah | Community Officer Kalimantan Timur | Balikpapan, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272094/community-officer-kalimantan-timur-2 |
| BTPN Syariah | Community Officer Jombang | Jombang, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272108/community-officer-jombang-2 |
| BTPN Syariah | Community Officer Brebes | Brebes, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/271440/community-officer-brebes-2 |
| BTPN Syariah | Community Officer Blora | Blora, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272225/community-officer-blora-2 |
| BTPN Syariah | Community Officer Sukabumi | Sukabumi, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272340/community-officer-sukabumi-4 |
| BTPN Syariah | Community Officer Lebak | Lebak, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/271976/community-officer-lebak |
| BTPN Syariah | Community Officer Purbalingga | Purbalingga, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/271980/community-officer-purbalingga |
| BTPN Syariah | Community Officer Kediri | Kediri, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272107/community-officer-kediri-2 |
| BTPN Syariah | Community Officer Banyuwangi | Banyuwangi, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/271657/community-officer-banyuwangi-2 |
| BTPN Syariah | Community Officer Malang | Malang Kota, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/271658/community-officer-malang-2 |
| BTPN Syariah | Community Officer Garut | Garut, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/271660/community-officer-garut-2 |
| BTPN Syariah | Community Officer Binjai | Binjai, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/271978/community-officer-binjai |
| BTPN Syariah | Community Officer Muna | Muna, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/271981/community-officer-muna |
| BTPN Syariah | Community Officer Langkat | Langkat, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272175/community-officer-langkat-2 |
| BTPN Syariah | Community Officer Klaten | Klaten, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272336/community-officer-klaten-2 |
| BTPN Syariah | Community Officer Tasikmalaya | Tasikmalaya Kota, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272096/community-officer-tasikmalaya-2 |
| BTPN Syariah | Community Officer Bandung | Bandung Kota, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272098/community-officer-bandung |
| BTPN Syariah | Community Officer Lamongan | Lamongan, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/271656/community-officer-lamongan-2 |
| BTPN Syariah | Community Officer Rembang | Rembang, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272335/community-officer-rembang-2 |
| BTPN Syariah | Community Officer Situbondo | Situbondo, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272105/community-officer-situbondo-2 |
| BTPN Syariah | Community Officer Kolaka | Kolaka, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272337/community-officer-kolaka-2 |
| BTPN Syariah | Community Officer Batang | Batang, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272339/community-officer-batang-2 |
| BTPN Syariah | Community Officer Cirebon | Cirebon Kota, Indonesia | 32 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/btpn-syariah/jobs/272085/community-officer-cirebon-2 |
| MR.DIY Indonesia | ODC (Operation Development & Control) ASSISTANT MANAGER | Bekasi | 32 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi) | https://dealls.com/loker/odc-assistant-manager~mr-diy-indonesia |
| PT. Damai Indah Golf, Tbk | Purchasing Manager | Tangerang Selatan | 31 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang Selatan) | https://dealls.com/loker/purchasing-manager-4~damai-indah-golf |
| Pou Chen Group Indonesia | PPC Staff | Serang | 31 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Serang) | https://dealls.com/loker/ppc-staff~pou-chen-group-indonesia |
| Astro Technologies Indonesia | Intern Product Manager | West Jakarta, Indonesia | 30 | internship disyaratkan | https://www.kalibrr.com/c/astro-technologies-indonesia/jobs/265250/intern-product-manager |
| Avery Dennison | Demand Planner | Cikarang Barat, West Java, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cikarang Barat, West Java, Indonesia) | https://id.linkedin.com/jobs/view/demand-planner-at-avery-dennison-4455229950 |
| Decathlon | Retail Specialist (Future Store Leader) | Kecamatan Bekasi Utara, West Java, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kecamatan Bekasi Utara, West Java, Indonesia) | https://id.linkedin.com/jobs/view/retail-specialist-future-store-leader-at-decathlon-4464996334 |
| GTech Group | Senior IT Business Analyst | Tangerang, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/pt-gtech-digital-asia/jobs/269141/senior-it-business-analyst |
| GreenSM Indonesia | Operations Manager (Branch Director) | Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/operations-manager-branch-director~pt-xanhsm-green-and-smart |
| Indosaku | Senior Finance & Accounting & Tax (P2P Lending) | Kota Tangerang Selatan, Banten, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/senior-finance-accounting-tax-p2p-lending-at-indosaku-4455463282 |
| Kompas Gramedia | Civics Teacher at Multimedia Nusantara School | Tangerang, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/kompas-gramedia/jobs/272402/civics-teacher-at-multimedia-nusantara-school |
| Kompas Gramedia | Store Superintendent Gramedia Malang Tlogomas | Malang Kota, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/261474/store-superintendent-gramedia-malang-tlogomas-2 |
| Kompas Gramedia | Sales Superintendent Apprentice Gramedia Lampung Itera [New Outlet] | Bandar Lampung, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/269741/sales-superintendent-apprentice-gramedia-lampung-itera-new-outlet |
| Kompas Gramedia | Store Superintendent Gramedia Samarinda Big Mall | Samarinda, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/271525/store-superintendent-gramedia-samarinda-big-mall-2 |
| Kompas Gramedia | Store Superintendent Gramedia Sorong | Sorong, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/265934/store-superintendent-gramedia-sorong-4 |
| Kompas Gramedia | Store Superintendent Gramedia Subang | Subang, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/272305/store-superintendent-gramedia-subang-3 |
| Kompas Gramedia | Store Superintendent Gramedia Balikpapan Pentacity New Outlet | Balikpapan, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/270982/store-superintendent-gramedia-balikpapan-pentacity-new-outlet |
| Kompas Gramedia | Store Supervisor Gramedia Grand Batam | Batam, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/217842/store-supervisor-gramedia-grand-batam |
| Kompas Gramedia | Store Superintendent Gramedia Palembang Square New Outlet | Palembang, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/271111/store-superintendent-gramedia-palembang-square-new-outlet |
| Kompas Gramedia | Store Superintendent Gramedia Batam City Square | Batam, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/kompas-gramedia/jobs/264511/store-superintendent-gramedia-batam-city-square |
| POSe | Trainer Sales | South Tangerang, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (South Tangerang, Indonesia) | https://www.kalibrr.com/c/pcs-indonesia/jobs/272412/trainer-sales-2 |
| PT Adi Pragata Logistik | Sales Manager B2B Corporate | Cengkareng, Jakarta Raya | 30 | lowongan ditandai segera ditutup/closed | https://id.jobstreet.com/id/job/94082763 |
| PT BFI Finance Indonesia Tbk | Customer Service Branch Semarang | Semarang Kota, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/bfifinance/jobs/271903/customer-service-branch-semarang-4 |
| PT BFI Finance Indonesia Tbk | Asset Management Core System | Tangerang, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/bfifinance/jobs/271918/asset-management-core-system |
| PT BFI Finance Indonesia Tbk | Corporate Social Responsibility Internship | Tangerang, Indonesia | 30 | internship disyaratkan; lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/bfifinance/jobs/270510/corporate-social-responsibility-internship |
| PT BFI Finance Indonesia Tbk | HCBP Data Analyst Internship | Tangerang, Indonesia | 30 | internship disyaratkan; lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/bfifinance/jobs/272093/hcbp-data-analyst-internship |
| PT Bank Mandiri Taspen | Sales Mikro Semarang | Semarang, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-bank-mandiri-taspen/jobs/267506/sales-mikro-semarang |
| PT Bank OCBC NISP, Tbk | Central Operations | Tangerang, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/pt-bank-ocbc-nisp-tbk/jobs/271336/central-operations |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Performance Marketing | Bandung, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/271254/performance-marketing |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Sales Engineer | Tangerang, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/271068/sales-engineer |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Pre Sales Engineer | Tangerang Selatan, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang Selatan, Indonesia) | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/272042/pre-sales-engineer |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Sales Canvasser Gresik | Gresik, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/271940/sales-canvasser-gresik |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Claim Verifier Health Insurance | Semarang, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/270019/claim-verifier-health-insurance |
| PT Infokes Indonesia | System Analyst | Bandung, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-infokes-indonesia/jobs/247558/system-analyst |
| PT Infokes Indonesia | Business Process 2+ Years Experience | Bandung, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-infokes-indonesia/jobs/272145/business-process-2-years-experience |
| PT Kairos Utama Indonesia | Software Engineer .NET | Yogyakarta, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-kairos-utama-indonesia/jobs/270477/software-engineer-net |
| PT Krakatau Posco | Korean Interpreter | Cilegon, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Cilegon, Indonesia) | https://www.kalibrr.com/c/pt-krakatau-posco/jobs/269317/korean-interpreter |
| PT Mitra Berkat Abadi | Sales Taking Order (EDC/QRIS) | Lebak, Banten, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/sales-taking-order-edc-qris-at-pt-mitra-berkat-abadi-4457551455 |
| PT Sekar Bumi Tbk | Engineering Utility Supervisor | Tangerang, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Indonesia) | https://www.kalibrr.com/c/pt-sekar-bumi-tbk-bumi-pangan-group/jobs/272132/engineering-utility-supervisor |
| PT. Evo Manufacturing Indonesia | HC OPERATIONS SUPERVISOR | Palembang, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/269504/hc-operations-supervisor |
| PT. Evo Manufacturing Indonesia | IT Business analyst | Palembang, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/271398/it-business-analyst-2 |
| PT. Evo Manufacturing Indonesia | IT Business Analyst Intern | Palembang, Indonesia | 30 | part-time disyaratkan; lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/271552/it-business-analyst-intern-3 |
| PT. Evo Manufacturing Indonesia | Tax Intern | Palembang, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/271755/tax-intern |
| PT. Galileo Indonesia Perdana (Travelport Indonesia) | GDS Helpdesk Support | Bandung, Indonesia | 30 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-galileo-indonesia-perdana-travelport-indonesia/jobs/271393/gds-helpdesk-support |
| PT. Softex Indonesia | Customer Service General Trade Supervisor | Karawang Regency, West Java, Indonesia | 30 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Karawang Regency, West Java, Indonesia) | https://id.linkedin.com/jobs/view/customer-service-general-trade-supervisor-at-pt-softex-indonesia-4455607823 |
| PT. Happy Country Development (Rentaved) | Senior Quantity Surveyor (QS) | Jembrana, Indonesia | 29 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-happy-country-development-rentaved/jobs/271418/senior-quantity-surveyor-qs |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Telesales Officer Freshgraduate | Sleman, Indonesia | 28 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/272356/telesales-officer-freshgraduate |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Customer Service Officer Tangerang | Tangerang Regency, Indonesia | 28 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang Regency, Indonesia) | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/270196/customer-service-officer-tangerang |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Data Entry & Administrative Support Medan | Medan, Indonesia | 28 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/272408/data-entry-administrative-support-medan |
| PT INDOPACK PLASINDO MAKMUR | Admin Sales Marketing | Curug Bitung, Banten | 28 | lowongan ditandai segera ditutup/closed; lokasi di luar allowlist dan skor <70 | https://id.jobstreet.com/id/job/94001441 |
| PT. Bintang Pelajar | IT Administrator | Bogor, Indonesia | 28 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bogor, Indonesia) | https://www.kalibrr.com/c/pt-bintang-pelajar-1/jobs/271690/it-administrator |
| FIT HUB | Customer Service - Karawang | Karawang Regency | 27 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Karawang Regency) | https://dealls.com/loker/customer-service-karawang-1~fit-hub |
| Anteraja | Staging Store Coordinator | Balikpapan | 26 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/staging-store-coordinator~anteraja |
| FIT HUB | Customer Service - Nusa Dua (Bali) | Bali | 26 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/customer-service-nusa-dua-bali~fit-hub |
| INDODAX | Customer Support Bali | Bali | 26 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/social-media-email-live-chat~indodax |
| PT. Bumame Cahaya Medika | Team Leader Customer Service - Yogyakarta | Yogyakarta | 26 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/team-leader-customer-service-yogyakarta~pt-bumame-cahaya-medika |
| PT. Bintang Pelajar | Kepala Cabang | Bogor, Indonesia | 25 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bogor, Indonesia) | https://www.kalibrr.com/c/pt-bintang-pelajar-1/jobs/268741/kepala-cabang-2 |
| Artajasa Pembayaran Elektronis | Junior Product Manager | Kota Tangerang Selatan, Banten, Indonesia | 24 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/junior-product-manager-at-artajasa-pembayaran-elektronis-4463205003 |
| Artajasa Pembayaran Elektronis | Project Manager | Kota Tangerang Selatan, Banten, Indonesia | 24 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/project-manager-at-artajasa-pembayaran-elektronis-4460255440 |
| CV. Sehat Awet Muda Bahagia | Club Manager | Pangkal Pinang, Indonesia | 24 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/cv-sehat-awet-muda-bahagia/jobs/272196/club-manager |
| Dynapack Asia | Finance Manager | Bekasi, West Java, Indonesia | 24 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi, West Java, Indonesia) | https://id.linkedin.com/jobs/view/finance-manager-at-dynapack-asia-4460482363 |
| Eka Jaya Group | Process Engineer Assistant Manager | Cikupa, Banten, Indonesia | 24 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/process-engineer-assistant-manager-at-eka-jaya-group-4462995945 |
| Eka Jaya Group | Fulfillment Manager | Tangerang, Banten, Indonesia | 24 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/fulfillment-manager-at-eka-jaya-group-4461130251 |
| HAVI | Country Operations Head | Pondok Aren, Banten, Indonesia | 24 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/country-operations-head-at-havi-4465031815 |
| PT Grandwork Interior Indonesia | Interior Project Manager | South Tangerang, Indonesia | 24 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (South Tangerang, Indonesia) | https://www.kalibrr.com/c/pt-grandwork-interior-indonesia/jobs/270003/interior-project-manager |
| PT Tempo Scan Pacific Tbk | Distribution Center Manager - Cikarang | Kecamatan Cikarang Selatan, West Java, Indonesia | 24 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kecamatan Cikarang Selatan, West Java, Indonesia) | https://id.linkedin.com/jobs/view/distribution-center-manager-cikarang-at-pt-tempo-scan-pacific-tbk-4464513495 |
| PT. Lippo Karawaci, Tbk | Financial Planning and Analysis Manager | Kecamatan Karawaci, Banten, Indonesia | 24 | lokasi di luar allowlist dan skor <70 | https://id.linkedin.com/jobs/view/financial-planning-and-analysis-manager-at-pt-lippo-karawaci-tbk-4463598085 |
| Phoenix Contact | Value Chain Manager | Tangerang, Banten, Indonesia | 24 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/value-chain-manager-at-phoenix-contact-4425076258 |
| FIT HUB | Customer Service - Depok | Depok | 23 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Depok) | https://dealls.com/loker/customer-service-depok-4~fit-hub |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Marketing Campaign Makasar | Makassar, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/270162/marketing-campaign-makasar |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Community Development | Malang, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/271850/community-development |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Merchant Acquisition Solo Yogyakarta | Yogyakarta, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/269993/merchant-acquisition-solo-yogyakarta |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Sales Canvasser WiFi | Metro, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/270633/sales-canvasser-wifi |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Partnership Support | Banyumas, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/271740/partnership-support |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Customer Service Representative | Bandung, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/270347/customer-service-representative |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Customer Service Balikpapan | Balikpapan, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/271274/customer-service-balikpapan |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Field Trainer Jogja | Yogyakarta, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/270883/field-trainer-jogja |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Field Operations | Bandung, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/271043/field-operations |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Merchant Monitoring | Batam, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/271273/merchant-monitoring-2 |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Merchant Support Jogja | Yogyakarta, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/271488/merchant-support-jogja |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Account Coordinator | Medan, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/271828/account-coordinator |
| PT Binajasa Sumber Sarana (BSS Recruitment) | Claim Verifier Health Insurance Solo | Surakarta, Indonesia | 23 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-binajasa-sumber-sarana/jobs/271559/claim-verifier-health-insurance-solo |
| PT UNZA VITALIS (a business unit of Wipro Customer Care) | Engineering Manager (Salatiga) | Salatiga | 22 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/engineering-manager-11~wiprounzaid |
| Bank Universal BPR | Relationship Manager (Freshgraduate) | Kota Tangerang Selatan, Banten, Indonesia | 20 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/relationship-manager-freshgraduate-at-bank-universal-bpr-4454700722 |
| Bekerdja.id | Manager RnD (Research and Development) Formulator | Tangerang, Banten, Indonesia | 20 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang, Banten, Indonesia) | https://id.linkedin.com/jobs/view/manager-rnd-research-and-development-formulator-at-bekerdja-id-4460083624 |
| Kanara | Commercial Controller Manager | Kota Tangerang Selatan, Banten, Indonesia | 20 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Kota Tangerang Selatan, Banten, Indonesia) | https://id.linkedin.com/jobs/view/commercial-controller-manager-at-kanara-4457078525 |
| PT. Evo Manufacturing Indonesia | Deputy Department Head – Internal Audit | Palembang, Indonesia | 20 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-evo-manufacturing-indonesia/jobs/269406/deputy-department-head-internal-audit |
| FIT HUB | Customer Service - Kota Bogor | Bogor | 19 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bogor) | https://dealls.com/loker/customer-service-kota-bogor-1~fit-hub |
| FIT HUB | Customer Service - Jakarta Selatan | Tangerang Selatan | 19 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Tangerang Selatan) | https://dealls.com/loker/customer-service-jakarta-selatan-13~fit-hub |
| FIT HUB | Customer Service - Solo | Surakarta | 19 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/customer-service-solo-1~fit-hub |
| FIT HUB | Customer Service - Bali | Bali | 19 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/customer-service-bali-3~fit-hub |
| FIT HUB | Customer Service - Surabaya | Surabaya | 19 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/customer-service-surabaya-1~fit-hub |
| FIT HUB | Customer Service - Taman Galaxy | Bekasi | 19 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi) | https://dealls.com/loker/customer-service-taman-galaxy~fit-hub |
| FIT HUB | Customer Service - Cirebon | Cirebon | 19 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/customer-service-cirebon~fit-hub |
| FIT HUB | Customer Service (Bekasi) | Samarinda | 19 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/customer-service-bekasi-1~fit-hub |
| FIT HUB | Customer Service (Makassar) | Makassar | 19 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/customer-service-makassar~fit-hub |
| FIT HUB | Customer Service (Palembang) | Palembang | 19 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/customer-service-palembang~fit-hub |
| FIT HUB | Customer Service (Malang) | Malang Regency | 19 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/customer-service-malang~fit-hub |
| FIT HUB | Customer Service (Gresik) | Gresik Regency | 19 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/customer-service-gresik~fit-hub |
| FIT HUB | Customer Service (Uluwatu) | Bali | 19 | lokasi di luar allowlist dan skor <70 | https://dealls.com/loker/customer-service-uluwatu~fit-hub |
| FIT HUB | Customer Service (Cikarang) | Bekasi Regency | 19 | lokasi di luar allowlist dan skor <70; lokasi di luar cakupan (Bekasi Regency) | https://dealls.com/loker/customer-service-cikarang~fit-hub |
| PT. Happy Country Development (Rentaved) | Head of Construction | Jembrana, Indonesia | 19 | lokasi di luar allowlist dan skor <70 | https://www.kalibrr.com/c/pt-happy-country-development-rentaved/jobs/271412/head-of-construction |
