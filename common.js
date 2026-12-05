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
function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
function groupWhen(g) {
  return `${WEEKDAYS[g.weekday]} <bdi dir="ltr">${esc(g.start)} - ${esc(g.end)}</bdi>` + (g.week ? ` • الأسبوع ${g.week}` : '');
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

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
