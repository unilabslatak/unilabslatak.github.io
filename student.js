// صفحة الطالب
const DEVICE = deviceId();
let TOKEN = store.get('stu_token');
let CAT = null, ME = null, HOLD = null, pollTimer = null, installEvent = null;

if (inAppBrowser()) $('#inapp').hidden = false;

// ---------- الباركود من رابط (إذا صوّره بكاميرا الجوال العادية) ----------
function payloadFrom(text) {
  const t = String(text || '').trim();
  const m = t.match(/[#&?]s=([^&#\s]+)/);
  return m ? decodeURIComponent(m[1]) : t;
}

// ---------- الدخول والتسجيل ----------
function authTab(which) {
  $('#tLogin').classList.toggle('on', which === 'login'); $('#tReg').classList.toggle('on', which === 'reg');
  $('#loginForm').hidden = which !== 'login'; $('#regForm').hidden = which !== 'reg';
}
$('#tLogin').onclick = () => authTab('login');
$('#tReg').onclick = () => authTab('reg');
const showErr = (el, r) => { $(el).hidden = false; $(el).textContent = r.msg || 'حدث خطأ.'; };

$('#loginForm').onsubmit = async e => {
  e.preventDefault(); $('#lMsg').hidden = true;
  const r = await busy(e.submitter, () => rpc('student_login', {
    p_name: $('#lName').value, p_password: $('#lPass').value, p_device: DEVICE, p_uni_id: $('#lUni').value || null }));
  if (r.error === 'need_uni_id') { $('#lUniBox').hidden = false; $('#lUni').focus(); return showErr('#lMsg', r); }
  if (!r.ok) return showErr('#lMsg', r);
  await signedIn(r.token);
};

$('#regForm').onsubmit = async e => {
  e.preventDefault(); $('#rMsg').hidden = true;
  const r = await busy(e.submitter, () => rpc('student_register', {
    p_name: $('#rName').value, p_password: $('#rPass').value, p_specialty: Number($('#rSpec').value),
    p_year: Number($('#rYear').value), p_device: DEVICE, p_uni_id: $('#rUni').value || null }));
  if (r.error === 'need_uni_id') { $('#rUniBox').hidden = false; $('#rUni').focus(); return; }
  if (!r.ok) return showErr('#rMsg', r);
  toast('تم إنشاء حسابك', 'ok');
  await signedIn(r.token);
};

async function signedIn(token) {
  TOKEN = token; store.set('stu_token', token);
  if (HOLD) {   // كان صوّر قبل ما يدخل
    const r = await rpc('claim_hold', { p_token: TOKEN, p_hold: HOLD, p_device: DEVICE });
    HOLD = null; sessionStorage.removeItem('hold');
    $('#holdMsg').hidden = true;
    openScanResult(r);
  }
  await loadMe();
}

function logout() {
  rpc('student_logout', { p_token: TOKEN });
  TOKEN = null; store.del('stu_token'); ME = null;
  showAuth();
}

function showAuth() {
  $('#mainView').hidden = true; $('#authView').hidden = false; $('#who').hidden = true; document.body.classList.remove('has-nav');
  if (pollTimer) clearInterval(pollTimer);
}

// ---------- حساب الطالب ----------
async function loadMe() {
  const r = await rpc('student_me', { p_token: TOKEN });
  if (!r.ok) {
    if (r.error === 'auth') { store.del('stu_token'); TOKEN = null; showAuth(); }
    else toast(r.msg, 'err');
    return;
  }
  ME = r;
  $('#authView').hidden = true; $('#mainView').hidden = false; document.body.classList.add('has-nav');
  $('#who').hidden = false;
  $('#who').innerHTML = `<span class="chip"><span>${esc(ME.student.name.split(/\s+/)[0])}</span><span class="avatar">${esc(initials(ME.student.name))}</span></span><button class="iconbtn" id="logoutBtn" title="تسجيل الخروج" aria-label="تسجيل الخروج">${icon('logout')}</button>`;
  $('#logoutBtn').onclick = () => { if (confirm('هل تريد تسجيل الخروج من حسابك على هذا الجهاز؟')) logout(); };
  $('#pendingMsg').hidden = ME.student.status !== 'pending';
  $('#announcements').innerHTML = ME.announcements.slice(0, 3).map(a =>
    `<div class="msg info ann">${icon('bell')}<div><b>إعلان${a.subject_id ? ' • ' + esc(subjectName(a.subject_id)) : ''}</b><br>${esc(a.body)}</div></div>`).join('');
  renderSubjects(); renderAttendance(); renderRepeats(); maybeInstall();
}

function subjectName(id) { return (CAT?.subjects.find(s => s.id === id) || {}).name || ''; }

async function loadCatalog() {
  const r = await rpc('catalog');
  if (r.specialties) {
    CAT = r;
    $('#rSpec').innerHTML = '<option value="">اختر</option>' + CAT.specialties.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  }
}

// العدادات بس (صغيرة جداً)، والكتالوج كامل بيرجع ينجاب إذا انضافت مادة أو فئة
let COUNTS_VER = null;
async function refreshCounts() {
  const r = await rpc('group_counts', { p_ver: COUNTS_VER });
  if (!r.ver || r.same) return;
  COUNTS_VER = r.ver;
  for (const [sid, state, groups] of r.s) {
    const s = CAT.subjects.find(x => x.id === sid);
    if (!s || groups.some(([gid]) => !s.groups.find(g => g.id === gid))) { await loadCatalog(); break; }
    s.state = state;
    for (const [gid, lim, taken] of groups) { const g = s.groups.find(x => x.id === gid); g.limit = lim; g.taken = taken; }
  }
  renderSubjects();
}

function mySubjects() {
  if (!CAT || !ME) return [];
  const st = ME.student;
  return CAT.subjects.filter(s => s.specialties.includes(st.specialty_id) && s.study_year === st.year);
}

const STATE_TXT = { not_yet: 'الحجز لم يفتح بعد', open: 'الحجز مفتوح', closed: 'الحجز مغلق', locked: 'المادة مثبتة' };

function renderSubjects() {
  const box = $('#subjects');
  const subs = mySubjects();
  if (!subs.length) { box.innerHTML = '<div class="card">' + empty('لا توجد مواد لتخصصك وسنتك في هذا الفصل حتى الآن.', 'calendar') + '</div>'; return; }
  box.innerHTML = '';
  for (const s of subs) {
    const b = ME.bookings.find(x => x.subject_id === s.id);
    const rep = ME.repeats.find(x => x.subject_id === s.id);
    const el = h(`<div class="subject"><div class="subject-head"><h3>${esc(s.name)}</h3>
      <span class="badge ${s.state === 'open' ? 'ok' : s.state === 'locked' ? 'info' : s.state === 'closed' ? 'bad' : 'warn'}">${STATE_TXT[s.state]}</span></div></div>`);
    if (s.state === 'not_yet' && s.booking_open_at) el.appendChild(h(`<p class="meta">${icon('clock')}يُفتح الحجز ${esc(fmtDate(s.booking_open_at))} الساعة ${esc(fmtTime(s.booking_open_at))}</p>`));
    if (s.state === 'open' && s.booking_close_at) el.appendChild(h(`<p class="meta">${icon('clock')}يُغلق الحجز ${esc(fmtDate(s.booking_close_at))} الساعة ${esc(fmtTime(s.booking_close_at))}</p>`));

    if (rep) {
      el.appendChild(h('<div class="msg info">أنت مسجل معيداً في هذه المادة، ويمكنك حضور أي فئة دون حجز.</div>'));
    } else if (s.state === 'locked' || s.state === 'closed') {
      el.appendChild(b ? h(`<div class="mygroup"><span class="ico">${icon('users')}</span><div><b>فئتك: ${esc(b.label)}</b><span class="small">${groupWhen(b)}</span></div></div>`)
                       : h('<div class="msg warn">ليس لديك فئة في هذه المادة. يُرجى مراجعة المشرف.</div>'));
    } else {
      if (b) el.appendChild(h(`<div class="mygroup"><span class="ico">${icon('check')}</span><div><b>حجزت ${esc(b.label)}</b><span class="small muted">يمكنك التبديل إلى فئة أخرى حتى إغلاق الحجز.</span></div></div>`));
      if (s.soft_cap && s.groups.some(g => g.limit < g.capacity))
        el.appendChild(h(`<p class="muted small">تُغلق كل فئة عند ${s.soft_cap} طالباً، وتُفتح المقاعد الإضافية عند بلوغ ${s.unlock_count} فئات أخرى ${s.unlock_at} طالباً.</p>`));
      const grid = h('<div class="slots"></div>');
      for (const g of s.groups) {
        const left = g.limit - g.taken, full = left <= 0, mine = b && b.group_id === g.id;
        const btn = h(`<button class="slot ${mine ? 'mine' : ''} ${full ? 'full' : left <= 3 ? 'low' : ''}" ${(s.state !== 'open' || (full && !mine)) ? 'disabled' : ''}>
          ${mine ? `<span class="check">${icon('check')}</span>` : ''}<b>${esc(g.label)}</b><span class="when">${groupWhen(g)}</span>
          <div class="bar"><i style="width:${Math.min(100, Math.round(g.taken / g.limit * 100))}%"></i></div>
          <span class="seats"><span>${mine ? 'فئتك' : full ? 'ممتلئة' : 'متبقٍّ ' + left}</span><span class="muted">${g.taken}/${g.limit}</span></span></button>`);
        if (!mine) btn.onclick = () => book(s, g, b);
        grid.appendChild(btn);
      }
      el.appendChild(grid);
      if (b && s.state === 'open') {
        const c = h('<button class="danger sm" style="margin-top:12px">إلغاء الحجز</button>');
        c.onclick = async () => {
          if (!confirm('هل تريد إلغاء حجزك في هذه المادة؟')) return;
          const r = await rpc('cancel_booking', { p_token: TOKEN, p_subject: s.id });
          r.ok ? toast('تم إلغاء الحجز') : toast(r.msg, 'err'); refresh();
        };
        el.appendChild(c);
      }
    }
    box.appendChild(el);
  }
}

async function book(s, g, old) {
  const q = old ? `التبديل من ${old.label} إلى ${g.label}؟` : `حجز ${g.label} في مادة ${s.name}؟`;
  if (!confirm(q + '\n' + WEEKDAYS[g.weekday] + ' ' + g.start + ' - ' + g.end)) return;
  const r = await rpc('book', { p_token: TOKEN, p_group: g.id });
  if (r.ok) toast(r.swapped ? 'تم التبديل' : 'تم الحجز', 'ok'); else toast(r.msg, 'err');
  refresh();
}

async function refresh() { await loadCatalog(); await loadMe(); }

function renderAttendance() {
  const a = ME.attendance;
  if (!a.length) { $('#attendance').innerHTML = empty('لا يوجد حضور مسجل بعد.', 'calendar'); return; }
  const ST = { present: ['حاضر', 'ok'], pending: ['بانتظار الدكتور', 'warn'], rejected: ['مرفوض', 'bad'] };
  $('#attendance').innerHTML = '<ul class="list">' + a.map(x => `<li><div class="grow"><b>${esc(x.subject)}</b>
    <div class="muted small">${esc(fmtDate(x.date))} • ${esc(x.group)} • ${x.method === 'scan' ? 'بالتصوير ' + esc(fmtTime(x.at)) : 'سجّله الدكتور'}
    ${x.kind === 'other_group' ? ' • فئة أخرى' : x.kind === 'repeat' ? ' • معيد' : ''}</div></div>
    <span class="badge ${ST[x.status][1]}">${ST[x.status][0]}</span></li>`).join('') + '</ul>';
}

function renderRepeats() {
  const st = ME.student;
  $('#repeats').innerHTML = ME.repeats.length ? '<ul class="list">' + ME.repeats.map(r =>
    `<li><div class="grow">${esc(r.subject)}</div><button class="danger sm" data-rm="${r.subject_id}">إزالة</button></li>`).join('') + '</ul>'
    : empty('لا توجد لديك مواد معادة.');
  $$('#repeats [data-rm]').forEach(b => b.onclick = async () => {
    const r = await rpc('set_repeat', { p_token: TOKEN, p_subject: Number(b.dataset.rm), p_on: false });
    r.ok ? refresh() : toast(r.msg, 'err');
  });
  const options = (CAT?.subjects || []).filter(s => s.specialties.includes(st.specialty_id)
    && !ME.repeats.some(r => r.subject_id === s.id) && !ME.bookings.some(b => b.subject_id === s.id));
  $('#repeatSel').innerHTML = '<option value="">اختر المادة</option>' +
    options.map(s => `<option value="${s.id}">${esc(s.name)} (السنة ${s.study_year})</option>`).join('');
}
$('#repeatAdd').onclick = async () => {
  const id = Number($('#repeatSel').value); if (!id) return;
  const r = await rpc('set_repeat', { p_token: TOKEN, p_subject: id, p_on: true });
  r.ok ? (toast('تمت إضافة المادة', 'ok'), refresh()) : toast(r.msg, 'err');
};

$$('.tabs [data-tab]').forEach(b => b.onclick = () => {
  $$('.tabs [data-tab]').forEach(x => x.classList.toggle('on', x === b));
  ['subjects', 'attendance', 'repeats'].forEach(t => $('#tab-' + t).hidden = t !== b.dataset.tab);
});

// ---------- التثبيت كتطبيق ----------
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; maybeInstall(); });
function maybeInstall() {
  if (isStandalone() || store.get('install_later') === '1' || !ME) return;
  if (isIOS()) { $('#installBox').hidden = false; $('#iosSteps').hidden = false; }
  else if (installEvent) { $('#installBox').hidden = false; $('#installBtn').hidden = false; }
}
$('#installBtn').onclick = async () => { installEvent.prompt(); await installEvent.userChoice; $('#installBox').hidden = true; };
$('#installLater').onclick = () => { store.set('install_later', '1'); $('#installBox').hidden = true; };

