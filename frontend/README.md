# Bot Battle Arena — Secure upload v2 + Cognito

## Instalasi (tanpa menghilangkan config Cognito lokal)

1. **Backup** folder `frontend` sekarang.
2. Salin `index.html`, `styles.css`, `app.js`, dan `auth.js` dari paket ini ke folder frontend proyek. `config.js` dari paket merupakan **template**: **jangan menimpa `config.js` milikmu yang sudah berisi Cognito domain dan app client ID**.
3. Pastikan satu folder berisi `index.html`, `styles.css`, `app.js`, `auth.js`, `config.js`.
4. Dari PowerShell di folder frontend jalankan `python -m http.server 5173`, lalu buka `http://localhost:5173/`.
5. Login Cognito lalu **Test /auth/me**. Pilih file `.py` maksimal 200 KB, isi nama bot (opsional), klik **Upload bot**.

## Backend wajib tersedia

- `POST /v2/submissions` => `BotBattleCreateSubmissionSecureDev` dengan JWT Authorizer.
- `GET /v2/submissions/{submissionId}` => `BotBattleGetSubmissionSecureDev` dengan JWT Authorizer.
- API Gateway CORS: `http://localhost:5173`, methods `GET,POST,OPTIONS`, headers `authorization,content-type`.
- S3 CORS: origin `http://localhost:5173`, method `PUT`, allowed headers `content-type,if-none-match` (pertahankan aturan lain yang diperlukan).
- Secure create Lambda mengembalikan `uploadUrl` dan `uploadHeaders` dengan `Content-Type` serta `If-None-Match: *`; `If-None-Match` ikut ditandatangani dalam presigned URL.

## Apa yang berubah

- Tidak ada input Participant ID. Identitas pengguna dan `ownerUserId` diambil **backend** dari JWT API Gateway.
- `request()` di `app.js` menambahkan Bearer token hanya untuk `/v2/submissions` dan `/v2/submissions/{id}`.
- Upload langsung ke S3 memakai `uploadHeaders` dari backend; JWT **tidak** diteruskan ke S3.
- GET polling validasi memakai endpoint secure v2.
- Hanya ID submission terbaru disimpan di sessionStorage per tab, bukan `uploadUrl`.
- Tampilan, evaluasi lama, dan replay Joshua tetap dipertahankan.

## Batasan penting

- `POST/GET /evaluations` yang lama **belum** diamankan dengan Cognito/ownership. Form evaluasi masih menggunakan endpoint lama dan submission ID (terisi otomatis setelah upload di tab yang sama). Jangan membuka website untuk peserta umum dulu.
- Endpoint `/submissions` lama masih harus diproteksi/dinonaktifkan setelah migrasi jika masih menerima identitas user arbitrer.
- Tombol logout hanya menghapus token aplikasi dan tidak logout penuh dari Cognito Managed Login.
- Access token ada di sessionStorage sesuai implementasi awal untuk demo; untuk produksi pertimbangkan library OIDC matang dan mitigasi XSS.
- Jika upload S3 `403`, periksa bahwa secure Lambda menandatangani `ContentType` dan `IfNoneMatch` dan bahwa browser mengirim header sama persis. Jika `CORS`, periksa API Gateway maupun bucket S3 sesuai request yang gagal.
