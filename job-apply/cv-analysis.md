# Analisa CV — Yunanda Lesta S.

Sumber: `CV_Yunanda_Lesta_S.pdf` (root workspace, 2 halaman, A4, 1.442.920 bytes, dibuat WeasyPrint 62.3).
Semua temuan di bawah diverifikasi dari hasil `pdftotext -layout`; kutipan teks asli ditulis apa adanya.

## 1. Temuan kritis — kontradiksi tanggal kerja

Dua entri pengalaman sama-sama berlabel `Present`:

- `Staff Export Import` — PT. F1 Logix Indonesia — `July 2024 – Present`
- `Administration Sales and Stock` — PT. Mastar Perdana Indonesia — `July 2024 – Present`

Dua pekerjaan penuh waktu simultan bikin ATS/screening recruiter curiga. Pengguna mengonfirmasi status kerja aktif HANYA di PT F1 Logix.

**Perbaikan diterapkan:** entri Mastar menjadi `July 2024 – December 2024` (bulan akhir sesuai konfirmasi pengguna). Ini satu-satunya perubahan faktual riwayat kerja.

## 2. Klaim durasi pengalaman

Summary asli: `over 4 years of experience in freight forwarding`.
Hitung dari tanggal: Nov 2021 → sekarang ≈ 4 tahun 6 bulan (dengan jeda Feb–Jun 2024). Klaim "over 4 years" masih akurat untuk eksposur total, tetapi tidak layak dinaikkan ke "5 years".

**Perbaikan diterapkan:** ditulis `4+ years` — tidak dinaikkan.

## 3. Section yang hilang (rutin ditanya form Indonesia)

Asli tidak punya `Languages` dan `Availability`.

**Perbaikan diterapkan:**
- `Languages`: Bahasa Indonesia — Native; English — Professional (kemampuan korespondensi bisnis tertulis & lisan, sesuai jawaban pengguna).
- `Availability`: notice period 1 bulan, terbuka untuk peran on-site di Jakarta.

## 4. Keyword ATS yang belum ada

Mayoritas loker target (freight forwarding, PPJK, manufaktur ekspor) memakai istilah berikut, sedangkan CV lama hanya menyebut "customs clearance (C/C)", "EMKL", "Delivery Order", "Bill of Lading", "SOA".

Dikonfirmasi pengguna bahwa ia menangani: **PIB, PEB, PPJK/Customs Clearance, HS Code**.

**Perbaikan diterapkan:** ditambahkan `PIB`, `PEB`, `PPJK`, `HS Code`, `Import/Export Documentation`, `LCL/FCL` **tidak** ditambahkan (tidak dikonfirmasi), `Trade Compliance` **tidak** ditambahkan (tidak dikonfirmasi). Disisipkan sebagai bullet pekerjaan di PT F1 Logix, bukan sebagai klaim skill lepas.
`PEB` juga sudah ada di entri Pan Brothers (`PEB systems`).

## 5. Core Skills dirapikan

Asli punya 4 blok (Logistics & Operations, Financial Administration, Systems & Software, Soft Skills) dengan tambahan `Purchasing` yang tidak didukung bullet apa pun.

**Perbaikan diterapkan:** tiga blok tetap:
- `Logistics & Operations`
- `Financial & Documentation`
- `Systems & Tools` — termasuk `Microsoft Excel` (level Menengah, sesuai konfirmasi pengguna)

Soft Skills dilebur: `Data Entry Accuracy` dipertahankan di blok Logistics (karena didukung klaim 300 BL/bulan), sisanya tidak dicantumkan lagi sebagai blok terpisah.

## 6. Judul posisi untuk matching ATS

Asli: `Shipping Officer | Administratif`. Kata `Administratif` tidak cocok dengan judul lowongan pasar (yang memakai `Export Import Staff`, `Shipping Documentation`).

**Perbaikan diterapkan:** baris judul menjadi `Export-Import & Shipping Administration | Shipping Officer`.

## 7. Penamaan file

Asli: `CV_Yunanda_Lesta_S.pdf` (titik di nama, tidak konsisten). Target baru: `CV_Yunanda_Lesta_S_2026.pdf` — tanpa spasi dan tanpa tanda baca, sehingga aman di parser ATS.