// ---------- التصوير ----------
let scanner = null, scanning = false;
$('#scanBtn').onclick = openScanner;
$('#scanClose').onclick = closeScanner;

async function openScanner() {
  $('#scanModal').hidden = false; $('#scanResult').hidden = true; $('#camErr').hidden = true; $('#reader').hidden = false;
  if (!window.Html5Qrcode) { camError('تعذّر تحميل قارئ الباركود. يُرجى التحقق من الاتصال بالإنترنت.'); return; }
  scanner = scanner || new Html5Qrcode('reader');
  scanning = false;
  try {
    await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 240 } }, onDecoded, () => {});
  } catch (e) {
    camError('تعذّر فتح الكاميرا. يُرجى السماح للموقع باستخدام الكاميرا من إعدادات المتصفح ثم المحاولة مجدداً.');
  }
}
function camError(t) { $('#camErr').hidden = false; $('#camErr').textContent = t; }
async function closeScanner() {
  try { if (scanner?.isScanning) await scanner.stop(); } catch (e) {}
  $('#scanModal').hidden = true;
}
async function onDecoded(text) {
  if (scanning) return; scanning = true;
  try { await scanner.stop(); } catch (e) {}
  $('#reader').hidden = true;
  showResult('<span class="spin"></span>', '');
  const r = await rpc('scan', { p_token: TOKEN, p_payload: payloadFrom(text), p_device: DEVICE });
  openScanResult(r);
  if (r.ok) loadMe();
}
function showResult(ic, html, kind = '') {
  $('#scanResult').hidden = false; $('#scanResult').innerHTML = `<div class="icon ${kind}">${ic}</div>${html}`;
}
function openScanResult(r) {
  $('#scanModal').hidden = false; $('#reader').hidden = true;
  if (r.ok && r.status === 'present') showResult(icon('check'), `<h2 style="color:var(--ok)">${esc(r.msg)}</h2>`, 'ok');
  else if (r.ok && r.status === 'pending') showResult(icon('hourglass'), `<h2 style="color:var(--warn)">${esc(r.msg)}</h2>`, 'warn');
  else {
    showResult(icon('alert'), `<p class="msg err">${esc(r.msg || 'تعذّر التسجيل.')}</p><button id="again" class="big" style="margin-top:8px">إعادة التصوير</button>`, 'bad');
    $('#again').onclick = openScanner;
  }
}

