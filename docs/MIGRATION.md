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

Dry-run membaca file dan menyimpan empat laporan privat di `.tepokmania/migration/<waktu>-<digest>`. Opsi `--out` memilih anak direktori baru pada lokasi tersebut. `reconciliation.json` memuat manifest SHA-256, rencana transaksi, data sumber, dan ringkasan. `players.csv` membandingkan saldo. `findings.csv` mencatat temuan. `sources.csv` memetakan baris sumber ke ID rencana. CSV memberi awalan apostrof pada teks yang dapat diperlakukan sebagai formula. Hanya empat tab yang ditetapkan menjadi sumber transaksi. Exit code `0` berarti siap ditinjau, `2` berarti laporan berhasil dibuat dengan temuan penghalang, dan `1` berarti perintah gagal.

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
| `balances` | Nama referensi yang dinormalisasi ke alasan penerimaan selisih dan bukti tinjauan |

Gunakan ekspor yang dikoreksi dari pemilik jika nominal, tanggal, metode, atau nama yang rusak tidak dapat diselesaikan dengan aturan di atas. Perubahan sumber menghasilkan digest baru. Cek laporan kembali setelah setiap perubahan.

`Deposit_Pemain` adalah pembanding. Nilai formula tersimpan hanya digunakan sebagai referensi, dan keadaan ketika nilai tersimpan kosong, bertipe teks, atau menggantikan formula dicatat di laporan. Ledger hanya dibentuk dari log transaksi. Semua penerimaan Cash historis memerlukan konfirmasi. Sesi Deposit hanya mengubah saldo pemain. Harga dan jumlah kok yang belum terverifikasi disimpan sebagai tidak diketahui. Kategori pengeluaran lama menggunakan Lainnya karena log lama belum memiliki kategori. Selisih saldo awal memerlukan persetujuan dan entri audit terpisah sebelum dapat dicatat.

## Verifikasi target OCI

Isi `MIGRATION_DATABASE_URL` dan `MIGRATION_DB_CA_FILE` pada environment operator sesuai [panduan deployment](DEPLOYMENT.md). Gunakan hostname sertifikat dan nama schema Tepokmania yang sebenarnya.

```powershell
$target = 'mysql.example.net:3306/kas_tepokmania'
pnpm.cmd import:verify --target $target
pnpm.cmd import:verify --target $target --approve 'DIGEST_SHA256_YANG_DISETUJUI'
```

Verifikasi memeriksa TLS, identitas schema, tabel InnoDB, kolom dan izin akun impor, serta hitungan ledger. Pemeriksaan izin menggunakan `EXPLAIN INSERT` tanpa menjalankan INSERT. Hitungan ledger dibaca dalam transaksi read-only. Status `empty` dan `matching-import` menghasilkan exit code `0`. Status `occupied` dan `existing-import` menghasilkan exit code `2`. Pemeriksaan yang gagal menghasilkan exit code `1`. Perintah ini dapat dijalankan tanpa workbook atau Prisma Client.

## Terapkan hasil yang disetujui

Jalankan ulang dry-run dengan `--review <file>`. Cocokkan bukti dengan pemilik dan dapatkan persetujuan eksplisit atas digest yang dicetak, target, dan cutover. Atur `MIGRATION_DATABASE_URL` untuk akun impor dan `MIGRATION_DB_CA_FILE` untuk CA yang cocok dengan hostname produksi. Jalankan dari jalur operator yang disetujui.

```powershell
$target = 'mysql.example.net:3306/kas_tepokmania'
pnpm.cmd import:dry-run --xlsx "C:\lokasi-pribadi\ekspor.xlsx" --review "C:\lokasi-pribadi\review.json"
pnpm.cmd db:generate
pnpm.cmd import:apply --xlsx "C:\lokasi-pribadi\ekspor.xlsx" --review "C:\lokasi-pribadi\review.json" --approve 'DIGEST_SHA256_YANG_DISETUJUI' --target $target
```

Apply membangun ulang rencana dari input asli dan keputusan tinjauan. Temuan penghalang atau digest yang berbeda menghentikan proses sebelum koneksi. Satu transaksi menulis batch, baris sumber, transaksi keuangan, dan audit ke ledger kosong, kemudian memeriksa saldo dan jumlah baris sebelum commit. Basis data yang sudah memuat ledger hanya menerima replay dengan digest yang sama. Replay memverifikasi transaksi batch dan tidak menambah baris. Simpan ekspor asli, tinjauan, dan laporan bersama sesuai aturan penyimpanan privat.
