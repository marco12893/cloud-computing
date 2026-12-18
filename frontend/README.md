# Bot Battle Arena — Stitch UI v4

## Instalasi
1. BACKUP folder `frontend` lokal yang sekarang sudah berhasil login/upload/evaluasi.
2. Ekstrak ZIP ini lalu salin `index.html`, `app.js`, dan `auth.js` ke folder frontend lokal (ganti file lama).
3. **PERTAHANKAN `config.js` yang sudah berfungsi**: jangan timpa nilainya dengan `config.example.js` di ZIP ini. `auth.js` menerima optional `scope` pada config.
4. Jalankan dari folder frontend: `python -m http.server 5173` lalu buka `http://localhost:5173/?page=bots` dan hard refresh Ctrl+Shift+R.
5. Login Cognito. Cek My Bots, buka Tambah Bot, ubah kode atau pilih file .py, klik Validasi, Simpan & Uji Bot.

## Yang bekerja
- UI My Bots berbasis `GET /v2/me/submissions` dengan Bearer Cognito; filter status, refresh, kartu dinamis.
- Editor Python dengan template choose_action(turn, my_lives, my_energy, opponent_lives, opponent_energy, my_action_history, opponent_action_history).
- Upload .py opsional: file dibaca sebagai UTF-8, isinya tampil dan bisa diedit sebelum submission.
- Reset-to-Template dan Clear disertai konfirmasi sebelum menghapus kode pengguna.
- Pemeriksaan di klien: kode tidak kosong, batas 200 KB UTF-8, NUL tidak ada, fungsi choose_action dengan tujuh nama argumen persis sesuai urutan, dan pernyataan `return` yang terindentasi.
- Simpan mengirim **teks dari editor saat ini**, bukan salinan file yang sudah tidak sesuai, melalui `POST /v2/submissions` → presigned PUT S3 → `GET /v2/submissions/{id}` polling hingga VALID/INVALID.
- Dashboard, Tournament dan Detail Bot hanya placeholder sesuai permintaan.
- Cognito auth.js (PKCE) tetap menggunakan `config.js` yang sudah benar pada mesin pengguna.

## Penting
- Pemeriksaan regex di klien adalah UX awal, **bukan** parser Python atau sistem keamanan. Syntax dan kontrak aksi harus benar-benar diperiksa oleh validator Lambda/worker.
- Contoh template mengembalikan `{ "type": "charge" }`, sesuai asumsi bentuk aksi worker yang memakai `type: charge`. **Pastikan bentuk aksi ini cocok dengan worker yang terpasang sebelum menjanjikan template sebagai bot valid.**
- Desain Stitch awal mengandung `decide_move(state)` dan demo palsu; keduanya sudah diganti.
- Tidak ada delete bot: tombol hapus pada contoh Stitch semula cuma menghapus kartu di browser, tanpa backend. Tidak ditampilkan agar tidak menyesatkan.
- **Otomatisasi evaluasi v5 (frontend):** setiap submission yang dikonfirmasi VALID oleh backend dari halaman upload akan memanggil `POST /v2/evaluations` sekali, memantau `GET /v2/evaluations/{evaluationId}`, kemudian menampilkan hasil pertandingan di halaman upload. INVALID tidak dijalankan.
- Status `COMPLETED` membuktikan worker menyelesaikan pertandingan, **belum** menjamin zero runtime error/zero invalid actions jika worker menangani error secara internal. Untuk status "uji lolos" yang kuat perlu metrik `invalidActions`, `runtimeError`, dan kebijakan lulus/gagal dari backend.
- **Batasan penting:** otomatisasi ini baru pada frontend, **tidak menjamin** trigger jika tab browser ditutup/refresh, token kedaluwarsa, jaringan putus, atau submission dibuat langsung via API. Untuk "setiap submission" secara sistem perlu trigger **backend idempotent** (misalnya setelah validasi S3) dan penyimpanan `testEvaluationId` / `testStatus` pada record submission. Jangan mengklaim My Bots `VALID` = sudah lolos uji otomatis.
- Job AWS Batch memiliki biaya/kredit. Tanpa guard server-side, klik/upload berulang dapat membuat beberapa job untuk bot yang sama. Tidak ada retry POST evaluasi otomatis jika hasil respons tidak diketahui.
- Dashboard, Tournament, Detail Bot tetap placeholder. Riwayat evaluasi belum dibuat.
- Legacy API upload dan evaluation yang tak mengikat ownership perlu dimatikan sebelum website dibuka ke publik. Worker perlu audit isolasi kode tidak tepercaya.
- Login lokal/logout tidak otomatis logout sesi Hosted Cognito.