// ---------- البداية ----------
(async function init() {
  await loadCatalog();
  const fromLink = location.hash.startsWith('#s=') ? payloadFrom(location.hash) : null;
  if (fromLink) history.replaceState(null, '', location.pathname);
  HOLD = sessionStorage.getItem('hold');

  if (!TOKEN) {
    showAuth();
    if (fromLink) {   // صوّر بكاميرا الجوال وهو مو داخل
      const r = await rpc('scan', { p_token: null, p_payload: fromLink, p_device: DEVICE });
      if (r.hold_id) { HOLD = r.hold_id; sessionStorage.setItem('hold', HOLD); $('#holdMsg').hidden = false; }
      else toast(r.msg, 'err');
    }
    return;
  }
  await loadMe();
  if (fromLink && TOKEN) {
    const r = await rpc('scan', { p_token: TOKEN, p_payload: fromLink, p_device: DEVICE });
    openScanResult(r); if (r.ok) loadMe();
  }
  // العدادات بتتحدث كل 5 ثواني إذا في مادة حجزها مفتوح
  pollTimer = setInterval(async () => {
    if (document.hidden || !ME || $('#tab-subjects').hidden) return;
    if (!mySubjects().some(s => s.state === 'open')) return;
    await refreshCounts();
  }, 5000);
})();
