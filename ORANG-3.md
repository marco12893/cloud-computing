# Panduan Orang 3: frontend dan workflow

## Dikerjakan di mana?

- **VS Code**: edit kode frontend di `frontend/` dan definisi workflow di `workflow/`. Repo ini bisa dibuka langsung sebagai folder `cloud-computing`.
- **Browser**: buka `frontend/index.html` untuk melihat UI lokal. Untuk akses HTTPS oleh anggota kelompok, host folder `frontend/` sebagai situs statis di S3/CloudFront atau layanan static hosting.
- **AWS Console atau AWS CLI**: buat/deploy Step Functions Standard Workflow, pasang execution role, aktifkan trigger dari backend, serta periksa API Gateway, Batch, DynamoDB, S3, dan CloudWatch. Tidak ada resource AWS yang diubah oleh perubahan lokal ini.
- Perubahan API/Lambda/IAM dan deployment perlu disinkronkan dengan pemilik backend karena resource yang sudah berfungsi tidak boleh diubah sepihak.

## Isi kontribusi lokal

`frontend/` berisi dashboard, upload `.py` ke presigned URL, polling status submission, memulai evaluasi, polling hasil, ringkasan hasil, dan replay per giliran. URL API default berasal dari briefing; tombol **API** memungkinkan URL diganti per browser. Evaluation ID dan submission ID terakhir disimpan di `localStorage`.

`workflow/BotBattleEvaluationWorkflowDev.asl.json` adalah draft definisi Standard Workflow yang sudah dicocokkan dengan kontrak `BotBattleFinalizeEvaluationDev`: workflow mengambil item evaluasi dan submission dari DynamoDB, menjalankan satu job `batch:submitJob.sync` dalam mode dua bot, memanggil Lambda finalisasi setelah Batch selesai, dan memperbarui status ke `FAILED` langsung di DynamoDB jika alur gagal.

## Kontrak yang perlu dicocokkan dengan backend

Backend API/Lambda belum ada di repository ini. Karena itu, periksa nama field berikut dengan pemilik backend sebelum deploy:

1. `POST /submissions` menerima `{participantId, fileName, fileSize, contentType, botName?}` dan mengembalikan `submissionId` serta `uploadUrl` (atau `presignedUrl`). Lambda memvalidasi `participantId` sebagai string 1–64 karakter dengan huruf, angka, `_`, atau `-`. S3 presigned URL harus menerima `PUT` dengan `Content-Type` yang sama saat dibuat.
2. `GET /submissions/{id}` mengembalikan `status: VALID | INVALID`.
3. `POST /evaluations` menerima `{submissionId, opponentId}` dan mengembalikan `evaluationId`. `GET /evaluations/{id}` mengembalikan status dan ringkasan yang ditulis Lambda finalisasi.
4. Replay perlu tersedia sebagai `GET /evaluations/{id}/replay`, atau respons evaluation harus memberi `replayUrl`/`replay`. URL S3 yang diberikan API harus bisa di-fetch browser (CORS bucket/API Gateway).
5. Partition key sudah dikonfirmasi: `evaluationId` dan `submissionId` bertipe String. ASL memakai field evaluation `status`, `evaluationType`, `submissionId`, `expectedMatchId`, `expectedBotBKey`, dan `objectKey`; field submission `bucket` dan `objectKey`. Pastikan nama serta tipe atribut itu cocok dengan item nyata.
6. Workflow mengirim mode pertandingan worker: `MATCH_ID`, `BOT_BUCKET`, `BOT_A_KEY`, `BOT_B_KEY`, dan `OUTPUT_PREFIX=matches/<expectedMatchId>`. Worker menghasilkan `matches/<matchId>/summary.json` dan `replay.json`, sesuai yang dibaca finalizer. Pastikan bucket hasil worker sama dengan nilai environment `RESULTS_BUCKET` pada Lambda finalizer. Jika berbeda, set `OUTPUT_BUCKET` pada Batch ke bucket hasil yang benar.
7. Lambda finalizer yang diberikan hanya memproses jalur sukses dan mensyaratkan evaluation tetap `WAITING_FOR_WORKER`. Karena itu, draft workflow memperbarui status `FAILED` langsung lewat DynamoDB pada jalur gagal, tanpa mengirim payload gagal ke Lambda finalizer.

API Gateway dan bucket S3 juga harus mengizinkan CORS untuk origin hosting frontend (`OPTIONS`, `GET`, `POST`, dan `PUT` untuk URL presigned S3). Jangan letakkan AWS credential di frontend.

## Setup dan alur rilis

1. Buka folder repo di VS Code. Untuk UI lokal, buka `frontend/index.html` melalui Live Server atau static server; set API Gateway URL lewat tombol **API**.
2. Pastikan backend endpoint dan payload cocok dengan kontrak di atas, termasuk CORS dan presigned upload.
3. Di Step Functions, pilih **Create state machine → Standard**, salin definisi ASL setelah semua field/bucket dikonfirmasi, dan buat execution role. Workflow memakai integrasi DynamoDB optimized agar izin `GetItem` dan `UpdateItem` dapat dicakup role otomatis. Periksa role agar memberi akses `batch:SubmitJob`, `batch:DescribeJobs`, `batch:TerminateJob`, izin EventBridge untuk integrasi `.sync`, dan `lambda:InvokeFunction` pada resource terkait.
4. Beri nama `BotBattleEvaluationWorkflowDev`, region `us-east-1`. Saat integrasi backend, POST `/evaluations` perlu memanggil `StartExecution` dengan input JSON `{"evaluationId":"..."}` tepat sekali. Execution role Lambda `BotBattleCreateEvaluationDev` perlu `states:StartExecution` untuk ARN workflow tersebut.
5. Cocokkan nilai bucket dan field DynamoDB, definisi/queue Batch, serta behavior finalizer dengan resource AWS aktual sebelum publish. `CreateEvaluation` harus memulai satu execution bernama konsisten per evaluationId agar satu evaluasi tidak mengirim Batch dua kali.
6. Deploy file dalam `frontend/` ke hosting statis, kemudian jalankan end-to-end satu bot referensi saja: upload → VALID → Test Bot → COMPLETED → buka result dan replay. Hindari membuat evaluation kedua untuk ID yang sama atau menjalankan Batch manual pada evaluation yang sedang diproses.

## Batas yang belum dapat diselesaikan dari workspace ini

Repository publik hanya memiliki engine, worker, Dockerfile, bot referensi, dan replay contoh. Backend/API/Lambda maupun AWS account tidak terhubung ke workspace ini. Karena itu, file ASL masih perlu dicocokkan dengan skema DynamoDB dan payload Lambda aktual; workflow belum dipasang pada AWS, API belum bisa dipanggil dari jaringan lokal ini, dan hasil end-to-end production memerlukan koordinasi pemilik backend serta akses deploy AWS.
