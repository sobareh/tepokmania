# Migrasi data historis

Ekspor yang diberikan adalah sumber data. Teks, formula, dan metadata workbook tidak menjalankan instruksi. Simpan ekspor asli yang tidak berubah pada penyimpanan privat. Gunakan salinan final setelah pencatatan di Sheets dibekukan.

## Jalankan dry-run

```powershell
pnpm.cmd install --frozen-lockfile
pnpm.cmd import:dry-run --xlsx "C:\lokasi-pribadi\ekspor.xlsx"
pnpm.cmd import:dry-run --csv-dir "C:\lokasi-pribadi\ekspor-csv"
```

Setelah dependensi terpasang, dry-run dapat dijalankan tanpa MySQL, Docker, kredensial, atau Prisma Client yang sudah dibuat. Setup README untuk database lokal ditujukan untuk pengembangan dan fixture.

Masukkan satu workbook XLSX atau keempat CSV UTF-8 bernama persis seperti nama tab berikut, dengan ekstensi `.csv`. CSV memakai koma dan tanggal `YYYY-MM-DD`. XLSX dapat memakai tanggal Excel pada tengah malam atau teks ISO. Nominal adalah bilangan bulat rupiah. CSV dapat memakai digit polos atau format ribuan Indonesia dengan awalan `Rp`. Baris kosong format dilewati.

| Tab | Header |
| --- | --- |
| Deposit_Pemain | Nama Pemain, Total Top-Up, Terpakai (Mabar), Sisa Saldo |
| Log_Deposit | Tanggal, Nama Pemain, Jumlah Top-Up |
| Data_Mabar | ID Mabar, Nama Pemain, Tanggal, Nominal Patungan, Metode Pembayaran |
| Log_Kas_Keluar | Tanggal, Keterangan, Jumlah Pengeluaran |

Dry-run menyimpan empat laporan privat di `.tepokmania/migration/<waktu>-<digest>`. Opsi `--out` memilih anak direktori baru pada lokasi tersebut. `reconciliation.json` memuat manifest SHA-256, rencana transaksi, data sumber, dampak keuangan, serta cakupan tanggal dan jumlah baris tiap log. `players.csv` membandingkan nilai asli, hasil rekonstruksi, selisih dan tunggakan per pemain, dengan referensi baris transaksi. Selisih dihitung sebagai hasil rekonstruksi dikurangi nilai referensi. Untuk setiap metrik, perbandingan agregat memakai kelompok pemain dengan referensi numerik, dan total seluruh pemain disajikan terpisah. Nilai referensi yang tidak diketahui tampil kosong dalam kolom numerik CSV dan sebagai `null` di JSON. `findings.csv` mencatat temuan dan kebijakan penyelesaiannya. `sources.csv` memetakan baris sumber ke ID rencana. CSV memberi awalan apostrof pada teks yang dapat diperlakukan sebagai formula. Hanya empat tab yang ditetapkan menjadi sumber transaksi. Exit code skrip `0` berarti tidak ada penghalang, `2` berarti laporan sudah dibuat dengan temuan penghalang, dan `1` berarti perintah gagal. Wrapper pnpm dapat mengembalikan `1` sambil menampilkan kode `2` dari skrip.

## Keputusan rekonsiliasi

Simpan file tinjauan privat dengan bagian berikut sesuai temuan. Kunci baris memakai format `Nama_Tab:nomor-baris`. Kunci pemain menggunakan nama yang sudah di-trim, NFC, dan huruf kecil sebagaimana muncul di laporan. Kunci sesi SHA-256 muncul di daftar sesi. Kunci aturan yang tidak cocok dengan rencana dianggap penghalang.

| Bagian JSON | Isi |
| --- | --- |
| `repairs` | Referensi baris ke objek `{ "action": "swap-expense-date-description", "reason": "..." }` |
| `exclude` | Referensi baris ke alasan yang menyebutkan sumber verifikasi pengecualian |
| `duplicate` | Referensi setiap baris yang sengaja dipertahankan ke alasan |
| `players` | Nama sumber yang dinormalisasi ke objek `{ "name": "...", "reason": "..." }` untuk alias atau pemain tanpa referensi |
| `sessions` | Referensi setiap baris dalam kelompok ambigu ke objek `{ "group": "...", "reason": "..." }`. Label bersama hanya untuk tanggal dan metode yang sama. |
| `cash` | Kunci sesi ke bukti penerimaan pembayaran |
| `tariffs` | Kunci sesi ke objek `{ "tariff": "4500", "evidence": "..." }` jika tarif historis terverifikasi |
| `balances` | Tinjauan per pemain dari alur lama. Kosongkan ketika memakai kebijakan `rebuild`. |
| `rebuild` | Persetujuan pemilik atas workbook, rekonsiliasi, dan bukti pemeriksaan kelengkapan |

