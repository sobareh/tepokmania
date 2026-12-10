# Deployment Tepokmania

Gunakan schema MySQL khusus Tepokmania yang sudah ada di OCI. Contoh memakai `kas_tepokmania`. Ganti dengan nama schema dan hostname aktual yang disetujui. Runbook ini memisahkan koneksi aplikasi, pengecekan akun impor, dan perubahan DDL.

## Koneksi ke MySQL OCI yang sudah ada

Pastikan workstation atau runtime Vercel dapat mencapai endpoint OCI melalui jalur yang diizinkan. Nama DNS pada URL harus cocok dengan sertifikat server. Simpan CA PEM resmi endpoint secara privat. Terapkan allowlist pada NSG, security list, dan firewall host. Port MySQL tidak memerlukan akses publik.

Simpan konfigurasi runtime dalam `.env.production.local` yang diabaikan Git. Ganti placeholder dengan nilai privat dan lakukan URL encoding untuk nama pengguna serta kata sandi dalam URL.

```dotenv
DATABASE_URL="mysql://RUNTIME_USER:URL_ENCODED_PASSWORD@mysql.example.net:3306/kas_tepokmania"
DATABASE_CONNECTION_MODE=tls
DATABASE_CA_PEM_BASE64="BASE64_DARI_CA_PEM"
DATABASE_CONNECTION_LIMIT=2
APP_ORIGIN="http://127.0.0.1:3000"
ADMIN_PIN_HASH=
ADMIN_COOKIE_SECRET=
```

Untuk `pnpm.cmd start` lokal, origin contoh tetap loopback. Untuk Vercel, gunakan origin HTTPS kanonis dari deployment. PIN admin tetap terkunci sampai hash dan signing secret yang disetujui tersedia. Jalankan `pnpm.cmd admin:setup` secara interaktif untuk menghasilkan keduanya.

```powershell
$target = 'mysql.example.net:3306/kas_tepokmania'
$env:DATABASE_CONNECTION_MODE = 'tls'
$env:DATABASE_CA_PEM_BASE64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes('C:\private\mysql-ca.pem'))
pnpm.cmd install --frozen-lockfile
pnpm.cmd db:check --target $target
pnpm.cmd db:generate
pnpm.cmd build
pnpm.cmd start
```

`db:check` membuka koneksi TLS dan memeriksa identitas schema melalui sesi itu. Ia dapat digunakan sebelum Prisma Client dibuat. Alur runtime OCI tidak memerlukan Docker atau server MySQL lokal.

Environment PowerShell mengalahkan file environment. Next.js dan skrip memuat `.env.<mode>.local`, `.env.local`, `.env.<mode>`, dan `.env` sesuai urutan Next.js. Mode test melewatkan `.env.local`. Gunakan `.env.development.local` untuk `pnpm.cmd dev`, `.env.production.local` untuk start dan skrip operator, serta `.env.test.local` dengan `TEST_DATABASE_URL` untuk instance fixture loopback. Pisahkan konfigurasi operator dan runtime ketika bisa. Variabel operator tidak diperlukan di Vercel.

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

## Vercel

- Pilih Next.js dengan Node.js 24 dan pnpm sesuai lockfile. `vercel.json` mengatur instalasi frozen dan build yang menghasilkan Prisma Client. Deploy melalui fungsi Node.js dalam satu region yang sesuai dengan lokasi OCI. Aktifkan Static IPs untuk fungsi, pastikan rute database memakai alamat itu, dan kunci ingress OCI ke daftar yang diverifikasi. Apabila jalur itu belum tersedia, tahan rilis sampai ada jalur privat atau egress terkontrol yang teruji.
- Set `DATABASE_URL` untuk akun runtime, `DATABASE_CA_PEM_BASE64` untuk CA PEM yang dikodekan satu baris, `DATABASE_CONNECTION_LIMIT` untuk ukuran pool (awal 2), serta `APP_ORIGIN` untuk origin HTTPS kanonis. Set `ADMIN_PIN_HASH` dan `ADMIN_COOKIE_SECRET` hanya saat admin diizinkan mulai menulis. Semua konfigurasi rahasia berada di scope Vercel yang sesuai. Scope Preview memakai basis data sintetis terpisah. Build tidak memerlukan akses MySQL.
- Basis data membatasi 50 koneksi total dan 40 koneksi akun runtime. Dengan pool awal 2, uji beban terkontrol dan cek puncak koneksi sebelum rilis. Jika batas terlampaui, turunkan pool atau batasi kapasitas deployment sebelum menaikkan batas server. Catat observasi TLS, latency, tekanan koneksi, cadangan, dan error 5xx. Tes dua sumber Vercel dan percobaan header IP palsu untuk memastikan hanya header platform tepercaya yang menentukan kuota PIN.
- Terapkan perlindungan Vercel atau pembatasan akses jaringan ke seluruh URL yang memiliki data aktual. Laman saldo, tunggakan, dan PNG memuat nama tampilan serta nilai keuangan. Dapatkan persetujuan pemilik sebelum akses internet publik. Verifikasi worker dan manifest tersedia melalui gate yang sama. `APP_ORIGIN` harus sesuai dengan hostname yang dipakai klub.

