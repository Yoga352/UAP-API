# Rimba Sewa — Pengelolaan Alat Camping

Implementasi UAS API untuk **NIM 25781078 (studi kasus 4)**. PHP 8.1+, MySQL 8+, dan cURL PHP diperlukan.

## Daftar kebutuhan dan keputusan

- Staf internal masuk memakai username dan password; penyewa tidak memiliki akun. Buat akun terpisah untuk empat petugas.
- Inventaris menyimpan nama, jenis alat, jumlah stok, serta kapasitas opsional. Tenda dan tas wajib memiliki nilai dan satuan kapasitas (contoh: `4 orang`, `60 liter`).
- Pesanan menyimpan nama/nomor HP penyewa, tanggal ambil/kembali, alat, jumlah, dan status `reserved`, `collected`, `returned`, atau `cancelled`.
- Jadwal tanggal ambil dan kembali dianggap inklusif. Pesanan aktif (`reserved`/`collected`) yang tanggalnya tumpang tindih mengurangi stok. Pembuatan pesanan memakai transaksi dan penguncian stok agar dua pesanan bersamaan tidak melewati stok.
- Pembatalan mengubah status menjadi `cancelled`; transaksi dan detailnya tetap tersimpan untuk riwayat.
- Pantauan menampilkan pesanan yang belum kembali, mengurutkan keterlambatan lebih dahulu lalu tanggal kembali terdekat.
- Riwayat mencari nomor HP yang sama serta menandai keterlambatan dan pembatalan.
- Rekomendasi AI hanya menerima kandidat inventaris yang tersedia pada tanggal pilihan. Petugas dapat mengubah daftar alat/jumlah sebelum menyimpan transaksi. Jawaban AI divalidasi terhadap stok kandidat; jika tidak tersedia, transaksi tetap bisa dibuat manual.
- AI tidak memberikan penilaian keamanan jalur. Pembayaran DP online dan peta jalur tidak dibuat; DP tetap tunai dan informasi jalur ditangani pemandu.

## Menjalankan aplikasi (Windows/XAMPP)

1. Pastikan PHP CLI memiliki ekstensi `pdo_mysql` dan `curl`.
2. Buat database/tabel dengan menjalankan `database/schema.sql` melalui phpMyAdmin atau MySQL CLI.
3. Salin `.env.example` menjadi `.env`, lalu sesuaikan `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, dan `DB_PASSWORD`.
4. Buat satu akun untuk tiap petugas; jalankan perintah berikut dan masukkan password saat diminta:

   ```powershell
   php scripts/create_user.php petugas1
   php scripts/create_user.php petugas2
   php scripts/create_user.php petugas3
   php scripts/create_user.php petugas4
   ```

   Password disimpan sebagai hash. Panjang yang diterima 8-72 byte. Tidak ada akun/password bawaan.
5. Untuk mengaktifkan AI, isi `OMNIROUTE_API_KEY` dan `OMNIROUTE_MODEL` di `.env` dengan kredensial yang diberikan saat ujian. Jangan masukkan API key ke browser, Postman collection, atau Git.
6. Jalankan server lokal dari folder proyek:

   ```powershell
   php -S 127.0.0.1:8000 -t public public/router.php
   ```

7. Buka `http://127.0.0.1:8000`. Tambahkan inventaris terlebih dahulu. Chatbot tersedia melalui tombol **Bantuan AI** mengambang di kanan bawah setelah staf login; ubah ukuran dengan tombol `S/M/L` atau tarik sudut panel, dan tutup dengan tombol `×` atau tombol `Esc`. Pilihan ukuran disimpan di browser. Jika OmniRoute belum dikonfigurasi/gagal, kolom sewa tetap dapat diisi manual.

Untuk konfigurasi database lokal XAMPP default, `.env.example` sudah memakai `127.0.0.1:3306`, database `sewa_camping`, user `root`, tanpa password. Sesuaikan bila konfigurasi MySQL berbeda.

## Menguji dengan Postman

Import `postman/Rimba-Sewa.postman_collection.json`. Buat environment Postman dengan:

| Variable | Contoh |
|---|---|
| `baseUrl` | `http://127.0.0.1:8000` |
| `username` | username petugas yang sudah dibuat |
| `password` | password petugas |
| `token` | kosong; diisi otomatis oleh request Login |
| `equipmentId`, `rentalId` | kosong; diisi otomatis setelah membuat data |
| `fromDate`, `returnDate` | tanggal uji `YYYY-MM-DD`; gunakan tanggal mendatang |
| `phone` | `081234567890` |

Jalankan berurutan: **Login → Tambah alat (opsional bila inventaris kosong) → Daftar alat tersedia → Chatbot AI / Rekomendasi AI (opsional) → Buat pesanan → Pantauan harian → Tandai diambil → Tandai kembali → Riwayat penyewa → Buat pesanan untuk uji pembatalan → Batalkan pesanan**. Request setelah Login mengirim bearer token otomatis.

## Endpoint API

Semua endpoint kecuali login memerlukan header `Authorization: Bearer <token>`. JSON memakai `Content-Type: application/json`. Token berlaku 12 jam.

