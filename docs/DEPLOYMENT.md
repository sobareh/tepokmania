# Deployment Tepokmania

Gunakan schema MySQL khusus Tepokmania yang sudah ada di OCI. Contoh memakai `kas_tepokmania`. Ganti dengan nama schema dan hostname aktual yang disetujui. Runbook ini memisahkan koneksi aplikasi, pengecekan akun impor, dan perubahan DDL.

## Vercel dan MySQL OCI

Gunakan preset Next.js dan Node.js 24. `vercel.json` menjalankan instalasi sesuai lockfile, membuat Prisma Client, dan membangun aplikasi. Atur lima variabel berikut di scope Production.

```dotenv
DATABASE_URL="mysql://RUNTIME_USER:URL_ENCODED_PASSWORD@mysql.example.net:3306/kas_tepokmania"
DATABASE_CA_PEM_BASE64="BASE64_DARI_CA_PEM"
APP_ORIGIN="https://HOSTNAME-TEPOKMANIA"
ADMIN_PIN_HASH="HASIL_ADMIN_SETUP"
ADMIN_COOKIE_SECRET="HASIL_ADMIN_SETUP"
```

Gunakan akun runtime dan URL-encode nama pengguna serta kata sandi. Host DNS harus cocok dengan sertifikat MySQL. `DATABASE_CA_PEM_BASE64` adalah CA PEM tepercaya yang dikodekan sebagai satu baris. Gunakan origin HTTPS kanonis dan jalankan `pnpm.cmd admin:setup` untuk membuat hash PIN dan secret cookie. Pool driver dibatasi dua koneksi per instance. `DATABASE_CONNECTION_MODE=local` khusus pengembangan pada `127.0.0.1` atau `localhost`. TLS merupakan default.

Pastikan jalur keluar Vercel diizinkan oleh firewall host dan allowlist OCI. Gunakan satu region yang dekat dengan OCI. Lindungi halaman dan PNG yang berisi data aktual dengan akses yang disetujui pemilik. Gunakan data sintetis untuk scope Preview.

### Diagnosis koneksi baca-saja

Untuk pemeriksaan dari workstation yang punya akses jaringan ke OCI, simpan konfigurasi database dalam `.env.production.local` yang diabaikan Git. Jika `.env` lokal berisi `DATABASE_CONNECTION_MODE=local`, set `DATABASE_CONNECTION_MODE=tls` di `.env.production.local` atau pada sesi PowerShell agar pemeriksaan memakai TLS.

```powershell
$target = 'mysql.example.net:3306/kas_tepokmania'
$env:DATABASE_CONNECTION_MODE = 'tls'
$env:DATABASE_CA_PEM_BASE64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes('C:\private\mysql-ca.pem'))
pnpm.cmd db:generate
pnpm.cmd db:check --target $target --prisma
```

`db:check` menegosiasikan TLS, memeriksa schema, dan menjalankan `SELECT 1` melalui koneksi MariaDB langsung. Opsi `--prisma` melanjutkan pemeriksaan dengan `SELECT 1` dan `MabarSession.findMany` hanya jika koneksi langsung berhasil. Jika gagal di Vercel, lihat `database_driver_error` di Function Logs. Pesan `pool failed to retrieve a connection from pool` dengan `45028` dan `active=0 idle=0` berarti driver menyimpan kegagalan saat membuat koneksi. Ikuti kode penyebab seperti `ENOTFOUND` (DNS), `ECONNREFUSED` atau `ER_CONNECTION_TIMEOUT` (jaringan atau listener), kode sertifikat (TLS), atau `ER_ACCESS_DENIED_ERROR` (akun). Log hanya merekam kode yang disanitasi.

Environment PowerShell mengalahkan file environment. Gunakan `.env.development.local` untuk `pnpm.cmd dev`, `.env.production.local` untuk start dan skrip operator, serta `.env.test.local` dengan `TEST_DATABASE_URL` untuk fixture loopback. Konfigurasi impor dan DDL hanya dipakai oleh skrip operator.

## Deploy schema yang disetujui

Siapkan akun runtime, import, dan DDL dengan hak minimum sesuai tugasnya. Template SQL di `infra/mysql/` menggunakan `tepokmania_prod`; sesuaikan secara terkontrol ke nama schema aktual pada salinan privat sebelum dijalankan oleh administrator database. Runtime membutuhkan akses tabel aplikasi, akun impor membutuhkan SELECT dan INSERT pada tabel impor dan ledger sesuai template, dan akun DDL hanya diaktifkan untuk migrasi schema.

Masukkan nilai berikut dalam environment operator privat, melalui PowerShell atau `.env.production.local`.

```dotenv
MIGRATION_DATABASE_URL="mysql://IMPORT_USER:URL_ENCODED_PASSWORD@mysql.example.net:3306/kas_tepokmania"
MIGRATION_DDL_DATABASE_URL="mysql://DDL_USER:URL_ENCODED_PASSWORD@mysql.example.net:3306/kas_tepokmania"
MIGRATION_DB_CA_FILE="C:/private/mysql-ca.pem"
DATABASE_CONNECTION_MODE=tls
```

```powershell
$target = 'mysql.example.net:3306/kas_tepokmania'
$env:DATABASE_CONNECTION_MODE = 'tls'
$env:MIGRATION_DB_CA_FILE = 'C:\private\mysql-ca.pem'
pnpm.cmd import:verify --target $target
# Hanya setelah schema deploy disetujui, jalankan perintah berikut.
pnpm.cmd db:deploy --target $target
pnpm.cmd import:verify --target $target
```

