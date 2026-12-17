const API_DEFAULT = "https://a7i8ukzry9.execute-api.us-east-1.amazonaws.com";
const API_KEY = "bot-arena-api-url";
const EVAL_KEY = "bot-arena-last-evaluation";
const SUBMISSION_KEY = "bot-arena-last-submission";
const $ = (selector) => document.querySelector(selector);
const apiDialog = $("#api-dialog");

function apiBase() {
  return (localStorage.getItem(API_KEY) || API_DEFAULT).replace(/\/+$/, "");
}

async function request(path, options = {}) {
  let response;
  // Protected v2 endpoints use a Cognito access token. Never send this to S3.
  if (path.startsWith("/v2/submissions") || path.startsWith("/v2/evaluations")) {
    const token = window.BotArenaAuth?.getAccessToken?.();
    if (!token) throw new Error("Sesi Cognito tidak ada atau sudah kedaluwarsa. Login ulang pada bagian Akun.");
    options = {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${token}` }
    };
  }
  try {
    response = await fetch(`${apiBase()}${path}`, options);
  } catch (error) {
    throw new Error(`Tidak dapat menghubungi API. Periksa URL, koneksi, dan konfigurasi CORS API Gateway. (${error.message})`);
  }
  const raw = await response.text();
  let body = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch { body = { message: raw }; }
  if (!response.ok) throw new Error(body.message || body.error || `Request gagal (HTTP ${response.status}).`);
  if (body.body && typeof body.body === "string") {
    try { body = { ...body, ...JSON.parse(body.body) }; } catch { /* retain API envelope */ }
  } else if (body.body && typeof body.body === "object") body = { ...body, ...body.body };
  return body;
}

function firstValue(object, ...keys) {
  for (const key of keys) if (object?.[key] !== undefined && object[key] !== null) return object[key];
  return undefined;
}

function idOf(data, ...keys) {
  const value = firstValue(data, ...keys);
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value && typeof value === "object") return String(value.id || value.key || "");
  return "";
}

function showNotice(target, message, kind = "") {
  target.textContent = message;
  target.className = `notice ${kind}`;
}

function showCard(target, html) {
  target.innerHTML = html;
  target.classList.remove("hidden");
}

function setBusy(button, busy, label) {
  button.disabled = busy;
  button.dataset.originalLabel ||= button.innerHTML;
  button.innerHTML = busy ? label : button.dataset.originalLabel;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pollFor(path, done, { interval = 2500, timeout = 180000, statusNode, label }) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const data = await request(path);
    const status = String(firstValue(data, "status", "state") || "").toUpperCase();
    if (done(status, data)) return data;
    if (["FAILED", "START_FAILED", "INVALID", "CANCELLED", "CANCELED"].includes(status)) return data;
    showNotice(statusNode, `${label} · ${status || "sedang diproses"} · pemeriksaan berikutnya dalam 2,5 detik`);
    await sleep(interval);
  }
  throw new Error(`Waktu tunggu habis. Proses masih bisa berjalan; muat ulang status dari halaman hasil.`);
}

function uploadResponseUrl(data) {
  return firstValue(data, "uploadUrl", "presignedUrl", "presignedURL") || data.upload?.url || data.data?.uploadUrl || data.data?.presignedUrl;
}

function saveSubmission(data, submissionId) {
  // Keep only the ID in this tab. Never persist a presigned S3 upload URL.
  sessionStorage.setItem(SUBMISSION_KEY, submissionId);
  $("#submission-id").value = submissionId;
}

$("#api-settings").addEventListener("click", () => {
  $("#api-url").value = apiBase();
  apiDialog.showModal();
});
$("#api-form").addEventListener("submit", (event) => {
  if (event.submitter?.value === "save") {
    const value = $("#api-url").value.trim();
    if (value) localStorage.setItem(API_KEY, value);
  }
});

$("#bot-file").addEventListener("change", (event) => {
  const file = event.target.files[0];
  $("#file-name").textContent = file ? file.name : "Pilih atau tarik file Python ke sini";
  $("#file-help").textContent = file ? `${(file.size / 1024).toFixed(1)} KB · siap diunggah` : "File kamu diunggah langsung ke penyimpanan aman.";
});

$("#upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("#upload-submit"), status = $("#upload-status"), card = $("#submission-card"), file = $("#bot-file").files[0];
  card.classList.add("hidden");
  if (!file || !file.name.toLowerCase().endsWith(".py")) return showNotice(status, "Pilih file dengan ekstensi .py.", "error");
  if (file.size > 200 * 1024) return showNotice(status, "Ukuran file melebihi batas worker, yaitu 200 KB.", "error");
  setBusy(button, true, "Menyiapkan upload…");
  try {
    showNotice(status, "Membuat submission dan meminta URL upload…");
    const created = await request("/v2/submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileName: file.name, fileSize: file.size, botName: $("#bot-name").value.trim() }) });
    const submissionId = idOf(created, "submissionId", "id") || idOf(created.data, "submissionId", "id");
    const uploadUrl = uploadResponseUrl(created);
    if (!submissionId || !uploadUrl) throw new Error("Respons POST /v2/submissions belum memiliki submissionId dan uploadUrl/presignedUrl. Cocokkan nama field pada backend.");
    showNotice(status, "Mengunggah file bot ke S3…");
    const uploadHeaders = created.uploadHeaders || {
      "Content-Type": firstValue(created, "uploadContentType", "contentType") || "text/x-python",
      "If-None-Match": "*"
    };
    const upload = await fetch(uploadUrl, { method: "PUT", headers: uploadHeaders, body: file });
    if (!upload.ok) throw new Error(`Upload ke S3 gagal (HTTP ${upload.status}); periksa konfigurasi CORS bucket dan Content-Type presigned URL.`);
    saveSubmission(created, submissionId);
    showNotice(status, "File tersimpan. Memeriksa validasi bot…");
    const final = await pollFor(`/v2/submissions/${encodeURIComponent(submissionId)}`, (state) => ["VALID", "INVALID"].includes(state), { statusNode: status, label: "Validasi" });
    const state = String(firstValue(final, "status", "state") || "UNKNOWN").toUpperCase();
    showNotice(status, state === "VALID" ? "Bot valid dan siap diuji." : `Validasi selesai: ${state}.`, state === "VALID" ? "success" : "error");
    showCard(card, `<strong>${escapeHtml(state)}</strong><br>Submission ID: <code>${escapeHtml(submissionId)}</code><br>${escapeHtml(firstValue(final, "message", "validationMessage", "errorMessage") || "Simpan ID ini untuk menjalankan evaluasi.")}`);
  } catch (error) { showNotice(status, error.message, "error"); }
  finally { setBusy(button, false); }
});

$("#evaluation-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("#evaluation-submit"), status = $("#evaluation-status"), card = $("#evaluation-card"), submissionId = $("#submission-id").value.trim();
  card.classList.add("hidden");
  if (!/^sub-[a-f0-9]{32}$/.test(submissionId)) return showNotice(status, "Upload bot terlebih dahulu dan pastikan sudah VALID.", "error");
  setBusy(button, true, "Menjalankan…");
  try {
    showNotice(status, "Membuat evaluasi…");
    const created = await request("/v2/evaluations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ submissionId }) });
    const evaluationId = idOf(created, "evaluationId", "id") || idOf(created.data, "evaluationId", "id");
    if (!evaluationId) throw new Error("Respons POST /v2/evaluations belum memuat evaluationId.");
    sessionStorage.setItem(EVAL_KEY, evaluationId);
    $("#result-id").value = evaluationId;
    showNotice(status, "Evaluasi dibuat; menunggu workflow dan worker…");
    const final = await pollFor(`/v2/evaluations/${encodeURIComponent(evaluationId)}`, (state) => ["COMPLETED", "FAILED", "START_FAILED"].includes(state), { statusNode: status, label: "Evaluasi" });
    const state = String(firstValue(final, "status", "state") || "UNKNOWN").toUpperCase();
    showNotice(status, state === "COMPLETED" ? "Pertandingan selesai." : `Evaluasi berakhir dengan status ${state}.`, state === "COMPLETED" ? "success" : "error");
    showCard(card, `<strong>${escapeHtml(state)}</strong><br>Evaluation ID: <code>${escapeHtml(evaluationId)}</code><br><a href="#results">Lihat hasil dan replay ↓</a>`);
    if (state === "COMPLETED") await loadResults(evaluationId);
  } catch (error) { showNotice(status, error.message, "error"); }
  finally { setBusy(button, false); }
});

$("#result-form").addEventListener("submit", async (event) => { event.preventDefault(); await loadResults($("#result-id").value.trim()); });

function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]); }
function metric(label, value) { return `<div class="metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value ?? "—")}</strong></div>`; }

async function loadResults(evaluationId) {
  if (!evaluationId) return;
  const status = $("#result-status"), panel = $("#result-panel"), replayPanel = $("#replay-panel");
  panel.classList.add("hidden"); replayPanel.classList.add("hidden");
  showNotice(status, "Memuat laporan evaluasi…");
  try {
    const report = await request(`/v2/evaluations/${encodeURIComponent(evaluationId)}`);
    const data = report.evaluation || report.result || report;
    const state = String(firstValue(data, "status", "state") || "UNKNOWN").toUpperCase();
    if (state !== "COMPLETED") {
      showNotice(status, state === "FAILED" || state === "START_FAILED" ? `Evaluasi gagal (${state}).` : `Evaluasi masih diproses (${state}).`, state === "FAILED" || state === "START_FAILED" ? "error" : "");
      return;
    }
    const summary = data.summary || data.report || data;
    const botA = summary.botA || summary.bot_a || {};
    const botB = summary.botB || summary.bot_b || {};
    const rawResult = String(summary.result || summary.outcome || "").toUpperCase();
    const userResult = ({ A_WIN: "WIN", B_WIN: "LOSS", DRAW: "DRAW", WIN: "WIN", LOSS: "LOSS" })[rawResult] || summary.winnerName || "—";
    const points = firstValue(summary, "totalPoints", "points") ?? firstValue(botA, "points");
    const lifeDifference = firstValue(summary, "lifeDifference") ?? firstValue(botA, "lifeDifference", "life_difference");
    panel.innerHTML = `<div class="report-top"><div><span class="eyebrow">EVALUATION ${escapeHtml(evaluationId)}</span><h3>${escapeHtml(firstValue(summary, "winnerName", "result", "outcome") || "Hasil pertandingan")}</h3><span class="report-details">${escapeHtml(botA.name || "Bot kamu")} vs ${escapeHtml(botB.name || data.opponentId || "Bot referensi")}</span></div><span class="badge ${state === "FAILED" ? "failed" : ""}">${escapeHtml(state)}</span></div><div class="metric-grid">${metric("WIN / LOSS / DRAW", firstValue(summary, "winLossDraw") || userResult)}${metric("TOTAL POINTS", points)}${metric("LIFE DIFFERENCE", lifeDifference)}${metric("TURNS", firstValue(summary, "turns", "totalTurns"))}</div><div class="report-details">Match ID: ${escapeHtml(firstValue(summary, "matchId", "match_id") || data.matchId || "—")} · Bot A: ${escapeHtml(botA.name || "—")} (${escapeHtml(botA.livesLeft ?? botA.lives_left ?? "—")} lives) · Bot B: ${escapeHtml(botB.name || "—")} (${escapeHtml(botB.livesLeft ?? botB.lives_left ?? "—")} lives)</div>`;
    panel.classList.remove("hidden");
    showNotice(status, state === "COMPLETED" ? "Laporan berhasil dimuat." : `Status saat ini: ${state}.`, state === "COMPLETED" ? "success" : "");
    // Secure replay endpoint does not exist yet. Do not call unprotected legacy routes.
    replayPanel.innerHTML = '<h3>Replay</h3><p class="empty-state">Replay tersedia di penyimpanan worker tetapi API replay dengan pemeriksaan kepemilikan belum dibuat.</p>';
    replayPanel.classList.remove("hidden");
  } catch (error) { showNotice(status, error.message, "error"); }
}

async function loadReplay(evaluationId, evaluation, report, target) {
  let replay = evaluation.replayData || evaluation.replay || report.replayData || report.replay;
  if (typeof replay === "string" && replay.trim().startsWith("{")) { try { replay = JSON.parse(replay); } catch { /* treat as URL */ } }
  const replayUrl = firstValue(evaluation, "replayUrl", "replayURL") || firstValue(report, "replayUrl", "replayURL") || (typeof replay === "string" && /^https?:\/\//.test(replay) ? replay : "");
  if (!replay && !replayUrl) {
    try { replay = await request(`/evaluations/${encodeURIComponent(evaluationId)}/replay`); }
    catch (error) { target.innerHTML = `<h3>Replay</h3><p class="empty-state">Replay belum tersedia dari backend. Backend perlu menyediakan <code>GET /evaluations/{id}/replay</code> atau field <code>replayUrl</code> / <code>replay</code> pada respons evaluasi. ${escapeHtml(error.message)}</p>`; target.classList.remove("hidden"); return; }
  } else if (replayUrl) {
    try { const response = await fetch(replayUrl); if (!response.ok) throw new Error(`HTTP ${response.status}`); replay = await response.json(); }
    catch (error) { target.innerHTML = `<h3>Replay</h3><p class="empty-state">File replay belum dapat dibuka: ${escapeHtml(error.message)}. Periksa URL presigned dan CORS S3.</p>`; target.classList.remove("hidden"); return; }
  }
  const turns = replay?.turns || replay?.history || replay?.result?.history || [];
  const botA = replay?.bots?.A?.name || replay?.result?.bot_a || report.botA?.name || "Bot A";
  const botB = replay?.bots?.B?.name || replay?.result?.bot_b || report.botB?.name || "Bot B";
  const side = (value, key) => Array.isArray(value) ? value[key === "A" ? 0 : 1] : value?.[key];
  const actionName = (action) => !action ? "Tidak valid / diam" : action.type === "attack" ? `Attack ${action.energy}` : action.type === "defence" ? `Defence ${action.kind}` : "Charge";
  target.innerHTML = `<div class="report-top"><div><span class="eyebrow">TURN BY TURN</span><h3>Replay pertandingan</h3><span class="report-details">${escapeHtml(botA)} vs ${escapeHtml(botB)}</span></div><span class="badge">${turns.length} TURNS</span></div><div class="turn-list">${turns.length ? turns.map((turn, index) => { const actions = turn.actions || {}; const a = side(actions, "A"), b = side(actions, "B"); const before = turn.before || {}; const lives = before.lives || turn.before_lives || {}; return `<article class="turn"><span class="turn-label">TURN ${escapeHtml(turn.turn || index + 1)}</span><div><strong>${escapeHtml(actionName(a))}</strong><small>${escapeHtml(botA)} · ${escapeHtml(side(lives, "A") ?? "—")} lives</small></div><div><strong>${escapeHtml(actionName(b))}</strong><small>${escapeHtml(botB)} · ${escapeHtml(side(lives, "B") ?? "—")} lives</small></div><div class="turn-notes">${escapeHtml((turn.notes || []).join(" · ") || "Tidak ada catatan")}</div></article>`; }).join("") : `<p class="empty-state">Belum ada data giliran pada replay.</p>`}</div>`;
  target.classList.remove("hidden");
}

window.addEventListener("DOMContentLoaded", () => {
  const lastEvaluation = sessionStorage.getItem(EVAL_KEY);
  if (lastEvaluation) $("#result-id").value = lastEvaluation;
  const lastSubmissionId = sessionStorage.getItem(SUBMISSION_KEY);
  if (/^sub-[a-f0-9]{32}$/.test(lastSubmissionId || "")) {
    $("#submission-id").value = lastSubmissionId;
  }
  const sections = [...document.querySelectorAll("main > section[id]")];
  const observer = new IntersectionObserver((entries) => entries.forEach((entry) => { if (entry.isIntersecting) document.querySelectorAll("[data-nav]").forEach((link) => link.classList.toggle("active", link.dataset.nav === entry.target.id)); }), { rootMargin: "-25% 0px -65% 0px" });
  sections.forEach((section) => observer.observe(section));
});
