/* ============================================================
   Bütçe — Gelir Gider
   Tek dosyalık, çevrimdışı çalışan, verileri yalnızca cihazda
   tutan gelir gider takibi.
   ============================================================ */
(() => {
  'use strict';

  /* ------------------------------------------------------------
     Sabitler
     ------------------------------------------------------------ */
  const DATA_KEY = 'butce.data.v1';
  const AUTH_KEY = 'butce.auth.v1';
  const TIP_KEY = 'butce.tip.v1';
  const UI_KEY = 'butce.ui.v1';
  const NUDGE_KEY = 'butce.nudge.v1';
  const APP_VERSION = '1.5.0';
  const MOV_MODES = ['list', 'desc', 'cat'];
  const MOV_SCOPES = ['all', 'month'];
  const PBKDF2_ITER = 150000;
  const MAX_AMOUNT = 999999999;           // kuruş: 9.999.999,99 ₺
  const MAX_NOTE = 120;
  const MAX_DESC = 160;                   // kayıt açıklaması (detay)
  const MAX_RELATED = 60;                 // ilgili hesap adı (başka sayfada da görünsün)
  const BACKUP_REMIND_MS = 7 * 24 * 3600 * 1000;   // 7 günde bir yedek hatırlatması
  const MAX_TXS = 100000;
  const LOCK_AFTER_MS = 20000;            // uygulamadan 20 sn'den uzun ayrılınca kilitle
  const MAX_FAILS_BEFORE_LOCK = 5;

  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  const THEMES = ['system', 'light', 'dark'];

  const ICONS = {
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    chevL: '<path d="M15 6l-6 6 6 6"/>',
    chevR: '<path d="M9 6l6 6-6 6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    trash: '<path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6.5 7l.8 12a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8l.8-12"/><path d="M10 11v6M14 11v6"/>',
    del: '<path d="M20 6H9.2a2 2 0 0 0-1.6.8L3 12l4.6 5.2a2 2 0 0 0 1.6.8H20a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1z"/><path d="M16.2 9.6l-4.6 4.8M11.6 9.6l4.6 4.8"/>',
    faceid: '<path d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8"/><path d="M16 4h1.5A2.5 2.5 0 0 1 20 6.5V8"/><path d="M20 16v1.5a2.5 2.5 0 0 1-2.5 2.5H16"/><path d="M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16"/><path d="M9 9.2v1.6"/><path d="M15 9.2v1.6"/><path d="M9.2 15.2a4 4 0 0 0 5.6 0"/><path d="M12 10.2v2.9a.8.8 0 0 1-.8.8h-.7"/>',
    camera: '<path d="M4.5 8.6A2.1 2.1 0 0 1 6.6 6.5h1.3l.9-1.5a1.4 1.4 0 0 1 1.2-.7h4a1.4 1.4 0 0 1 1.2.7l.9 1.5h1.3a2.1 2.1 0 0 1 2.1 2.1v8.3a2.1 2.1 0 0 1-2.1 2.1H6.6a2.1 2.1 0 0 1-2.1-2.1z"/><circle cx="12" cy="12.6" r="3.3"/>',
    check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.6v.2"/>',
  };
  function icon(name, cls = '') {
    return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }

  /* ------------------------------------------------------------
     Küçük yardımcılar
     ------------------------------------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pad2 = (n) => String(n).padStart(2, '0');
  const today = () => new Date();
  const clone = (o) => JSON.parse(JSON.stringify(o));

  function uid() {
    try {
      if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    } catch (_) { /* yoksay */ }
    return 'tx-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function trLower(s) { return String(s == null ? '' : s).toLocaleLowerCase('tr-TR'); }
  function norm(s) {
    return trLower(s).replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  /* ------------------------------------------------------------
     Tarih yardımcıları
     ------------------------------------------------------------ */
  function isoDate(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
  function todayISO() { return isoDate(new Date()); }

  function parseISO(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function monthKey(y, m) { return `${y}-${pad2(m + 1)}`; }
  function addMonths(y, m, delta) {
    const total = y * 12 + m + delta;
    return { y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 };
  }

  function dateLabel(iso) {
    const dt = parseISO(iso);
    if (!dt) return String(iso || '');
    const now = new Date();
    const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diff = Math.round((dayStart(now) - dayStart(dt)) / 86400000);
    if (diff === 0) return 'Bugün';
    if (diff === 1) return 'Dün';
    if (dt.getFullYear() === now.getFullYear()) return `${dt.getDate()} ${MONTHS[dt.getMonth()]}, ${DAYS[dt.getDay()]}`;
    return `${dt.getDate()} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}, ${DAYS[dt.getDay()]}`;
  }

  function dateTimeLabel(ts) {
    const d = new Date(ts);
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  /* ------------------------------------------------------------
     Para yardımcıları (tutarlar kuruş cinsinden tam sayıdır)
     ------------------------------------------------------------ */
  function groupThousands(intStr) { return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  function fmtAmount(cents, { sign = false, symbol = true } = {}) {
    const n = Math.round(Number(cents) || 0);
    const abs = Math.abs(n);
    let s = groupThousands(String(Math.floor(abs / 100))) + ',' + pad2(abs % 100);
    if (sign && n !== 0) s = (n > 0 ? '+' : '−') + s;
    if (symbol) s += ' ₺';
    return s;
  }
  function fmtSigned(cents) {
    const n = Math.round(Number(cents) || 0);
    return n < 0 ? '−' + fmtAmount(-n) : fmtAmount(n);
  }
  function fmtInput(cents) {
    const abs = Math.abs(Math.round(cents));
    return Math.floor(abs / 100) + ',' + pad2(abs % 100);
  }

  /** "1.250,50" / "1250,50" / "1250.50" / "1,250.50" → kuruş (tam sayı). Geçersizse null. */
  function parseAmount(raw) {
    if (raw == null) return null;
    let s = String(raw).trim().replace(/\s+/g, '').replace(/[₺]/g, '').replace(/TL/gi, '');
    if (!s || !/^[0-9.,]+$/.test(s)) return null;
    const hasComma = s.includes(','), hasDot = s.includes('.');
    if (hasComma && hasDot) {
      const decIsComma = s.lastIndexOf(',') > s.lastIndexOf('.');
      s = decIsComma ? s.replace(/\./g, '').replace(/,/g, '.') : s.replace(/,/g, '');
      if ((s.match(/\./g) || []).length > 1) return null;
    } else if (hasComma) {
      if ((s.match(/,/g) || []).length > 1) return null;
      s = s.replace(',', '.');
    } else if (hasDot) {
      const parts = s.split('.');
      if (parts.length > 2) {
        if (parts.slice(1).every((p) => p.length === 3)) s = parts.join('');
        else return null;
      } else {
        const [a, b] = parts;
        // "1.500" → 1500 TL (binlik ayraç); "0.500" → 0,50 TL; "12.5" / "12.50" → ondalık
        if (b.length === 3 && a !== '0') s = a + b;
      }
    }
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    const [intPart, decPart = ''] = s.split('.');
    if (intPart.length > 9) return null;
    const digits = (decPart + '000').slice(0, 3);
    let cents = parseInt(intPart || '0', 10) * 100 + parseInt(digits.slice(0, 2), 10);
    if (parseInt(digits[2], 10) >= 5) cents += 1;
    return cents;
  }

  /* ------------------------------------------------------------
     Şifreleme yardımcıları
     ------------------------------------------------------------ */
  const enc = new TextEncoder();

  function bufToB64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function b64ToBuf(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function b64url(bytes) { return bufToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function fromB64url(str) {
    let s = String(str).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return b64ToBuf(s);
  }
  function randomBytes(n) {
    const a = new Uint8Array(n);
    crypto.getRandomValues(a);
    return a;
  }
  async function hashPin(pin, saltB64, iterations) {
    const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: b64ToBuf(saltB64), iterations },
      key,
      256
    );
    return bufToB64(bits);
  }

  /* ------------------------------------------------------------
     Varsayılan veriler
     ------------------------------------------------------------ */
  const DEFAULT_CATEGORIES = {
    expense: [
      { id: 'market', name: 'Market', icon: '🛒' },
      { id: 'yemek', name: 'Yemek', icon: '🍽️' },
      { id: 'ulasim', name: 'Ulaşım', icon: '🚌' },
      { id: 'fatura', name: 'Fatura', icon: '🧾' },
      { id: 'kira', name: 'Kira', icon: '🏠' },
      { id: 'saglik', name: 'Sağlık', icon: '💊' },
      { id: 'eglence', name: 'Eğlence', icon: '🎬' },
      { id: 'alisveris', name: 'Alışveriş', icon: '🛍️' },
      { id: 'egitim', name: 'Eğitim', icon: '📚' },
      { id: 'diger', name: 'Diğer', icon: '📌' },
    ],
    income: [
      { id: 'maas', name: 'Maaş', icon: '💼' },
      { id: 'ekgelir', name: 'Ek gelir', icon: '✨' },
      { id: 'hediye', name: 'Hediye', icon: '🎁' },
      { id: 'diger-gelir', name: 'Diğer', icon: '📌' },
    ],
  };

  function defaultData() {
    return {
      version: 1,
      transactions: [],
      categories: clone(DEFAULT_CATEGORIES),
      settings: { theme: 'system' },
      lastBackupAt: 0,
    };
  }

  function sanitizeCategories(cats) {
    const out = { expense: [], income: [] };
    for (const type of ['expense', 'income']) {
      const list = cats && Array.isArray(cats[type]) ? cats[type] : [];
      const seen = new Set();
      for (const c of list) {
        if (!c || typeof c !== 'object') continue;
        const name = String(c.name == null ? '' : c.name).trim().replace(/\s+/g, ' ').slice(0, 24);
        if (!name) continue;
        const key = trLower(name);
        if (seen.has(key)) continue;
        seen.add(key);
        const id = typeof c.id === 'string' && c.id ? c.id.slice(0, 40) : 'c' + Math.random().toString(36).slice(2, 10);
        const ic = typeof c.icon === 'string' && c.icon ? Array.from(c.icon).slice(0, 2).join('') : '📌';
        out[type].push({ id, name, icon: ic });
      }
      if (!out[type].length) out[type] = clone(DEFAULT_CATEGORIES[type]);
    }
    return out;
  }

  function sanitizeTransactions(list, categories) {
    const out = [];
    if (!Array.isArray(list)) return out;
    const ids = new Set();
    const catIds = {
      income: new Set(categories.income.map((c) => c.id)),
      expense: new Set(categories.expense.map((c) => c.id)),
    };
    for (const t of list.slice(0, MAX_TXS)) {
      if (!t || typeof t !== 'object') continue;
      const type = t.type === 'income' ? 'income' : t.type === 'expense' ? 'expense' : null;
      if (!type) continue;
      const amount = Math.round(Number(t.amount));
      if (!Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT) continue;
      const note = typeof t.note === 'string' ? t.note.trim().replace(/\s+/g, ' ').slice(0, MAX_NOTE) : '';
      const desc = typeof t.desc === 'string' ? t.desc.trim().replace(/\s+/g, ' ').slice(0, MAX_DESC) : '';
      // Tutarsız (0 ₺) kayıt yalnızca bir açıklaması/notu varsa geçerlidir
      if (amount === 0 && !note && !desc) continue;
      if (!parseISO(t.date)) continue;
      let id = typeof t.id === 'string' && t.id ? t.id.slice(0, 64) : uid();
      if (ids.has(id)) id = uid();
      ids.add(id);
      let category = typeof t.category === 'string' ? t.category : '';
      if (!catIds[type].has(category)) {
        const fallback = categories[type].find((c) => c.id === 'diger' || c.id === 'diger-gelir') || categories[type][categories[type].length - 1];
        category = fallback.id;
      }
      const createdAt = Number.isFinite(Number(t.createdAt)) ? Number(t.createdAt) : Date.now();
      // İlgili hesap: başka bir hesabın sayfasında da görünmesini sağlar (kendisiyle aynıysa yok sayılır)
      let related = typeof t.related === 'string' ? t.related.trim().replace(/\s+/g, ' ').slice(0, MAX_RELATED) : '';
      if (related && trLower(related) === trLower(note)) related = '';
      out.push({ id, type, amount, category, note, desc, related, date: t.date, createdAt });
    }
    return out;
  }

  /* ------------------------------------------------------------
     Depolama
     ------------------------------------------------------------ */
  const store = {
    data: defaultData(),
    load() {
      try {
        const raw = localStorage.getItem(DATA_KEY);
        if (!raw) { this.data = defaultData(); return; }
        const d = JSON.parse(raw);
        const categories = sanitizeCategories(d && d.categories);
        const transactions = sanitizeTransactions(d && d.transactions, categories);
        const theme = d && d.settings && THEMES.includes(d.settings.theme) ? d.settings.theme : 'system';
        this.data = {
          version: 1,
          transactions,
          categories,
          settings: { theme },
          lastBackupAt: Number(d && d.lastBackupAt) || 0,
        };
      } catch (_) {
        this.data = defaultData();
      }
    },
    save() {
      try {
        localStorage.setItem(DATA_KEY, JSON.stringify(this.data));
        return true;
      } catch (_) {
        showToast('Kayıt yapılamadı. Cihazda yer kalmamış olabilir.', null, true);
        return false;
      }
    },
  };

  /* ------------------------------------------------------------
     Kimlik doğrulama kaydı
     ------------------------------------------------------------ */
  let auth = null;

  function defaultAuth() {
    return {
      v: 1,
      salt: '',
      hash: '',
      iterations: PBKDF2_ITER,
      length: 4,
      faceId: { enabled: false, credentialId: null, userId: null, createdAt: 0 },
      failCount: 0,
      lockedUntil: 0,
    };
  }
  function loadAuth() {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      if (!raw) return null;
      const a = JSON.parse(raw);
      if (!a || typeof a.hash !== 'string' || !a.hash || typeof a.salt !== 'string' || !a.salt) return null;
      const base = defaultAuth();
      const merged = Object.assign(base, a);
      merged.length = Math.min(6, Math.max(4, Number(a.length) || 4));
      merged.iterations = Number(a.iterations) || PBKDF2_ITER;
      merged.failCount = Number(a.failCount) || 0;
      merged.lockedUntil = Number(a.lockedUntil) || 0;
      merged.faceId = Object.assign({ enabled: false, credentialId: null, userId: null, createdAt: 0 }, a.faceId || {});
      if (!merged.faceId.enabled || !merged.faceId.credentialId) { merged.faceId.enabled = false; merged.faceId.credentialId = null; }
      return merged;
    } catch (_) {
      return null;
    }
  }
  function saveAuth() {
    try {
      localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
      return true;
    } catch (_) {
      showToast('Güvenlik ayarı kaydedilemedi.', null, true);
      return false;
    }
  }

  /* ------------------------------------------------------------
     Uygulama durumu
     ------------------------------------------------------------ */
  const now0 = new Date();
  const state = {
    tab: 'ozet',
    month: { y: now0.getFullYear(), m: now0.getMonth() },
    search: '',
    movMode: 'list',        // 'list' | 'desc' (açıklamaya göre) | 'cat' (kategoriye göre)
    movScope: 'all',        // 'all' (tüm zamanlar) | 'month' (seçili ay) — yalnızca gruplu görünümde
    expandedGroups: new Set(),
    page: null,             // açık hesap/kişi sayfası: { key, label }
    pageBack: null,         // sayfadan dönülecek sekme ve kaydırma konumu
    unlocked: false,
    scroll: { ozet: 0, hareketler: 0, ayarlar: 0 },
  };

  function loadUiPrefs() {
    try {
      const u = JSON.parse(localStorage.getItem(UI_KEY) || 'null');
      if (!u || typeof u !== 'object') return;
      if (MOV_MODES.includes(u.movMode)) state.movMode = u.movMode;
      if (MOV_SCOPES.includes(u.movScope)) state.movScope = u.movScope;
    } catch (_) { /* yoksay */ }
  }
  function saveUiPrefs() {
    try { localStorage.setItem(UI_KEY, JSON.stringify({ movMode: state.movMode, movScope: state.movScope })); } catch (_) { /* yoksay */ }
  }

  /* ------------------------------------------------------------
     Tema
     ------------------------------------------------------------ */
  const mqDark = window.matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() {
    const t = (store.data.settings && store.data.settings.theme) || 'system';
    const root = document.documentElement;
    if (t === 'system') root.removeAttribute('data-theme');
    else root.dataset.theme = t;
    const dark = t === 'dark' || (t === 'system' && mqDark.matches);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0b1016' : '#f2f4f7');
  }

  /* ------------------------------------------------------------
     Platform authenticator (Face ID / Touch ID)
     ------------------------------------------------------------ */
  let platformPromise = null;
  function platformAvailable() {
    if (!platformPromise) {
      platformPromise = (async () => {
        try {
          if (!window.isSecureContext || !window.PublicKeyCredential || !navigator.credentials) return false;
          if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
          return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        } catch (_) {
          return false;
        }
      })();
    }
    return platformPromise;
  }

  function faceError(code, name) {
    const e = new Error(code || name || 'face-error');
    if (code) e.code = code;
    if (name) e.name = name;
    return e;
  }

  async function enableFaceId() {
    if (!window.isSecureContext || !navigator.credentials || !window.PublicKeyCredential) throw faceError('unsupported');
    if (!(await platformAvailable())) throw faceError('unavailable');
    const userId = randomBytes(16);
    const publicKey = {
      challenge: randomBytes(32),
      rp: { name: 'Bütçe' },
      user: { id: userId, name: 'butce', displayName: 'Bütçe' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
      timeout: 60000,
      attestation: 'none',
    };
    const cred = await navigator.credentials.create({ publicKey });
    if (!cred || !cred.rawId) throw faceError('failed');
    auth.faceId = { enabled: true, credentialId: b64url(new Uint8Array(cred.rawId)), userId: b64url(userId), createdAt: Date.now() };
    saveAuth();
  }

  async function authenticateFaceId() {
    if (!auth || !auth.faceId || !auth.faceId.enabled || !auth.faceId.credentialId) throw faceError('not-enabled');
    if (!window.isSecureContext || !navigator.credentials) throw faceError('unsupported');
    const publicKey = {
      challenge: randomBytes(32),
      allowCredentials: [{ type: 'public-key', id: fromB64url(auth.faceId.credentialId), transports: ['internal'] }],
      timeout: 60000,
      userVerification: 'required',
    };
    const cred = await navigator.credentials.get({ publicKey });
    const gotId = cred && cred.rawId ? b64url(new Uint8Array(cred.rawId)) : null;
    if (!gotId || gotId !== auth.faceId.credentialId) throw faceError('failed');
  }

  function faceErrMessage(err, forEnable = false) {
    const code = err && err.code;
    const name = err && err.name;
    if (code === 'unavailable') return 'Bu cihazda Face ID / Touch ID kullanılamıyor. Ekran kilidi ve Face ID açık olmalı.';
    if (code === 'unsupported') return 'Bu tarayıcı Face ID\'yi desteklemiyor.';
    if (code === 'not-enabled') return 'Face ID etkin değil.';
    if (name === 'NotAllowedError') {
      return forEnable
        ? 'Face ID eklenmedi (iptal edildi ya da izin verilmedi). Daha sonra Ayarlar\'dan deneyebilirsin.'
        : 'Face ID tamamlanmadı. Tekrar dene ya da PIN ile gir.';
    }
    if (name === 'InvalidStateError') return forEnable ? 'Bu cihazda zaten bir Face ID kaydı var gibi görünüyor. Tekrar dene.' : 'Face ID kaydı bulunamadı. PIN ile girip Ayarlar\'dan Face ID\'yi yeniden etkinleştir.';
    if (name === 'SecurityError') return 'Face ID bu adreste kullanılamıyor (HTTPS gerekli).';
    return forEnable ? 'Face ID eklenemedi. Daha sonra Ayarlar\'dan deneyebilirsin.' : 'Face ID kullanılamadı. PIN ile devam edebilirsin.';
  }

  /* ------------------------------------------------------------
     Bildirim (toast)
     ------------------------------------------------------------ */
  let toastTimer = null;
  let toastHideTimer = null;
  let toastAction = null;

  function showToast(msg, action = null, forceLong = false) {
    const el = $('#toast'), m = $('#toastMsg'), b = $('#toastBtn');
    if (!el) return;
    m.textContent = msg;
    toastAction = action || null;
    if (action) { b.hidden = false; b.textContent = action.label; } else { b.hidden = true; }
    clearTimeout(toastTimer);
    clearTimeout(toastHideTimer);
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    const dur = action ? 5200 : Math.min(5200, 1900 + String(msg).length * 38);
    toastTimer = setTimeout(hideToast, forceLong ? Math.max(dur, 4200) : dur);
  }
  function hideToast() {
    const el = $('#toast');
    if (!el) return;
    clearTimeout(toastTimer);
    el.classList.remove('show');
    clearTimeout(toastHideTimer);
    toastHideTimer = setTimeout(() => { el.hidden = true; }, 240);
  }

  /* ------------------------------------------------------------
     Alt sayfalar (dialog / sheet)
     ------------------------------------------------------------ */
  const sheetTimers = new WeakMap();

  function openSheet(d) {
    clearTimeout(sheetTimers.get(d));
    d.classList.remove('open');
    if (!d.open) d.showModal();
    requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add('open')));
  }
  function closeSheet(d) {
    d.classList.remove('open');
    clearTimeout(sheetTimers.get(d));
    sheetTimers.set(d, setTimeout(() => { if (d.open) d.close(); }, 250));
  }
  function closeAllSheets() {
    $$('dialog.sheet').forEach((d) => {
      clearTimeout(sheetTimers.get(d));
      d.classList.remove('open');
      if (d.open) d.close();
    });
  }
  function wireSheet(d) {
    d.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(d); });
    d.addEventListener('click', (e) => {
      if (e.target === d) { closeSheet(d); return; }
      if (e.target.closest('[data-close]')) { closeSheet(d); }
    });
    // Bir düğmeye basınca açık klavye kapansın (iOS'ta sayısal tuş takımında "Bitti" yok)
    d.addEventListener('click', (e) => {
      const active = document.activeElement;
      if (active && active.tagName === 'INPUT' && e.target.closest && e.target.closest('button')) active.blur();
    }, true);
  }

  /* ------------------------------------------------------------
     PIN tuş takımı
     ------------------------------------------------------------ */
  function keypadHTML({ slots, button = null }) {
    const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" class="pad-key" data-key="${n}">${n}</button>`).join('');
    return `<div class="pad">
      <div class="pad-dots" aria-hidden="true">${Array.from({ length: slots }, () => '<span class="pad-dot"></span>').join('')}</div>
      <div class="pad-err" role="alert" aria-live="polite"></div>
      <div class="pad-keys">
        ${keys}
        <span class="pad-spacer" aria-hidden="true"></span>
        <button type="button" class="pad-key" data-key="0">0</button>
        <button type="button" class="pad-key pad-del" data-key="del" aria-label="Son rakamı sil">${icon('del')}</button>
      </div>
      ${button ? `<button type="button" class="btn primary block pad-btn" disabled>${esc(button)}</button>` : ''}
    </div>`;
  }

  class Pad {
    constructor(el, opts) {
      this.el = el;
      this.opts = opts;
      this.value = '';
      this.busy = false;
      this.disabled = false;
      this.dotsWrap = $('.pad-dots', el);
      this.minDots = this.opts.min || 4;
      this.maxDots = this.opts.max || 6;
      this.dots = $$('.pad-dot', el);
      this.errEl = $('.pad-err', el);
      this.btn = $('.pad-btn', el);
      el.addEventListener('click', (e) => {
        const k = e.target.closest('[data-key]');
        if (k) this.press(k.dataset.key);
      });
      if (this.btn) this.btn.addEventListener('click', () => this.submit());
      this.setDots(this.minDots);
      this.update();
    }
    setDots(count) {
      // Sabit genişlikte yuvarlaklar: yazdıkça yeni nokta eklenir
      if (!this.dotsWrap) return;
      while (this.dotsWrap.children.length > count) this.dotsWrap.removeChild(this.dotsWrap.lastElementChild);
      while (this.dotsWrap.children.length < count) {
        const d = document.createElement('span');
        d.className = 'pad-dot';
        this.dotsWrap.appendChild(d);
      }
      this.dots = $$('.pad-dot', this.el);
    }
    press(key) {
      if (this.disabled || this.busy) return;
      if (key === 'del') { this.value = this.value.slice(0, -1); this.clearError(); this.update(); return; }
      if (!/^\d$/.test(key)) return;
      const max = this.opts.autoLen || this.opts.max || 6;
      if (this.value.length >= max) return;
      this.value += key;
      this.clearError();
      this.update();
      if (this.opts.autoLen && this.value.length === this.opts.autoLen) this.submit();
    }
    update() {
      const want = Math.min(this.maxDots, Math.max(this.minDots, this.value.length || 0));
      if (this.dotsWrap && this.dotsWrap.children.length !== want) this.setDots(want);
      this.dots.forEach((d, i) => d.classList.toggle('on', i < this.value.length));
      this.el.classList.toggle('is-disabled', this.disabled || this.busy);
      if (this.btn) {
        const min = this.opts.min || 4, max = this.opts.max || 6;
        this.btn.disabled = this.disabled || this.busy || this.value.length < min || this.value.length > max;
      }
    }
    async submit() {
      if (this.disabled || this.busy) return;
      const min = this.opts.min || 4;
      if (this.opts.autoLen) { if (this.value.length !== this.opts.autoLen) return; }
      else if (this.value.length < min) return;
      const pin = this.value;
      this.busy = true;
      this.update();
      try {
        await this.opts.onSubmit(pin, this);
      } catch (_) {
        this.busy = false;
        this.fail('Bir şeyler ters gitti. Tekrar dene.');
        return;
      }
      this.busy = false;
      this.update();
    }
    setDisabled(b) { this.disabled = !!b; this.update(); }
    setError(msg) { if (this.errEl) this.errEl.textContent = msg || ''; }
    clearError() { if (this.errEl && this.errEl.textContent) this.errEl.textContent = ''; }
    fail(msg) { this.value = ''; this.setError(msg); this.update(); this.shake(); }
    shake() { this.el.classList.remove('shake'); void this.el.offsetWidth; this.el.classList.add('shake'); }
  }

  /* ------------------------------------------------------------
     Kilit ekranı
     ------------------------------------------------------------ */
  let lockMode = 'setup';
  let pendingPin = null;
  let currentPad = null;
  let lockoutTimer = null;
  let lockNotice = '';
  let faceBusy = false;
  let faceToggleBusy = false;

  function lockoutRemaining() { return auth ? Math.max(0, (auth.lockedUntil || 0) - Date.now()) : 0; }
  function fmtCountdown(ms) {
    const s = Math.ceil(ms / 1000);
    if (s >= 60) return `${Math.floor(s / 60)} dk ${pad2(s % 60)} sn`;
    return `${s} sn`;
  }
  function lockoutMessage(ms) { return `Çok fazla hatalı deneme. ${fmtCountdown(ms)} sonra tekrar dene.`; }
  function stopLockoutTimer() { if (lockoutTimer) { clearInterval(lockoutTimer); lockoutTimer = null; } }

  function applyLockoutUI(rem) {
    if (rem <= 0) return;
    if (lockMode === 'unlock-pin' && currentPad) {
      currentPad.setDisabled(true);
      currentPad.setError(lockoutMessage(rem));
    } else if (lockMode === 'unlock-face') {
      const btn = $('#faceBtn'), err = $('#faceErr');
      if (btn) btn.disabled = true;
      if (err) err.textContent = lockoutMessage(rem);
    }
  }
  function startLockoutTick() {
    stopLockoutTimer();
    lockoutTimer = setInterval(() => {
      const rem = lockoutRemaining();
      if (rem <= 0) {
        stopLockoutTimer();
        if (auth) { auth.lockedUntil = 0; saveAuth(); }
        if (lockMode === 'unlock-pin' || lockMode === 'unlock-face') renderLock();
        return;
      }
      applyLockoutUI(rem);
    }, 250);
    applyLockoutUI(lockoutRemaining());
  }

  function setLockMode(mode) { lockMode = mode; renderLock(); }
  function enterUnlock() { setLockMode(auth && auth.faceId && auth.faceId.enabled ? 'unlock-face' : 'unlock-pin'); }

  function renderLock() {
    stopLockoutTimer();
    currentPad = null;
    const sub = $('#lockSub');
    const body = $('#lockBody');
    if (!sub || !body) return;
    const notice = lockNotice;
    lockNotice = '';
    const noticeHTML = notice ? `<p class="lock-notice" role="alert">${esc(notice)}</p>` : '';
    const faceOn = !!(auth && auth.faceId && auth.faceId.enabled);
    const locked = auth ? lockoutRemaining() > 0 : false;
    body.innerHTML = '';

    if (lockMode === 'setup') {
      sub.textContent = 'Uygulamanı korumak için bir PIN belirle';
      body.innerHTML = `${noticeHTML}<p class="lock-hint">4–6 haneli bir PIN seç. Uygulamayı her açtığında bu PIN\'i soracağım.</p>${keypadHTML({ slots: 4, button: 'Devam' })}`;
      currentPad = new Pad($('.pad', body), {
        min: 4, max: 6,
        onSubmit: async (pin) => { pendingPin = pin; setLockMode('setup-confirm'); },
      });
      return;
    }

    if (lockMode === 'setup-confirm') {
      const len = pendingPin ? pendingPin.length : 4;
      sub.textContent = 'PIN\'ini tekrar gir';
      body.innerHTML = `<p class="lock-hint">Az önce belirlediğin ${len} haneli PIN\'i doğrula.</p>${keypadHTML({ slots: len })}`;
      currentPad = new Pad($('.pad', body), {
        min: len, max: len, autoLen: len,
        onSubmit: async (pin) => {
          if (pin !== pendingPin) {
            pendingPin = null;
            lockNotice = 'PIN\'ler eşleşmedi. Baştan dene.';
            setLockMode('setup');
            return;
          }
          const salt = bufToB64(randomBytes(16));
          const hash = await hashPin(pin, salt, PBKDF2_ITER);
          auth = Object.assign(defaultAuth(), { salt, hash, iterations: PBKDF2_ITER, length: pin.length });
          if (!saveAuth()) { pendingPin = null; lockNotice = 'PIN kaydedilemedi. Tekrar dene.'; setLockMode('setup'); return; }
          pendingPin = null;
          const ok = await platformAvailable();
          if (ok) setLockMode('offer-face');
          else unlockApp();
        },
      });
      return;
    }

    if (lockMode === 'offer-face') {
      sub.textContent = 'Son bir adım';
      body.innerHTML = `${noticeHTML}<div class="face-card">
        <div class="face-ic">${icon('faceid')}</div>
        <h2>Face ID ile hızlı açılış</h2>
        <p>Her seferinde PIN yazmak yerine yüzüne bakarak saniyede aç. PIN\'in yedek olarak çalışmaya devam eder.</p>
        <div class="form-err" id="offerErr" role="alert" hidden></div>
        <button type="button" class="btn primary block" id="offerEnable" data-act="enable-faceid" style="margin-top:14px">Face ID\'yi Etkinleştir</button>
        <button type="button" class="btn ghost block" data-act="skip-faceid">Şimdilik Değil</button>
      </div>`;
      return;
    }

    if (lockMode === 'unlock') { enterUnlock(); return; }

    if (lockMode === 'unlock-face') {
      sub.textContent = 'Kilidi açmak için yüzünü göster';
      body.innerHTML = `<div class="face-wrap">
        <button type="button" class="face-big" id="faceBtn" data-act="face-unlock" aria-label="Face ID ile aç">
          <span class="face-big-ic">${icon('faceid')}</span>
          <span class="face-big-label">Face ID ile Aç</span>
        </button>
        <div class="pad-err" id="faceErr" role="alert" aria-live="polite"></div>
        <button type="button" class="link-btn" data-act="use-pin">PIN ile gir</button>
      </div>`;
      if (locked) startLockoutTick();
      return;
    }

    if (lockMode === 'unlock-pin') {
      const len = auth ? auth.length : 4;
      sub.textContent = 'PIN\'ini gir';
      body.innerHTML = `${noticeHTML}${keypadHTML({ slots: len })}${faceOn
        ? `<button type="button" class="link-btn" data-act="use-faceid">Face ID ile aç</button>`
        : `<button type="button" class="link-btn muted" data-act="forgot-pin">PIN\'i unuttum</button>`}`;
      currentPad = new Pad($('.pad', body), {
        min: len, max: len, autoLen: len,
        onSubmit: async (pin, pad) => {
          const ok = await verifyPin(pin, pad);
          if (ok) unlockApp();
        },
      });
      if (locked) startLockoutTick();
      return;
    }
  }

  async function verifyPin(pin, pad) {
    if (lockoutRemaining() > 0) { pad.fail(lockoutMessage(lockoutRemaining())); startLockoutTick(); return false; }
    let hash;
    try { hash = await hashPin(pin, auth.salt, auth.iterations); }
    catch (_) { pad.fail('Doğrulama yapılamadı. Tekrar dene.'); return false; }
    // Hash hesaplanırken süre dolmuş olabilir
    if (lockoutRemaining() > 0) { pad.fail(lockoutMessage(lockoutRemaining())); startLockoutTick(); return false; }
    if (hash === auth.hash) {
      if (auth.failCount || auth.lockedUntil) { auth.failCount = 0; auth.lockedUntil = 0; saveAuth(); }
      return true;
    }
    auth.failCount = (auth.failCount || 0) + 1;
    if (auth.failCount >= MAX_FAILS_BEFORE_LOCK && auth.failCount % MAX_FAILS_BEFORE_LOCK === 0) {
      const steps = [30000, 60000, 120000, 300000, 600000];
      const delay = steps[Math.min(Math.floor(auth.failCount / MAX_FAILS_BEFORE_LOCK) - 1, steps.length - 1)];
      auth.lockedUntil = Date.now() + delay;
      saveAuth();
      pad.fail(lockoutMessage(lockoutRemaining()));
      startLockoutTick();
      return false;
    }
    saveAuth();
    pad.fail('PIN hatalı. Tekrar dene.');
    return false;
  }

  async function tryFaceUnlock() {
    if (faceBusy || !auth) return;
    if (lockoutRemaining() > 0) { applyLockoutUI(lockoutRemaining()); return; }
    const btn = $('#faceBtn'), err = $('#faceErr');
    if (!btn) return;
    faceBusy = true;
    btn.classList.add('busy');
    if (err) err.textContent = '';
    try {
      await authenticateFaceId();
      faceBusy = false;
      unlockApp();
    } catch (ex) {
      faceBusy = false;
      btn.classList.remove('busy');
      if (lockoutRemaining() > 0) { startLockoutTick(); return; }
      if ($('#faceBtn') && $('#faceErr')) $('#faceErr').textContent = faceErrMessage(ex, false);
    }
  }

  async function onOfferEnable(btn) {
    if (btn.disabled) return;
    const errEl = $('#offerErr');
    const oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Etkinleştiriliyor…';
    if (errEl) errEl.hidden = true;
    faceBusy = true;
    try {
      await enableFaceId();
      faceBusy = false;
      showToast('Face ID etkinleştirildi');
      unlockApp();
    } catch (ex) {
      faceBusy = false;
      btn.disabled = false;
      btn.textContent = oldText;
      if (errEl && $('#offerEnable')) {
        errEl.textContent = faceErrMessage(ex, true);
        errEl.hidden = false;
      }
    }
  }

  function unlockApp() {
    stopLockoutTimer();
    state.unlocked = true;
    currentPad = null;
    pendingPin = null;
    const lock = $('#lockScreen'), app = $('#app');
    if (lock) lock.hidden = true;
    if (app) app.hidden = false;
    renderView({ scroll: 0 });
    window.scrollTo(0, 0);
  }

  function lockApp() {
    if (!auth) return;
    state.unlocked = false;
    faceBusy = false;
    faceToggleBusy = false;
    closeAllSheets();
    hideToast();
    const app = $('#app'), lock = $('#lockScreen');
    if (app) app.hidden = true;
    if (lock) { lock.hidden = false; lock.scrollTop = 0; }
    lockNotice = '';
    pendingPin = null;
    enterUnlock();
  }

  /* ------------------------------------------------------------
     Veri seçiciler
     ------------------------------------------------------------ */
  function monthTx(y, m) {
    const key = monthKey(y, m);
    return store.data.transactions.filter((t) => t.date.slice(0, 7) === key);
  }
  function sortTxDesc(list) {
    return list.slice().sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }
  function totalsOf(list) {
    let income = 0, expense = 0, inc = 0, exp = 0;
    for (const t of list) {
      if (t.type === 'income') { income += t.amount; inc++; }
      else { expense += t.amount; exp++; }
    }
    return { income, expense, balance: income - expense, inc, exp, count: list.length };
  }
  function catOf(type, id) {
    const list = store.data.categories[type] || [];
    return list.find((c) => c.id === id) || list[list.length - 1] || { id: 'x', name: 'Diğer', icon: '📌' };
  }

  /* ------------------------------------------------------------
     HTML parçaları
     ------------------------------------------------------------ */
  function monthNavHTML() {
    const { y, m } = state.month;
    return `<div class="month-nav">
      <button type="button" class="month-arrow" data-act="month-prev" aria-label="Önceki ay">${icon('chevL')}</button>
      <button type="button" class="month-label" data-act="month-open" aria-label="Ay seç">${MONTHS[m]} ${y}</button>
      <button type="button" class="month-arrow" data-act="month-next" aria-label="Sonraki ay">${icon('chevR')}</button>
    </div>`;
  }

  /** Hesap sayfasında bir kaydın ilgili hesap etiketi ("→ Selçuk", "↔ Ferit") */
  function relatedTag(t, pageLabel) {
    const rel = String(t.related || '').trim();
    if (!rel) return '';
    const own = String(t.note || '').trim();
    const page = String(pageLabel || '').trim();
    const relL = trLower(rel), ownL = trLower(own), pageL = trLower(page);
    if (pageL && relL === pageL && ownL !== pageL) return '↔ ' + own;   // bu sayfaya ilgili hesap üzerinden geldi
    if (!pageL || ownL === pageL) return (t.type === 'expense' ? '→ ' : '← ') + rel;
    return '↔ ' + rel;
  }

  function txRowHTML(t, showDate = false, opts = {}) {
    const c = catOf(t.type, t.category);
    const sign = t.type === 'income' ? '+' : '−';
    let title, sub;
    if (opts.accountPage) {
      // Hesap sayfası: başlık kategori, alt satır ilgili hesap etiketi + açıklama
      title = c.name;
      sub = [relatedTag(t, opts.pageLabel), t.desc].filter(Boolean).join(' · ');
    } else {
      title = c.name;
      sub = [showDate ? dateLabel(t.date) : '', t.note, t.desc].filter(Boolean).join(' · ');
    }
    const zero = !(t.amount > 0);
    const amt = zero
      ? `<span class="tx-amt zero">${fmtAmount(0)}</span>`
      : `<span class="tx-amt ${t.type}">${sign}${fmtAmount(t.amount)}</span>`;
    // Satır kaydırılabilir: sola kaydırınca "Sil" düğmesi çıkar
    return `<div class="swipe" data-id="${esc(t.id)}">
      <div class="swipe-act"><button type="button" class="swipe-del" data-act="tx-delete" data-id="${esc(t.id)}" aria-label="${esc(title)} kaydını sil">${icon('trash')}<span>Sil</span></button></div>
      <button type="button" class="tx" data-act="tx-edit" data-id="${esc(t.id)}">
        <span class="tx-ic ${t.type}" aria-hidden="true">${esc(c.icon)}</span>
        <span class="tx-main">
          <span class="tx-title">${esc(title)}</span>
          ${sub ? `<span class="tx-sub">${esc(sub)}</span>` : ''}
        </span>
        ${amt}
      </button>
    </div>`;
  }

  /* ------------------------------------------------------------
     Kategori tahmini (açıklamadan) ve sık kullanılanlar
     ------------------------------------------------------------ */
  const INCOME_HINTS = [
    ['maas', ['maas', 'ucret', 'salary', 'prim', 'mesai']],
    ['ekgelir', ['ek gelir', 'ekgelir', 'freelance', 'serbest', 'ikramiye', 'bonus', 'komisyon', 'faiz', 'temettu', 'kira']],
    ['hediye', ['hediye', 'harclik', 'bayram']],
  ];

  /** Açıklama/yazıdan gelir-gider türüne uygun kategori kimliği tahmin eder; bulamazsa null */
  function guessCategoryId(type, text) {
    const cats = store.data.categories[type] || [];
    if (!cats.length) return null;
    const raw = String(text || '').trim();
    if (!raw) return null;
    const hay = ` ${norm(raw)} `.replace(/\s+/g, ' ');
    if (!hay.trim()) return null;
    const has = (id) => cats.some((c) => c.id === id);
    // 1) Kullanıcının kendi kategori adı açıklamada geçiyorsa (en önce geçen ad kazanır;
    //    "market alışverişi" → Market, "alışverişte market" → Alışveriş)
    let best = null, bestPos = Infinity, bestLen = 0;
    for (const c of cats) {
      const n = norm(c.name).trim();
      if (n.length < 3 || n === 'diger') continue;
      const pos = hay.indexOf(n);
      if (pos < 0) continue;
      if (pos < bestPos || (pos === bestPos && n.length > bestLen)) { best = c.id; bestPos = pos; bestLen = n.length; }
    }
    if (best) return best;
    // 2) Yerleşik anahtar kelimeler
    const hints = type === 'income' ? INCOME_HINTS : RECEIPT_HINTS;
    let bestScore = 0;
    for (const [id, kws] of hints) {
      if (!has(id)) continue;
      let score = 0;
      for (const kw of kws) if (keywordHit(hay, kw)) score += Math.max(2, Math.min(6, kw.trim().length));
      if (score > bestScore) { bestScore = score; best = id; }
    }
    return best;
  }

  function fallbackCategoryId(type) {
    const cats = store.data.categories[type] || [];
    const c = cats.find((x) => x.id === 'diger' || x.id === 'diger-gelir') || cats[cats.length - 1];
    return c ? c.id : null;
  }

  /**
   * Hızlı ekleme önerileri.
   * Aynı tür + kategori + açıklama + tutardan 2+ kez varsa "sık kullanılan"; hiç yoksa en son kullanılanlar.
   * Dönüş: { mode: 'freq' | 'recent', items: [{ key, type, category, amount, note, count, label, icon, catName }] }
   */
  function buildQuickPicks(limit = 6) {
    const map = new Map();
    for (const t of store.data.transactions) {
      const note = String(t.note || '').trim().replace(/\s+/g, ' ');
      const key = `${t.type}|${t.category}|${t.amount}|${trLower(note)}`;
      let f = map.get(key);
      if (!f) {
        f = { key, type: t.type, category: t.category, amount: t.amount, note, count: 0, last: 0 };
        map.set(key, f);
      }
      f.count++;
      const day = Date.parse(t.date + 'T00:00:00') || 0;
      const ts = Math.max(day, Number(t.createdAt) || 0);
      if (ts > f.last) f.last = ts;
    }
    const all = Array.from(map.values()).filter((f) => !(f.amount === 0 && !f.note));
    // Sıralama: en sık kullanılan; eşitlikte toplam hacmi büyük olan; o da eşitse en yeni
    const frequent = all.filter((f) => f.count >= 2)
      .sort((a, b) => (b.count - a.count) || ((b.amount * b.count) - (a.amount * a.count)) || (b.last - a.last))
      .slice(0, limit);
    let mode = 'freq';
    let list = frequent;
    if (!list.length) {
      mode = 'recent';
      list = all.sort((a, b) => b.last - a.last).slice(0, Math.min(limit, 4));
    }
    const items = list.map((f) => {
      const c = catOf(f.type, f.category);
      return Object.assign({}, f, { icon: c.icon, label: f.note || c.name, catName: c.name });
    });
    return { mode, items };
  }

  function favChipHTML(f) {
    const amt = f.amount > 0 ? `<span class="fav-amt ${f.type}">${f.type === 'income' ? '+' : '−'}${fmtAmount(f.amount)}</span>` : '';
    const info = f.count > 1 ? `${f.count} kez` : (f.type === 'income' ? 'Gelir' : 'Gider');
    const meta = [amt, info].filter(Boolean).join(' · ');
    return `<button type="button" class="fav-chip" data-act="quick-add" data-key="${esc(f.key)}" aria-label="${esc(f.label)}${f.amount > 0 ? ', ' + fmtAmount(f.amount) : ''}, hemen ekle">
      <span class="fav-ic ${f.type}" aria-hidden="true">${esc(f.icon)}</span>
      <span class="fav-main">
        <span class="fav-name">${esc(f.label)}</span>
        <span class="fav-meta">${meta}</span>
      </span>
    </button>`;
  }

  function findQuickPick(key) {
    if (!key) return null;
    return buildQuickPicks(80).items.find((p) => p.key === key) || null;
  }

  /** Sık kullanılan bir kalemi tek dokunuşla bugünün tarihine ekler (Geri Al'lı) */
  function quickAddFromPick(pick) {
    if (!pick) return;
    if (store.data.transactions.length >= MAX_TXS) { showToast('Kayıt sınırına ulaşıldı.', null, true); return; }
    const cats = store.data.categories[pick.type] || [];
    if (!cats.length) { showToast('Kategori bulunamadı.', null, true); return; }
    const has = (id) => cats.some((c) => c.id === id);
    const category = has(pick.category) ? pick.category : (has(guessCategoryId(pick.type, pick.note)) ? guessCategoryId(pick.type, pick.note) : fallbackCategoryId(pick.type));
    if (!category) { showToast('Kategori bulunamadı.', null, true); return; }
    const t = { id: uid(), type: pick.type, amount: pick.amount, category, note: pick.note || '', desc: '', related: '', date: todayISO(), createdAt: Date.now() };
    store.data.transactions.push(t);
    if (!store.save()) { store.data.transactions.pop(); return; }
    // Eklenen kayıt görünsün diye bugünün ayına geç
    const d = new Date();
    state.month = { y: d.getFullYear(), m: d.getMonth() };
    renderView();
    const c = catOf(t.type, t.category);
    const label = pick.note || c.name;
    showToast(`${label} eklendi${t.amount > 0 ? ' · ' + fmtAmount(t.amount) : ''}`, {
      label: 'Geri Al',
      fn: () => {
        const i = store.data.transactions.findIndex((x) => x.id === t.id);
        if (i < 0) return;
        store.data.transactions.splice(i, 1);
        if (store.save()) { renderView(); showToast('Kayıt geri alındı'); }
      },
    });
  }

  /* ------------------------------------------------------------
     Özet sekmesi
     ------------------------------------------------------------ */
  function renderSummary() {
    const { y, m } = state.month;
    const list = monthTx(y, m);
    const t = totalsOf(list);
    const recent = sortTxDesc(list).slice(0, 3);
    const picks = buildQuickPicks(6);

    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    let tipDismissed = false;
    try { tipDismissed = localStorage.getItem(TIP_KEY) === '1'; } catch (_) { /* yoksay */ }
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
    const showTip = !standalone && !tipDismissed && isIOS;

    const favsTitle = picks.mode === 'freq' ? 'Sık kullanılanlar' : 'Son kullanılanlar';
    const favsHTML = picks.items.length ? `<section class="section favs-section" aria-label="${favsTitle}">
        <div class="section-head">
          <h2>${favsTitle}</h2>
          <span class="section-hint">Dokun, hemen ekle</span>
        </div>
        <div class="fav-list">${picks.items.map(favChipHTML).join('')}</div>
      </section>` : '';

    // Hesap defteri: kişi/hesap sayfaları (açıklaması yazılmış kayıtlardan)
    const accs = buildAccounts(5);
    const hasAnyTx = store.data.transactions.length > 0;

    // iCloud yedek hatırlatması: hiç yedek yoksa ya da son yedek 7 günden eskiyse
    const lastBackup = Number(store.data.lastBackupAt) || 0;
    let nudgeHidden = false;
    try {
      const n = Number(localStorage.getItem(NUDGE_KEY) || 0);
      nudgeHidden = !!n && (Date.now() - n < BACKUP_REMIND_MS);
    } catch (_) { /* yoksay */ }
    const needBackup = hasAnyTx && !nudgeHidden && (!lastBackup || Date.now() - lastBackup > BACKUP_REMIND_MS);
    let nudgeHTML = '';
    if (needBackup) {
      const days = lastBackup ? Math.max(1, Math.floor((Date.now() - lastBackup) / 86400000)) : 0;
      nudgeHTML = `<section class="backup-nudge" aria-label="iCloud yedek hatırlatması">
        <span class="backup-nudge-ic" aria-hidden="true">☁️</span>
        <span class="backup-nudge-main">
          <span class="backup-nudge-title">Yedeğini iCloud'a al</span>
          <span class="backup-nudge-sub">${lastBackup ? `Son yedek ${days} gün önce.` : 'Henüz yedek almadın.'} Telefon değişirse kayıtlar kaybolmasın.</span>
          <button type="button" class="btn primary backup-nudge-btn" data-act="backup-json">iCloud'a Yedekle</button>
        </span>
        <button type="button" class="icon-btn tip-x" data-act="backup-nudge-close" aria-label="Hatırlatmayı kapat">${icon('x')}</button>
      </section>`;
    }
    let accsHTML = '';
    if (accs.total) {
      accsHTML = `<section class="section accs-section" aria-label="Hesaplar">
        <div class="section-head">
          <h2>Hesaplar</h2>
          ${accs.total > accs.items.length
            ? `<button type="button" class="link" data-act="goto-accounts">Tümü (${accs.total})</button>`
            : `<span class="section-hint">Tüm zamanlar · ${accs.total} hesap</span>`}
        </div>
        <div class="list-card acc-list">${accs.items.map(accRowHTML).join('')}</div>
      </section>`;
    } else if (hasAnyTx) {
      accsHTML = `<section class="section accs-section" aria-label="Hesaplar">
        <div class="section-head"><h2>Hesaplar</h2></div>
        <div class="acc-hint">${icon('info')}<span>Kişi sayfası nasıl oluşur? Bir kaydın <strong>Kişi / Hesap</strong> alanına ad yaz (ör. <strong>Selçuk</strong>). O ad için <strong>alınan (gelen) / verilen (giden)</strong> sayfası burada açılır.</span></div>
      </section>`;
    }

    return `<header class="top"><h1>Özet</h1></header>
      ${showTip ? `<div class="tip" id="installTip">
        <div class="tip-text"><strong>Ana ekrana ekle:</strong> Tarayıcının <em>Paylaş</em> düğmesine dokun, <em>Ana Ekrana Ekle</em>\'yi seç. Uygulama gibi tam ekran açılır.</div>
        <button type="button" class="icon-btn tip-x" data-act="tip-close" aria-label="İpucunu kapat">${icon('x')}</button>
      </div>` : ''}
      ${monthNavHTML()}
      <section class="balance-card" aria-label="Kalan bakiye">
        <div class="balance-label">Kalan bakiye</div>
        <div class="balance-amount">${fmtSigned(t.balance)}</div>
        <div class="balance-foot">${MONTHS[m]} ${y} · ${t.count} kayıt</div>
      </section>
      <div class="stat-grid">
        <button type="button" class="stat stat-btn" data-act="quick-add-type" data-type="income" aria-label="Gelir ekle">
          <span class="stat-top"><span class="stat-ic income">${icon('up')}</span><span class="stat-label">Gelir</span><span class="stat-plus" aria-hidden="true">${icon('plus')}</span></span>
          <span class="stat-amount income">${fmtAmount(t.income)}</span>
          <span class="stat-sub">${t.inc} kayıt · ekle</span>
        </button>
        <button type="button" class="stat stat-btn" data-act="quick-add-type" data-type="expense" aria-label="Gider ekle">
          <span class="stat-top"><span class="stat-ic expense">${icon('down')}</span><span class="stat-label">Gider</span><span class="stat-plus" aria-hidden="true">${icon('plus')}</span></span>
          <span class="stat-amount expense">${fmtAmount(t.expense)}</span>
          <span class="stat-sub">${t.exp} kayıt · ekle</span>
        </button>
      </div>
      <button type="button" class="btn primary block btn-add" data-act="open-add">${icon('plus')}<span>Yeni Kayıt Ekle</span></button>
      <button type="button" class="btn secondary block btn-receipt" data-act="receipt-open">${icon('camera')}<span>Fişten Ekle</span></button>
      ${nudgeHTML}
      ${accsHTML}
      ${favsHTML}
      <section class="section">
        <div class="section-head">
          <h2>Son hareketler</h2>
          ${recent.length ? '<button type="button" class="link" data-act="goto-tx">Tümünü gör</button>' : ''}
        </div>
        ${recent.length
          ? `<div class="list-card">${recent.map((x) => txRowHTML(x, true)).join('')}</div>`
          : `<div class="list-card"><div class="empty">
              <div class="empty-ic" aria-hidden="true">🧾</div>
              <div class="empty-title">Bu ay henüz kayıt yok</div>
              <div class="empty-sub">İlk gelir veya giderini eklemek için yukarıdaki <strong>Yeni Kayıt Ekle</strong> düğmesine, elinde fiş varsa <strong>Fişten Ekle</strong>\'ye dokun.</div>
            </div></div>`}
      </section>`;
  }

  /* ------------------------------------------------------------
     Hareketler sekmesi
     ------------------------------------------------------------ */
  function isGroupedView() { return state.movMode === 'desc' || state.movMode === 'cat'; }
  function isAllTimeScope() { return isGroupedView() && state.movScope === 'all'; }

  function renderMovements() {
    const grouped = isGroupedView();
    const showMonthNav = !grouped || state.movScope === 'month';
    const segBtn = (mode, label) => `<button type="button" class="mov-seg-btn ${state.movMode === mode ? 'on' : ''}" data-act="mov-mode" data-mode="${mode}" aria-pressed="${state.movMode === mode}">${label}</button>`;
    const scopeBtn = (scope, label) => `<button type="button" class="scope-chip ${state.movScope === scope ? 'on' : ''}" data-act="mov-scope" data-scope="${scope}" aria-pressed="${state.movScope === scope}">${label}</button>`;
    return `<header class="top"><h1>Hareketler</h1></header>
      <div class="mov-seg" role="group" aria-label="Görünüm">
        ${segBtn('list', 'Liste')}${segBtn('desc', 'Hesap')}${segBtn('cat', 'Kategori')}
      </div>
      ${grouped ? `<div class="scope-row" role="group" aria-label="Gruplama kapsamı">
        ${scopeBtn('all', 'Tüm zamanlar')}${scopeBtn('month', 'Bu ay')}
        <span class="scope-note">${state.movScope === 'all' ? 'Tüm aylar birlikte' : 'Seçili ay'}</span>
      </div>` : ''}
      ${showMonthNav ? monthNavHTML() : ''}
      <div class="search">
        ${icon('search')}
        <input id="searchInput" class="search-input" type="search" placeholder="Açıklama veya kategori ara" value="${esc(state.search)}" autocomplete="off" autocorrect="off" enterkeyhint="search" aria-label="Ara">
        <button type="button" class="icon-btn search-clear" id="searchClear" data-act="search-clear" aria-label="Aramayı temizle" ${state.search ? '' : 'hidden'}>${icon('x')}</button>
      </div>
      <div id="movementsList" class="movements-list ${grouped ? 'grouped' : ''}">${movementsListHTML()}</div>`;
  }

  /** Seçili görünüm/kapsam + arama metnine göre süzülmüş kayıtlar (en yeni önce) */
  function filteredListTx() {
    let base;
    if (isAllTimeScope()) base = store.data.transactions.slice();
    else { const { y, m } = state.month; base = monthTx(y, m); }
    let list = sortTxDesc(base);
    const q = norm(state.search.trim());
    if (q) {
      list = list.filter((t) => {
        const c = catOf(t.type, t.category);
        return norm(c.name).includes(q)
          || norm(t.note).includes(q)
          || norm(t.desc).includes(q)
          || norm(t.related).includes(q)
          || norm(t.type === 'income' ? 'gelir' : 'gider').includes(q);
      });
    }
    return list;
  }

  /** Açıklaması boş kayıtlarda grup adı kategori adı olur ("yemek" → Yemek kategorisiyle aynı grupta) */
  function descLabelOf(t) {
    const n = String(t.note || '').trim().replace(/\s+/g, ' ');
    return n || catOf(t.type, t.category).name;
  }

  /**
   * Kayıtları gruplar.
   *  - 'desc': aynı açıklama metni (büyük/küçük harf ve boşluk farkı gözetmeden) tek grupta
   *  - 'cat' : aynı kategori (gelir/gider ayrı) tek grupta
   * Dönüş: [{ key, label, icon, items, count, inc, exp, income, expense, net, volume, latest }]
   */
  function buildGroups(list, mode) {
    const map = new Map();
    const addTo = (key, label, t, kind) => {
      let g = map.get(key);
      if (!g) {
        g = { key, label, items: [], seen: new Set(), count: 0, inc: 0, exp: 0, income: 0, expense: 0, net: 0, volume: 0, latest: t.date, icons: new Map(), labels: new Map(), noteCount: 0 };
        map.set(key, g);
      }
      if (g.seen.has(t.id)) return;
      g.seen.add(t.id);
      const c = catOf(t.type, t.category);
      g.items.push(t);
      g.labels.set(label, (g.labels.get(label) || 0) + 1);
      g.count++;
      // Kişi/hesap adı yazılmış (ya da ilgili hesap olarak bağlanmış) kayıt: grup sayfası açar
      if (kind !== 'plain') g.noteCount++;
      if (t.type === 'income') { g.income += t.amount; g.inc++; } else { g.expense += t.amount; g.exp++; }
      g.volume += t.amount;
      g.icons.set(c.icon, (g.icons.get(c.icon) || 0) + 1);
      if (t.date > g.latest) g.latest = t.date;
    };
    for (const t of list) {
      if (mode === 'cat') {
        addTo(`c:${t.type}:${t.category}`, catOf(t.type, t.category).name, t, 'plain');
        continue;
      }
      // 'desc' (hesap) görünümü: kayıt kendi hesabında (note) ve varsa ilgili hesapta (related) görünür
      const note = String(t.note || '').trim().replace(/\s+/g, ' ');
      const rel = String(t.related || '').trim().replace(/\s+/g, ' ');
      if (note) addTo(accKeyOf(note), note, t, 'own');
      else addTo(accKeyOf(descLabelOf(t)), descLabelOf(t), t, 'plain');   // açıklamasız → kategori adıyla
      if (rel && trLower(rel) !== trLower(note)) addTo(accKeyOf(rel), rel, t, 'rel');
    }
    const groups = Array.from(map.values());
    for (const g of groups) {
      g.net = g.income - g.expense;
      // Gruptaki en sık kullanılan kategori simgesi
      let bestIcon = '📌', bestCount = -1;
      for (const [ic, n] of g.icons) { if (n > bestCount) { bestCount = n; bestIcon = ic; } }
      g.icon = bestIcon;
      // Görünen ad: en sık kullanılan yazım; eşitlikte "Selçuk" gibi karışık/doğal yazım, en sonda BÜYÜK HARF
      let bestLabel = g.label, bestScore = -1;
      for (const [lab, n] of g.labels) {
        const letters = lab.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, '');
        const hasUpper = /[A-ZÇĞİÖŞÜ]/.test(letters);
        const hasLower = /[a-zçğıöşü]/.test(letters);
        const styleScore = (hasUpper && hasLower) ? 2 : (hasLower ? 1 : 0);
        const score = n * 10 + styleScore;
        if (score > bestScore) { bestScore = score; bestLabel = lab; }
      }
      g.label = bestLabel;
    }
    // En çok hareketin (toplam tutarın) olduğu grup üstte; eşitlikte en yeni tarih, sonra ad
    groups.sort((a, b) => (b.volume - a.volume) || (a.latest < b.latest ? 1 : a.latest > b.latest ? -1 : 0) || a.label.localeCompare(b.label, 'tr'));
    return groups;
  }

  function groupSubText(g) {
    if (g.inc > 0 && g.exp > 0) return `${g.count} kayıt · ${g.exp} gider, ${g.inc} gelir`;
    return `${g.count} kayıt`;
  }

  /* ------------------------------------------------------------
     Hesap defteri: kişi/hesap sayfaları (açıklama = hesap adı)
     Bir kişinin sayfası: o açıklamayla girilen "alınan" (gelir) ve
     "verilen" (gider) kayıtları + toplamları. Ana ekrandaki gelir/gider
     hesapları değişmez; sayfalar aynı kayıtların kişi bazlı görünümüdür.
     ------------------------------------------------------------ */

  function accKeyOf(label) { return 'd:' + trLower(String(label || '').trim()); }

  /**
   * Kişi/hesap sayfaları için gruplar: 'Hesap' görünümünün tüm zamanlar gruplarından,
   * en az bir kişi/hesap adı (note) ya da ilgili hesap (related) bağlantısı olanlar.
   * Bir kayıt kendi hesabında (note) ve varsa ilgili hesapta (related) görünür.
   */
  function accountGroups() {
    return buildGroups(sortTxDesc(store.data.transactions), 'desc').filter((g) => g.noteCount > 0);
  }
  function buildAccounts(limit = 5) {
    const all = accountGroups();
    return { total: all.length, items: limit ? all.slice(0, limit) : all };
  }
  function findAccountGroup(key) {
    if (!key) return null;
    return accountGroups().find((g) => g.key === key) || null;
  }

  /** Formdaki "İlgili hesap" önerileri: var olan hesap adları (kendi adı hariç) */
  function accountLabelSuggestions(excludeLabel) {
    const ex = trLower(String(excludeLabel || '').trim());
    const out = [];
    for (const g of accountGroups()) {
      if (trLower(g.label) === ex) continue;
      out.push(g.label);
      if (out.length >= 8) break;
    }
    return out;
  }

  /** Bir hesapta o türde (gelir/gider) en çok kullanılan kategori: hızlı eklemede ön seçim */
  function suggestedAccountCategory(group, type) {
    if (!group) return null;
    const counts = new Map();
    for (const t of group.items) {
      if (t.type !== type) continue;
      counts.set(t.category, (counts.get(t.category) || 0) + 1);
    }
    let best = null, n = 0;
    for (const [id, c] of counts) { if (c > n) { n = c; best = id; } }
    return best;
  }

  function openAccount(key, label) {
    if (!key) return;
    state.pageBack = { tab: state.tab, scroll: window.scrollY };
    state.page = { key, label: label || key };
    renderView({ scroll: 0 });
  }
  function closeAccountPage() {
    const back = state.pageBack;
    state.page = null;
    state.pageBack = null;
    renderView({ scroll: back && back.tab === state.tab ? back.scroll : 0 });
  }

  function accRowHTML(g) {
    const netCls = g.net > 0 ? 'pos' : g.net < 0 ? 'neg' : 'zero';
    return `<button type="button" class="acc-row" data-act="account-open" data-key="${esc(g.key)}" data-label="${esc(g.label)}" aria-label="${esc(g.label)} hesap sayfasını aç">
      <span class="acc-ic" aria-hidden="true">${esc(g.icon)}</span>
      <span class="acc-main">
        <span class="acc-name">${esc(g.label)}</span>
        <span class="acc-sub">Alınan ${fmtAmount(g.income).replace(' ', '\u00a0')} · Verilen ${fmtAmount(g.expense).replace(' ', '\u00a0')}</span>
      </span>
      <span class="acc-right">
        <span class="acc-net ${netCls}">${fmtSigned(g.net)}</span>
        <span class="chev">${icon('chevR')}</span>
      </span>
    </button>`;
  }

  /** Kayıtları güne göre kartlara böler (hesap sayfası için) */
  function dayGroupsHTML(items, pageLabel) {
    const groups = new Map();
    for (const t of items) {
      if (!groups.has(t.date)) groups.set(t.date, []);
      groups.get(t.date).push(t);
    }
    let html = '';
    for (const [date, arr] of groups) {
      const sum = arr.reduce((a, t) => a + (t.type === 'income' ? t.amount : -t.amount), 0);
      const sumText = `${sum > 0 ? '+' : sum < 0 ? '−' : ''}${fmtAmount(Math.abs(sum))}`;
      html += `<div class="day-card">
        <div class="day-head"><span>${esc(dateLabel(date))}</span><span class="day-sum ${sum > 0 ? 'pos' : ''}">${sumText}</span></div>
        <div class="day-rows">${arr.map((t) => txRowHTML(t, false, { accountPage: true, pageLabel })).join('')}</div>
      </div>`;
    }
    return html;
  }

  function renderAccountPage() {
    const page = state.page;
    const g = findAccountGroup(page.key);
    const label = g ? g.label : (page.label || '');
    const income = g ? g.income : 0;
    const expense = g ? g.expense : 0;
    const net = income - expense;
    const count = g ? g.count : 0;
    const inc = g ? g.inc : 0;
    const exp = g ? g.exp : 0;
    const items = g ? g.items : [];
    const netWord = !count ? 'Kayıt yok' : net > 0 ? 'Alınan fazla' : net < 0 ? 'Verilen fazla' : 'Eşit';
    const listHTML = items.length
      ? dayGroupsHTML(items, label)
      : `<div class="list-card"><div class="empty">
          <div class="empty-ic" aria-hidden="true">📒</div>
          <div class="empty-title">Bu hesapta henüz kayıt yok</div>
          <div class="empty-sub">Aşağıdaki düğmelerle <strong>${esc(label)}</strong> için alınan (gelen) veya verilen (giden) ekleyebilirsin. İstersen açıklama yazabilir, "İlgili hesap" ile başka bir sayfada da gösterebilirsin.</div>
        </div></div>`;

    return `<header class="top page-top">
        <button type="button" class="icon-btn page-back" data-act="page-back" aria-label="Geri dön">${icon('chevL')}</button>
        <h1 class="page-title">${esc(label)}</h1>
        <span class="head-spacer" aria-hidden="true"></span>
      </header>
      <section class="balance-card acc-card" aria-label="Hesap bakiyesi">
        <div class="balance-label">Hesap bakiyesi · Alınan − Verilen</div>
        <div class="balance-amount">${fmtSigned(net)}</div>
        <div class="balance-foot">${netWord}${count ? ` · ${count} kayıt` : ''}</div>
      </section>
      <div class="stat-grid">
        <div class="stat">
          <div class="stat-top"><span class="stat-ic income">${icon('up')}</span><span class="stat-label">Alınan</span></div>
          <div class="stat-amount income">${fmtAmount(income)}</div>
          <div class="stat-sub">${inc} kayıt (gelir)</div>
        </div>
        <div class="stat">
          <div class="stat-top"><span class="stat-ic expense">${icon('down')}</span><span class="stat-label">Verilen</span></div>
          <div class="stat-amount expense">${fmtAmount(expense)}</div>
          <div class="stat-sub">${exp} kayıt (gider)</div>
        </div>
      </div>
      <div class="acc-add-row">
        <button type="button" class="btn acc-add income" data-act="acc-add" data-type="income">${icon('plus')}<span>Alınan Ekle</span></button>
        <button type="button" class="btn acc-add expense" data-act="acc-add" data-type="expense">${icon('plus')}<span>Verilen Ekle</span></button>
      </div>
      <p class="acc-legend">${icon('info')}<span><strong>Alınan</strong> (gelen) bu hesaba yazılan gelirlerdir, <strong>Verilen</strong> (giden) bu hesaba yazılan giderlerdir. Bir kaydı <strong>İlgili hesap</strong> seçerek başka bir sayfada da gösterebilirsin. Satırı sola kaydırarak silebilirsin. Aynı kayıtlar ana ekrandaki gelir/gider toplamına da dahildir.</span></p>
      <section class="section">
        <div class="section-head">
          <h2>Kayıtlar</h2>
          ${count ? `<span class="section-hint">${count} kayıt</span>` : ''}
        </div>
        ${listHTML}
      </section>`;
  }

  function groupsListHTML(list, mode) {
    const groups = buildGroups(list, mode);
    const byDesc = mode === 'desc';
    return groups.map((g) => {
      // Açıklama görünümünde en az bir açıklamalı kaydı olan grup = kişi/hesap sayfası vardır
      const canPage = byDesc && g.noteCount > 0;
      const open = canPage ? false : state.expandedGroups.has(g.key);
      const netText = `${g.net > 0 ? '+' : g.net < 0 ? '−' : ''}${fmtAmount(Math.abs(g.net))}`;
      const netCls = g.net > 0 ? 'pos' : g.net < 0 ? 'neg' : '';
      const rows = open
        ? `<div class="grp-rows">${g.items.map((t) => txRowHTML(t, true)).join('')}</div>`
        : '';
      const headAttrs = canPage
        ? `data-act="account-open" data-key="${esc(g.key)}" data-label="${esc(g.label)}" aria-label="${esc(g.label)} hesap sayfasını aç"`
        : `data-act="group-toggle" data-key="${esc(g.key)}" aria-expanded="${open}"`;
      const chevCls = canPage ? 'grp-chev go' : 'grp-chev';
      return `<div class="grp-card ${open ? 'open' : ''}">
        <button type="button" class="grp-head" ${headAttrs}>
          <span class="grp-ic ${byDesc ? '' : g.items[0].type}" aria-hidden="true">${esc(g.icon)}</span>
          <span class="grp-main">
            <span class="grp-title">${esc(g.label)}</span>
            <span class="grp-sub">${groupSubText(g)}</span>
          </span>
          <span class="grp-right">
            <span class="grp-amt ${netCls}">${netText}</span>
            <span class="${chevCls}">${icon('chevR')}</span>
          </span>
        </button>
        ${rows}
      </div>`;
    }).join('');
  }

  function movementsListHTML() {
    const list = filteredListTx();
    const { y, m } = state.month;
    const grouped = isGroupedView();
    if (!list.length) {
      if (state.search.trim()) {
        return `<div class="list-card"><div class="empty">
          <div class="empty-ic" aria-hidden="true">🔍</div>
          <div class="empty-title">Sonuç bulunamadı</div>
          <div class="empty-sub">“${esc(state.search.trim())}” ile eşleşen bir kayıt yok. Farklı bir kelime dene.</div>
        </div></div>`;
      }
      const title = isAllTimeScope() ? 'Henüz hiç kayıt yok' : `${MONTHS[m]} ${y} için kayıt yok`;
      return `<div class="list-card"><div class="empty">
        <div class="empty-ic" aria-hidden="true">🧾</div>
        <div class="empty-title">${title}</div>
        <div class="empty-sub">Yeni bir gelir veya gider eklemek için + düğmesine dokun; fişten otomatik okumak istersen aşağıdaki bağlantıyı kullan.</div>
        <button type="button" class="btn primary" data-act="open-add">${icon('plus')}<span>Kayıt Ekle</span></button>
        <div class="link-inline"><button type="button" class="link" data-act="receipt-open">veya fişten ekle</button></div>
      </div></div>`;
    }
    if (grouped) return groupsListHTML(list, state.movMode);

    const groups = new Map();
    for (const t of list) {
      if (!groups.has(t.date)) groups.set(t.date, []);
      groups.get(t.date).push(t);
    }
    let html = '';
    for (const [date, items] of groups) {
      const sum = items.reduce((a, t) => a + (t.type === 'income' ? t.amount : -t.amount), 0);
      const sumText = `${sum > 0 ? '+' : sum < 0 ? '−' : ''}${fmtAmount(Math.abs(sum))}`;
      html += `<div class="day-card">
        <div class="day-head"><span>${esc(dateLabel(date))}</span><span class="day-sum ${sum > 0 ? 'pos' : ''}">${sumText}</span></div>
        <div class="day-rows">${items.map((t) => txRowHTML(t)).join('')}</div>
      </div>`;
    }
    return html;
  }

  /* ------------------------------------------------------------
     Ayarlar sekmesi
     ------------------------------------------------------------ */
  function renderSettings() {
    const faceOn = !!(auth && auth.faceId && auth.faceId.enabled);
    const theme = (store.data.settings && store.data.settings.theme) || 'system';
    const backupText = store.data.lastBackupAt
      ? `Son yedek: ${dateTimeLabel(store.data.lastBackupAt)}`
      : 'Henüz yedek almadın. Düzenli yedek almak iyi bir fikirdir.';

    const catGroup = (type, title) => {
      const cats = store.data.categories[type] || [];
      return `<div class="cat-group">
        <div class="cat-head"><span>${title}</span><button type="button" class="mini-btn" data-act="cat-add" data-type="${type}">+ Yeni</button></div>
        ${cats.map((c) => `<div class="cat-row">
          <span class="cat-emoji" aria-hidden="true">${esc(c.icon)}</span>
          <span class="cat-name">${esc(c.name)}</span>
          <button type="button" class="icon-btn" data-act="cat-del" data-type="${type}" data-id="${esc(c.id)}" aria-label="${esc(c.name)} kategorisini sil">${icon('trash')}</button>
        </div>`).join('')}
      </div>`;
    };

    return `<header class="top"><h1>Ayarlar</h1></header>

      <section class="card">
        <div class="card-title">Güvenlik</div>
        <div class="row">
          <div class="row-main"><div class="row-label">Face ID ile aç</div><div class="row-sub">Uygulamayı yüzüne bakarak hızlıca aç</div></div>
          <button type="button" class="switch" role="switch" aria-checked="${faceOn}" aria-label="Face ID ile aç" data-act="faceid-toggle"><span class="knob"></span></button>
        </div>
        <button type="button" class="row row-btn" data-act="pin-change">
          <div class="row-main"><div class="row-label">PIN\'i değiştir</div><div class="row-sub">4–6 haneli yeni bir PIN belirle</div></div>
          <span class="chev">${icon('chevR')}</span>
        </button>
        <button type="button" class="row row-btn" data-act="lock-now">
          <div class="row-main"><div class="row-label">Şimdi kilitle</div><div class="row-sub">Uygulamayı hemen kilitle</div></div>
          <span class="chev">${icon('chevR')}</span>
        </button>
      </section>

      <section class="card">
        <div class="card-title">Kategoriler</div>
        ${catGroup('expense', 'Gider kategorileri')}
        ${catGroup('income', 'Gelir kategorileri')}
      </section>

      <section class="card">
        <div class="card-title">Yedekleme · iCloud</div>
        <button type="button" class="row row-btn" data-act="backup-json">
          <div class="row-main"><div class="row-label">iCloud'a Yedekle</div><div class="row-sub">Paylaş → "Dosyalar'a Kaydet" → iCloud Drive</div></div>
          <span class="chev">${icon('chevR')}</span>
        </button>
        <button type="button" class="row row-btn" data-act="restore-open">
          <div class="row-main"><div class="row-label">iCloud'dan Geri Yükle</div><div class="row-sub">Dosyalar → iCloud Drive'daki JSON yedeğini seç</div></div>
          <span class="chev">${icon('chevR')}</span>
        </button>
        <button type="button" class="row row-btn" data-act="backup-csv">
          <div class="row-main"><div class="row-label">CSV olarak dışa aktar</div><div class="row-sub">Excel veya Google E-Tablolar için</div></div>
          <span class="chev">${icon('chevR')}</span>
        </button>
        <div class="card-note" id="backupNote">${esc(backupText)}</div>
      </section>

      <section class="card">
        <div class="card-title">Görünüm</div>
        <div class="seg3" role="radiogroup" aria-label="Tema">
          ${[['system', 'Sistem'], ['light', 'Açık'], ['dark', 'Koyu']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${theme === v}" class="${theme === v ? 'on' : ''}" data-act="theme-set" data-theme="${v}">${l}</button>`).join('')}
        </div>
      </section>

      <section class="card">
        <div class="card-title">Veri</div>
        <button type="button" class="row row-btn" data-act="wipe-open">
          <div class="row-main"><div class="row-label danger">Tüm verileri sil</div><div class="row-sub">Kayıtlar, kategoriler, PIN ve Face ID kaydı silinir</div></div>
          <span class="chev">${icon('trash')}</span>
        </button>
      </section>

      <p class="foot-note">Bütçe ${APP_VERSION} · Verilerin yalnızca bu cihazda saklanır, hiçbir sunucuya gönderilmez.<br>Telefon değiştirmeden önce yedek almayı unutma.</p>`;
  }

  /* ------------------------------------------------------------
     Görünümü çiz
     ------------------------------------------------------------ */
  function renderView({ scroll = null } = {}) {
    if (!state.unlocked) return;
    const view = $('#view');
    if (!view) return;
    closeOpenSwipe();
    const prevY = window.scrollY;
    if (state.page) view.innerHTML = renderAccountPage();
    else if (state.tab === 'ozet') view.innerHTML = renderSummary();
    else if (state.tab === 'hareketler') view.innerHTML = renderMovements();
    else view.innerHTML = renderSettings();
    const fab = $('#fab');
    if (fab) fab.hidden = state.tab === 'ayarlar' || !!state.page;
    $$('.tab').forEach((b) => {
      const on = b.dataset.tab === state.tab;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    const targetY = scroll == null ? prevY : scroll;
    window.scrollTo(0, targetY);
  }

  function switchTab(tab) {
    if (!['ozet', 'hareketler', 'ayarlar'].includes(tab)) return;
    const wasPage = !!state.page;
    if (wasPage) { state.page = null; state.pageBack = null; }   // açık hesap sayfasını kapat
    if (tab === state.tab) {
      if (wasPage) { renderView({ scroll: 0 }); return; }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!wasPage) state.scroll[state.tab] = window.scrollY;
    state.tab = tab;
    renderView({ scroll: state.scroll[tab] || 0 });
  }

  function setMonth(y, m) {
    if (y < 2000) { y = 2000; m = 0; }
    if (y > 2100) { y = 2100; m = 11; }
    state.month = { y, m };
    renderView();
  }

  /* ------------------------------------------------------------
     Kayıt ekle / düzenle sayfası
     ------------------------------------------------------------ */
  let draft = { id: null, type: 'expense', category: null, date: '', note: '', desc: '', related: '' };
  let draftOcr = null;   // fişten okuma bilgisi (yalnızca yeni kayıtta gösterilir)

  /** Formdaki "İlgili hesap" alanı: öneri çipleri + datalist (kendi hesabı hariç) */
  function renderRelatedSuggestions() {
    const chips = $('#txRelatedChips');
    const list = $('#txRelatedList');
    if (!chips && !list) return;
    const noteVal = ($('#txNote') && $('#txNote').value || '').trim();
    const relatedVal = ($('#txRelated') && $('#txRelated').value || '').trim();
    const labels = accountLabelSuggestions(noteVal).filter((l) => trLower(l) !== trLower(relatedVal));
    if (list) list.innerHTML = labels.map((l) => `<option value="${esc(l)}"></option>`).join('');
    if (chips) {
      chips.innerHTML = labels.slice(0, 6).map((l) => `<button type="button" class="rel-chip" data-rel="${esc(l)}">${esc(l)}</button>`).join('');
      chips.hidden = labels.length === 0;
    }
  }
  function wireRelatedSuggestions() {
    const chips = $('#txRelatedChips');
    if (!chips) return;
    chips.addEventListener('click', (e) => {
      const b = e.target.closest('.rel-chip');
      if (!b) return;
      const inp = $('#txRelated');
      if (!inp) return;
      // Aynı öneriye tekrar dokununca temizle
      inp.value = trLower(inp.value.trim()) === trLower(b.dataset.rel) ? '' : b.dataset.rel;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  function showTxError(msg) {
    const el = $('#txErr');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
  }
  function hideTxError() {
    const el = $('#txErr');
    if (el) el.hidden = true;
  }

  function updateNewTxTitle() {
    if (draft.id || draftOcr) return;
    const el = $('#txTitle');
    if (!el) return;
    el.textContent = draft.type === 'income' ? 'Yeni Gelir' : 'Yeni Gider';
  }

  function renderTypeSeg() {
    $$('#txTypeSeg .seg-btn').forEach((b) => {
      const on = b.dataset.type === draft.type;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const box = $('.amount-box');
    if (box) box.dataset.type = draft.type;
    updateNewTxTitle();
  }

  function renderCatChips() {
    const wrap = $('#txCats');
    if (!wrap) return;
    const cats = store.data.categories[draft.type] || [];
    wrap.innerHTML = cats.map((c) => `<button type="button" class="chip ${draft.category === c.id ? 'on' : ''}" data-cat="${esc(c.id)}" aria-pressed="${draft.category === c.id}"><span class="chip-emoji" aria-hidden="true">${esc(c.icon)}</span><span class="chip-name">${esc(c.name)}</span></button>`).join('');
    renderAutoCatHint();
  }

  /** Kategori seçilmediyse hangi kategorinin otomatik seçileceğini canlı gösterir */
  function renderAutoCatHint() {
    const el = $('#txAutoCat');
    if (!el) return;
    const cats = store.data.categories[draft.type] || [];
    const explicit = !!(draft.category && cats.some((c) => c.id === draft.category));
    if (explicit) { el.hidden = true; el.innerHTML = ''; return; }
    const note = (($('#txNote') && $('#txNote').value || '') + ' ' + ($('#txDesc') && $('#txDesc').value || '')).trim();
    const guessId = guessCategoryId(draft.type, note);
    const guess = guessId ? cats.find((c) => c.id === guessId) : null;
    const fb = cats.find((c) => c.id === fallbackCategoryId(draft.type));
    const target = guess || fb;
    if (!target) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    const how = guess ? 'açıklamadan ' : '';
    el.innerHTML = `${icon('info')}<span>Kategori seçmedin; ${how}<strong>${esc(target.icon)} ${esc(target.name)}</strong> seçilecek.</span>`;
  }

  function renderOcrNote() {
    const el = $('#txOcrNote');
    if (!el) return;
    if (!draftOcr) { el.hidden = true; el.innerHTML = ''; el.classList.remove('warn'); return; }
    const o = draftOcr;
    let text;
    if (o.amount != null) {
      const bits = [`<strong>Toplam: ${fmtAmount(o.amount)}</strong>`];
      if (o.date) { const d = parseISO(o.date); if (d) bits.push(`Tarih: ${d.getDate()}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`); }
      if (o.merchant) bits.push(`Yer: ${esc(o.merchant)}`);
      text = `Fişten okundu. ${bits.join(' · ')}. Bilgileri kontrol edip <strong>Kaydet</strong>\'e dokun.`;
      if (o.categoryAuto) text += ' Kategori otomatik seçildi.';
    } else {
      text = o.merchant
        ? `Fişten toplam tutarı okuyamadım. Yer <strong>${esc(o.merchant)}</strong> olarak algılandı; tutarı ve kategoriyi elle tamamlayıp kaydet.`
        : 'Fişten toplam tutarı okuyamadım. Tutarı ve kategoriyi elle girip kaydet.';
    }
    el.classList.toggle('warn', o.amount == null);
    el.innerHTML = `${icon(o.amount != null ? 'check' : 'info')}<span>${text}</span>`;
    el.hidden = false;
  }

  function openTxSheet(tx, prefill = null) {
    const dlg = $('#txDialog');
    if (!dlg) return;
    draftOcr = null;
    let focusAmount = false;
    if (tx) {
      draft = { id: tx.id, type: tx.type, category: tx.category, date: parseISO(tx.date) ? tx.date : todayISO(), note: tx.note || '', desc: tx.desc || '', related: tx.related || '' };
      $('#txTitle').textContent = 'Kaydı Düzenle';
      $('#txSave').textContent = 'Değişiklikleri Kaydet';
      $('#txDelete').hidden = false;
      $('#txAmount').value = fmtInput(tx.amount);
    } else if (prefill && prefill.ocr) {
      // Fişten okunan bilgilerle yeni kayıt
      draft = {
        id: null,
        type: 'expense',
        category: prefill.category || null,
        date: prefill.date && parseISO(prefill.date) ? prefill.date : todayISO(),
        note: prefill.note || '',
        desc: '', related: '',
      };
      draftOcr = prefill.ocr;
      $('#txTitle').textContent = 'Fişten Yeni Kayıt';
      $('#txSave').textContent = 'Kaydet';
      $('#txDelete').hidden = true;
      $('#txAmount').value = prefill.amount != null ? fmtInput(prefill.amount) : '';
    } else {
      // Boş yeni kayıt; tür, kişi/hesap ve kategori önceden doldurulabilir
      // (Gelir/Gider kartları; hesap sayfasındaki "Alınan Ekle" / "Verilen Ekle")
      const type = prefill && prefill.type === 'income' ? 'income' : 'expense';
      const cats = store.data.categories[type] || [];
      const preCat = prefill && prefill.category && cats.some((c) => c.id === prefill.category) ? prefill.category : null;
      const preNote = prefill && prefill.note ? String(prefill.note).trim().replace(/\s+/g, ' ').slice(0, MAX_NOTE) : '';
      const preRelated = prefill && prefill.related ? String(prefill.related).trim().replace(/\s+/g, ' ').slice(0, MAX_RELATED) : '';
      draft = { id: null, type, category: preCat, date: todayISO(), note: preNote, desc: '', related: preRelated };
      $('#txTitle').textContent = type === 'income' ? 'Yeni Gelir' : 'Yeni Gider';
      $('#txSave').textContent = 'Kaydet';
      $('#txDelete').hidden = true;
      $('#txAmount').value = '';
      focusAmount = true;
    }
    $('#txNote').value = draft.note;
    $('#txDesc').value = draft.desc;
    $('#txRelated').value = draft.related;
    $('#txDate').value = draft.date;
    renderOcrNote();
    hideTxError();
    renderTypeSeg();
    renderCatChips();
    renderRelatedSuggestions();
    const body = $('#txDialog .sheet-body');
    if (body) body.scrollTop = 0;
    openSheet(dlg);
    if (focusAmount) {
      const amt = $('#txAmount');
      if (amt) { try { amt.focus({ preventScroll: true }); } catch (_) { try { amt.focus(); } catch (__) { /* yoksay */ } } }
    }
  }

  /** Fişten okunan tutar vb. değişince "fişten okundu" notu artık güncel değilse gizle */
  function refreshOcrNoteAfterEdit(what) {
    if (!draftOcr) return;
    if (what === 'type' && draft.type !== 'expense') { draftOcr = null; renderOcrNote(); }
  }

  function finishTxSheet(dateStr) {
    closeSheet($('#txDialog'));
    const parts = dateStr.split('-').map(Number);
    if (parts.length === 3) state.month = { y: parts[0], m: parts[1] - 1 };
    renderView();
  }

  function saveTxFromForm() {
    const amountRaw = $('#txAmount').value.trim();
    const note = $('#txNote').value.trim().replace(/\s+/g, ' ').slice(0, MAX_NOTE);
    const desc = $('#txDesc').value.trim().replace(/\s+/g, ' ').slice(0, MAX_DESC);
    let related = $('#txRelated').value.trim().replace(/\s+/g, ' ').slice(0, MAX_RELATED);
    if (related && trLower(related) === trLower(note)) related = '';   // kendisiyle bağlantı olmaz
    let cents = 0;
    if (amountRaw) {
      const parsed = parseAmount(amountRaw);
      if (parsed == null) { showTxError('Geçerli bir tutar gir (ör. 125,50).'); $('#txAmount').focus(); return; }
      cents = parsed;
      if (cents > MAX_AMOUNT) { showTxError('Tutar çok büyük. En fazla 9.999.999,99 ₺ girebilirsin.'); return; }
    }
    // Sadece açıklama/not yeterlidir; tutar boş kalırsa 0 ₺ olarak kaydedilir
    if (cents === 0 && !note && !desc) {
      showTxError(amountRaw ? 'Tutar sıfır olamaz; bir tutar gir ya da açıklama yaz.' : 'Bir tutar gir ya da açıklama yaz.');
      const target = amountRaw ? $('#txAmount') : $('#txNote');
      if (target) target.focus();
      return;
    }
    const dateVal = $('#txDate').value;
    if (!parseISO(dateVal)) { showTxError('Geçerli bir tarih seç.'); return; }

    // Kategori zorunlu değil: seçilmediyse kişi/açıklamadan tahmin edilir, olmazsa varsayılan ("Diğer")
    const cats = store.data.categories[draft.type] || [];
    let category = draft.category && cats.some((c) => c.id === draft.category) ? draft.category : null;
    const autoCat = !category;
    if (!category) category = guessCategoryId(draft.type, `${note} ${desc}`) || fallbackCategoryId(draft.type);
    if (!category) { showTxError('Bir kategori seç.'); return; }
    const chosen = cats.find((c) => c.id === category) || catOf(draft.type, category);

    if (draft.id) {
      const t = store.data.transactions.find((x) => x.id === draft.id);
      if (!t) { closeSheet($('#txDialog')); showToast('Kayıt bulunamadı.'); renderView(); return; }
      const prev = Object.assign({}, t);
      Object.assign(t, { type: draft.type, amount: cents, category, date: dateVal, note, desc, related });
      if (!store.save()) { Object.assign(t, prev); showTxError('Kayıt yapılamadı. Cihazda yer kalmamış olabilir.'); return; }
      finishTxSheet(dateVal);
      showToast('Kayıt güncellendi');
    } else {
      if (store.data.transactions.length >= MAX_TXS) { showTxError('Kayıt sınırına ulaşıldı.'); return; }
      const t = { id: uid(), type: draft.type, amount: cents, category, note, desc, related, date: dateVal, createdAt: Date.now() };
      store.data.transactions.push(t);
      if (!store.save()) { store.data.transactions.pop(); showTxError('Kayıt yapılamadı. Cihazda yer kalmamış olabilir.'); return; }
      finishTxSheet(dateVal);
      if (cents === 0) showToast('Açıklama kaydedildi');
      else if (autoCat) showToast(`Kayıt eklendi · ${chosen.icon} ${chosen.name}`);
      else if (related) showToast(`Kayıt eklendi · ${related} sayfasında da görünür`);
      else showToast('Kayıt eklendi');
    }
  }

  function deleteDraftTx() {
    if (!draft.id) return;
    const data = store.data.transactions;
    const idx = data.findIndex((x) => x.id === draft.id);
    if (idx < 0) { closeSheet($('#txDialog')); return; }
    if (!confirm('Bu kayıt silinsin mi?')) return;
    const removed = data.splice(idx, 1)[0];
    if (!store.save()) { data.splice(idx, 0, removed); showTxError('Kayıt silinemedi. Tekrar dene.'); return; }
    closeSheet($('#txDialog'));
    renderView();
    showToast('Kayıt silindi', {
      label: 'Geri Al',
      fn: () => {
        store.data.transactions.push(removed);
        if (store.save()) { renderView(); showToast('Kayıt geri getirildi'); }
      },
    });
  }

  /** Listeden / hesap sayfasından silme (kaydırarak sil): Geri Al'lı */
  function deleteTransactionById(id) {
    const data = store.data.transactions;
    const idx = data.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const removed = data.splice(idx, 1)[0];
    if (!store.save()) {
      data.splice(idx, 0, removed);
      showToast('Kayıt silinemedi. Tekrar dene.');
      return;
    }
    closeOpenSwipe();
    renderView();
    showToast('Kayıt silindi', {
      label: 'Geri Al',
      fn: () => {
        store.data.transactions.push(removed);
        if (store.save()) { renderView(); showToast('Kayıt geri getirildi'); }
      },
    });
  }

  /* ------------------------------------------------------------
     Kaydırarak silme (swipe-to-delete)
     Satırı sola kaydır → "Sil" düğmesi çıkar → dokununca silinir.
     ------------------------------------------------------------ */
  const SWIPE_W = 88;
  const swipe = { openEl: null, drag: null, suppressClick: false, suppressEl: null };

  function setSwipeOpen(wrap, open) {
    if (!wrap) return;
    const tx = wrap.querySelector('.tx');
    if (tx) tx.style.transform = '';
    wrap.classList.toggle('open', !!open);
    if (open) {
      if (swipe.openEl && swipe.openEl !== wrap) setSwipeOpen(swipe.openEl, false);
      swipe.openEl = wrap;
    } else if (swipe.openEl === wrap) {
      swipe.openEl = null;
    }
  }
  function closeOpenSwipe() {
    if (swipe.openEl) setSwipeOpen(swipe.openEl, false);
  }

  function wireSwipeToDelete(view) {
    view.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      swipe.suppressClick = false;
      swipe.suppressEl = null;
      if (e.target.closest('.swipe-act')) return;   // "Sil" düğmesine basılırken satır açık kalsın
      const tx = e.target.closest('.swipe > .tx');
      if (!tx) { closeOpenSwipe(); return; }
      const wrap = tx.parentElement;
      if (swipe.openEl && swipe.openEl !== wrap) setSwipeOpen(swipe.openEl, false);
      swipe.drag = {
        wrap, tx,
        startX: e.clientX, startY: e.clientY,
        dx: 0, dragging: false, moved: false,
        startOpen: wrap.classList.contains('open'),
        pointerId: e.pointerId,
      };
    });

    window.addEventListener('pointermove', (e) => {
      const d = swipe.drag;
      if (!d || (d.pointerId != null && e.pointerId !== d.pointerId)) return;
      const dx = e.clientX - d.startX, dy = e.clientY - d.startY;
      if (!d.dragging) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          d.dragging = true;
          d.tx.classList.add('dragging');
        } else if (Math.abs(dy) > 12) {
          swipe.drag = null;   // dikey kaydırma: listeyi kaydırmaya bırak
          return;
        }
      }
      if (d.dragging) {
        d.moved = true;
        const base = d.startOpen ? -SWIPE_W : 0;
        let x = base + dx;
        if (x > 0) x = x * 0.2;                          // sağa doğru hafif direnç
        if (x < -SWIPE_W) x = -SWIPE_W + (x + SWIPE_W) * 0.25;   // fazla çekmeye direnç
        d.dx = dx;
        d.tx.style.transform = `translateX(${x}px)`;
      }
    });

    const finish = (e) => {
      const d = swipe.drag;
      if (!d || (e && d.pointerId != null && e.pointerId !== d.pointerId)) return;
      swipe.drag = null;
      if (!d.dragging) return;
      d.tx.classList.remove('dragging');
      const base = d.startOpen ? -SWIPE_W : 0;
      const x = base + d.dx;
      setSwipeOpen(d.wrap, x < -SWIPE_W / 2);
      // Bu hareketin ürettiği tıklamayı yut (satır düzenleme açılmasın)
      if (d.moved) { swipe.suppressClick = true; swipe.suppressEl = d.tx; }
    };
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);

    // Yakalama aşamasında: kaydırma sonrası ilk tıklamayı engelle
    view.addEventListener('click', (e) => {
      if (swipe.suppressClick && swipe.suppressEl && e.target.closest && e.target.closest('.tx') === swipe.suppressEl) {
        e.stopPropagation();
        e.preventDefault();
        swipe.suppressClick = false;
        swipe.suppressEl = null;
        return;
      }
      swipe.suppressClick = false;
      swipe.suppressEl = null;
    }, true);
  }

  /* ------------------------------------------------------------
     Ay seçici sayfası
     ------------------------------------------------------------ */
  let pickerYear = new Date().getFullYear();

  function renderMonthPicker() {
    const monthsWithData = new Set(store.data.transactions.map((t) => t.date.slice(0, 7)));
    $('#yearLabel').textContent = String(pickerYear);
    $('#monthGrid').innerHTML = MONTHS.map((name, i) => {
      const active = state.month.y === pickerYear && state.month.m === i;
      const has = monthsWithData.has(monthKey(pickerYear, i));
      return `<button type="button" class="month-cell ${active ? 'on' : ''}" data-m="${i}" aria-pressed="${active}">${name}${has ? '<span class="month-dot" aria-hidden="true"></span>' : ''}</button>`;
    }).join('');
  }
  function openMonthPicker() {
    pickerYear = state.month.y;
    renderMonthPicker();
    openSheet($('#monthDialog'));
  }

  /* ------------------------------------------------------------
     PIN değiştirme sayfası
     ------------------------------------------------------------ */
  let pinStep = null;
  let pinNew = null;
  let pinPad = null;

  function renderPinStep(note) {
    const body = $('#pinBody');
    if (!body) return;
    body.innerHTML = '';
    const notice = note ? `<p class="lock-notice" role="alert">${esc(note)}</p>` : '';
    if (pinStep === 'verify') {
      body.innerHTML = `${notice}<p class="lock-hint">Mevcut PIN\'ini gir.</p>${keypadHTML({ slots: auth.length })}`;
      pinPad = new Pad($('.pad', body), {
        min: auth.length, max: auth.length, autoLen: auth.length,
        onSubmit: async (pin, pad) => {
          let hash;
          try { hash = await hashPin(pin, auth.salt, auth.iterations); }
          catch (_) { pad.fail('Doğrulama yapılamadı.'); return; }
          if (hash !== auth.hash) { pad.fail('PIN hatalı. Tekrar dene.'); return; }
          pinStep = 'new';
          renderPinStep();
        },
      });
    } else if (pinStep === 'new') {
      body.innerHTML = `${notice}<p class="lock-hint">Yeni PIN\'ini belirle (4–6 hane).</p>${keypadHTML({ slots: 4, button: 'Devam' })}`;
      pinPad = new Pad($('.pad', body), {
        min: 4, max: 6,
        onSubmit: async (pin) => { pinNew = pin; pinStep = 'confirm'; renderPinStep(); },
      });
    } else if (pinStep === 'confirm') {
      const len = pinNew ? pinNew.length : 4;
      body.innerHTML = `${notice}<p class="lock-hint">Yeni PIN\'ini tekrar gir.</p>${keypadHTML({ slots: len })}`;
      pinPad = new Pad($('.pad', body), {
        min: len, max: len, autoLen: len,
        onSubmit: async (pin) => {
          if (pin !== pinNew) {
            pinNew = null;
            pinStep = 'new';
            renderPinStep('PIN\'ler eşleşmedi. Tekrar dene.');
            return;
          }
          try {
            const salt = bufToB64(randomBytes(16));
            const hash = await hashPin(pin, salt, PBKDF2_ITER);
            auth.salt = salt;
            auth.hash = hash;
            auth.iterations = PBKDF2_ITER;
            auth.length = pin.length;
            auth.failCount = 0;
            auth.lockedUntil = 0;
            if (!saveAuth()) { pinNew = null; pinStep = 'new'; renderPinStep('PIN kaydedilemedi. Tekrar dene.'); return; }
          } catch (_) {
            pinNew = null;
            pinStep = 'new';
            renderPinStep('PIN kaydedilemedi. Tekrar dene.');
            return;
          }
          closeSheet($('#pinDialog'));
          showToast('PIN güncellendi');
        },
      });
    }
  }
  function openPinDialog() {
    pinStep = 'verify';
    pinNew = null;
    pinPad = null;
    renderPinStep();
    openSheet($('#pinDialog'));
  }

  /* ------------------------------------------------------------
     Kategori ekleme sayfası
     ------------------------------------------------------------ */
  const EMOJIS = ['🛒', '🍽️', '☕', '🚌', '⛽', '💡', '🏠', '📱', '💊', '🎬', '🎮', '🛍️', '👕', '📚', '🐾', '🎁', '👶', '✈️', '🏋️', '💇', '🧾', '🔧', '📌', '💰', '💼', '✨', '📈', '🤝', '🎓', '🪙'];
  let catType = 'expense';
  let catIcon = '📌';

  function renderEmojiGrid() {
    const wrap = $('#catEmojis');
    if (!wrap) return;
    wrap.innerHTML = EMOJIS.map((e) => `<button type="button" class="emoji-btn ${e === catIcon ? 'on' : ''}" data-emoji="${e}" aria-label="Simge ${e}" aria-pressed="${e === catIcon}">${e}</button>`).join('');
  }
  function openCatDialog(type) {
    catType = type === 'income' ? 'income' : 'expense';
    catIcon = '📌';
    $('#catTitle').textContent = catType === 'expense' ? 'Yeni Gider Kategorisi' : 'Yeni Gelir Kategorisi';
    $('#catName').value = '';
    $('#catErr').hidden = true;
    renderEmojiGrid();
    const body = $('#catDialog .sheet-body');
    if (body) body.scrollTop = 0;
    openSheet($('#catDialog'));
  }
  function saveCategoryFromForm() {
    const errEl = $('#catErr');
    const name = $('#catName').value.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!name) { errEl.textContent = 'Kategori adı gir.'; errEl.hidden = false; $('#catName').focus(); return; }
    const list = store.data.categories[catType];
    if (list.some((c) => trLower(c.name) === trLower(name))) { errEl.textContent = 'Bu isimde bir kategori zaten var.'; errEl.hidden = false; return; }
    const entry = { id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, icon: catIcon };
    list.push(entry);
    if (!store.save()) { list.pop(); errEl.textContent = 'Kaydedilemedi. Tekrar dene.'; errEl.hidden = false; return; }
    closeSheet($('#catDialog'));
    renderView();
    showToast('Kategori eklendi');
  }
  function deleteCategory(type, id) {
    const list = store.data.categories[type];
    if (!list) return;
    const cat = list.find((c) => c.id === id);
    if (!cat) return;
    if (list.length <= 1) { showToast('En az bir kategori olmalı.'); return; }
    const used = store.data.transactions.filter((t) => t.type === type && t.category === id);
    const canonical = type === 'expense' ? 'diger' : 'diger-gelir';
    const msg = used.length
      ? `"${cat.name}" kategorisi ${used.length} kayıtta kullanılıyor. Silersen bu kayıtlar "Diğer" kategorisine taşınır. Devam edilsin mi?`
      : `"${cat.name}" kategorisi silinsin mi?`;
    if (!confirm(msg)) return;

    let fallback = null;
    let createdFallback = null;
    if (used.length) {
      fallback = list.find((c) => c.id === canonical && c.id !== id)
        || list.find((c) => c.id !== id && trLower(c.name) === 'diğer')
        || null;
      if (!fallback) {
        const baseId = canonical;
        let nid = baseId;
        let k = 2;
        while (list.some((c) => c.id === nid)) { nid = baseId + '-' + k; k++; }
        fallback = { id: nid, name: 'Diğer', icon: '📌' };
        createdFallback = fallback;
        list.push(fallback);
      }
    }
    const idx = list.indexOf(cat);
    list.splice(idx, 1);
    if (used.length) used.forEach((t) => { t.category = fallback.id; });
    if (!store.save()) {
      list.splice(idx, 0, cat);
      if (createdFallback) list.splice(list.indexOf(createdFallback), 1);
      used.forEach((t) => { t.category = id; });
      showToast('Kategori silinemedi. Tekrar dene.');
      return;
    }
    renderView();
    showToast('Kategori silindi');
  }

  /* ------------------------------------------------------------
     Yedekleme / geri yükleme
     ------------------------------------------------------------ */
  let ignoreVisibilityUntil = 0;

  function backupFilename(ext) { return `butce-yedek-${todayISO()}.${ext}`; }

  async function shareOrDownload(filename, content, mime) {
    const file = new File([content], filename, { type: mime });
    if (navigator.canShare && navigator.share) {
      let can = false;
      try { can = navigator.canShare({ files: [file] }); } catch (_) { can = false; }
      if (can) {
        try { await navigator.share({ files: [file], title: filename }); return 'shared'; }
        catch (err) {
          if (err && err.name === 'AbortError') return 'cancelled';
        }
      }
    }
    try {
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      return 'downloaded';
    } catch (_) {
      return 'failed';
    }
  }

  async function exportJson() {
    const payload = {
      app: 'butce',
      version: 1,
      exportedAt: new Date().toISOString(),
      transactions: store.data.transactions,
      categories: store.data.categories,
      settings: store.data.settings,
    };
    const res = await shareOrDownload(backupFilename('json'), JSON.stringify(payload, null, 2), 'application/json');
    if (res === 'shared' || res === 'downloaded') {
      store.data.lastBackupAt = Date.now();
      store.save();
      renderView();   // "Son yedek" bilgisi ve Özet'teki hatırlatma güncellensin
      showToast(res === 'shared' ? 'Yedek iCloud / Dosyalar için hazır' : 'Yedek indirildi');
    } else if (res === 'cancelled') {
      showToast('Yedekleme iptal edildi');
    } else {
      showToast('Yedek alınamadı. Tekrar dene.');
    }
  }

  function csvCell(v, protect = true) {
    let s = String(v == null ? '' : v);
    // Metin alanlarında formül enjeksiyonunu engelle (sayısal tutarlar hariç)
    if (protect && /^[=+\-@]/.test(s)) s = "'" + s;
    if (/[;"\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  async function exportCsv() {
    const rows = [['Tarih', 'Tür', 'Kategori', 'Kişi / Hesap', 'Tutar (₺)', 'Açıklama', 'İlgili hesap']];
    const list = sortTxDesc(store.data.transactions).reverse();
    for (const t of list) {
      const c = catOf(t.type, t.category);
      const amount = (t.type === 'expense' && t.amount > 0 ? '-' : '') + Math.floor(t.amount / 100) + ',' + pad2(t.amount % 100);
      rows.push([t.date, t.type === 'income' ? 'Gelir' : 'Gider', c.name, t.note || '', amount, t.desc || '', t.related || '']);
    }
    const csv = '\uFEFF' + rows.map((r) => r.map((v, i) => csvCell(v, i !== 4)).join(';')).join('\r\n') + '\r\n';
    const res = await shareOrDownload(backupFilename('csv'), csv, 'text/csv');
    if (res === 'shared' || res === 'downloaded') showToast('CSV hazırlandı');
    else if (res === 'cancelled') showToast('İptal edildi');
    else showToast('Dışa aktarılamadı.');
  }

  function openRestorePicker() {
    const inp = $('#importFile');
    if (!inp) return;
    ignoreVisibilityUntil = Date.now() + 10 * 60 * 1000;
    inp.value = '';
    inp.click();
  }

  async function handleImportFile() {
    ignoreVisibilityUntil = 0;
    const inp = $('#importFile');
    const file = inp && inp.files && inp.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || parsed.app !== 'butce' || !Array.isArray(parsed.transactions)) {
        showToast('Bu dosya geçerli bir Bütçe yedeği değil.', null, true);
        return;
      }
      const categories = sanitizeCategories(parsed.categories);
      const transactions = sanitizeTransactions(parsed.transactions, categories);
      const existing = store.data.transactions.length;
      const ok = confirm(`Yedekte ${transactions.length} kayıt bulundu.\nMevcut ${existing} kaydın bu yedekle değiştirilecek. Devam edilsin mi?`);
      if (!ok) return;
      store.data.categories = categories;
      store.data.transactions = transactions;
      if (!store.save()) return;
      renderView();
      showToast(`Yedek geri yüklendi: ${transactions.length} kayıt`);
    } catch (_) {
      showToast('Yedek okunamadı. Dosya bozuk olabilir.', null, true);
    } finally {
      try { if (inp) inp.value = ''; } catch (_) { /* yoksay */ }
    }
  }

  function wipeAll() {
    if (!confirm('Tüm kayıtlar, kategoriler, ayarlar ve PIN silinecek. Bu işlem geri alınamaz.\n\nDevam edilsin mi?')) return;
    try {
      localStorage.removeItem(DATA_KEY);
      localStorage.removeItem(AUTH_KEY);
      localStorage.removeItem(TIP_KEY);
      localStorage.removeItem(UI_KEY);
      localStorage.removeItem(NUDGE_KEY);
    } catch (_) { /* yoksay */ }
    closeAllSheets();
    location.reload();
  }

  /* ------------------------------------------------------------
     Face ID aç / kapat (Ayarlar)
     ------------------------------------------------------------ */
  async function toggleFaceId(el) {
    if (faceToggleBusy || !auth) return;
    const on = !!(auth.faceId && auth.faceId.enabled);
    if (on) {
      if (!confirm('Face ID ile açma kapatılsın mı? Uygulamayı yine PIN ile açabilirsin.')) return;
      auth.faceId = { enabled: false, credentialId: null, userId: null, createdAt: 0 };
      saveAuth();
      renderView();
      showToast('Face ID kapatıldı');
      return;
    }
    faceToggleBusy = true;
    faceBusy = true;
    el.classList.add('busy');
    el.setAttribute('aria-busy', 'true');
    try {
      await enableFaceId();
      faceToggleBusy = false;
      faceBusy = false;
      renderView();
      showToast('Face ID etkinleştirildi');
    } catch (ex) {
      faceToggleBusy = false;
      faceBusy = false;
      el.classList.remove('busy');
      el.removeAttribute('aria-busy');
      showToast(faceErrMessage(ex, true), null, true);
    }
  }

  /* ------------------------------------------------------------
     FİŞTEN EKLEME (cihaz içi OCR — hiçbir fotoğraf dışarı gönderilmez)
     ------------------------------------------------------------ */
  const OCR_BASE = './vendor/tesseract/';
  const OCR_MAX_DIM = 1600;

  const OCR_TEXT = {
    'loading tesseract core': 'Okuma motoru yükleniyor',
    'initializing tesseract': 'Motor hazırlanıyor',
    'loading language traineddata': 'Dil verisi yükleniyor',
    'initializing api': 'Motor başlatılıyor',
    'recognizing text': 'Fiş okunuyor',
  };

  // Bölüm → ağırlık aralığı (ilerleme çubuğu için)
  function ocrPercent(status, progress) {
    const p = Math.max(0, Math.min(1, Number(progress) || 0));
    if (status === 'recognizing text') return 60 + Math.round(p * 40);
    if (status === 'initializing api') return 48 + Math.round(p * 12);
    if (status === 'loading language traineddata') return 22 + Math.round(p * 26);
    if (status === 'initializing tesseract') return 16 + Math.round(p * 6);
    if (status === 'loading tesseract core') return 4 + Math.round(p * 12);
    return null;
  }

  const ocr = {
    scriptPromise: null,
    worker: null,
    workerPromise: null,
    job: null,            // { id, cancelled, objectUrl, file }
    onProgress: null,     // (statusText, percent|null) => void

    loadScript() {
      if (window.Tesseract) return Promise.resolve(window.Tesseract);
      if (this.scriptPromise) return this.scriptPromise;
      this.scriptPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = OCR_BASE + 'tesseract.min.js';
        s.async = true;
        s.onload = () => { if (window.Tesseract) resolve(window.Tesseract); else { this.scriptPromise = null; reject(new Error('ocr-script')); } };
        s.onerror = () => { this.scriptPromise = null; s.remove(); reject(new Error('ocr-script')); };
        document.head.appendChild(s);
      });
      return this.scriptPromise;
    },

    async getWorker() {
      if (this.worker) return this.worker;
      if (this.workerPromise) return this.workerPromise;
      const self = this;
      this.workerPromise = (async () => {
        await self.loadScript();
        const T = window.Tesseract;
        if (!T || typeof T.createWorker !== 'function') throw new Error('ocr-script');
        const w = await T.createWorker(['tur', 'eng'], 1, {
          workerPath: OCR_BASE + 'worker.min.js',
          corePath: OCR_BASE + 'core',
          langPath: OCR_BASE + 'lang',
          workerBlobURL: false,   // aynı kaynaklı worker: service worker önbelleği (çevrimdışı OCR) için gerekli
          logger: (m) => {
            if (!m || !self.onProgress) return;
            const text = OCR_TEXT[m.status] || 'Hazırlanıyor';
            const pct = ocrPercent(m.status, m.progress);
            self.onProgress(text, pct);
          },
          errorHandler: (e) => { self._lastWorkerError = e; },
        });
        self.worker = w;
        self._loadedOnce = true;
        return w;
      })();
      try {
        return await this.workerPromise;
      } catch (e) {
        this.workerPromise = null;
        throw e;
      }
    },

    async terminate() {
      const w = this.worker;
      this.worker = null;
      this.workerPromise = null;
      if (w) { try { await w.terminate(); } catch (_) { /* yoksay */ } }
    },
  };

  /** Fotoğrafı küçültüp gri tonlamalı + kontrastı artırılmış tuvale çevirir */
  async function prepareReceiptCanvas(file) {
    let src = null;
    let w = 0, h = 0;
    let objectUrl = null;
    try {
      if (typeof createImageBitmap === 'function') {
        src = await createImageBitmap(file);
        w = src.width; h = src.height;
      }
    } catch (_) { src = null; }
    if (!src) {
      objectUrl = URL.createObjectURL(file);
      try {
        src = await new Promise((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = () => reject(new Error('image-decode'));
          im.src = objectUrl;
        });
        w = src.naturalWidth; h = src.naturalHeight;
      } finally {
        if (objectUrl) { setTimeout(() => URL.revokeObjectURL(objectUrl), 5000); objectUrl = null; }
      }
    }
    if (!w || !h) throw new Error('image-decode');
    const scale = Math.min(1, OCR_MAX_DIM / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(src, 0, 0, cw, ch);
    if (src.close) { try { src.close(); } catch (_) { /* yoksay */ } }

    // Gri ton + otomatik kontrast (fiş fotoğraflarında okumayı belirgin artırır)
    const id = ctx.getImageData(0, 0, cw, ch);
    const d = id.data;
    const hist = new Uint32Array(256);
    const n = cw * ch;
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const g = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      d[i] = d[i + 1] = d[i + 2] = g;
      hist[g]++;
    }
    const loTarget = n * 0.02, hiTarget = n * 0.98;
    let acc = 0, lo = 0, hi = 255;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= loTarget) { lo = v; break; } }
    acc = 0;
    for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n - hiTarget) { hi = v; break; } }
    // Yalnızca gerçekten gerilecek bir aralık varsa uygula.
    // (Çoğunluğu beyaz, az yazılı fişlerde lo == hi == 255 çıkar; o durumda dokunma.)
    const range = hi - lo;
    if (range >= 40) {
      const lut = new Uint8Array(256);
      for (let v = 0; v < 256; v++) lut[v] = Math.max(0, Math.min(255, Math.round(((v - lo) * 255) / range)));
      for (let i = 0; i < d.length; i += 4) { const g = lut[d[i]]; d[i] = d[i + 1] = d[i + 2] = g; }
    }
    ctx.putImageData(id, 0, 0);
    return canvas;
  }

  /* ---------- Fiş metnini yorumlama ---------- */

  // Yaygın OCR karışmalarını düzelt (yalnızca sayı olması gereken token'larda)
  function fixDigits(s) {
    return String(s).replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
  }
  function isDigitishToken(tok) {
    // En az bir rakam içermeli; yalnızca rakam, karışabilir harfler, ayraç ve para işareti kalmış olmalı
    return /\d/.test(tok) && /^[0-9OoIl|SB.,]+$/.test(tok);
  }
  function amountFromToken(rawTok) {
    let tok = String(rawTok || '').trim();
    if (!tok) return null;
    // Para işaretleri / yıldız / iki nokta / sonda TL
    tok = tok.replace(/^[*:]+/, '').replace(/[*]+$/, '');
    tok = tok.replace(/^(₺|TL)/i, '').replace(/(₺|TL)$/i, '');
    tok = tok.replace(/^(₺|TL)/i, '').replace(/(₺|TL)$/i, '');
    if (!tok) return null;
    if (isDigitishToken(tok)) tok = fixDigits(tok);
    if (!/^\d[\d.,]*$/.test(tok)) return null;
    if (!/\d/.test(tok)) return null;
    // Tarih / saat / uzun kod (VKN, barkod) olamaz
    if (/^\d{2}[./]\d{2}[./]\d{2,4}$/.test(tok)) return null;
    if (/^\d{2}:\d{2}/.test(tok)) return null;
    if (/^\d{10,}$/.test(tok)) return null;
    const digitsOnly = tok.replace(/[.,]/g, '');
    if (digitsOnly.length > 9) return null;
    const hasSep = /[.,]/.test(tok);
    if (!hasSep) {
      // Ayraçsız sayı: yalnızca 3-9 haneli, sıfırla başlamayan tam lira olabilir.
      // ("3 ADET", "FIS NO: 004512", "TEL 444" gibi adet/kod/telefon parçalarını eler)
      if (!/^[1-9]\d{2,8}$/.test(tok)) return null;
    } else if (/^0\d/.test(tok)) {
      return null;   // "0.xxx" biçimli kodlar (ör. 004.512) tutar değildir
    }
    const cents = parseAmount(tok);
    if (cents == null || cents <= 0) return null;
    if (cents > 100000000) return null;   // fiş için 1.000.000 ₺ üstü anlamsız
    if (cents < 50) return null;           // 50 kuruş altını tutar sayma
    return cents;
  }
  // Telefon, fiş no, tarih gibi satırların tamamında tutar aranmaz
  const NO_AMOUNT_LINE = /^(tel|telefon|faks|fax|fis no|fatura no|belge no|vkn|tckn|mersis|tarih|saat|kasa no|kasa|sira no|sira|no|musteri no)(\b|\s|:)/;
  function amountsInLine(line) {
    const out = [];
    let text = String(line || '').replace(/\u00a0/g, ' ');
    if (NO_AMOUNT_LINE.test(norm(text.trim()))) return out;
    // OCR'ın araya boşluk soktuğu sayıları birleştir: "282, 30" → "282,30", "1 500,00" → "1.500,00"
    text = text.replace(/(\d)[.,]\s(\d{2})(?!\d)/g, '$1,$2');
    text = text.replace(/\b(\d{1,3}) (\d{3})[,.](\d{2})\b/g, '$1.$2,$3');
    const parts = text.split(/\s+/);
    for (const raw of parts) {
      if (!raw) continue;
      // "1.250,50" yanında "TL" ayrı token olabilir: yoksay
      if (/^(TL|₺|TRY|\*|\(|\)|\[|\]|-)$/i.test(raw)) continue;
      // Parantez/iki nokta temizle: "(1.250,50)" ":1.250,50"
      let tok = raw.replace(/^[([{]+/, '').replace(/[)\]},;:]+$/g, '');
      if (!tok) continue;
      // Sonda/başta TL veya ₺ varsa ayır: "1.250,50TL", "₺1.250,50"
      const m = /^(₺|TL)?([0-9OoIl|SB.,*]+?)(₺|TL)?$/i.exec(tok);
      if (!m) continue;
      const core = m[2];
      const cents = amountFromToken(core);
      if (cents != null) out.push(cents);
    }
    return out;
  }
  function normKey(s) {
    // Anahtar kelime eşleştirmesi için: küçük harf, Türkçe karakter sadeleştirme, 0→o, 1→l, 5→s, fazla boşluk
    return norm(s).replace(/[0]/g, 'o').replace(/[1]/g, 'l').replace(/[5]/g, 's').replace(/\s+/g, ' ');
  }

  const TOTAL_STRONG = /(genel toplam|net toplam|toplam tutar|top ?\.? ?tutar|odenecek|tahsilat|yekun|grand total|total due|\btotal\b)/;
  const TOTAL_PLAIN = /\b(toplam|top\.?|tutar)\b/;
  const TOTAL_EXCLUDE = /(ara toplam|ara ?\.? ?toplam|kdv|vergi|nakit|kredi|para ustu|para ust|iade|indirim|iskonto|(^| )cek |komisyon|bahsis|siparis|urun toplam|adet toplam|onceki bakiye|devir)/;

  function detectReceiptTotal(lines) {
    const cands = [];
    for (let i = 0; i < lines.length; i++) {
      const k = normKey(lines[i]);
      if (TOTAL_EXCLUDE.test(k)) continue;
      let weight = 0;
      if (TOTAL_STRONG.test(k)) weight = 3;
      else if (TOTAL_PLAIN.test(k)) weight = 1;
      if (!weight) continue;
      // Tutarı önce aynı satırda, sonra sonraki 1-2 satırda ara (OCR bazen tutarı alt satıra atar)
      let amount = null, usedNext = 0;
      const sameLine = amountsInLine(lines[i]);
      if (sameLine.length) amount = sameLine[sameLine.length - 1];
      else {
        for (let j = i + 1; j <= i + 2 && j < lines.length && usedNext < 2; j++) {
          usedNext++;
          const a = amountsInLine(lines[j]);
          if (a.length) { amount = a[a.length - 1]; break; }
        }
      }
      if (amount != null) cands.push({ weight, amount, line: lines[i], nextBudget: usedNext });
    }
    if (!cands.length) return null;
    const bestW = Math.max(...cands.map((c) => c.weight));
    const top = cands.filter((c) => c.weight === bestW);
    // Aynı ağırlıkta birden fazla aday varsa en büyük tutarı al (ör. tekrarlanan toplam satırı)
    top.sort((a, b) => b.amount - a.amount);
    return { amount: top[0].amount, line: top[0].line };
  }

  function detectReceiptDate(lines) {
    const now = new Date();
    const maxYear = now.getFullYear() + 1;
    let fallback = null;
    for (const rawLine of lines) {
      const line = fixDigits(rawLine.replace(/[Oo]/g, '0')).replace(/[Il|]/g, '1');
      const k = normKey(rawLine);
      const hasHint = /tarih|date/.test(k);
      // gün.ay.yıl
      let m;
      const re1 = /(\d{1,2})\s*[.\/\-]\s*(\d{1,2})\s*[.\/\-]\s*(\d{2,4})/g;
      while ((m = re1.exec(line))) {
        let d = +m[1], mo = +m[2], y = +m[3];
        if (y < 100) y += 2000;
        if (y < 2015 || y > maxYear || mo < 1 || mo > 12 || d < 1 || d > 31) continue;
        const dt = new Date(y, mo - 1, d);
        if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) continue;
        if (dt.getTime() > now.getTime() + 36 * 3600000) continue;
        const iso = `${y}-${pad2(mo)}-${pad2(d)}`;
        if (hasHint) return iso;
        if (!fallback) fallback = iso;
      }
      // yıl.ay.gün
      const re2 = /(\d{4})\s*[.\/\-]\s*(\d{1,2})\s*[.\/\-]\s*(\d{1,2})/g;
      while ((m = re2.exec(line))) {
        const y = +m[1], mo = +m[2], d = +m[3];
        if (y < 2015 || y > maxYear || mo < 1 || mo > 12 || d < 1 || d > 31) continue;
        const dt = new Date(y, mo - 1, d);
        if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) continue;
        if (dt.getTime() > now.getTime() + 36 * 3600000) continue;
        const iso = `${y}-${pad2(mo)}-${pad2(d)}`;
        if (hasHint) return iso;
        if (!fallback) fallback = iso;
      }
    }
    return fallback;
  }

  function detectMerchant(lines) {
    const bad = /(fis|fiş|fatura|adisyon|hesap|yemek fi|tarih|saat|tel|telefon|vkn|tckn|mersis|vergi|adres|sokak|\bsok\b|cadde|\bcad\b|mahalle|ilce|www\.|http|\.com|\.tr\b|kasa|sayfa|musteri|müşteri|siparis|sipariş|antet|orijinal|kopya|toplam|tutar|kdv|nakit|kredi|para ustu)/i;
    const candidates = [];
    for (const raw of lines.slice(0, 10)) {
      let s = String(raw || '').replace(/[|_=~`^]+/g, ' ').replace(/\s+/g, ' ').trim();
      s = s.replace(/^[^A-Za-zÇĞİÖŞÜçğıöşü]+/, '').replace(/[^A-Za-zÇĞİÖŞÜçğıöşü0-9&.'\- ]+$/, '').trim();
      if (s.length < 3 || s.length > 42) continue;
      const letters = (s.match(/[A-Za-zÇĞİÖŞÜçğıöşü]/g) || []).length;
      if (letters < 2 && !/^[A-Za-zÇĞİÖŞÜçğıöşü]\d{2,4}$/.test(s)) continue;   // "A101" gibi kısa markalar kabul
      if (s.split(' ').length > 6) continue;
      if (/\d{5,}/.test(s)) continue;                 // telefon, fiş no, tarih, tutar (A101 gibi markalar kalır)
      if (/^\d/.test(s)) continue;
      if (bad.test(s)) continue;
      if (amountsInLine(s).length) continue;
      candidates.push(s);
      if (candidates.length >= 3) break;
    }
    if (!candidates.length) return '';
    // İlk uygun satır genelde işletme adıdır; çok kısaysa (ör. "A.Ş.") sıradakini dene
    const best = candidates.find((c) => c.replace(/\s/g, '').length >= 4) || candidates[0];
    return best.slice(0, 60);
  }

  // İşletme/fiş metninden kategori tahmini (varsayılan kategori kimliklerine göre)
  const RECEIPT_HINTS = [
    ['market', ['migros', 'bim', 'a101', 'a 101', 'sok market', 'sok ', 'carrefour', 'sakarya market', 'file market', 'hakmar', 'macro', 'macromarket', 'tarim kredi', 'gross', 'pehlivan', 'altunbilek', 'onur market', 'seyhanlar', 'market', 'manav', 'kasap', 'sarkuteri', 'bakkal', 'kuruyemis', 'tansas', 'kipa', 'metro market', 'mopas', 'bizim toptan', 'sebze', 'meyve']],
    ['yemek', ['restoran', 'restaurant', 'lokanta', 'kafe', 'cafe', 'kahve', 'starbucks', 'burger', 'mcdonald', 'dominos', 'pizza', 'kebap', 'kofte', 'doner', 'bufe', 'pastane', 'firin', 'simit', 'yemek', 'yemegi', 'cay ', 'bistro', 'steak', 'sushi', 'kokorec', 'lahmacun', 'pide', 'tatli', 'dondurma', 'mado', 'baylan', 'kahve dunyasi', 'gloria jeans', 'espresso', 'kahvalti', 'corba', 'salata', 'tavuk']],
    ['ulasim', ['akaryakit', 'petrol', 'benzin', 'opet', 'shell', 'aytemiz', 'totalenergies', 'park ', 'otopark', 'taksi', 'bitaksi', 'uber', 'marmaray', 'metro ', 'otobus', 'istanbulkart', 'ankarakart', 'ulastirma', 'otogar', 'havaalani', 'kopru', 'hgs', 'ogs', 'lastik', 'oto yikama', 'mazot', 'motorin']],
    ['fatura', ['elektrik', 'elektrigi', 'dogalgaz', 'dogal gaz', 'internet', 'telekom', 'vodafone', 'turkcell', 'fatura', 'enerji', 'iski', 'igdas', 'botas', 'tedas', 'abonelik', 'superonline', 'turknet', 'millenicom', 'enerjisa', 'aydem', 'gediz', 'uludag elektrik', 'su fatura']],
    ['saglik', ['eczane', 'ecz.', 'hastane', 'klinik', 'poliklinik', 'dis hastanesi', 'dis klinigi', 'saglik', 'tip merkezi', 'laboratuvar', 'optik', 'medikal', 'vitamin']],
    ['eglence', ['sinema', 'cgv', 'cinemaximum', 'tiyatro', 'konser', 'playstation', 'steam', 'bilet', 'muze', 'bowling', 'lunapark', 'etkinlik', 'karaoke', 'oyun salonu', 'paribu']],
    ['alisveris', ['zara', 'lcw', 'lc waikiki', 'h&m', 'defacto', 'koton', 'mavi', 'boyner', 'trendyol', 'hepsiburada', 'getir', 'mediamarkt', 'media markt', 'vatan bilgisayar', 'teknosa', 'apple', 'decathlon', 'giyim', 'ayakkabi', 'canta', ' magaza ', 'kozmetik', 'gratis', 'rossmann', 'watsons', 'sephora', 'elektronik', 'mobilya', 'ev tekstili', 'sportive', 'flo ', 'kigili', 'ipekyol', 'mango']],
    ['egitim', ['kitap', 'kirtasiye', 'd&r', 'bkm kitap', 'universite', 'okul', 'kurs', 'sinav', 'yayin', 'fotokopi', 'defter', 'kalem', 'kirtas']],
  ];

  function keywordHit(text, kw) {
    const t = ` ${text} `;
    const k = String(kw || '');
    if (!k.trim()) return false;
    // Düz alt dizi araması: Türkçe eklerine dayanıklı ("maaşı" içinde "maas", "marketten" içinde "market").
    // Başı/sonu boşluklu anahtar kelimeler (" magaza ", "flo ") kelime sınırı ister.
    return t.includes(k);
  }

  function detectReceiptCategory(text, merchant) {
    const hay = ` ${norm(merchant || '')} ${norm(text)} `.replace(/\s+/g, ' ');
    const cats = store.data.categories.expense || [];
    if (!cats.length) return { id: null, auto: false };
    const has = (id) => cats.some((c) => c.id === id);

    // 1) Kullanıcının kendi kategori adı fişte geçiyorsa öncelik ver
    let bestCustom = null, bestCustomScore = 0;
    for (const c of cats) {
      const name = norm(c.name).trim();
      if (name.length < 4) continue;
      if (name === 'diger') continue;
      if (hay.includes(name)) { const sc = name.length; if (sc > bestCustomScore) { bestCustom = c.id; bestCustomScore = sc; } }
    }
    if (bestCustom) return { id: bestCustom, auto: true };

    // 2) Yerleşik ipuçları
    let best = null, bestScore = 0;
    for (const [catId, kws] of RECEIPT_HINTS) {
      if (!has(catId)) continue;
      let score = 0;
      for (const kw of kws) {
        if (keywordHit(hay, kw)) score += Math.max(2, Math.min(6, kw.trim().length));
      }
      if (score > bestScore) { bestScore = score; best = catId; }
    }
    if (best) return { id: best, auto: true };

    // 3) Eşleşme yoksa Diğer
    if (has('diger')) return { id: 'diger', auto: false };
    return { id: null, auto: false };
  }

  function parseReceipt(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
    const fullText = lines.join('\n');
    const total = detectReceiptTotal(lines);
    const date = detectReceiptDate(lines);
    const merchant = detectMerchant(lines);
    const cat = detectReceiptCategory(fullText, merchant);
    return {
      amount: total ? total.amount : null,
      date,
      merchant,
      category: cat.id,
      categoryAuto: cat.auto,
      lineCount: lines.length,
      rawText: fullText,
    };
  }

  /* ---------- Fiş okuma akışı ve arayüzü ---------- */

  function renderReceiptDialog({ previewUrl, status, percent = null, error = null, canRetry = false }) {
    const body = $('#receiptBody');
    if (!body) return;
    let html = '';
    if (previewUrl) html += `<div class="receipt-preview"><img src="${esc(previewUrl)}" alt="Fiş fotoğrafı önizlemesi"></div>`;
    if (error) {
      html += `<div class="receipt-err" role="alert">${esc(error)}</div>`;
      html += `<div class="receipt-actions">
        ${canRetry ? `<button type="button" class="btn primary block" id="receiptRetry">Başka Bir Fotoğraf Dene</button>` : ''}
        <button type="button" class="btn ghost block" data-close>Kapat</button>
      </div>`;
    } else {
      const indeterminate = percent == null;
      html += `<div class="receipt-box">
        <div class="receipt-bar ${indeterminate ? 'indeterminate' : ''}"><span ${indeterminate ? '' : `style="width:${Math.max(3, Math.min(100, percent))}%"`}></span></div>
        <div class="receipt-status"><span id="receiptStatusText">${esc(status || 'Hazırlanıyor')}</span>${indeterminate ? '' : `<span class="pct" id="receiptPct">%${percent}</span>`}</div>
      </div>
      <p class="receipt-hint" id="receiptHint">İlk kullanımda okuma motoru indirilir (~9 MB, bir kez). Sonraki fişler hızlı okunur ve internetsiz de çalışır.<br>Fotoğraf cihazından çıkmaz.</p>`;
    }
    body.innerHTML = html;
  }

  function updateReceiptProgress(status, percent) {
    const st = $('#receiptStatusText');
    const pct = $('#receiptPct');
    const bar = $('#receiptBody .receipt-bar');
    if (!st) return;
    st.textContent = status;
    if (percent == null) {
      if (bar && !bar.classList.contains('indeterminate')) { bar.classList.add('indeterminate'); bar.firstElementChild.removeAttribute('style'); }
      if (pct) pct.remove();
      return;
    }
    if (bar) {
      bar.classList.remove('indeterminate');
      bar.firstElementChild.style.width = `${Math.max(3, Math.min(100, percent))}%`;
    }
    if (!pct) {
      const row = st.parentElement;
      const s = document.createElement('span'); s.className = 'pct'; s.id = 'receiptPct'; row.appendChild(s);
    }
    const el = $('#receiptPct'); if (el) el.textContent = `%${percent}`;
    const hint = $('#receiptHint');
    if (hint && percent > 12) hint.innerHTML = 'Fotoğraf cihazından çıkmaz; tüm okuma bu telefonda yapılır.';
  }

  function cancelReceiptJob(silent = false) {
    const job = ocr.job;
    if (!job) return;
    job.cancelled = true;
    ocr.job = null;
    ocr.onProgress = null;
    if (job.objectUrl) { try { URL.revokeObjectURL(job.objectUrl); } catch (_) { /* yoksay */ } }
    if (!silent) closeSheet($('#receiptDialog'));
    if (job.busy) ocr.terminate();   // süren tanıma işlemini durdur
  }

  function openReceiptPicker() {
    const inp = $('#receiptFile');
    if (!inp) return;
    ignoreVisibilityUntil = Date.now() + 10 * 60 * 1000;
    inp.value = '';
    inp.click();
  }

  async function handleReceiptFile() {
    ignoreVisibilityUntil = 0;
    const inp = $('#receiptFile');
    const file = inp && inp.files && inp.files[0];
    if (inp) { try { inp.value = ''; } catch (_) { /* yoksay */ } }
    if (!file) return;
    if (!state.unlocked) return;   // kilitliyken fiş okuma başlatılmaz
    if (!/^image\//.test(file.type || '') && !/\.(jpe?g|png|heic|heif|webp|bmp)$/i.test(file.name || '')) {
      showToast('Lütfen bir fotoğraf seç (fişin fotoğrafı).', null, true);
      return;
    }
    if (file.size > 30 * 1024 * 1024) { showToast('Fotoğraf çok büyük (30 MB üstü).', null, true); return; }

    cancelReceiptJob(true);
    const job = { id: Date.now(), cancelled: false, objectUrl: URL.createObjectURL(file), busy: false };
    ocr.job = job;
    ocr._loadedOnce = !!ocr.worker;

    const dlg = $('#receiptDialog');
    $('#receiptTitle').textContent = 'Fiş Okunuyor';
    renderReceiptDialog({ previewUrl: job.objectUrl, status: 'Fotoğraf hazırlanıyor', percent: null });
    openSheet(dlg);
    await sleep(60);

    try {
      // 1) Görüntüyü hazırla
      if (job.cancelled) return;
      let canvas;
      try {
        canvas = await prepareReceiptCanvas(file);
      } catch (e) {
        throw Object.assign(new Error('image-decode'), { userMsg: 'Fotoğraf açılamadı. Farklı bir fotoğraf veya ekran görüntüsü dene.' });
      }
      if (job.cancelled) return;

      // 2) Motoru getir + oku
      job.busy = true;
      if (!ocr.worker && !ocr.workerPromise) {
        updateReceiptProgress(ocr._loadedOnce ? 'Okuma motoru hazırlanıyor' : 'Okuma motoru indiriliyor (ilk kullanımda ~1 dk)', null);
      }
      ocr.onProgress = (status, pct) => { if (!job.cancelled) updateReceiptProgress(status, pct); };
      let worker;
      try {
        worker = await ocr.getWorker();
      } catch (e) {
        throw Object.assign(new Error('ocr-load'), { userMsg: 'Okuma motoru yüklenemedi. İnternet bağlantını kontrol edip tekrar dene. (İlk kullanımda bir kez indirilir.)' });
      }
      if (job.cancelled) return;
      if (!ocr.onProgress) ocr.onProgress = (status, pct) => { if (!job.cancelled) updateReceiptProgress(status, pct); };

      updateReceiptProgress('Fiş okunuyor', null);
      let res;
      try {
        res = await worker.recognize(canvas);
      } catch (e) {
        if (job.cancelled) return;
        // Worker çökmüş olabilir; bir sonraki deneme için sıfırla
        ocr.terminate();
        throw Object.assign(new Error('ocr-fail'), { userMsg: 'Fiş okunamadı. Fotoğrafa daha yakından, iyi ışıkta ve düz çekilmiş bir kareyle tekrar dene.' });
      }
      job.busy = false;
      if (job.cancelled) return;
      const text = (res && res.data && res.data.text) || '';
      ocr.onProgress = null;

      const parsed = parseReceipt(text);
      ocr.job = null;
      ocr.onProgress = null;

      // 3) Sonucu göster → kayıt formunu önceden doldur
      const ocrInfo = { amount: parsed.amount, date: parsed.date, merchant: parsed.merchant, categoryAuto: parsed.categoryAuto };
      closeSheet(dlg);
      const url = job.objectUrl;
      job.objectUrl = null;
      if (url) { try { URL.revokeObjectURL(url); } catch (_) { /* yoksay */ } }
      if (!job.cancelled) {
        openTxSheet(null, {
          amount: parsed.amount,
          category: parsed.category,
          date: parsed.date,
          note: parsed.merchant || '',
          ocr: ocrInfo,
        });
        if (parsed.amount != null) showToast('Fiş okundu — bilgileri kontrol et');
        else showToast('Fiş okundu ama toplamı bulamadım; tutarı elle gir.', null, true);
      }
    } catch (err) {
      job.busy = false;
      if (job.cancelled) return;
      ocr.onProgress = null;
      renderReceiptDialog({ previewUrl: job.objectUrl, error: err.userMsg || 'Fiş okunamadı. Tekrar dene.', canRetry: err.message !== 'image-decode' });
    }
  }

  function retryReceipt() {
    // Hatadan sonra yeni bir fotoğraf seçtir
    cancelReceiptJob(true);
    closeSheet($('#receiptDialog'));
    openReceiptPicker();
  }

  /* ------------------------------------------------------------
     Olaylar
     ------------------------------------------------------------ */
  function wireEvents() {
    // Alt sekmeler + FAB
    $$('.tab').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
    const fab = $('#fab');
    if (fab) fab.addEventListener('click', () => openTxSheet(null));

    // Toast geri al
    const toastBtn = $('#toastBtn');
    if (toastBtn) toastBtn.addEventListener('click', () => {
      const a = toastAction;
      hideToast();
      if (a && typeof a.fn === 'function') a.fn();
    });

    // Görünüm içi tıklamalar (delege)
    const view = $('#view');
    view.addEventListener('click', async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;
      switch (act) {
        case 'month-prev': { const d = addMonths(state.month.y, state.month.m, -1); setMonth(d.y, d.m); break; }
        case 'month-next': { const d = addMonths(state.month.y, state.month.m, 1); setMonth(d.y, d.m); break; }
        case 'month-open': openMonthPicker(); break;
        case 'open-add': openTxSheet(null); break;
        case 'receipt-open': openReceiptPicker(); break;
        case 'quick-add-type': openTxSheet(null, { type: el.dataset.type === 'income' ? 'income' : 'expense' }); break;
        case 'quick-add': { const p = findQuickPick(el.dataset.key); if (p) quickAddFromPick(p); break; }
        case 'account-open': openAccount(el.dataset.key, el.dataset.label); break;
        case 'page-back': closeAccountPage(); break;
        case 'acc-add': {
          const g = state.page ? findAccountGroup(state.page.key) : null;
          const type = el.dataset.type === 'income' ? 'income' : 'expense';
          openTxSheet(null, {
            type,
            note: g ? g.label : (state.page ? state.page.label : ''),
            category: suggestedAccountCategory(g, type),
          });
          break;
        }
        case 'goto-accounts': {
          state.movMode = 'desc';
          state.movScope = 'all';
          state.expandedGroups.clear();
          saveUiPrefs();
          state.page = null;
          state.pageBack = null;
          state.tab = 'hareketler';
          renderView({ scroll: 0 });
          break;
        }
        case 'goto-tx': switchTab('hareketler'); break;
        case 'mov-mode': {
          const m = el.dataset.mode;
          if (MOV_MODES.includes(m) && state.movMode !== m) {
            state.movMode = m;
            state.expandedGroups.clear();
            saveUiPrefs();
            renderView({ scroll: 0 });
          }
          break;
        }
        case 'mov-scope': {
          const s = el.dataset.scope;
          if (MOV_SCOPES.includes(s) && state.movScope !== s) {
            state.movScope = s;
            state.expandedGroups.clear();
            saveUiPrefs();
            renderView({ scroll: 0 });
          }
          break;
        }
        case 'group-toggle': {
          const k = el.dataset.key;
          if (!k) break;
          if (state.expandedGroups.has(k)) state.expandedGroups.delete(k); else state.expandedGroups.add(k);
          const listEl = $('#movementsList');
          if (listEl) listEl.innerHTML = movementsListHTML();
          break;
        }
        case 'tx-edit': {
          const wrapEl = el.closest('.swipe');
          if (wrapEl && wrapEl.classList.contains('open')) { setSwipeOpen(wrapEl, false); break; }
          const t = store.data.transactions.find((x) => x.id === el.dataset.id);
          if (t) openTxSheet(t);
          break;
        }
        case 'tx-delete': deleteTransactionById(el.dataset.id); break;
        case 'backup-nudge-close': {
          try { localStorage.setItem(NUDGE_KEY, String(Date.now())); } catch (_) { /* yoksay */ }
          renderView();
          break;
        }
        case 'search-clear': {
          state.search = '';
          const inp = $('#searchInput');
          if (inp) { inp.value = ''; inp.focus(); }
          const listEl = $('#movementsList');
          if (listEl) listEl.innerHTML = movementsListHTML();
          el.hidden = true;
          break;
        }
        case 'tip-close': {
          try { localStorage.setItem(TIP_KEY, '1'); } catch (_) { /* yoksay */ }
          const tip = $('#installTip');
          if (tip) tip.remove();
          break;
        }
        case 'theme-set': {
          const t = el.dataset.theme;
          if (THEMES.includes(t) && store.data.settings.theme !== t) {
            store.data.settings.theme = t;
            store.save();
            applyTheme();
            renderView();
          }
          break;
        }
        case 'faceid-toggle': toggleFaceId(el); break;
        case 'pin-change': openPinDialog(); break;
        case 'lock-now': lockApp(); break;
        case 'cat-add': openCatDialog(el.dataset.type); break;
        case 'cat-del': deleteCategory(el.dataset.type, el.dataset.id); break;
        case 'backup-json': exportJson(); break;
        case 'backup-csv': exportCsv(); break;
        case 'restore-open': openRestorePicker(); break;
        case 'wipe-open': wipeAll(); break;
        default: break;
      }
    });

    // Arama + kayıt formu alanları (kişi/hesap, açıklama, ilgili hesap)
    view.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'searchInput') {
        state.search = e.target.value;
        const listEl = $('#movementsList');
        if (listEl) listEl.innerHTML = movementsListHTML();
        const clearBtn = $('#searchClear');
        if (clearBtn) clearBtn.hidden = !state.search;
      }
    });
    const noteInput = $('#txNote');
    if (noteInput) noteInput.addEventListener('input', () => { hideTxError(); renderAutoCatHint(); renderRelatedSuggestions(); });
    const descInput = $('#txDesc');
    if (descInput) descInput.addEventListener('input', () => { hideTxError(); renderAutoCatHint(); });
    const relatedInput = $('#txRelated');
    if (relatedInput) relatedInput.addEventListener('input', () => { hideTxError(); renderRelatedSuggestions(); });

    // Kaydırarak silme (liste, hesap sayfası, son hareketler)
    wireSwipeToDelete(view);
    wireRelatedSuggestions();

    // Kilit ekranı tıklamaları
    $('#lockBody').addEventListener('click', async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;
      if (act === 'enable-faceid') onOfferEnable(el);
      else if (act === 'skip-faceid') unlockApp();
      else if (act === 'face-unlock') tryFaceUnlock();
      else if (act === 'use-pin') setLockMode('unlock-pin');
      else if (act === 'use-faceid') setLockMode('unlock-face');
      else if (act === 'forgot-pin') {
        alert('PIN\'ini kimse kurtaramaz; PIN bu cihazda şifrelenmiş olarak saklanır.\n\nFace ID açıksa onunla girebilirsin. İkisine de erişemiyorsan uygulamanın verilerini silip yeniden kurman gerekir; bu durumda kayıtlar da silinir.');
      }
    });

    // Kayıt formu
    $('#txTypeSeg').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn');
      if (!b) return;
      if (draft.type !== b.dataset.type) {
        draft.type = b.dataset.type;
        draft.category = null;
        refreshOcrNoteAfterEdit('type');
        renderTypeSeg();
        renderCatChips();
        hideTxError();
      }
    });
    $('#txCats').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      draft.category = chip.dataset.cat;
      renderCatChips();
      hideTxError();
    });
    $('#txAmount').addEventListener('input', (e) => {
      const cleaned = e.target.value.replace(/[^0-9.,]/g, '').slice(0, 12);
      if (cleaned !== e.target.value) e.target.value = cleaned;
      hideTxError();
    });
    $('#txDate').addEventListener('change', (e) => {
      if (e.target.value) draft.date = e.target.value;
      hideTxError();
    });
    $('#txForm').addEventListener('submit', (e) => {
      e.preventDefault();
      saveTxFromForm();
    });
    $('#txDelete').addEventListener('click', deleteDraftTx);

    // Ay seçici
    $('#monthDialog').addEventListener('click', (e) => {
      const yb = e.target.closest('[data-year]');
      if (yb) {
        pickerYear = Math.min(2100, Math.max(2000, pickerYear + Number(yb.dataset.year)));
        renderMonthPicker();
        return;
      }
      const cell = e.target.closest('.month-cell');
      if (cell) {
        state.month = { y: pickerYear, m: Number(cell.dataset.m) };
        closeSheet($('#monthDialog'));
        renderView();
        return;
      }
      if (e.target.closest('#monthToday')) {
        const n = new Date();
        state.month = { y: n.getFullYear(), m: n.getMonth() };
        closeSheet($('#monthDialog'));
        renderView();
      }
    });

    // Kategori formu
    $('#catEmojis').addEventListener('click', (e) => {
      const b = e.target.closest('.emoji-btn');
      if (!b) return;
      catIcon = b.dataset.emoji;
      renderEmojiGrid();
    });
    $('#catName').addEventListener('input', () => { const el = $('#catErr'); if (el) el.hidden = true; });
    $('#catForm').addEventListener('submit', (e) => {
      e.preventDefault();
      saveCategoryFromForm();
    });

    // Yedekten geri yükleme
    const importFile = $('#importFile');
    if (importFile) {
      importFile.addEventListener('change', handleImportFile);
      importFile.addEventListener('cancel', () => { ignoreVisibilityUntil = 0; });
    }

    // Fişten ekleme
    const receiptFile = $('#receiptFile');
    if (receiptFile) {
      receiptFile.addEventListener('change', handleReceiptFile);
      receiptFile.addEventListener('cancel', () => { ignoreVisibilityUntil = 0; });
    }
    const receiptDialog = $('#receiptDialog');
    if (receiptDialog) {
      receiptDialog.addEventListener('cancel', () => { cancelReceiptJob(true); });
      receiptDialog.addEventListener('close', () => { if (ocr.job) cancelReceiptJob(true); });
      receiptDialog.addEventListener('click', (e) => {
        if (e.target.closest('#receiptCancel') || e.target.closest('#receiptClose')) { cancelReceiptJob(); return; }
        if (e.target.closest('#receiptRetry')) { retryReceipt(); return; }
        if (e.target === receiptDialog && ocr.job) cancelReceiptJob();
        else if (e.target.closest('[data-close]') && ocr.job) cancelReceiptJob(true);
      });
    }

    // Tema değişince (sistem teması) durum çubuğu rengini güncelle
    if (mqDark.addEventListener) mqDark.addEventListener('change', applyTheme);

    // Otomatik kilit: uygulamadan uzun süre ayrılınca kilitle
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = 0;
      if (Date.now() < ignoreVisibilityUntil) { ignoreVisibilityUntil = 0; return; }
      if (state.unlocked && away >= LOCK_AFTER_MS && !faceBusy && !faceToggleBusy) lockApp();
    });
    window.addEventListener('focus', () => { if (ignoreVisibilityUntil) ignoreVisibilityUntil = 0; });
  }

  /* ------------------------------------------------------------
     Başlat
     ------------------------------------------------------------ */
  function init() {
    store.load();
    loadUiPrefs();
    applyTheme();
    auth = loadAuth();

    $$('dialog.sheet').forEach(wireSheet);
    wireEvents();

    const lock = $('#lockScreen'), app = $('#app');
    if (lock) lock.hidden = false;
    if (app) app.hidden = true;

    platformAvailable();
    if ('serviceWorker' in navigator && window.isSecureContext) {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* yoksay */ });
    }

    if (!window.isSecureContext || !window.crypto || !crypto.subtle) {
      lockNotice = 'Bu uygulama güvenli bağlantı (HTTPS) üzerinden açılmalıdır.';
    }
    if (!auth) setLockMode('setup');
    else enterUnlock();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