Target kosong yang belum dimigrasi dapat melaporkan tabel belum tersedia. Jalankan ulang verifikasi setelah migrasi schema dan pemberian grants. `db:deploy` mengonfirmasi target serta TLS, lalu menjalankan `prisma migrate deploy` memakai CA dan mode strict. Jalankan dari akses operator yang disetujui. Jika schema memuat tabel dari pengaturan lama atau riwayat migrasinya berbeda, hentikan proses dan tinjau status sebelum mengubahnya. Gunakan [panduan migrasi](MIGRATION.md) untuk apply data historis yang sudah disetujui.

## Rehearsal atau instalasi baru yang terpisah

1. Verifikasi host, kapasitas disk, VCN, antarmuka, dan alamat layanan yang khusus untuk Tepokmania. Gunakan proyek Compose `tepokmania-prod`, volume khusus, dan akun baru. Tetapkan batas akses pada antarmuka itu. Pastikan seluruh NSG, security list, dan firewall host efektif hanya untuk jaringan operator privat dan IP egress Vercel yang ditetapkan. Periksa koneksi ditolak dari sumber di luar allowlist.
2. Gunakan satu rilis MySQL 8.4 yang disetujui dengan digest image. Siapkan direktori sertifikat privat dengan `ca.pem`, `server.pem` yang mencakup hostname DB dalam SAN, dan `server-key.pem` yang dapat dibaca oleh mysqld. Simpan kunci server dan file kata sandi root di luar repo. Pisahkan CA dan kunci penerbit dari runtime.
3. Isi file environment operator privat dengan `TPK_MYSQL_IMAGE`, `TPK_BIND_IP`, `TPK_DB_PORT`, `TPK_TLS_DIR`, dan `TPK_ROOT_SECRET_FILE`. Jalankan konfigurasi dan periksa proyek, alamat port, volume, dan image sebelum menyalakan instance.

```sh
docker compose --env-file /secure/tepokmania-compose.env -f infra/mysql/compose.production.yaml config --quiet
docker compose --env-file /secure/tepokmania-compose.env -f infra/mysql/compose.production.yaml up -d --wait
```

Gunakan soket root lokal untuk menjalankan salinan privat `infra/mysql/bootstrap.sql`. Ganti placeholder empat kata sandi dengan nilai acak heksadesimal sebelum menjalankan SQL. Jalankan `pnpm db:deploy` memakai akun DDL, kemudian `infra/mysql/runtime-grants.sql` melalui soket root. Verifikasi `SHOW GRANTS`, nilai `Ssl_cipher`, penolakan CA yang salah, dan penolakan hostname yang berbeda. Akun runtime tidak perlu hak membaca manifest atau menjalankan DDL. Rotasi akun impor dan DDL atau kunci aksesnya setelah cutover.

Untuk rehearsal jalankan `pnpm.cmd test:ops`. Skrip menggunakan port loopback 3317 dan 3318 dengan proyek Compose sintetis dan volume sementara terpisah.

## Backup dan rollback

Buat backup harian dengan akun backup melalui TLS dan letakkan pada OCI Object Storage privat dengan enkripsi, akses operator terbatas, dan retensi awal 30 hari. Ambil backup tambahan sebelum migrasi skema dan sebelum cutover. Simpan ekspor Sheets final, tinjauan, digest, dan hasil verifikasi secara privat. Bila pemilik memerlukan RPO di bawah interval backup, persiapkan binlog dan uji restore point-in-time terlebih dahulu.

```sh
mysqldump --defaults-extra-file=/secure/tepokmania-backup.cnf \
  --ssl-mode=VERIFY_IDENTITY --ssl-ca=/secure/ca.pem \
  --single-transaction --skip-lock-tables --skip-triggers --no-tablespaces --set-gtid-purged=OFF \
  --databases tepokmania_prod > /secure/tepokmania-prod.sql
```

File opsi MySQL di luar repo memuat akun backup yang hanya memiliki SELECT. Skema saat ini menggunakan constraint dan tidak memiliki trigger. Tinjau opsi dump jika migrasi mendatang memperkenalkan trigger. Enkripsi dump sebelum mengunggah dan batasi akses ke objek. Restore ke instance disposable yang terpisah dan kosong. Periksa migrasi, hitungan tabel, audit, provenance, saldo, total kas, dan arrears. Catat durasi restore aktual dan waktu snapshot.

**Cutover**. Bekukan pencatatan Sheets. Ambil ekspor final, dry-run, dan persetujuan digest. Backup tujuan yang kosong, apply sekali, lalu cocokkan laporan dan smoke test sebelum membagikan link. Cek dashboard, riwayat, saldo, PNG, instalasi PWA, dan akses admin. Uji transaksi tulis yang mengubah saldo pada fixture privat. Setelah cutover, simpan Sheets sebagai arsip baca saja.

**Rollback sebelum penulisan baru**. Hentikan akses ke aplikasi baru dan kunci operasi tulis, periksa audit, lalu gunakan kembali Sheets hanya jika tidak ada transaksi baru. Pertahankan target dan log impor untuk investigasi.

**Rollback setelah penulisan baru**. Bekukan penulisan pada semua deployment yang terhubung. Operator berwenang dapat mencabut hak tulis runtime dan menutup koneksi aktif jika diperlukan. Ambil backup sebelum memperbaiki. Utamakan rollback deployment yang kompatibel dengan skema sekarang. Jika restore diperlukan, pulihkan ke instance baru dan rekonsiliasi transaksi pasca-snapshot sebelum mengganti endpoint. Persetujuan pemilik diperlukan sebelum link Sheets dibuka lagi.
