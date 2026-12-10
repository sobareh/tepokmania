# Milestone 1 — Foundation & Full Application

Aplikasi lokal mencakup Beranda, Riwayat, Saldo pemain, Tunggakan, Patungan, Deposit, dan Pembelian Kok.

## Verifikasi 9 Desember 2026

Dijalankan di Windows dengan Node.js 24.14.1, pnpm 11.29.0, dan MySQL Community 8.4.13 pada Docker. Pengujian browser memakai Chromium Playwright.

| Perintah | Hasil |
| --- | --- |
| `pnpm.cmd install --frozen-lockfile` | Berhasil |
| `docker compose up -d mysql --wait` | MySQL sehat, port loopback 3307 |
| `pnpm.cmd db:generate` | Prisma Client 7.10.1 berhasil dihasilkan |
| `pnpm.cmd db:migrate` | Satu migrasi diterapkan. Eksekusi ulang tanpa migrasi tertunda. |
| `pnpm.cmd db:seed` | Fixture dipasang dan eksekusi ulang berhasil. Angka kas tidak bertambah. |
| `pnpm.cmd exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | Tidak ada perbedaan |
| `pnpm.cmd lint` | Lulus |
| `pnpm.cmd typecheck` | Lulus |
| `pnpm.cmd test` | 10 unit dan 8 integrasi MySQL lulus |
| `pnpm.cmd exec playwright install chromium` | Chromium terpasang |
| `pnpm.cmd test:e2e` | 4 skenario lulus |
| `pnpm.cmd build` | Build produksi berhasil |
| `pnpm.cmd start --port 3102` | Smoke test Chromium lulus pada build produksi |

Instalasi browser dan E2E memakai `$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD/.tepokmania/browsers"`. Smoke test memakai `$env:APP_ORIGIN = "http://127.0.0.1:3102"` untuk port verifikasi terpisah.

Playwright membuka semua rute pada lebar 360, 390, 768, dan 1440 px, serta mencatat transaksi melalui UI. Skenario mencakup replay setelah respons hilang, saldo kas **Rp19.000**, saldo pemain **Rp86.500**, pemulihan saldo negatif melalui top-up, serta unduhan PNG 1950 piksel (3×). Integrasi MySQL membuktikan rollback ketika penerimaan kas gagal, satu catatan untuk kiriman konkuren, penolakan tarif kedaluwarsa, dan limiter global. Smoke test build produksi memeriksa tujuh rute, `Cache-Control: no-store`, cookie `Secure` dengan prefiks `__Host-`, grafik, dan fixture setelah kontainer MySQL dibuat ulang.

## Berkas yang ditambahkan

- `app/` memuat tujuh halaman, lima handler POST, tata letak, tema, dan tampilan loading serta error.
- `components/tepokmania/` memuat navigasi, grafik, PIN, tiga form, konfirmasi, dan unduhan. `components/ui/` dan `components.json` memuat komponen dari registry shadcn/ui.
- `lib/` memuat Prisma, kueri ledger, keamanan, validasi, format, dan Canvas. `prisma/`, `prisma.config.ts`, dan `compose.yaml` memuat skema, migrasi, serta basis data lokal.
- `scripts/`, `tests/`, `vitest.config.ts`, `playwright.config.ts`, dan `tsconfig.e2e.json` memuat setup PIN lokal, seed, dan verifikasi.
- `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `tsconfig.json`, `.gitignore`, `.env.example`, `README.md`, dan `docs/` memuat konfigurasi serta dokumentasi.

Referensi lokal `legacy/` dikecualikan dari Git karena memuat PIN dan kontak pembayaran lama.

## UAT manual

Gunakan skema dev lokal dan data sintetis. Jika mengulangi transaksi fixture pada database yang sudah di-seed, gunakan skema lokal terpisah atau periksa perubahan saldo dari angka awal. Lihat [fixture](BUSINESS_RULES.md) untuk hasil pada database kosong.

- [ ] Buka Beranda, Riwayat, Saldo, dan Tunggakan dari jendela privat. Keempatnya dapat dibaca sebelum memasukkan PIN.
- [ ] Coba lebar 360, 390, 768, dan 1440 px. Pastikan tidak ada gulir horizontal, tombol mudah dijangkau, kontrol simpan terlihat saat menggulir, dan tab Menu menampilkan semua transaksi.
- [ ] Masuk ke Deposit, Patungan, dan Pembelian Kok tanpa grant. Pastikan dialog muncul, PIN yang salah ditolak, dan PIN benar membuka ketiga form.
- [ ] Tambah pemain contoh melalui Deposit. Masukkan nominal bulat dan tanggal, lihat konfirmasi, lalu cek top-up dan kas bertambah. Lakukan top-up kedua melalui pencarian pemain yang sudah ada.
- [ ] Pilih beberapa pemain pada Patungan dengan jumlah kok berbeda. Ubah pencarian dan pastikan pilihan tetap tersimpan. Periksa subtotal, jumlah kok, total, dan daftar nama pada dialog konfirmasi.
- [ ] Simpan sesi Deposit, lalu Cash / Transfer. Pastikan deposit terpotong hanya pada sesi Deposit dan kas bertambah hanya pada sesi Cash / Transfer. Pada Riwayat, cek total tagihan dan kas diterima terpisah pada tanggal yang sama.
- [ ] Simpan pengeluaran kategori Kok, Operasional, atau Lainnya. Pastikan kas berkurang tanpa perubahan saldo deposit.
- [ ] Cek fixture Rp100.000 top-up, 3 kok dari deposit, 2 kok dibayar tunai/transfer, dan Rp90.000 pengeluaran. Saldo kas Rp19.000 dan saldo pemain Rp86.500.
- [ ] Buat saldo negatif, periksa daftar tunggakan, lalu unduh PNG. Buka hasilnya dan cek nama, nominal, total, dan tanggal. Top-up sebesar tunggakan dan pastikan nama hilang dari daftar tersebut.
- [ ] Klik Kunci akses lalu buka lagi form transaksi. Dialog PIN muncul. Saat grant kedaluwarsa di tengah pengisian, buka kembali akses dan pastikan aplikasi masih meminta konfirmasi simpan.
- [ ] Putuskan jaringan tepat setelah pengiriman tersimpan, lalu gunakan Coba simpan lagi. Saldo hanya berubah sekali.

## Batas milestone

Database, PIN, dan data contoh adalah lokal. Persetujuan distribusi publik, impor historis, PWA, dan deployment produksi masuk Milestone 2.

Format tampilan di kontrol tanggal bawaan mengikuti bahasa peramban. Riwayat dan formulir konfirmasi menggunakan label tanggal Indonesia. Pengujian lintas mesin peramban dan UAT fisik tetap menjadi pemeriksaan manual.
