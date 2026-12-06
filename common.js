// =============================================================
//  مشترك بين صفحات الطالب والدكتور والمشرف
// =============================================================

// الاتصال: إذا فاضي بيستخدم السيرفر المحلي (نفس العنوان). عند النشر: رابط Supabase ومفتاحه العام
const CONFIG = {
  SUPABASE_URL: location.hostname === 'localhost' || location.hostname === '127.0.0.1' ? '' : 'https://pmwvxwcnzzrlijklaehf.supabase.co',
  // المفتاح العام (anon): آمن بالمتصفح، لأن الزائر ما بيقدر يستدعي غير دوال الواجهة
  SUPABASE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBtd3Z4d2NuenpybGlqa2xhZWhmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NjUxNzEsImV4cCI6MjExMjA0MTE3MX0.f2KMDM9oduGIwdAs7Gjtxf10rm9uOQoRP30WvwW4sOE'
};

async function rpc(name, args = {}) {
  const url = CONFIG.SUPABASE_URL ? `${CONFIG.SUPABASE_URL}/rest/v1/rpc/${name}` : `/rpc/${name}`;
  const headers = { 'Content-Type': 'application/json' };
  if (CONFIG.SUPABASE_KEY) { headers.apikey = CONFIG.SUPABASE_KEY; headers.Authorization = 'Bearer ' + CONFIG.SUPABASE_KEY; }
  try {
    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(args) });
    const data = await r.json();
    if (!r.ok && !('ok' in data)) return { ok: false, error: 'server', msg: 'حدث خطأ في الخادم. يُرجى المحاولة مجدداً.' };
    return data;
  } catch (e) {
    return { ok: false, error: 'network', msg: 'لا يوجد اتصال بالإنترنت. يُرجى التحقق من الاتصال والمحاولة مجدداً.' };
  }
}

// تخزين بالجهاز (localStorage، وبديل بالكوكيز إذا انمسح)
const store = {
  get(k) {
    try { const v = localStorage.getItem(k); if (v !== null) return v; } catch (e) {}
    const m = document.cookie.match(new RegExp('(?:^|; )' + k + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  },
  set(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
    document.cookie = `${k}=${encodeURIComponent(v)}; max-age=31536000; path=/; SameSite=Lax`;
  },
  del(k) {
    try { localStorage.removeItem(k); } catch (e) {}
    document.cookie = `${k}=; max-age=0; path=/`;
  },
  json(k, fallback) { try { return JSON.parse(store.get(k)) ?? fallback; } catch (e) { return fallback; } }
};

// رمز الجهاز: ثابت لهالمتصفح
function deviceId() {
  let id = store.get('device_id');
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(16) + Math.random().toString(16).slice(2));
    store.set('device_id', id);
  }
  return id;
}

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const ICONS = {
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  users: '<path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="8" r="3.5"/><path d="M20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 4.65a3.5 3.5 0 0 1 0 6.7"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8.5 3 8.5H3S6 15 6 8"/><path d="M10.3 20a1.94 1.94 0 0 0 3.4 0"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  hourglass: '<path d="M6 2h12M6 22h12M7 2v4a5 5 0 0 0 10 0V2M7 22v-4a5 5 0 0 1 10 0v4"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
};
const icon = n => `<svg class="i" viewBox="0 0 24 24">${ICONS[n]}</svg>`;
const initials = name => String(name || '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join(' ');
function empty(text, ic = 'inbox') { return `<div class="empty">${icon(ic)}${text}</div>`; }

function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
function groupWhen(g) {
  return `${WEEKDAYS[g.weekday]} <bdi dir="ltr">${esc(g.start)} - ${esc(g.end)}</bdi>` + (g.week ? ` • الأسبوع ${g.week}` : '')
    + (g.room ? ` • <span class="room">${esc(g.room)}</span>` : '');
}
function fmtDate(d) {
  try { return new Date(d).toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return d; }
}
function fmtTime(d) {
  try { return new Date(d).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
}

// رسالة صغيرة أسفل الشاشة
function toast(msg, kind = 'info') {
  let box = $('#toasts');
  if (!box) { box = h('<div id="toasts" aria-live="polite"></div>'); document.body.appendChild(box); }
  const t = h(`<div class="toast ${kind}">${esc(msg)}</div>`);
  box.appendChild(t);
  setTimeout(() => t.classList.add('out'), 3800);
  setTimeout(() => t.remove(), 4300);
}

// زر بيصير "جاري..." خلال الطلب
async function busy(btn, fn) {
  if (!btn) return fn();
  const label = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin"></span>';
  try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = label; }
}

// متصفح داخلي (تلغرام، واتساب، فيسبوك، إنستغرام)
function inAppBrowser() {
  const ua = navigator.userAgent || '';
  return /Telegram|WhatsApp|FBAN|FBAV|Instagram|Line\/|Snapchat/i.test(ua) || (window.TelegramWebview !== undefined);
}
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
function isIOS() { return /iPhone|iPad|iPod/i.test(navigator.userAgent); }

// ---------- الوضع الداكن ----------
function isDark() {
  const t = document.documentElement.dataset.theme;
  return t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
}
function syncThemeColor() {
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = isDark() ? '#0b1211' : '#0c7a69';
}
(function themeButton() {
  const bar = document.querySelector('.top .wrap'); if (!bar) return;
  const b = document.createElement('button');
  b.className = 'iconbtn themebtn'; b.type = 'button';
  b.title = 'الوضع الداكن / الفاتح'; b.setAttribute('aria-label', 'تبديل الوضع الداكن');
  b.innerHTML = '<svg class="i moon" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
              + '<svg class="i sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  b.onclick = () => {
    const next = isDark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = next; store.set('theme', next); syncThemeColor();
  };
  const holder = document.createElement('div'); holder.className = 'topbtns';
  const who = bar.querySelector('.who');
  bar.insertBefore(holder, who || null);
  holder.appendChild(b); if (who) holder.appendChild(who);
  syncThemeColor();
})();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