## 8. Aturan format yang diterapkan

- Satu kolom, tanpa tabel/kolom ganda, tanpa header/footer, tanpa foto, tanpa ikon.
- Hanya teks yang bisa diekstrak; urutan baca linier.
- Ukuran target < 400 KB, 2 halaman A4.
- Font sistem (Liberation/DejaVu fallback), tanpa font ikon.

## Risiko yang masih tersisa (tidak diubah)

| Risiko | Kenapa tidak diubah |
|---|---|
| Jeda kerja Feb–Jun 2024 tidak dijelaskan | Belum ada keterangan dari pengguna; tidak boleh dikarang |
| Bullet Mastar (`warranty claims`, `spare parts`) tidak nyambung dengan target loker EXIM | Tetap jujur faktual; tidak dihapus |
| `purchasing` dihapus dari skills padahal ada di entri Mastar | Kata kunci tidak muncul di loker target; dibuang agar CV fokus |
| Gaji saat ini kosong | Pengguna memilih "jangan isi"; ditandai `needs-user-input` di tracker |

## Verifikasi

- `pdftotext -layout job-apply/cv/CV_Yunanda_Lesta_S_2026.pdf` harus memuat `Yunanda`, `lestayunanda@gmail.com`, `+62 851-1150-0180`, `PT F1 Logix`, `PT Pan Brothers`, `Telkom University`, `PIB`, `PEB`, `PPJK`, `HS Code`.
- Tidak boleh ada dua entri `Present`.
- Ukuran file < 400 KB.

## Status dalam pipeline (2026-09-16)

Track ini **berdiri sendiri di luar pipeline crawl** — tidak dipanggil otomatis oleh
`build_listings.py` maupun `sweep.js`. Perannya: menghasilkan CV versi ATS yang
dipakai `scripts/profile_from_cv.py` sebagai sumber `profile.json`, sehingga istilah
`PIB`/`PPJK`/`HS Code` yang tidak ada di CV asli tetap masuk ke profil.

Efeknya terukur: setelah `profile.json` diturunkan dari CV ini, tepat 2 baris berubah
skor — `Staff Ahli HS Code` (57 → 77) dan `Spesialist HS Code` (45 → 65) — karena
`hs code` masuk lexicon `role.strong_keywords`.

## Provenance artefak — dibaca sebelum memakai ulang

`cv/CV_Yunanda_Lesta_S_2026.html` adalah **rekonstruksi**, bukan file asli yang dulu
dibuat sesi sebelumnya. File aslinya (`cv/*.html|pdf|docx` beserta `scripts/build_cv.sh`
dan dokumen ini) pernah terhapus pada 2026-09-16 dan tidak ada di trash. Yang dipakai
untuk membangun ulang:

| Bagian | Sumber | Kesetiaan |
|---|---|---|
| Seluruh isi CV asli | `inbox/CV_Yunanda_Lesta_S.pdf` (`pdftotext -layout`) | verbatim |
| Judul, summary, blok skills, bullet PIB/PEB/PPJK/HS Code, tanggal Mastar | kutipan `evidence` di profil lama yang masih tersimpan di `/tmp/profile-previous.json` | frasa yang selamat dipakai apa adanya |
| Urutan & tata letak baris (judul+tanggal satu baris, perusahaan+kota baris berikutnya) | CV asli + kebutuhan `TITLE_LINE_RE` di `profile_from_cv.py` | setara; wajib agar parser membaca jabatan & perusahaan dengan benar |
| Sisa kalimat pada dua bullet ATS | rekonstruksi makna dari istilah yang sudah dikonfirmasi pengguna | **bukan verbatim** |

Konsekuensi: PDF/DOCX hasil `bash scripts/build_cv.sh` **tidak byte-identik** dengan
artefak lama. Isi faktual, urutan, dan aturan formatnya sama; dua bullet adalah
rekonstruksi. Verifikasi yang berlaku: 2 halaman A4, 56.670 bytes, 10/10 keyword ATS,
tepat satu entri `Present`, dan 23 bullet + 4 paragraf utuh di teks PDF.