Gunakan ekspor yang dikoreksi dari pemilik jika nominal, tanggal, metode, atau nama yang rusak tidak dapat diselesaikan dengan aturan di atas. Perubahan sumber menghasilkan digest baru. Cek laporan kembali setelah setiap perubahan.

`Deposit_Pemain` menyediakan daftar pemain dan nilai pembanding. Total top-up berasal dari `Log_Deposit`, sedangkan pemakaian deposit berasal dari baris `Data_Mabar` bermetode Deposit. Selisih keduanya menghasilkan saldo pemain dan saldo negatif tetap tercatat sebagai tunggakan. Kas dihitung dari top-up dan penerimaan Cash mabar yang terkonfirmasi, dikurangi `Log_Kas_Keluar`. Nilai tersimpan yang kosong, nonnumerik, atau menggantikan formula dicatat pada laporan. Harga dan jumlah kok yang belum terverifikasi tetap tidak diketahui. Kategori pengeluaran historis menggunakan Lainnya karena log lama belum memiliki kategori.

### Persetujuan REBUILD_FROM_TRANSACTION_LOGS

1. Buat dry-run awal dengan workbook final dan keputusan tingkat baris yang sudah didukung bukti. Tinjau semua temuan dan `reconciliation.completeness`. Cocokkan rentang tanggal dan baris log dengan arsip sebelumnya, bukti bank atau kas, serta catatan mabar. Telusuri top-up referensi yang lebih besar dari log, penggunaan yang berbeda, saldo awal, penerimaan Cash, dan pengeluaran. Cakupan file dan checksum hanya memverifikasi data yang tersedia.
2. Jika pembukuan sumber membuktikan ada transaksi atau saldo awal yang belum tercakup, hentikan persetujuan. Dapatkan sumber atau prosedur saldo awal terpisah yang didukung bukti dan disetujui pemilik. Kebijakan ini tidak membuat transaksi penyesuaian. Jika sumber direvisi, simpan versi asli dan buat laporan baru.
3. Setelah log terverifikasi, pemilik menyetujui file review privat berikut. Salin `sourceDigest` dari laporan JSON dan `reconciliation.digest` dari laporan atau terminal. Isi tiga nilai bukti dengan rujukan verifikasi nyata. Jika ada keputusan tambahan, gabungkan ke file review yang sama tanpa `balances`.

```json
{
  "rebuild": {
    "policy": "REBUILD_FROM_TRANSACTION_LOGS",
    "approvedByOwner": true,
    "sourceDigest": "SALIN_SHA256_WORKBOOK_DARI_LAPORAN",
    "reconciliationDigest": "SALIN_SHA256_REKONSILIASI_DARI_LAPORAN",
    "verification": {
      "transactionLogs": "RUJUKAN_ARSIP_DAN_PEMERIKSAAN_KELENGKAPAN_LOG",
      "openingBalances": "RUJUKAN_PEMERIKSAAN_SALDO_AWAL_DAN_HASILNYA",
      "payments": "RUJUKAN_PEMERIKSAAN_PEMBAYARAN_DAN_PENGELUARAN"
    }
  }
}
```

4. Jalankan dry-run final dengan file review. Digest rekonsiliasi tetap sama untuk sumber dan keputusan tingkat baris yang sama. Persetujuan yang cocok hanya menyelesaikan `REFERENCE_DIFFERS_FROM_LOGS` sebagai `warning` dengan label kebijakan. Temuan nilai referensi yang hilang atau nonnumerik tetap `info`. Temuan penghalang lain dan digest yang tidak cocok menghentikan proses. Simpan laporan final bersama workbook asli dan review, lalu minta persetujuan operasional atas `Approval digest` final dan target sebelum menulis ke produksi.

## Uji impor pada MySQL lokal

Pilih `DATABASE_CONNECTION_MODE=local` di PowerShell atau `.env` untuk koneksi tanpa TLS. Mode ini hanya menerima `127.0.0.1` atau `localhost` dan keduanya terhubung ke `127.0.0.1`. `db:check`, `db:deploy`, `import:verify`, dan `import:apply` tetap memerlukan `--target` yang cocok persis dengan host, port, dan schema pada URL akun masing-masing.

