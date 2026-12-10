# Aturan bisnis

| Pencatatan | Kas klub | Saldo deposit pemain |
| --- | --- | --- |
| Top-up deposit | Bertambah sebesar nominal top-up | Bertambah sebesar nominal top-up |
| Mabar via deposit | Tidak berubah | Berkurang per pemain sebesar jumlah kok × tarif |
| Mabar via Cash / Transfer | Bertambah sebesar total pembayaran yang sudah diterima | Tidak berubah |
| Pembelian kok atau pengeluaran lain | Berkurang sebesar nominal pengeluaran | Tidak berubah |
| Penyesuaian saldo historis yang disetujui | Tidak berubah | Bertambah atau berkurang sebesar selisih yang dicatat |

Saldo kas adalah seluruh kas masuk dikurangi seluruh kas keluar. Saldo deposit adalah seluruh top-up pemain dikurangi tagihan mabar via deposit, ditambah penyesuaian saldo historis yang sudah diaudit. Tunggakan adalah jumlah absolut saldo negatif per pemain. Saldo positif pemain lain tidak mengurangi tunggakan. Riwayat memisahkan top-up, tagihan, dan penyesuaian saldo. Grafik arus kas mencakup enam bulan berjalan sementara ringkasan kas sepanjang waktu.

## Nilai dan tanggal

- Nilai rupiah utuh menggunakan `BigInt` dan dikirim sebagai string desimal. Top-up dan pengeluaran menerima Rp1 sampai Rp100.000.000.
- Sesi menerima 1–100 pemain aktif yang berbeda, dengan 1–99 kok per pemain. Nama pemain dibatasi 80 karakter dan keterangan pengeluaran 200 karakter.
- Tarif awal Rp4.500. Ubah `Setting.price_per_shuttle` melalui MySQL lokal dengan nilai Rp1–Rp1.000.000. Setiap sesi menyimpan tarifnya sendiri. Jika tarif berubah sebelum penyimpanan, antarmuka memperbarui total dan meminta konfirmasi.
- Tanggal bisnis disimpan sebagai `DATE` dari `YYYY-MM-DD`. Tanggal awal dan periode grafik mengikuti Asia/Jakarta. Stempel waktu catatan dan audit menggunakan UTC.
- Nama unik menurut trim, normalisasi Unicode NFC, dan lowercase. Saldo pemain yang sudah tidak aktif tetap dapat muncul pada daftar publik jika memiliki transaksi atau tunggakan.
- Satu catatan idempotensi per permintaan mengikat kunci ke isi transaksi dan hasil penyimpanan. Pengiriman ulang dengan kunci dan isi yang sama mengembalikan hasil sebelumnya. Isi berbeda dengan kunci yang sama menghasilkan konflik.

Contoh mengubah tarif melalui sesi SQL lokal.

```sql
UPDATE Setting
SET value = 5000, updatedAt = UTC_TIMESTAMP(3)
WHERE `key` = 'price_per_shuttle';
```

## Fixture wajib

| Transaksi | Nominal |
| --- | ---: |
| Top-up Pemain Contoh A | Rp100.000 |
| Deposit mabar 3 kok × Rp4.500 | Rp13.500 |
| Cash mabar 2 kok × Rp4.500 | Rp9.000 |
| Pengeluaran | Rp90.000 |

Saldo pemain A menjadi **Rp86.500** dan kas menjadi **Rp19.000** dari Rp109.000 masuk dan Rp90.000 keluar. Pemain Contoh B mendapat tagihan deposit satu kok tanpa top-up. Ia memiliki tunggakan **Rp4.500** dan kas tetap Rp19.000.
