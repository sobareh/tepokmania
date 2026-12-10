# Tepokmania Sports

Kas dan riwayat mabar Tepokmania Badminton Club. Beranda, Riwayat, Saldo, dan Tunggakan dapat dibuka langsung. Patungan, Deposit, dan Pembelian Kok memakai PIN admin bersama.

## Jalankan dengan MySQL OCI

Gunakan database Tepokmania khusus yang sudah tersedia. Isi konfigurasi runtime di `.env.production.local` atau environment PowerShell dengan mengikuti [panduan MySQL OCI](docs/DEPLOYMENT.md). Langkah ini memakai server OCI secara langsung.

```powershell
pnpm.cmd install --frozen-lockfile
pnpm.cmd db:generate
pnpm.cmd db:check --target 'mysql.example.net:3306/kas_tepokmania' --prisma
pnpm.cmd build
pnpm.cmd start
```

Jalankan dry-run workbook secara mandiri melalui [panduan migrasi](docs/MIGRATION.md).

## Jalankan dengan MySQL lokal opsional

Siapkan Node.js 22.12+ atau 24, pnpm 11.29.0, dan Docker dengan Compose. Versi yang dipakai saat verifikasi Windows adalah Node.js 24.14.1.

```powershell
Copy-Item .env.example .env
pnpm install --frozen-lockfile
pnpm admin:setup
```

Isi `MYSQL_PASSWORD` dan `MYSQL_ROOT_PASSWORD` dalam `.env` dengan dua rahasia acak yang berbeda. Masukkan kata sandi aplikasi yang sama ke `DATABASE_URL` dan lakukan URL encoding jika diperlukan. Perintah `pnpm admin:setup` meminta empat angka melalui input tersembunyi. Salin keluaran `ADMIN_PIN_HASH` dan `ADMIN_COOKIE_SECRET` ke `.env`. Pilih PIN yang sulit ditebak dan simpan secara terpisah.

```powershell
docker compose up -d mysql --wait
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Buka `http://127.0.0.1:3000`. Jalankan `db:seed` hanya jika data contoh dibutuhkan. Migration menetapkan tarif awal Rp4.500 per kok serta menyiapkan limiter PIN. Seed menambahkan dua pemain sintetis dan dapat dijalankan ulang. Untuk kembali menjalankan app setelah Docker berhenti, gunakan `docker compose up -d mysql --wait` lalu `pnpm dev`.

Compose menerbitkan port MySQL pada `127.0.0.1:3307`. Untuk MySQL 8.4 lokal tanpa Docker, siapkan skema `tepokmania`, `tepokmania_test`, dan `tepokmania_e2e`, buat pengguna aplikasi lokal dengan izin untuk ketiganya, atur zona waktu server UTC, lalu sesuaikan port di `DATABASE_URL`. Skrip migrasi dan seed memeriksa target lokal sebelum bekerja.

## Pemeriksaan

```powershell
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm test:integration
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
pnpm start
```

`pnpm test` menjalankan unit dan integrasi. Untuk integrasi dan Playwright, isi `TEST_DATABASE_URL` pada `.env.test.local` dengan URL instance MySQL loopback untuk fixture. Runner memakai skema `tepokmania_test` dan `tepokmania_e2e` dari instance itu. Tes unit berjalan tanpa database. Playwright menjalankan Next.js pada `127.0.0.1:3101` dengan PIN sintetis dan pengaturan cookie terpisah. Jika Chromium dipasang dengan `PLAYWRIGHT_BROWSERS_PATH`, pakai nilai yang sama saat menjalankan Playwright.

- [Aturan kas, saldo, dan batas input](docs/BUSINESS_RULES.md)
- [Pemetaan dan batas migrasi](docs/MIGRATION.md)
- [Batas penyiapan produksi dan privasi](docs/DEPLOYMENT.md)
- [Hasil Milestone 1 dan UAT](docs/MILESTONE_1.md)
- [Hasil Milestone 2 dan checklist rilis](docs/MILESTONE_2.md)

## Pemeriksaan migrasi dan PWA

```powershell
pnpm.cmd import:dry-run --xlsx "C:\lokasi-pribadi\ekspor.xlsx"
```

Dry-run mandiri membaca file sumber dan menyimpan laporan lokal di `.tepokmania/migration`. Pengujian pengembangan `test:pwa` memakai Chromium dan database fixture loopback. `test:ops` memakai database disposable melalui Docker Compose dan OpenSSL pada PATH atau `TPK_TEST_OPENSSL_BIN`.
