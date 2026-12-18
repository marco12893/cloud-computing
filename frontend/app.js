/* Bot Battle Arena — Stitch My Bots + real Cognito-secured submission. */
(() => {
'use strict';
const CONFIG = window.BOT_ARENA_CONFIG || {};
const MAX_BYTES = 200 * 1024;
const SIGNATURE = ['turn','my_lives','my_energy','opponent_lives','opponent_energy','my_action_history','opponent_action_history'];
const TEMPLATE = `def choose_action(turn, my_lives, my_energy, opponent_lives, opponent_energy, my_action_history, opponent_action_history):
    """Bot contoh. Kembalikan aksi sesuai kontrak engine Bot Battle Arena."""
    # Ganti isi fungsi ini dengan strategi kamu sendiri.
    # Template ini memakai aksi sederhana yang perlu cocok dengan engine.
    return {"type": "charge"}
`;
const $ = (selector) => document.querySelector(selector);
const byId = (id) => document.getElementById(id);
const EVAL_KEY = 'bot-arena-last-evaluation';
const AUTO_EVAL_KEY = 'bot-arena-auto-evaluation-map';
const SUB_KEY = 'bot-arena-last-submission';
let bots = [];
let botFilter = 'all';
let busy = false;
let activeLoad = 0;
let currentPage = '';
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const bytes = (s) => new TextEncoder().encode(s).byteLength;
const unwrap = (v) => v && typeof v === 'object' && typeof v.body === 'string' ? (() => {try{return {...v, ...JSON.parse(v.body)};}catch{return v;}})() : v;
function apiBase() {
  const url = String(CONFIG.apiBase || '').replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[a-zA-Z0-9_/-]*)?$/i.test(url)) throw new Error('API Gateway belum dikonfigurasi secara aman dalam config.js.');
  return url;
}
function token() {return window.BotArenaAuth?.getAccessToken?.() || null;}
async function api(path, options = {}) {
  const access = token();
  if (!access) throw new Error('Harap login menggunakan Cognito terlebih dahulu.');
  let res;
  try { res = await fetch(apiBase() + path, {...options, headers:{Accept:'application/json', ...options.headers, Authorization:`Bearer ${access}`}, cache:'no-store'}); }
  catch {throw new Error('Koneksi API gagal. Periksa jaringan serta konfigurasi CORS API Gateway.');}
  const raw = await res.text();
  let obj = {}; try {obj = raw ? JSON.parse(raw) : {};}catch{obj={message:raw.slice(0,200)};}
  obj=unwrap(obj);
  if (!res.ok) throw new Error(obj.message || obj.error || `HTTP ${res.status}`);
  return obj;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
function showNotice(id, msg, kind='info') {
  const el=byId(id); el.textContent=msg; el.hidden=false; el.className=`notice-box notice-${kind}`;
}
function hideNotice(id) {const el=byId(id);el.hidden=true;el.textContent='';}
function navigate(page, {replace=false}={}) {
  const recognized = ['dashboard','bots','upload','detail','tournament'];
  if (!recognized.includes(page)) page='bots';
  currentPage=page;
  document.querySelectorAll('main > section[id^="view-"]').forEach(el=>el.hidden=el.id !== `view-${page}`);
  document.querySelectorAll('[data-page-link]').forEach(el=>{
    const active=el.dataset.pageLink===page || (page==='upload'&&el.dataset.pageLink==='bots') || (page==='detail'&&el.dataset.pageLink==='bots');
    el.classList.toggle('bg-primary-container',active);el.classList.toggle('text-on-primary-container',active);
    el.classList.toggle('text-on-surface-variant',!active);
  });
  const next=`?page=${page}`;
  if(replace)history.replaceState({},'',next);else history.pushState({},'',next);
  if(page==='bots')loadBots();
  window.scrollTo(0,0);
}
// Lightweight client checks, not a Python parser nor a security boundary.
function signaturePresent(source) {
  // Ignore obvious line comments; allow whitespace and line breaks inside the signature.
  const withoutComments=source.split('\n').filter(s=>!/^\s*#/.test(s)).join('\n');
  const match=withoutComments.match(/(?:^|\n)\s*def\s+choose_action\s*\(([^)]*)\)\s*:/);
  if(!match) return false;
  const args=match[1].split(',').map(x=>x.trim());
  return args.length===SIGNATURE.length && args.every((x,i)=>x===SIGNATURE[i]);
}
function returnPresent(source) {
  // Heuristic: requires an indented return that is not a comment.
  return source.split('\n').some(line=>/^\s+return(?:\s|$)/.test(line) && !/^\s*#/.test(line));
}
function validateClient(source) {
  const checks=[
    {ok:source.trim().length>0,label:'Kode Python tidak kosong'},
    {ok:bytes(source)<=MAX_BYTES,label:'Ukuran kode maksimal 200 KB'},
    {ok:!source.includes('\0'),label:'Kode tidak berisi karakter NUL'},
    {ok:signaturePresent(source),label:'Fungsi choose_action memiliki 7 parameter dengan urutan yang benar'},
    {ok:returnPresent(source),label:'Terdapat pernyataan return'}
  ];
  return checks;
}
function updateEditor() {
  const source=byId('bot-code-editor').value;
  byId('code-stats').textContent=`${source?source.split('\n').length:0} baris · ${(bytes(source)/1024).toFixed(1)} KB`;
  const checks=validateClient(source);
  byId('client-checks').innerHTML=checks.map(c=>`<div class="flex gap-2 items-start ${c.ok?'text-success':'text-on-surface-variant'}"><span aria-hidden="true">${c.ok?'✓':'○'}</span><span>${escapeHtml(c.label)}</span></div>`).join('');
  if(!busy)byId('upload-submit').disabled=!checks.every(x=>x.ok);
}
function resetEditor() {
  if(byId('bot-code-editor').value !== TEMPLATE && byId('bot-code-editor').value.trim() && !window.confirm('Ganti seluruh kode yang sedang kamu tulis dengan template awal?'))return;
  byId('bot-code-editor').value=TEMPLATE;byId('file-badge').textContent='bot.py';byId('bot-file').value='';
  hideNotice('upload-result');hideNotice('upload-status');updateEditor();
}
function clearEditor() {
  if(byId('bot-code-editor').value.trim() && !window.confirm('Kosongkan seluruh kode pada editor?'))return;
  byId('bot-code-editor').value='';byId('file-badge').textContent='bot.py';byId('bot-file').value='';
  hideNotice('upload-result');hideNotice('upload-status');updateEditor();
}
async function loadFile(file) {
  if(!file)return;
  if(!file.name.toLowerCase().endsWith('.py')){showNotice('upload-status','File harus berekstensi .py.','error');return;}
  if(file.size>MAX_BYTES){showNotice('upload-status','File melebihi batas 200 KB.','error');return;}
  if(!file.size){showNotice('upload-status','File kosong.','error');return;}
  try {
    const raw=await file.arrayBuffer();
    const source=new TextDecoder('utf-8',{fatal:true}).decode(raw);
    if(source.includes('\0'))throw new Error('File berisi karakter NUL.');
    if(byId('bot-code-editor').value.trim() && byId('bot-code-editor').value!==TEMPLATE && !window.confirm('Isi file akan menggantikan seluruh kode di editor. Lanjutkan?'))return;
    byId('bot-code-editor').value=source;byId('file-badge').textContent=file.name;
    if(!byId('bot-name').value.trim())byId('bot-name').value=file.name.replace(/\.py$/i,'').slice(0,40);
    hideNotice('upload-result');hideNotice('upload-status');updateEditor();
  } catch(err){showNotice('upload-status',`Tidak bisa membaca file: ${err.message}`,'error');}
}
function progress(step,label){byId('upload-progress').hidden=false;byId('upload-phase').textContent=label;byId('upload-percent').textContent=`${step}%`;byId('upload-progress-bar').style.width=`${step}%`;}
function setBusy(b){busy=b;byId('bot-code-editor').readOnly=b;byId('bot-file').disabled=b;byId('reset-template').disabled=b;byId('clear-editor').disabled=b;byId('bot-name').disabled=b;byId('upload-submit').textContent=b?'Memproses…':'Validasi, Simpan & Uji Bot';updateEditor();}
// Auto evaluation is initiated by this web client after backend validation.
// This is not a backend-enforced upload trigger; it needs server-side orchestration
// for guaranteed execution when the client disconnects or another client uses the API.
function rememberAutoEval(submissionId, evaluationId) {
  let map = {};
  try {map = JSON.parse(sessionStorage.getItem(AUTO_EVAL_KEY) || '{}');} catch {}
  map[submissionId] = evaluationId;
  sessionStorage.setItem(AUTO_EVAL_KEY, JSON.stringify(map));
}
function priorAutoEval(submissionId) {
  try {return JSON.parse(sessionStorage.getItem(AUTO_EVAL_KEY) || '{}')[submissionId] || null;} catch {return null;}
}
function outcomeFor(result) {
  // Current secure GET API exposes wins/losses/draws, not a result string.
  if(Number(result.wins) > 0) return 'WIN';
  if(Number(result.losses) > 0) return 'LOSS';
  if(Number(result.draws) > 0) return 'DRAW';
  return String(result.result || result.outcome || 'TIDAK TERSEDIA').toUpperCase();
}
function fmtMetric(value) {return value === null || value === undefined ? '—' : String(value);}
function showEvaluation(result, submissionId, evaluationId) {
  const status=String(result.status||'').toUpperCase();
  const box=byId('evaluation-report');
  box.hidden=false;
  if(status==='COMPLETED') {
    // A completed match alone does not prove all actions were valid if the worker
    // tolerates and counts invalid actions internally. Report only what API proves.
    box.innerHTML=`<div class="flex flex-wrap items-center justify-between gap-2"><h2 class="text-lg font-bold">Hasil uji pertandingan otomatis</h2><span class="status-tag status-valid">COMPLETED</span></div>
    <p class="text-sm text-on-surface-variant mt-2">Bot berhasil menyelesaikan pertandingan melawan bot referensi.</p>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">${[
      ['Hasil',outcomeFor(result)],['Poin',fmtMetric(result.totalPoints)],
      ['Selisih nyawa',fmtMetric(result.lifeDifference)],['Giliran',fmtMetric(result.turns)]
    ].map(([label,value])=>`<div class="bg-surface-dim rounded-lg p-3"><div class="meta">${escapeHtml(label)}</div><div class="text-xl font-bold mt-1">${escapeHtml(value)}</div></div>`).join('')}</div>
    <p class="editor-hint mt-3">Status VALID berarti lolos validasi awal. Hasil COMPLETED berarti pertandingan uji telah selesai, bukan jaminan tidak pernah ada aksi invalid.</p>`;
    showNotice('upload-status','Submission VALID dan pertandingan uji selesai. Hasilnya ditampilkan di bawah.','success');
  } else {
    box.innerHTML=`<h2 class="font-bold">Uji pertandingan tidak selesai</h2><p class="text-sm mt-2">Status: ${escapeHtml(status)}. ${escapeHtml(result.failureReason||result.errorMessage||'Periksa worker atau log evaluasi untuk mengetahui penyebabnya.')}</p>`;
    showNotice('upload-status','Bot lolos validasi awal, tetapi uji pertandingan gagal. Jangan anggap bot sudah teruji.','error');
  }
}
async function evaluateUploadedBot(submissionId) {
  let evaluationId=priorAutoEval(submissionId);
  byId('evaluation-report').hidden=true;
  if(!evaluationId) {
    progress(80,'Menjalankan uji otomatis melawan bot referensi…');
    // Never retry POST blindly: each request may create a billable Batch job.
    const created=await api('/v2/evaluations',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({submissionId})
    });
    evaluationId=created.evaluationId || created.data?.evaluationId;
    if(!/^eval-[a-f0-9]{32}$/.test(evaluationId||''))throw new Error('Evaluasi diterima tetapi ID tidak tersedia. Periksa AWS sebelum mengulangi upload.');
    rememberAutoEval(submissionId,evaluationId);
    sessionStorage.setItem(EVAL_KEY,evaluationId);
  }
  progress(90,'Menunggu AWS Batch menyelesaikan pertandingan…');
  const started=Date.now();
  let last={status:'QUEUED'};
  while(Date.now()-started<600000){
    last=await api('/v2/evaluations/'+encodeURIComponent(evaluationId));
    const status=String(last.status||'').toUpperCase();
    if(['COMPLETED','FAILED','START_FAILED'].includes(status)) {
      progress(100,'Uji pertandingan: '+status);
      showEvaluation(last,submissionId,evaluationId);
      return;
    }
    byId('evaluation-progress-status').textContent=`Pertandingan sedang diproses (${status||'WAITING'}). Jangan menekan upload ulang.`;
    await sleep(4000);
  }
  progress(95,'Uji masih berjalan di AWS…');
  showNotice('upload-status','Evaluasi belum selesai dalam batas pemantauan browser. Submission tetap tersimpan; jangan mengupload ulang hanya untuk memulai evaluasi lagi.','info');
  byId('evaluation-progress-status').textContent='Evaluasi belum selesai. Simpan halaman ini untuk memeriksa hasil sementara.';
}
async function submitCode(e) {
  e.preventDefault();if(busy)return;
  const source=byId('bot-code-editor').value;
  const checks=validateClient(source);
  if(!checks.every(x=>x.ok)){showNotice('upload-status','Pemeriksaan awal belum terpenuhi: '+checks.filter(x=>!x.ok).map(x=>x.label).join('; '),'error');return;}
  if(!token()){showNotice('upload-status','Login dengan Cognito terlebih dahulu.','error');return;}
  const content=new Blob([source],{type:'text/x-python'});
  const botName=byId('bot-name').value.trim() || byId('file-badge').textContent.replace(/\.py$/i,'') || 'Python Bot';
  setBusy(true);hideNotice('upload-status');hideNotice('upload-result');
  byId('evaluation-report').hidden=true;
  byId('evaluation-progress-status').textContent='';
  let submissionId=null;
  try {
    progress(10,'Membuat submission aman…');
    const created=await api('/v2/submissions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fileName:'bot.py',fileSize:content.size,botName})});
    submissionId=created.submissionId || created.data?.submissionId;
    const uploadUrl=created.uploadUrl || created.presignedUrl || created.presignedURL || created.upload?.url || created.data?.uploadUrl;
    if(!/^sub-[a-f0-9]{32}$/.test(submissionId || '') || !uploadUrl)throw new Error('Respons submission tidak memiliki submissionId atau URL upload yang sesuai.');
    const uploadTarget=new URL(uploadUrl);
    if(uploadTarget.protocol!=='https:' || !uploadTarget.hostname.endsWith('.amazonaws.com'))throw new Error('URL upload S3 tidak terpercaya.');
    progress(30,'Mengirim kode Python ke Amazon S3…');
    const uploadHeaders=created.uploadHeaders || {'Content-Type':created.uploadContentType || created.contentType || 'text/x-python','If-None-Match':'*'};
    const put=await fetch(uploadUrl,{method:'PUT',headers:uploadHeaders,body:content});
    if(!put.ok)throw new Error(`S3 upload gagal: HTTP ${put.status}. Periksa CORS dan signed headers.`);
    sessionStorage.setItem(SUB_KEY,submissionId);
    progress(55,'Menunggu validasi format, ukuran dan struktur di backend…');
    const started=Date.now();let final;
    while(Date.now()-started<180000){
      final=await api('/v2/submissions/'+encodeURIComponent(submissionId));
      const status=String(final.status || final.state || '').toUpperCase();
      if(['VALID','INVALID','FAILED'].includes(status))break;
      await sleep(2500);
    }
    const state=String(final?.status || final?.state || 'PENDING').toUpperCase();
    if(state==='VALID'){
      progress(70,'Submission VALID. Menyiapkan pertandingan uji…');
      showNotice('upload-result',`✓ Submission tersimpan dan lolos validasi backend.\nNama: ${botName}\nUji pertandingan otomatis sedang dijalankan.`, 'success');
      try {await evaluateUploadedBot(submissionId);}
      catch(err){
        progress(75,'Uji pertandingan memerlukan perhatian');
        showNotice('upload-status',`Submission VALID, tetapi uji otomatis belum terkonfirmasi: ${err.message}\nJangan ulang upload secara membabi buta karena job mungkin sudah dibuat.`, 'error');
        byId('evaluation-progress-status').textContent='Evaluasi mungkin sudah terbuat. Periksa status di AWS terlebih dahulu.';
      }
    }else if(state==='INVALID'||state==='FAILED'){
      progress(100,'Submission ditolak oleh validator');
      showNotice('upload-result',`Validasi backend gagal (${state}). ${final.validationMessage||final.message||final.errorMessage||''}\nEvaluasi tidak dijalankan.`, 'error');
    }else{
      showNotice('upload-result',`Submission diterima, tetapi validasi belum selesai (${state}). Evaluasi belum dimulai.`, 'info');
    }
  }catch(err){showNotice('upload-status',`${err.message}${submissionId?'\nSubmission mungkin sudah dibuat; periksa My Bots sebelum mengunggah ulang.':''}`,'error');}
  finally{setBusy(false);}
}
const statusKind=(s)=>s==='VALID'?'valid':(s==='INVALID'||s==='FAILED'?'invalid':'pending');
function niceDate(iso){if(!iso)return '—';const d=new Date(iso);return isNaN(d.valueOf())?'—':new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(d);}
function renderBots(){
  const filterGroups={all:b=>true,VALID:b=>b.status==='VALID',processing:b=>!['VALID','INVALID','FAILED'].includes(b.status),INVALID:b=>['INVALID','FAILED'].includes(b.status)};
  byId('bot-filters').querySelectorAll('[data-filter]').forEach(btn=>{
    const f=btn.dataset.filter;
    btn.textContent=`${{all:'Semua',VALID:'Valid',processing:'Diproses',INVALID:'Invalid'}[f]} (${bots.filter(filterGroups[f]).length})`;
    btn.classList.toggle('filter-active',f===botFilter);
  });
  const items=bots.filter(filterGroups[botFilter]);
  if(!items.length){byId('bots-grid').innerHTML=`<div class="card md:col-span-2 text-center py-12"><div class="text-4xl mb-3">🤖</div><p class="font-semibold">${bots.length?'Tidak ada bot pada filter ini.':'Belum ada bot.'}</p><p class="text-on-surface-variant text-sm mt-2">${bots.length?'Coba filter lainnya.':'Mulai dengan menulis atau mengunggah bot Python.'}</p><a class="btn-main inline-block mt-5" href="?page=upload">Buat Bot</a></div>`;return;}
  byId('bots-grid').innerHTML=items.map(bot=>{
    const name=bot.botName || 'Python Bot'; const s=bot.status||'UNKNOWN';
    return `<article class="card flex flex-col justify-between gap-4"><header class="flex items-start justify-between gap-3"><div class="min-w-0"><h2 class="text-lg font-bold truncate" title="${escapeHtml(name)}">${escapeHtml(name)}</h2><p class="meta mt-2">Python bot · ${escapeHtml(niceDate(bot.createdAt))}</p></div><span class="status-tag status-${statusKind(s)}">${escapeHtml(s)}</span></header><div class="bg-surface-dim rounded-lg p-3 grid grid-cols-2 gap-3"><div><span class="meta block">Diupload</span><span class="text-xs">${escapeHtml(niceDate(bot.createdAt))}</span></div><div><span class="meta block">Status Submission</span><span class="text-xs text-primary">${s==='VALID'?'Siap digunakan':escapeHtml(s)}</span></div></div><footer class="border-t border-outline-variant pt-3 flex gap-2"><a class="btn-main text-center flex-1" href="?page=detail">Lihat Detail</a><button type="button" class="delete-bot-button" data-delete-bot="${escapeHtml(bot.submissionId)}" data-bot-name="${escapeHtml(name)}" title="Hapus bot (belum tersedia)" aria-label="Hapus ${escapeHtml(name)}"><span class="material-symbols-outlined" aria-hidden="true">delete</span></button></footer></article>`;
  }).join('');
}
async function loadBots() {
  const requestId=++activeLoad;
  if(!token()) {bots=[];renderBots();byId('bots-status').textContent='Login untuk menampilkan bot milik akunmu.';return;}
  byId('bots-status').textContent='Mengambil bot milik akunmu…';
  try{
    const data=await api('/v2/me/submissions');
    if(requestId!==activeLoad || !token() || currentPage!=='bots')return;
    bots=(Array.isArray(data.bots)?data.bots:[]).map(b=>({submissionId:String(b.submissionId||''),botName:String(b.botName||''),status:String(b.status||'UNKNOWN').toUpperCase(),createdAt:b.createdAt||null,validationMessage:b.validationMessage||''}));
    renderBots();byId('bots-status').textContent=`${bots.length} bot ditampilkan.`;
  }catch(err){if(requestId!==activeLoad)return;bots=[];renderBots();byId('bots-status').textContent=`Gagal memuat bot: ${err.message}`;}
}
function setup(){
  document.addEventListener('click',e=>{
    const anchor=e.target.closest('a[href^="?page="]');
    if(anchor){e.preventDefault();navigate(new URL(anchor.href).searchParams.get('page'));}
  });
  window.addEventListener('popstate',()=>navigate(new URLSearchParams(location.search).get('page')||'bots',{replace:true}));
  byId('mobile-menu-button').addEventListener('click',()=>{const drawer=byId('mobile-drawer');drawer.hidden=!drawer.hidden;byId('mobile-menu-button').setAttribute('aria-expanded',String(!drawer.hidden));});
  byId('mobile-auth-button').addEventListener('click',()=>token()?window.BotArenaAuth?.logout?.():window.BotArenaAuth?.login?.());
  byId('bot-code-editor').value=TEMPLATE;
  byId('bot-code-editor').addEventListener('input',()=>{hideNotice('upload-result');updateEditor();});
  byId('bot-code-editor').addEventListener('keydown',e=>{
    if(e.key!=='Tab')return;
    e.preventDefault();const ed=e.currentTarget;const a=ed.selectionStart,b=ed.selectionEnd;
    ed.setRangeText('    ',a,b,'end');updateEditor();
  });
  byId('reset-template').addEventListener('click',resetEditor);
  byId('clear-editor').addEventListener('click',clearEditor);
  byId('bot-file').addEventListener('change',e=>{loadFile(e.target.files[0]);e.target.value='';});
  const drop=byId('drop-zone');
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('border-primary');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('border-primary'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('border-primary');loadFile(e.dataTransfer.files[0]);});
  byId('upload-form').addEventListener('submit',submitCode);
  // Keep the Stitch delete control visible, but do not perform fake client-only deletion.
  byId('bots-grid').addEventListener('click', e => {
    const button = e.target.closest('[data-delete-bot]');
    if (!button) return;
    const name = button.dataset.botName || 'bot ini';
    byId('delete-dialog-body').textContent = `Penghapusan "${name}" belum tersedia. Bot tetap tersimpan dan tidak akan diubah.`;
    byId('delete-unavailable-dialog').hidden = false;
    byId('close-delete-dialog').focus();
  });
  byId('close-delete-dialog').addEventListener('click', () => {
    byId('delete-unavailable-dialog').hidden = true;
  });
  byId('delete-unavailable-dialog').addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.hidden = true;
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !byId('delete-unavailable-dialog').hidden) byId('delete-unavailable-dialog').hidden = true;
  });
  byId('refresh-bots').addEventListener('click',loadBots);
  byId('bot-filters').addEventListener('click',e=>{const button=e.target.closest('[data-filter]');if(button){botFilter=button.dataset.filter;renderBots();}});
  window.addEventListener('botarena:logout',()=>{sessionStorage.removeItem(AUTO_EVAL_KEY);byId('evaluation-report').hidden=true;++activeLoad;bots=[];renderBots();byId('bots-status').textContent='Sesi lokal sudah keluar.';hideNotice('upload-result');});
  updateEditor();navigate(new URLSearchParams(location.search).get('page')||'bots',{replace:true});
  // The Cognito code exchange in auth.js is asynchronous; load bots after it completes.
  const originalTest=window.BotArenaAuth?.testApi;
  if(originalTest){const obs=new MutationObserver(()=>{if(currentPage==='bots'&&token()&&!bots.length)loadBots();});obs.observe(byId('auth-status'),{childList:true,characterData:true,subtree:true});}
}
setup();
})();