| Metode dan alamat | Fungsi |
|---|---|
| `POST /api/v1/auth/login` | Login dan memperoleh token |
| `POST /api/v1/auth/logout` | Menghapus token aktif |
| `GET /api/v1/equipment` | Daftar inventaris |
| `GET /api/v1/equipment?from=2027-01-10&to=2027-01-12` | Daftar inventaris beserta stok tersedia pada rentang tanggal |
| `POST /api/v1/equipment` | Menambah alat |
| `PATCH /api/v1/equipment/{id}` | Memperbarui seluruh atribut alat; stok tidak boleh di bawah jadwal yang sudah dipesan |
| `GET /api/v1/rentals` | Daftar transaksi; opsional `?status=reserved` |
| `POST /api/v1/rentals` | Membuat transaksi dan memeriksa ketersediaan stok |
| `GET /api/v1/rentals/{id}` | Detail transaksi dan item |
| `PATCH /api/v1/rentals/{id}/status` | Transisi status yang valid: dipesan → diambil → kembali, atau dipesan → batal |
| `GET /api/v1/watchlist` | Transaksi belum kembali; yang terlambat di urutan teratas |
| `GET /api/v1/tenants/history?phone=081234567890` | Riwayat penyewa dengan catatan keterlambatan/pembatalan |
| `POST /api/v1/ai/recommend` | Rekomendasi alat tersedia melalui OmniRoute; bisa gagal secara aman dan tetap manual |
| `POST /api/v1/ai/chat` | Chatbot terbatas pada studi kasus penyewaan alat camping; menerima sampai 20 pesan terakhir agar pertanyaan lanjutan tetap punya konteks |

### Contoh request dan jawaban

**Login**

```http
POST /api/v1/auth/login
Content-Type: application/json

{"username":"petugas1","password":"password-uji"}
```

```json
{"token":"<token-acak>","expires_in":43200,"staff":{"id":1,"username":"petugas1"}}
```

**Tambah tenda**

```http
POST /api/v1/equipment
Authorization: Bearer <token>
Content-Type: application/json

{"name":"Tenda 4 orang","category":"tent","total_stock":3,"capacity_value":4,"capacity_unit":"orang"}
```

```json
{"data":{"id":1},"message":"Alat berhasil ditambahkan."}
```

**Buat pesanan**

```http
POST /api/v1/rentals
Authorization: Bearer <token>
Content-Type: application/json

{"renter_name":"Dina","phone":"081234567890","pickup_date":"2027-01-10","return_date":"2027-01-12","items":[{"equipment_id":1,"quantity":1}]}
```

Jawaban `201` berisi `data.id`, data penyewa/tanggal, status `reserved`, dan daftar `items`. Jika stok tidak cukup, API mengembalikan `409` beserta `equipment_id` dan `available_quantity`.

**Rekomendasi AI**

```http
POST /api/v1/ai/recommend
Authorization: Bearer <token>
Content-Type: application/json

{"story":"Kami berempat camping dua malam dan mungkin hujan.","people_count":4,"nights":2,"weather":"mungkin hujan","pickup_date":"2027-01-10","return_date":"2027-01-12"}
```

Jawaban sukses berisi `available: true` dan `recommendation.items` (alat/jumlah untuk ditinjau). Jika AI belum diatur atau gagal, jawaban menyertakan `available: false`, `manual_entry: true`, dan pesan; pembuatan transaksi manual tidak terpengaruh.

**Chatbot**

```http
POST /api/v1/ai/chat
Authorization: Bearer <token>
Content-Type: application/json

{"messages":[{"role":"user","content":"Tas apa yang tersedia?"}],"pickup_date":"2027-01-10","return_date":"2027-01-12"}
```

Jawaban sukses berisi `available: true`, `in_scope`, dan teks `reply`. Chatbot menggunakan hingga 20 pesan terakhir agar dapat menjawab pertanyaan lanjutan seperti "yang tadi" atau "ada alternatif?" berdasarkan konteks sebelumnya. Riwayat hanya dikirim selama percakapan aktif di halaman dan tidak disimpan ke database. Chatbot hanya membahas inventaris, stok, ketersediaan, dan alur penyewaan alat camping pada studi kasus; permintaan coding/teknis dan topik lain ditolak. Jawaban ringkas dalam Bahasa Indonesia, tanpa potongan kode. Tanggal opsional harus dikirim berpasangan; jika dikirim, chatbot menerima stok aktual yang tersedia pada rentang tanggal tersebut. Tanpa tanggal, chatbot hanya menerima data stok total dan tidak boleh memastikan ketersediaan pada tanggal tertentu. Endpoint hanya untuk staf yang sudah login.

Uji aturan penolakan coding dan format jawaban lokal dengan `php tests/chat_policy_test.php`.

## Status dan validasi

- Status hanya boleh berubah: `reserved → collected → returned` atau `reserved → cancelled`. Status akhir tidak dapat diubah lagi.
- Permintaan yang sama tanggalnya berbenturan (termasuk tanggal kembali) tidak boleh menggunakan stok yang sama.
- Nomor HP disimpan dalam bentuk angka, dengan tanda `+` opsional.
- Respons error memakai JSON seperti `{"error":"..."}`. Stok konflik mengembalikan HTTP `409`; input tidak valid `422`; belum login `401`.
