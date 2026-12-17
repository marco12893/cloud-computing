# Bot Battle Arena — Secure evaluation v3

## Pemasangan
1. Backup folder `frontend` yang sedang berfungsi.
2. Salin **index.html, app.js, auth.js, styles.css** dari ZIP ini ke folder frontend lokal.
3. **Jangan timpa `config.js`** yang sudah berisi Cognito domain dan App Client ID asli. File di ZIP hanya template.
4. Dari folder frontend: `python -m http.server 5173`; buka `http://localhost:5173/` dan hard refresh.

## Backend yang harus sudah ada
- `POST /v2/submissions` dan `GET /v2/submissions/{submissionId}` memakai JWT authorizer.
- `POST /v2/evaluations` -> BotBattleCreateEvaluationSecureDev memakai JWT authorizer; memulai Step Functions.
- `GET /v2/evaluations/{evaluationId}` -> BotBattleGetEvaluationSecureDev memakai JWT authorizer dan memeriksa ownerUserId.
- CORS API Gateway mengizinkan `http://localhost:5173` dengan header `authorization,content-type` dan metode GET/POST/OPTIONS.

## Alur uji
Login -> upload bot `.py` -> status VALID -> Test Bot -> status WAITING_FOR_WORKER -> COMPLETED. Hasil akhir diperiksa di UI melalui secure GET.

## Batasan
- Untuk sekarang lawan evaluasi ditentukan oleh `REFERENCE_BOT_SUBMISSION_ID` di backend, jadi pilihan lawan UI lama disembunyikan.
- Hasil numerik tersedia melalui GET secure, tetapi detail summary lengkap dan replay belum disediakan oleh API secure. UI tidak mencoba endpoint replay lama yang tidak aman.
- `GET /me/submissions` belum ada: pilihan bot saat ini adalah submission terakhir yang diupload pada tab yang sama.
- Endpoint legacy `/evaluations` dan `/submissions` masih perlu diamankan/dinonaktifkan sebelum aplikasi dibuka ke publik.
- Setiap klik **Test Bot** membuat evaluasi baru dan dapat mengonsumsi kredit Batch. Jangan klik berulang.
- Jangan mengunggah bot dari orang yang tidak dipercaya hingga isolasi worker diaudit.