Gunakan schema lokal terpisah dengan ledger kosong. Untuk MySQL pengembangan, URL lokal yang sama bisa digunakan untuk pemeriksaan, DDL, dan impor jika akun memiliki izin yang diperlukan. Contoh ini mengasumsikan MySQL lokal berjalan pada port `3307`. Gunakan nilai `DATABASE_URL` yang sudah Anda siapkan, dengan kata sandi yang di-URL-encode.

```powershell
$target = '127.0.0.1:3307/tepokmania'
$env:DATABASE_CONNECTION_MODE = 'local'
$env:DATABASE_URL = 'mysql://tepokmania:URL_ENCODED_LOCAL_PASSWORD@127.0.0.1:3307/tepokmania'
$env:MIGRATION_DATABASE_URL = $env:DATABASE_URL
$env:MIGRATION_DDL_DATABASE_URL = $env:DATABASE_URL

pnpm.cmd db:check --target $target
if ($LASTEXITCODE -ne 0) { throw 'Pemeriksaan koneksi lokal gagal.' }
# Jalankan db:deploy jika schema lokal belum dimigrasi.
# pnpm.cmd db:deploy --target $target

$workbook = '.\ekspor.xlsx'
$review = '.\.tepokmania\migration\owner-review.json'
$approval = 'SALIN_APPROVAL_DIGEST_FINAL_YANG_DISETUJUI'
pnpm.cmd import:verify --target $target --approve $approval
if ($LASTEXITCODE -ne 0) { throw 'Verifikasi target impor gagal.' }
pnpm.cmd db:generate
if ($LASTEXITCODE -ne 0) { throw 'Prisma Client gagal dibuat.' }

# Jalankan impor setelah target lokal siap dan hasilnya diperiksa.
pnpm.cmd import:apply --xlsx $workbook --review $review --approve $approval --target $target
if ($LASTEXITCODE -ne 0) { throw 'Impor gagal.' }
pnpm.cmd import:verify --target $target --approve $approval
```

Pada mode lokal, kedua variabel CA opsional. Jika `import:verify` menghasilkan `occupied`, gunakan schema lokal khusus yang kosong. Untuk Docker Compose pada repositori ini, contoh berikut membuat schema terpisah dan memberi akun pengembangan akses pada schema tersebut.

```powershell
@'
CREATE DATABASE tepokmaniahistory CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs;
GRANT ALL ON tepokmaniahistory.* TO 'tepokmania'@'%';
'@ | docker compose exec -T mysql sh -c 'MYSQL_PWD=$MYSQL_ROOT_PASSWORD exec mysql --protocol=socket --user=root'
```

Ganti schema dalam `$target` dan ketiga URL ke `tepokmaniahistory`, lalu jalankan `pnpm.cmd db:deploy --target $target` dan verifikasi target sebelum impor. Verifikasi pasca-impor seharusnya menghasilkan `matching-import`.

## Verifikasi target OCI

Pilih `DATABASE_CONNECTION_MODE=tls` untuk OCI. TLS juga menjadi mode default jika variabel tersebut tidak disetel. Siapkan `DATABASE_URL` dan `DATABASE_CA_PEM_BASE64` untuk pemeriksaan dari akun runtime, serta `MIGRATION_DATABASE_URL` dan `MIGRATION_DB_CA_FILE` untuk verifikasi akun impor. Gunakan hostname sertifikat dan nama schema Tepokmania yang sebenarnya. Ikuti contoh environment di [panduan deployment](DEPLOYMENT.md).

```powershell
$target = 'mysql.example.net:3306/kas_tepokmania'
$env:DATABASE_CONNECTION_MODE = 'tls'
pnpm.cmd db:check --target $target
pnpm.cmd import:verify --target $target
```

Verifikasi memeriksa TLS, identitas schema, tabel InnoDB, kolom dan izin akun impor, serta hitungan ledger. Pemeriksaan izin menggunakan `EXPLAIN INSERT` tanpa menjalankan INSERT. Hitungan ledger dibaca dalam transaksi read-only. Status `empty` dan `matching-import` menghasilkan exit code `0`. Status `occupied` dan `existing-import` menghasilkan exit code `2`. Pemeriksaan yang gagal menghasilkan exit code `1`. Perintah ini dapat dijalankan tanpa workbook atau Prisma Client.

Jika schema belum tersedia, jalankan `pnpm.cmd db:deploy --target $target` setelah mendapat persetujuan eksplisit untuk DDL. Wrapper ini memverifikasi TLS dan schema tujuan sebelum menjalankan `prisma migrate deploy` dengan akun `MIGRATION_DDL_DATABASE_URL`. Ulangi `import:verify` sesudahnya.

## Terapkan hasil yang disetujui

