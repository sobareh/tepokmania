# Milestone 2 — Migration & Production Readiness

## Hasil lokal

Utilitas impor, PWA, dan konfigurasi OCI Compute/Vercel tersedia. Rehearsal lokal memakai Node.js 24.14.1, pnpm 11.29.0, MySQL 8.4.13 dalam kontainer, serta Chromium Playwright.

| Perintah Windows | Hasil |
| --- | --- |
| `pnpm.cmd install --frozen-lockfile` | Berhasil |
| `pnpm.cmd db:generate` | Prisma Client 7.10.1 berhasil dihasilkan |
| `pnpm.cmd lint` dan `pnpm.cmd typecheck` | Lulus |
| `pnpm.cmd test` | 14 tes unit dan 11 tes integrasi MySQL lulus |
| `pnpm.cmd test:e2e` | 4 skenario lulus |
| `pnpm.cmd test:pwa` | 1 skenario build produksi lulus |
| `pnpm.cmd test:ops` | Lulus pada dua instance MySQL disposable |
| `pnpm.cmd build` | Build produksi berhasil |
| `pnpm.cmd audit --prod --audit-level high` | Tidak ada temuan untuk dependency runtime |
| `pnpm.cmd audit --audit-level high` | Exit 0. Satu advisori sedang tersisa pada `glob` transitif dari tooling Excel. |

Playwright memakai `$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD/.tepokmania/browsers"`. Rehearsal operasi memakai `$env:TPK_TEST_OPENSSL_BIN = 'C:\Program Files\Git\usr\bin\openssl.exe'`.

Pemeriksaan 18 manifest file trace build tidak menemukan referensi ke laporan privat, file environment, atau ekspor Excel.

Playwright memverifikasi rute pada lebar 360, 390, 768, dan 1440 piksel, serta PNG, PIN, dan replay formulir. Fixture tetap menghasilkan kas **Rp19.000** serta saldo pemain **Rp86.500**. Pengujian PWA memeriksa manifest, ikon, kelayakan instalasi Chromium, hanya halaman offline di Cache Storage, dan tombol transaksi yang nonaktif saat sambungan putus. Rehearsal operasi memeriksa TLS, penolakan CA dan hostname yang salah, akun DDL dan impor terpisah, replay CLI, pembatasan runtime, serta restore yang menghasilkan kas dan jumlah transaksi yang sama.

## Dry-run workbook

```powershell
pnpm.cmd import:dry-run --xlsx 'C:\Users\DAC\Downloads\Tagihan Mabar Tepokmania.xlsx'
```

Dry-run menghasilkan laporan dan exit code 2 karena terdapat **24 temuan penghalang** pada **306 baris sumber** yang diperiksa. Tiga baris pengeluaran memiliki tanggal dan deskripsi terbalik, empat kelompok sesi ambigu, 14 temuan rekonsiliasi saldo, serta tiga temuan pada validasi top-up, mabar, atau pencocokan pemain. Tempat penyimpanan privat `.tepokmania/migration/2026-12-09T06-03-52-613Z-e42f3eaacdc4/` memuat JSON dan tiga CSV. Persetujuan hanya dapat diberikan pada hasil dry-run tanpa penghalang.

## Berkas yang ditambah atau diperbarui

- `scripts/migration/`, `prisma/schema.prisma`, dan migrasi `20261209010000_legacy_provenance` memuat validasi, rekonsiliasi, apply, dan provenance.
- `app/manifest.ts`, `app/layout.tsx`, `public/sw.js`, `public/pwa/`, `proxy.ts`, dan `components/tepokmania/` memuat pemasangan, fallback offline, header keamanan, dan kontrol kondisi offline.
- `infra/mysql/`, `lib/db/`, `lib/services/writes.ts`, `scripts/db-deploy.ts`, `.env.example`, `.vercelignore`, `vercel.json`, dan konfigurasi Next memuat TLS, pembatasan akun, dan pengaturan deployment.
- `tests/`, `scripts/test-environment.mjs`, `scripts/test-ops.ts`, `playwright.pwa.config.ts`, `tsconfig.e2e.json`, `package.json`, `pnpm-workspace.yaml`, dan lockfile memuat verifikasi dan versi dependency.
- `README.md`, [panduan migrasi](MIGRATION.md), dan [runbook deployment serta rollback](DEPLOYMENT.md) memuat perintah operator.

## Checklist rilis

- [ ] Selesaikan temuan workbook, bekukan penulisan Sheets, dan verifikasi ekspor final.
- [ ] Dapatkan persetujuan digest, target impor, dan keputusan selisih saldo.
- [ ] Konfirmasi host OCI, VCN, DNS dan CA, alamat egress Vercel, serta aturan akses yang disetujui.
- [ ] Provision instance khusus dan verifikasi TLS, grants, batas koneksi, dan backup/restore aktual.
- [ ] Periksa kebijakan akses saldo publik, deployment Node.js, dan smoke test dari Vercel.
- [ ] Setelah apply yang disetujui, cocokkan saldo, audit, dan hitungan transaksi sebelum cutover. Verifikasi pemasangan pada perangkat klub sebagai bagian dari UAT.

Provisioning OCI, impor workbook historis, dan deployment Vercel masih menunggu persetujuan dan akses target. Hasil di atas berasal dari pemeriksaan workbook tanpa penulisan dan fixture lokal sintetis.
