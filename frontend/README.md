# Bot Battle Arena — Cognito Login (Dev)

Frontend Joshua dipertahankan pada `app.js`. Modul baru `auth.js` menangani Cognito Managed Login + Authorization Code PKCE dan memanggil endpoint `GET /auth/me` dengan **access token**. Ini adalah uji autentikasi, **belum** perlindungan ownership pada route upload/evaluasi lama.

## Konfigurasi AWS

1. Di Cognito `us-east-1` buka User Pool -> App clients -> `BotBattleFrontendDev`.
2. Gunakan **public SPA client tanpa client secret**, OAuth **Authorization code grant**, scope `openid`, `email`, `profile` (aktifkan scopes sesuai kebutuhan).
3. Pastikan Cognito domain/Managed Login aktif.
4. Tambahkan **Callback URL persis** `http://localhost:5173/` ke App Client. Perhatikan slash akhir. Jika sebelumnya URL `http://localhost:5173/callback`, tambahkan URL baru ini atau sesuaikan `config.js` dan hosting route.
5. Buka `config.js`, ganti `GANTI_DOMAIN_COGNITO` dan `GANTI_APP_CLIENT_ID` dengan nilai dari Console. `cognitoDomain` harus domain lengkap berawalan `https://`, contoh `https://nama-domain.auth.us-east-1.amazoncognito.com`. Jangan memasukkan Client Secret, token, atau password.
6. Pastikan API Gateway HTTP API memiliki `GET /auth/me` terhubung ke `BotBattleGetCurrentUserDev` dan diproteksi JWT Authorizer dengan issuer User Pool Cognito dan audience App Client ID. Lambda membaca `requestContext.authorizer.jwt.claims.sub` dan membatasi `token_use=access`.
7. Atur API Gateway **CORS** agar mengizinkan origin `http://localhost:5173`, methods `GET,OPTIONS` dan header `Authorization`. Pertahankan origin frontend lain yang diperlukan. Pada HTTP API, CORS preflight dikelola API Gateway.

## Menjalankan di PowerShell

```powershell
cd "PATH_KE_FOLDER_BOT_BATTLE_COGNITO_LOGIN"
py -m http.server 5173
```

Buka `http://localhost:5173/` (BUKAN `file://` dan bukan `127.0.0.1`, kecuali callback URL dan config disesuaikan). Klik **Login dengan Cognito**, login akun pengujian, dan setelah kembali klik **Test /auth/me**.

Berhasil jika tampak `User ID (Cognito sub): ...` dan status API berhasil. Ulangi dengan akun kedua di sesi browser terpisah; kedua `userId` harus berbeda.

## Catatan keamanan dan batasan

- Access token hanya disimpan di `sessionStorage` pada tab browser saat pengujian; tidak ditampilkan atau dilog. Sesi habis akan membutuhkan login ulang. `Logout lokal` hanya menghapus token aplikasi; **tidak** mengakhiri cookie SSO di Cognito. Untuk berpindah pengguna, gunakan browser profile terpisah atau incognito.
- Jangan kirim token ke chat, commit, screenshot, atau log; `config.js` hanya menyimpan domain dan client ID (bukan secret).
- Form upload/evaluasi Joshua masih memakai kontrak backend lama, termasuk `participantId` manual dan `submissionId`. Keduanya **belum terlindungi ownership**; jangan buka ke peserta umum sampai authorizer dan pengecekan `ownerUserId` diberlakukan pada endpoint terkait. `request()` di `app.js` sengaja dibiarkan tanpa Bearer token agar tidak merusak endpoint lama. Nanti tambahkan token ke endpoint yang sudah diproteksi.
- Backend evaluasi otomatis/Step Functions belum tentu terhubung; berhasil login tidak otomatis memperbaikinya.
- Untuk distribusi/produksi, pertimbangkan menggunakan library OIDC tepercaya, refresh/session management, logout terpadu, Content Security Policy dan pengamanan XSS.

## Troubleshooting

- `redirect_mismatch` / callback error: Cocokkan URL persis (`http://localhost:5173/`) di Cognito dan `config.js`.
- `invalid_client` atau `invalid_grant`: Pastikan app client publik tanpa client secret, authorization code grant enabled, PKCE aktif, dan kembali di tab yang sama.
- `CORS` saat `GET /auth/me`: Periksa CORS API Gateway, **bukan** Cognito. API Gateway harus mengizinkan `Authorization` header dan origin localhost.
- `401 Unauthorized`: Pastikan GET `/auth/me` punya JWT Authorizer dengan issuer dan audience benar; gunakan access token, bukan ID token.
- Tombol logout lalu login masih masuk akun sama: Cookie Hosted Login Cognito masih aktif. Uji akun kedua di browser profile / Incognito berbeda.
