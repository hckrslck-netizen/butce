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
  const APP_VERSION = '1.0.0';
  const PBKDF2_ITER = 150000;
  const MAX_AMOUNT = 999999999;           // kuruş: 9.999.999,99 ₺
  const MAX_NOTE = 120;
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
  };
  function icon(name, cls = '') {
    return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }

  /* ------------------------------------------------------------
     Küçük yardımcılar
     ------------------------------------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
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
      if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) continue;
      if (!parseISO(t.date)) continue;
      let id = typeof t.id === 'string' && t.id ? t.id.slice(0, 64) : uid();
      if (ids.has(id)) id = uid();
      ids.add(id);
      let category = typeof t.category === 'string' ? t.category : '';
      if (!catIds[type].has(category)) {
        const fallback = categories[type].find((c) => c.id === 'diger' || c.id === 'diger-gelir') || categories[type][categories[type].length - 1];
        category = fallback.id;
      }
      const note = typeof t.note === 'string' ? t.note.trim().slice(0, MAX_NOTE) : '';
      const createdAt = Number.isFinite(Number(t.createdAt)) ? Number(t.createdAt) : Date.now();
      out.push({ id, type, amount, category, note, date: t.date, createdAt });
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
    unlocked: false,
    scroll: { ozet: 0, hareketler: 0, ayarlar: 0 },
  };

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

  function txRowHTML(t, showDate = false) {
    const c = catOf(t.type, t.category);
    const sign = t.type === 'income' ? '+' : '−';
    const sub = [showDate ? dateLabel(t.date) : '', t.note].filter(Boolean).join(' · ');
    return `<button type="button" class="tx" data-act="tx-edit" data-id="${esc(t.id)}">
      <span class="tx-ic ${t.type}" aria-hidden="true">${esc(c.icon)}</span>
      <span class="tx-main">
        <span class="tx-title">${esc(c.name)}</span>
        ${sub ? `<span class="tx-sub">${esc(sub)}</span>` : ''}
      </span>
      <span class="tx-amt ${t.type}">${sign}${fmtAmount(t.amount)}</span>
    </button>`;
  }

  /* ------------------------------------------------------------
     Özet sekmesi
     ------------------------------------------------------------ */
  function renderSummary() {
    const { y, m } = state.month;
    const list = monthTx(y, m);
    const t = totalsOf(list);
    const recent = sortTxDesc(list).slice(0, 3);

    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    let tipDismissed = false;
    try { tipDismissed = localStorage.getItem(TIP_KEY) === '1'; } catch (_) { /* yoksay */ }
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
    const showTip = !standalone && !tipDismissed && isIOS;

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
        <div class="stat">
          <div class="stat-top"><span class="stat-ic income">${icon('up')}</span><span class="stat-label">Gelir</span></div>
          <div class="stat-amount income">${fmtAmount(t.income)}</div>
          <div class="stat-sub">${t.inc} kayıt</div>
        </div>
        <div class="stat">
          <div class="stat-top"><span class="stat-ic expense">${icon('down')}</span><span class="stat-label">Gider</span></div>
          <div class="stat-amount expense">${fmtAmount(t.expense)}</div>
          <div class="stat-sub">${t.exp} kayıt</div>
        </div>
      </div>
      <button type="button" class="btn primary block btn-add" data-act="open-add">${icon('plus')}<span>Yeni Kayıt Ekle</span></button>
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
              <div class="empty-sub">İlk gelir veya giderini eklemek için yukarıdaki <strong>Yeni Kayıt Ekle</strong> düğmesine dokun.</div>
            </div></div>`}
      </section>`;
  }

  /* ------------------------------------------------------------
     Hareketler sekmesi
     ------------------------------------------------------------ */
  function renderMovements() {
    return `<header class="top"><h1>Hareketler</h1></header>
      ${monthNavHTML()}
      <div class="search">
        ${icon('search')}
        <input id="searchInput" class="search-input" type="search" placeholder="Açıklama veya kategori ara" value="${esc(state.search)}" autocomplete="off" autocorrect="off" enterkeyhint="search" aria-label="Ara">
        <button type="button" class="icon-btn search-clear" id="searchClear" data-act="search-clear" aria-label="Aramayı temizle" ${state.search ? '' : 'hidden'}>${icon('x')}</button>
      </div>
      <div id="movementsList" class="movements-list">${movementsListHTML()}</div>`;
  }

  function filteredMonthTx() {
    const { y, m } = state.month;
    let list = sortTxDesc(monthTx(y, m));
    const q = norm(state.search.trim());
    if (q) {
      list = list.filter((t) => {
        const c = catOf(t.type, t.category);
        return norm(c.name).includes(q)
          || norm(t.note).includes(q)
          || norm(t.type === 'income' ? 'gelir' : 'gider').includes(q);
      });
    }
    return list;
  }

  function movementsListHTML() {
    const list = filteredMonthTx();
    const { y, m } = state.month;
    if (!list.length) {
      if (state.search.trim()) {
        return `<div class="list-card"><div class="empty">
          <div class="empty-ic" aria-hidden="true">🔍</div>
          <div class="empty-title">Sonuç bulunamadı</div>
          <div class="empty-sub">“${esc(state.search.trim())}” ile eşleşen bir kayıt yok. Farklı bir kelime dene.</div>
        </div></div>`;
      }
      return `<div class="list-card"><div class="empty">
        <div class="empty-ic" aria-hidden="true">🧾</div>
        <div class="empty-title">${MONTHS[m]} ${y} için kayıt yok</div>
        <div class="empty-sub">Yeni bir gelir veya gider eklemek için + düğmesine dokun.</div>
        <button type="button" class="btn primary" data-act="open-add">${icon('plus')}<span>Kayıt Ekle</span></button>
      </div></div>`;
    }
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
        <div class="card-title">Yedekleme</div>
        <button type="button" class="row row-btn" data-act="backup-json">
          <div class="row-main"><div class="row-label">Yedek al</div><div class="row-sub">Tüm kayıtları tek dosyada sakla (JSON)</div></div>
          <span class="chev">${icon('chevR')}</span>
        </button>
        <button type="button" class="row row-btn" data-act="backup-csv">
          <div class="row-main"><div class="row-label">CSV olarak dışa aktar</div><div class="row-sub">Excel veya Google E-Tablolar için</div></div>
          <span class="chev">${icon('chevR')}</span>
        </button>
        <button type="button" class="row row-btn" data-act="restore-open">
          <div class="row-main"><div class="row-label">Yedekten geri yükle</div><div class="row-sub">Daha önce aldığın JSON yedeğini yükle</div></div>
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
    const prevY = window.scrollY;
    if (state.tab === 'ozet') view.innerHTML = renderSummary();
    else if (state.tab === 'hareketler') view.innerHTML = renderMovements();
    else view.innerHTML = renderSettings();
    const fab = $('#fab');
    if (fab) fab.hidden = state.tab === 'ayarlar';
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
    if (tab === state.tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    state.scroll[state.tab] = window.scrollY;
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
  let draft = { id: null, type: 'expense', category: null, date: '', note: '' };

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

  function renderTypeSeg() {
    $$('#txTypeSeg .seg-btn').forEach((b) => {
      const on = b.dataset.type === draft.type;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const box = $('.amount-box');
    if (box) box.dataset.type = draft.type;
  }

  function renderCatChips() {
    const wrap = $('#txCats');
    if (!wrap) return;
    const cats = store.data.categories[draft.type] || [];
    wrap.innerHTML = cats.map((c) => `<button type="button" class="chip ${draft.category === c.id ? 'on' : ''}" data-cat="${esc(c.id)}" aria-pressed="${draft.category === c.id}"><span class="chip-emoji" aria-hidden="true">${esc(c.icon)}</span><span class="chip-name">${esc(c.name)}</span></button>`).join('');
  }

  function openTxSheet(tx) {
    const dlg = $('#txDialog');
    if (!dlg) return;
    if (tx) {
      draft = { id: tx.id, type: tx.type, category: tx.category, date: parseISO(tx.date) ? tx.date : todayISO(), note: tx.note || '' };
      $('#txTitle').textContent = 'Kaydı Düzenle';
      $('#txSave').textContent = 'Değişiklikleri Kaydet';
      $('#txDelete').hidden = false;
      $('#txAmount').value = fmtInput(tx.amount);
    } else {
      draft = { id: null, type: 'expense', category: null, date: todayISO(), note: '' };
      $('#txTitle').textContent = 'Yeni Kayıt';
      $('#txSave').textContent = 'Kaydet';
      $('#txDelete').hidden = true;
      $('#txAmount').value = '';
    }
    $('#txNote').value = draft.note;
    $('#txDate').value = draft.date;
    hideTxError();
    renderTypeSeg();
    renderCatChips();
    const body = $('#txDialog .sheet-body');
    if (body) body.scrollTop = 0;
    openSheet(dlg);
  }

  function finishTxSheet(dateStr) {
    closeSheet($('#txDialog'));
    const parts = dateStr.split('-').map(Number);
    if (parts.length === 3) state.month = { y: parts[0], m: parts[1] - 1 };
    renderView();
  }

  function saveTxFromForm() {
    const amountRaw = $('#txAmount').value;
    const cents = parseAmount(amountRaw);
    if (cents == null || cents <= 0) {
      showTxError(amountRaw.trim() ? 'Geçerli bir tutar gir (ör. 125,50).' : 'Bir tutar gir.');
      $('#txAmount').focus();
      return;
    }
    if (cents > MAX_AMOUNT) { showTxError('Tutar çok büyük. En fazla 9.999.999,99 ₺ girebilirsin.'); return; }
    const cats = store.data.categories[draft.type] || [];
    if (!draft.category || !cats.some((c) => c.id === draft.category)) { showTxError('Bir kategori seç.'); return; }
    const dateVal = $('#txDate').value;
    if (!parseISO(dateVal)) { showTxError('Geçerli bir tarih seç.'); return; }
    const note = $('#txNote').value.trim().slice(0, MAX_NOTE);

    if (draft.id) {
      const t = store.data.transactions.find((x) => x.id === draft.id);
      if (!t) { closeSheet($('#txDialog')); showToast('Kayıt bulunamadı.'); renderView(); return; }
      const prev = Object.assign({}, t);
      Object.assign(t, { type: draft.type, amount: cents, category: draft.category, date: dateVal, note });
      if (!store.save()) { Object.assign(t, prev); showTxError('Kayıt yapılamadı. Cihazda yer kalmamış olabilir.'); return; }
      finishTxSheet(dateVal);
      showToast('Kayıt güncellendi');
    } else {
      if (store.data.transactions.length >= MAX_TXS) { showTxError('Kayıt sınırına ulaşıldı.'); return; }
      const t = { id: uid(), type: draft.type, amount: cents, category: draft.category, note, date: dateVal, createdAt: Date.now() };
      store.data.transactions.push(t);
      if (!store.save()) { store.data.transactions.pop(); showTxError('Kayıt yapılamadı. Cihazda yer kalmamış olabilir.'); return; }
      finishTxSheet(dateVal);
      showToast('Kayıt eklendi');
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
      const note = $('#backupNote');
      if (note) note.textContent = `Son yedek: ${dateTimeLabel(store.data.lastBackupAt)}`;
      showToast(res === 'shared' ? 'Yedek hazırlandı' : 'Yedek indirildi');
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
    const rows = [['Tarih', 'Tür', 'Kategori', 'Açıklama', 'Tutar (₺)']];
    const list = sortTxDesc(store.data.transactions).reverse();
    for (const t of list) {
      const c = catOf(t.type, t.category);
      const amount = (t.type === 'income' ? '' : '-') + Math.floor(t.amount / 100) + ',' + pad2(t.amount % 100);
      rows.push([t.date, t.type === 'income' ? 'Gelir' : 'Gider', c.name, t.note || '', amount]);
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
        case 'goto-tx': switchTab('hareketler'); break;
        case 'tx-edit': {
          const t = store.data.transactions.find((x) => x.id === el.dataset.id);
          if (t) openTxSheet(t);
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

    // Arama
    view.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'searchInput') {
        state.search = e.target.value;
        const listEl = $('#movementsList');
        if (listEl) listEl.innerHTML = movementsListHTML();
        const clearBtn = $('#searchClear');
        if (clearBtn) clearBtn.hidden = !state.search;
      }
    });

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