### Koneksi runtime dan P2028

Set `DATABASE_CONNECTION_MODE=tls`, `DATABASE_URL`, dan `DATABASE_CA_PEM_BASE64` untuk Vercel. Gunakan akun runtime dan nama DNS yang tercantum di sertifikat. Batas pool `DATABASE_CONNECTION_LIMIT=2` adalah titik awal. Satu instance Node.js memakai ulang satu Prisma Client dan satu pool. Replika, fungsi terpisah, dan deployment yang tumpang tindih dapat memiliki pool sendiri. Pool membuka koneksi sesuai permintaan dan melepas koneksi idle setelah 30 detik.

Boleh menguji `DATABASE_CONNECTION_LIMIT=5` setelah mengukur antrean dan jumlah koneksi. Dengan batas akun runtime 40 pada contoh OCI, delapan pool penuh berukuran 5 dapat menghabiskan jatah akun dan enam pool penuh sudah memakai 30 koneksi. Hitung semua replika yang berbagi akun, termasuk deployment saat transisi, menggunakan batas MySQL aktual. Bandingkan `Threads_connected`, `Max_used_connections`, dan koneksi akun runtime pada jam sibuk sebelum menaikkan limit.

Handshake driver diberi waktu 5 detik, antrean pool 12 detik, dan socket yang tidak aktif saat menunggu data 35 detik. Transaksi interaktif Prisma memakai `maxWait` 15 detik dan `timeout` 30 detik. Verifikasi PIN tetap membatasi durasi transaksi aktif ke 12 detik. Pastikan batas durasi fungsi Vercel menyediakan setidaknya 60 detik untuk inisialisasi, antrean, transaksi, dan overhead permintaan. Dashboard, saldo, dan tunggakan membaca snapshot InnoDB dalam satu pernyataan SQL. Riwayat mabar tidak membuka transaksi interaktif. Operasi tulis tetap atomik.

Log runtime `db_connection_failed` mencatat kegagalan koneksi, sedangkan `db_operation_failed` mencantumkan nama operasi seperti `dashboard`, `player_balances`, `arrears`, dan `mabar_history`. Kategori membedakan DNS, timeout TCP yang dilaporkan OS, timeout koneksi/handshake driver, TLS, autentikasi, batas koneksi MySQL, antrean pool, dan batas waktu transaksi interaktif. `db_slow_query` mencatat waktu query Prisma mulai 1 detik. Pengukuran query Prisma dapat mencakup waktu menunggu pool. Periksa jumlah koneksi aktif/idle, panjang antrean, dan hasil health check untuk membedakannya. Log ini hanya berisi kategori, nama operasi tetap, durasi, dan angka pool.

Health check opsional memakai pool runtime yang sama. Buat `DATABASE_HEALTH_TOKEN` acak 32 byte dalam format 64 digit heksadesimal huruf kecil dan simpan sebagai secret server di Vercel. Endpoint merespons 404 tanpa token yang tepat, 200 jika `SELECT 1` sukses, dan 503 dengan kategori yang sudah disanitasi jika gagal. `acquireMs` mencakup antrean dan handshake koneksi baru. `queryMs` mengukur `SELECT 1` setelah koneksi dipinjam. Endpoint memakai `no-store`.

```powershell
$uri = 'https://HOSTNAME-TEPOKMANIA/api/health/db'
Invoke-RestMethod -Uri $uri -Headers @{ Authorization = "Bearer $env:DATABASE_HEALTH_TOKEN" }
```

Jalankan satu health check setelah deploy dan bandingkan dengan log rute yang gagal. Untuk `connection_timeout` generik, periksa DNS endpoint dan akses TCP dari jalur egress Vercel ke OCI. Untuk `pool_exhausted`, periksa kapasitas MySQL dan query lambat sebelum menambah slot. Jika muncul `transaction_acquire_timeout`, gunakan waktu, nama operasi, dan angka pool untuk mencari penundaan saat Prisma memulai transaksi. Simpan log SQL mentah dan debug driver untuk fixture lokal.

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