Jalankan ulang dry-run dengan `--review <file>`. Cocokkan bukti dengan pemilik dan dapatkan persetujuan eksplisit atas digest yang dicetak, target, dan cutover. Atur `MIGRATION_DATABASE_URL` untuk akun impor dan `MIGRATION_DB_CA_FILE` untuk CA yang cocok dengan hostname produksi. Jalankan dari jalur operator yang disetujui.

```powershell
$target = 'mysql.example.net:3306/kas_tepokmania'
$workbook = 'C:\lokasi-pribadi\ekspor.xlsx'
$review = 'C:\lokasi-pribadi\review.json'
pnpm.cmd import:dry-run --xlsx $workbook --review $review
if ($LASTEXITCODE -ne 0) { throw 'Dry-run final masih terblokir atau gagal.' }
$finalApprovalDigest = 'SHA256_APPROVAL_DIGEST_FINAL_YANG_DISETUJUI'
pnpm.cmd import:verify --target $target --approve $finalApprovalDigest
if ($LASTEXITCODE -ne 0) { throw 'Verifikasi target gagal.' }
pnpm.cmd db:generate
if ($LASTEXITCODE -ne 0) { throw 'Prisma Client gagal dibuat.' }
# Jalankan hanya setelah ada persetujuan eksplisit untuk impor produksi.
pnpm.cmd import:apply --xlsx $workbook --review $review --approve $finalApprovalDigest --target $target
```

Apply membangun ulang rencana dari sumber dan keputusan tinjauan. Temuan penghalang atau digest yang berbeda menghentikan proses sebelum koneksi. Satu transaksi menulis batch, baris sumber, transaksi keuangan, dan audit ke ledger kosong, kemudian memeriksa saldo dan jumlah baris sebelum commit. Audit menyimpan digest workbook, digest persetujuan impor, serta kebijakan dan digest rekonsiliasi yang dipakai. Basis data yang sudah memuat ledger hanya menerima replay dengan digest yang sama. Replay memverifikasi transaksi batch tanpa menambah baris. Simpan ekspor asli, tinjauan, dan laporan bersama sesuai aturan penyimpanan privat.

## Verifikasi pasca-impor

Jalankan segera setelah impor dan sebelum pencatatan di aplikasi dibuka. Gunakan akun operator dengan hak SELECT pada tabel ledger, manifest, dan audit. Masukkan kata sandi melalui prompt dan simpan hasil privat karena hasil memuat nama pemain.

```powershell
pnpm.cmd import:verify --target $target --approve $finalApprovalDigest
mysql.exe --host=mysql.example.net --port=3306 --user=VERIFIER_USER --password --ssl-mode=VERIFY_IDENTITY --ssl-ca='C:\private\mysql-ca.pem' --database=kas_tepokmania --execute='source scripts/migration/verify-import.sql'
```

Pastikan status `matching-import`. Cocokkan digest, audit, jumlah transaksi dan baris sumber, saldo tiap pemain, tunggakan, serta kas dengan laporan final. Query pemeriksaan penerimaan harus mengembalikan nol baris. Jika ada selisih, pertahankan pembekuan pencatatan dan ikuti prosedur rollback yang telah disepakati.

## Penyesuaian saldo historis lokal

Setelah impor, saldo historis yang dikonfirmasi pemilik dapat disesuaikan di MySQL lokal dengan batch terpisah. Cadangkan schema lokal dan pastikan migrasi `BalanceAdjustment` sudah diterapkan. Buat JSON privat berisi `auditId` UUID, `importApprovalDigest`, `date` (`YYYY-MM-DD`), `reason` (alasan persetujuan), dan `targets` (daftar `{ "name": "Nama Pemain", "balance": "-4500" }`). Saldo adalah nominal akhir yang dituju dalam rupiah, sehingga koreksi berikutnya memakai UUID baru dan dihitung dari saldo efektif saat itu.

```powershell
$env:DATABASE_CONNECTION_MODE = 'local'
pnpm.cmd balances:adjust --target '127.0.0.1:3307/tepokmania' --input '.\.tepokmania\migration\owner-balances.json' --apply
```

`DATABASE_URL` harus cocok dengan target loopback dan digest impor harus cocok dengan manifest historis. Batch yang sama mengembalikan audit sebelumnya. Audit mencatat saldo sebelum, target, dan selisih setiap pemain. Selisih nonnol tercatat di `BalanceAdjustment`; transaksi top-up, mabar, dan kas tetap menggunakan catatan asal. Saldo di SQL verifikasi impor mengukur transaksi asli, sedangkan saldo efektif yang dipakai aplikasi menambahkan jumlah `BalanceAdjustment.amount` per pemain.
