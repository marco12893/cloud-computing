/* Bot Battle Arena -- Cognito authorization code + PKCE (no dependencies). */
(() => {
  'use strict';
  const config = window.BOT_ARENA_CONFIG || {};
  const ACCESS_KEY = 'botarena_access_token';
  const LOGIN_STATE_KEY = 'botarena_pkce_state';
  const VERIFIER_KEY = 'botarena_pkce_verifier';
  const REDIRECT_KEY = 'botarena_pkce_redirect';
  const EXPIRY_KEY = 'botarena_access_expires';
  const $ = (selector) => document.querySelector(selector);
  const status = $('#auth-status');
  const loginButton = $('#login-button');
  const logoutButton = $('#logout-button');
  const testButton = $('#test-auth-button');
  const userLabel = $('#auth-user');
  const details = $('#auth-details');

  function setStatus(message, kind = '') {
    status.textContent = message;
    status.className = `notice ${kind}`;
  }
  function configured() {
    return Boolean(
      config.clientId && !config.clientId.startsWith('GANTI_') &&
      config.cognitoDomain && !config.cognitoDomain.includes('GANTI_') &&
      config.redirectUri && config.apiBase
    );
  }
  function domain() {
    const url = new URL(config.cognitoDomain);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
      throw new Error('cognitoDomain harus berupa URL HTTPS domain Cognito tanpa path.');
    }
    return url.origin;
  }
  function randomBase64Url(size) {
    const bytes = crypto.getRandomValues(new Uint8Array(size));
    return b64url(bytes);
  }
  function b64url(bytes) {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
  async function challenge(verifier) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return b64url(new Uint8Array(digest));
  }
  function clearTokens() {
    sessionStorage.removeItem(ACCESS_KEY);
    sessionStorage.removeItem(EXPIRY_KEY);
  }
  function getAccessToken() {
    const expires = Number(sessionStorage.getItem(EXPIRY_KEY) || '0');
    if (Date.now() >= expires - 30000) {
      clearTokens();
      return null;
    }
    return sessionStorage.getItem(ACCESS_KEY);
  }
  function updateUI() {
    const signedIn = Boolean(getAccessToken());
    loginButton.classList.toggle('hidden', signedIn);
    logoutButton.classList.toggle('hidden', !signedIn);
    testButton.disabled = !signedIn;
    userLabel.textContent = signedIn ? 'Sesi login tersedia' : 'Belum login';
    if (!signedIn) details.textContent = 'Login untuk menguji endpoint GET /auth/me.';
  }
  async function login() {
    if (!configured()) {
      setStatus('Isi cognitoDomain dan clientId dalam config.js dahulu.', 'error');
      return;
    }
    try {
      const verifier = randomBase64Url(32);
      const state = randomBase64Url(24);
      sessionStorage.setItem(VERIFIER_KEY, verifier);
      sessionStorage.setItem(LOGIN_STATE_KEY, state);
      sessionStorage.setItem(REDIRECT_KEY, config.redirectUri);
      const url = new URL(`${domain()}/oauth2/authorize`);
      const params = url.searchParams;
      params.set('response_type', 'code');
      params.set('client_id', config.clientId);
      params.set('redirect_uri', config.redirectUri);
      params.set('scope', config.scope || 'openid email profile');
      params.set('state', state);
      params.set('code_challenge_method', 'S256');
      params.set('code_challenge', await challenge(verifier));
      window.location.assign(url.toString());
    } catch (error) { setStatus(`Gagal memulai login: ${error.message}`, 'error'); }
  }
  async function handleCallback() {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('code');
    const error = url.searchParams.get('error');
    if (!code && !error) return;
    const incomingState = url.searchParams.get('state');
    const savedState = sessionStorage.getItem(LOGIN_STATE_KEY);
    const verifier = sessionStorage.getItem(VERIFIER_KEY);
    const redirect = sessionStorage.getItem(REDIRECT_KEY);
    // Remove OAuth parameters from browser history, even if exchange fails.
    url.searchParams.delete('code');
    url.searchParams.delete('state');
    url.searchParams.delete('error');
    url.searchParams.delete('error_description');
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
    sessionStorage.removeItem(LOGIN_STATE_KEY);
    sessionStorage.removeItem(VERIFIER_KEY);
    sessionStorage.removeItem(REDIRECT_KEY);
    if (error) throw new Error(`Cognito menolak login: ${error}`);
    if (!savedState || !incomingState || savedState !== incomingState || !verifier || redirect !== config.redirectUri) {
      throw new Error('State/PKCE tidak cocok. Klik Login lagi dari tab yang sama.');
    }
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.clientId,
      code,
      redirect_uri: config.redirectUri,
      code_verifier: verifier
    });
    const response = await fetch(`${domain()}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.access_token) {
      throw new Error(`Token exchange gagal (${response.status}): ${result.error_description || result.error || 'Periksa PKCE, callback, dan jenis app client'}`);
    }
    // In-memory-per-tab persistence only: no token in localStorage or URL.
    sessionStorage.setItem(ACCESS_KEY, result.access_token);
    sessionStorage.setItem(EXPIRY_KEY, String(Date.now() + Number(result.expires_in || 3600) * 1000));
    setStatus('Login Cognito berhasil. Sekarang klik Test /auth/me.', 'success');
    updateUI();
    await testApi();
  }
  async function testApi() {
    const token = getAccessToken();
    if (!token) {
      setStatus('Sesi belum ada atau sudah habis. Silakan login ulang.', 'error');
      updateUI();
      return;
    }
    setStatus('Menghubungi GET /auth/me...');
    try {
      const response = await fetch(`${config.apiBase.replace(/\/+$/, '')}/auth/me`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`${response.status}: ${result.message || 'Request ditolak oleh API Gateway'}`);
      if (!result.authenticated || !result.userId) throw new Error('API tidak mengembalikan authenticated=true dan userId.');
      userLabel.textContent = result.username || 'Pengguna Cognito';
      details.textContent = `User ID (Cognito sub): ${result.userId}`;
      setStatus('Berhasil! Access token diverifikasi API Gateway dan userId diterima dari backend.', 'success');
    } catch (error) {
      setStatus(`Test API gagal: ${error.message}. Periksa JWT Authorizer, CORS, dan /auth/me.`, 'error');
    }
  }
  function logout() {
    clearTokens();
    sessionStorage.removeItem('bot-arena-last-submission');
    sessionStorage.removeItem('bot-arena-last-evaluation');
    sessionStorage.removeItem(LOGIN_STATE_KEY);
    sessionStorage.removeItem(VERIFIER_KEY);
    sessionStorage.removeItem(REDIRECT_KEY);
    if (document.querySelector('#submission-id')) document.querySelector('#submission-id').value = '';
    if (document.querySelector('#result-id')) document.querySelector('#result-id').value = '';
    userLabel.textContent = 'Belum login';
    setStatus('Sesi lokal dihapus. Untuk berpindah akun, sesi Cognito Hosted Login mungkin masih aktif.');
    updateUI();
    window.dispatchEvent(new Event('botarena:logout'));
  }
  loginButton.addEventListener('click', login);
  logoutButton.addEventListener('click', logout);
  testButton.addEventListener('click', testApi);
  window.BotArenaAuth = Object.freeze({ getAccessToken, login, logout, testApi });
  if (!configured()) setStatus('Konfigurasi Cognito belum diisi. Buka config.js.', 'error');
  updateUI();
  handleCallback().catch((error) => {
    clearTokens();
    updateUI();
    setStatus(error.message, 'error');
  });
})();
