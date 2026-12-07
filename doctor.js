// صفحة الدكتور
let CAT = null, SUBJ = null, TOKEN = null, DATA = null, SESSION = null, qrTimer = null, pollTimer = null, lastPayload = '';
const ADMIN = store.get('adm_token');           // المشرف بيدخل أي مادة بدون رمز
let MERGED_KEY = '';                              // آخر حالة دمج مرسومة
const saved = () => store.json('doc_subjects', {});   // {subjectId: {token, name}}

// ---------- اختيار المادة ----------
async function init() {
  CAT = await rpc('catalog');
  if (!CAT.subjects) { toast(CAT.msg || 'لا يوجد اتصال', 'err'); return; }
  $('#pSpec').innerHTML = '<option value="">الكل</option>' + CAT.specialties.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  fillSubjects();
  renderSaved();
  if (ADMIN) $('#who').innerHTML = '<span class="badge gold">دخول بصفة مشرف</span>';
  const q = new URLSearchParams(location.search).get('subject');
  if (q && (ADMIN || saved()[q])) openSubject(Number(q));
}
function fillSubjects() {
  const sp = Number($('#pSpec').value) || null, yr = Number($('#pYear').value) || null;
  const list = CAT.subjects.filter(s => (!sp || s.specialties.includes(sp)) && (!yr || s.study_year === yr));
  $('#pSubject').innerHTML = list.map(s => `<option value="${s.id}">${esc(s.name)} (السنة ${s.study_year})</option>`).join('')
    || '<option value="">لا توجد مواد</option>';
}
$('#pSpec').onchange = fillSubjects; $('#pYear').onchange = fillSubjects;

function renderSaved() {
  const m = saved(), ids = Object.keys(m);
  $('#savedBox').hidden = !ids.length && !ADMIN;
  if (ADMIN && !ids.length) { $('#saved').innerHTML = '<p class="muted">بصفتك مشرفاً، اختر أي مادة واضغط «دخول» دون رمز.</p>'; return; }
  $('#saved').innerHTML = '<ul class="list">' + ids.map(id => `<li><div class="grow">${esc(m[id].name)}</div>
    <button class="sm" data-open="${id}">فتح</button><button class="ghost sm" data-forget="${id}">إزالة</button></li>`).join('') + '</ul>';
  $$('#saved [data-open]').forEach(b => b.onclick = () => openSubject(Number(b.dataset.open)));
  $$('#saved [data-forget]').forEach(b => b.onclick = () => { const m = saved(); delete m[b.dataset.forget]; store.set('doc_subjects', JSON.stringify(m)); renderSaved(); });
}

$('#codeForm').onsubmit = async e => {
  e.preventDefault(); $('#pMsg').hidden = true;
  const id = Number($('#pSubject').value); if (!id) return;
  if (ADMIN) return openSubject(id);
  const r = await busy(e.submitter, () => rpc('doctor_enter', { p_subject: id, p_code: $('#pCode').value }));
  if (!r.ok) { $('#pMsg').hidden = false; $('#pMsg').textContent = r.msg; return; }
  const m = saved(); m[id] = { token: r.token, name: r.subject }; store.set('doc_subjects', JSON.stringify(m));
  $('#pCode').value = '';
  openSubject(id);
};

// ---------- المادة ----------
async function openSubject(id) {
  SUBJ = id; TOKEN = ADMIN || saved()[id]?.token;
  const r = await rpc('doctor_subject', { p_token: TOKEN, p_subject: id });
  if (!r.ok) {   // الرمز تغيّر
    const m = saved(); delete m[id]; store.set('doc_subjects', JSON.stringify(m)); renderSaved();
    toast('تغيّر رمز المادة. يُرجى إدخال الرمز الجديد.', 'err'); showView('pick'); return;
  }
  DATA = r;
  history.replaceState(null, '', '?subject=' + id);
  $('#subTitle').textContent = r.subject.name;
  $('#who').innerHTML = (ADMIN ? '<span class="badge gold">مشرف</span> ' : '') + '<button class="ghost sm" id="switchBtn">مادة أخرى</button>';
  $('#switchBtn').onclick = () => { stopSession(); history.replaceState(null, '', location.pathname); $('#subTitle').textContent = 'اختر المادة'; renderSaved(); showView('pick'); };
  renderGroups(); renderPast();
  showView('subject');
}

function showView(v) {
  $('#pickView').hidden = v !== 'pick'; $('#subjectView').hidden = v !== 'subject'; $('#sessionView').hidden = v !== 'session';
}

function renderGroups() {
  $('#groups').innerHTML = '<ul class="list">' + DATA.groups.map(g => `<li><div class="grow"><b>${esc(g.label)}</b>
    <div class="muted small">${groupWhen(g)} • الطلاب: ${g.students.length}</div></div>
    <button data-g="${g.id}">بدء جلسة</button></li>`).join('') + '</ul>';
  $$('#groups [data-g]').forEach(b => b.onclick = () => busy(b, () => startSession(Number(b.dataset.g))));
}
function renderPast() {
  const gl = id => DATA.groups.find(g => g.id === id)?.label || '';
  $('#past').innerHTML = DATA.sessions.length ? '<ul class="list">' + DATA.sessions.map(s => `<li><div class="grow"><b>${esc(fmtDate(s.date))}</b>
    <div class="muted small">${esc(gl(s.group_id))} • الحاضرون: ${s.present} ${s.open ? ' • <span class="badge ok">مفتوحة</span>' : ''}</div></div>
    <button class="ghost sm" data-s="${s.id}" data-g="${s.group_id}">فتح</button></li>`).join('') + '</ul>'
    : empty('لا توجد جلسات بعد.', 'calendar');
  $$('#past [data-s]').forEach(b => b.onclick = () => openSession(b.dataset.s, Number(b.dataset.g)));
}

$$('.tabs [data-tab]').forEach(b => b.onclick = () => {
  $$('.tabs [data-tab]').forEach(x => x.classList.toggle('on', x === b));
  ['groups', 'past', 'report'].forEach(t => $('#tab-' + t).hidden = t !== b.dataset.tab);
  if (b.dataset.tab === 'report') loadReport();
});

// ---------- الجلسة ----------
async function startSession(groupId) {
  const r = await rpc('session_open', { p_token: TOKEN, p_group: groupId });
  if (!r.ok) return toast(r.msg, 'err');
  if (r.joined) toast('توجد جلسة مفتوحة لهذه الفئة اليوم، وتم الانضمام إليها');
  openSession(r.session_id, groupId);
}

async function openSession(id, groupId) {
  stopSession();
  SESSION = { id, groupId };
  const g = DATA.groups.find(x => x.id === groupId);
  const gname = (g?.label || '') + (g?.room ? ' • ' + g.room : '');
  $('#sessTitle').textContent = `${DATA.subject.name} • ${gname}`;
  $('#fullCap').textContent = `${DATA.subject.name} • ${gname}`;
  showView('session');
  await poll();
  pollTimer = setInterval(() => { if (!document.hidden) poll(true); }, 3000);
}

function stopSession() {
  MERGED_KEY = ''; STATE_VER = '';
  clearInterval(pollTimer); clearTimeout(qrTimer); qrTimer = null; SESSION = null; lastPayload = '';
}

async function refreshQR() {
  clearTimeout(qrTimer);
  if (!SESSION) return;
  const r = await rpc('session_qr', { p_token: TOKEN, p_session: SESSION.id });
  if (!r.ok) { qrTimer = null; $('#qrWrap').hidden = true; $('#closedMsg').hidden = false; return; }
  $('#qrWrap').hidden = false; $('#closedMsg').hidden = true;
  if (r.payload !== lastPayload) {
    lastPayload = r.payload;
    const url = new URL('index.html', location.href).href + '#s=' + encodeURIComponent(r.payload);
    drawQR('#qr', url, 340); if (!$('#fullQr').hidden) drawQR('#qrFull', url, 900);
  }
  // شريط الوقت لحد التغيير الجاي
  const ms = Math.max(300, r.next_in_ms);
  const bar = $('#timerBar'); bar.style.transition = 'none'; bar.style.width = (ms / 100) + '%';
  requestAnimationFrame(() => { bar.style.transition = `width ${ms}ms linear`; bar.style.width = '0%'; });
  qrTimer = setTimeout(refreshQR, ms + 150);
}

function drawQR(sel, text, size) {
  const el = $(sel); el.innerHTML = '';
  if (window.QRCode) new QRCode(el, { text, width: size, height: size, correctLevel: QRCode.CorrectLevel.M });
  else el.textContent = 'تعذّر تحميل مولّد الباركود. يُرجى التحقق من الاتصال بالإنترنت.';
}

$('#fullBtn').onclick = () => { $('#fullQr').hidden = false; lastPayload = ''; refreshQR(); };
$('#fullQr').onclick = () => { $('#fullQr').hidden = true; };
$('#closeBtn').onclick = async () => {
  if (!confirm('هل تريد إنهاء الجلسة؟ سيتوقف الباركود.')) return;
  await rpc('session_close', { p_token: TOKEN, p_session: SESSION.id }); poll();
};
$('#backBtn').onclick = async () => { stopSession(); await openSubject(SUBJ); };

// quiet = التحديث الدوري: بيبعت بصمة آخر نسخة، والسيرفر بيرجع {same} إذا ما تغير شي
let STATE_VER = '';
async function poll(quiet = false) {
  if (!SESSION) return;
  const r = await rpc('session_state', { p_token: TOKEN, p_session: SESSION.id, p_ver: quiet && STATE_VER ? STATE_VER : null });
  if (!r.ok) return quiet ? undefined : toast(r.msg, 'err');
  if (r.same) return;
  STATE_VER = r.ver || '';
  $('#sessSub').textContent = fmtDate(r.session.date) + (r.session.open ? ' • مفتوحة حتى ' + fmtTime(r.session.ends_at) : ' • مغلقة');
  if (r.session.open && !qrTimer) refreshQR();
  if (!r.session.open) { clearTimeout(qrTimer); qrTimer = null; $('#qrWrap').hidden = true; $('#closedMsg').hidden = false; $('#closeBtn').hidden = true; }
  else $('#closeBtn').hidden = false;
  r.session.merged = r.session.merged || [];
  renderMerge(r.session);
  renderRoster(r.students, r.session.merged.length > 0);
}

// ---------- دمج الفئات ----------
function renderMerge(s) {
  $('#mergeCard').hidden = false;
  const glabel = id => { const g = DATA.groups.find(x => x.id === id); return g ? g.label + (g.room ? ' • ' + g.room : '') : ''; };
  const base = DATA.groups.find(x => x.id === SESSION.groupId);
  const title = [glabel(SESSION.groupId), ...s.merged.map(m => m.label)].join(' + ');
  $('#sessTitle').textContent = `${DATA.subject.name} • ${title}`;
  $('#fullCap').textContent = `${DATA.subject.name} • ${title}`;
  $('#mergedInto').hidden = !s.merged_into;
  if (s.merged_into) $('#mergedInto').textContent = 'هذه الجلسة مدموجة مع جلسة أخرى، والباركود يعمل للفئتين.';
  $('#mergeRow').hidden = !s.open || !!s.merged_into;
  const key = JSON.stringify([s.merged, s.open]);
  if (key === MERGED_KEY) return;
  MERGED_KEY = key;
  $('#merged').innerHTML = s.merged.map(m => `<li><div class="grow"><b>${esc(m.label)}</b>${m.room ? ` <span class="room small">${esc(m.room)}</span>` : ''}</div>
    ${s.open && !s.merged_into ? `<button class="danger sm" data-unmerge="${m.group_id}">فك الدمج</button>` : '<span class="badge ok">مدموجة</span>'}</li>`).join('');
  $$('#merged [data-unmerge]').forEach(b => b.onclick = async () => {
    if (!confirm('فك دمج هذه الفئة؟ يبقى حضور من سجّل منها محفوظاً.')) return;
    const r = await rpc('session_merge', { p_token: TOKEN, p_session: SESSION.id, p_group: Number(b.dataset.unmerge), p_on: false });
    r.ok ? poll() : toast(r.msg, 'err');
  });
  // الفئات المتاحة: نفس اليوم والوقت أولاً
  const taken = new Set([SESSION.groupId, ...s.merged.map(m => m.group_id)]);
  const same = g => base && g.weekday === base.weekday && g.start === base.start;
  const opts = DATA.groups.filter(g => !taken.has(g.id)).sort((a, b) => same(b) - same(a));
  $('#mergeSel').innerHTML = opts.length
    ? opts.map(g => `<option value="${g.id}">${esc(g.label)}${g.room ? ' • ' + esc(g.room) : ''}${same(g) ? ' (بالوقت نفسه)' : ''}</option>`).join('')
    : '<option value="">لا توجد فئات أخرى</option>';
  $('#mergeBtn').disabled = !opts.length;
}
$('#mergeBtn').onclick = async () => {
  const id = Number($('#mergeSel').value); if (!id) return;
  const g = DATA.groups.find(x => x.id === id);
  if (!confirm(`دمج ${g.label} في هذه الجلسة؟ سيُسجَّل طلابها بالباركود نفسه، كلٌّ في فئته.`)) return;
  const r = await busy($('#mergeBtn'), () => rpc('session_merge', { p_token: TOKEN, p_session: SESSION.id, p_group: id, p_on: true }));
  r.ok ? (toast('تم الدمج', 'ok'), poll()) : toast(r.msg, 'err');
};

function renderRoster(list, showGroup = false) {
  const present = list.filter(s => s.status === 'present');
  $('#cPresent').textContent = present.length;
  $('#cTotal').textContent = list.filter(s => s.in_group).length;
  const pend = list.filter(s => s.status === 'pending');
  $('#pendingCard').hidden = !pend.length;
  // ما منعيد رسم خانات العذر إذا الدكتور عم يكتب
  if (!document.activeElement?.matches('#pending input')) {
    $('#pending').innerHTML = pend.map(s => `<li><div class="grow"><b>${esc(s.name)}</b>
      <div class="muted small">وقت التصوير: ${esc(fmtTime(s.scanned_at))}</div>
      <input placeholder="العذر (اختياري)" data-ex="${s.id}" style="margin-top:6px"></div>
      <button class="sm" data-acc="${s.id}">قبول</button><button class="danger sm" data-rej="${s.id}">رفض</button></li>`).join('');
    $$('#pending [data-acc]').forEach(b => b.onclick = () => decide(b.dataset.acc, true));
    $$('#pending [data-rej]').forEach(b => b.onclick = () => decide(b.dataset.rej, false));
  }
  const rows = list.filter(s => s.status !== 'pending');
  $('#roster').innerHTML = rows.length ? rows.map(s => {
    const tags = [];
    if (showGroup && s.in_group && s.group_label) tags.push(`<span class="badge info">${esc(s.group_label)}</span>`);
    if (!s.in_group && s.kind === 'other_group') tags.push('<span class="badge info">فئة أخرى</span>');
    if (s.repeater) tags.push('<span class="badge gold">معيد</span>');
    if (s.status === 'rejected') tags.push('<span class="badge bad">مرفوض</span>');
    if (s.device_alert) tags.push('<span class="badge warn" title="حاول هاتفه تسجيل طالب آخر">⚠ الهاتف</span>');
    if (s.account === 'pending') tags.push('<span class="badge warn">حساب غير مؤكد</span>');
    const how = s.status === 'present' ? (s.method === 'scan' ? 'بالتصوير ' + fmtTime(s.scanned_at) : 'يدوي') : '';
    return `<li class="st-${s.status || 'none'}"><input type="checkbox" class="tick" data-mark="${s.id}" ${s.status === 'present' ? 'checked' : ''}
      aria-label="حضور ${esc(s.name)}"><div class="grow"><b>${esc(s.name)}</b>${s.uni_id ? ` <span class="muted small">${esc(s.uni_id)}</span>` : ''}
      <div class="small muted">${how} ${tags.join(' ')} ${s.excuse ? '• عذر: ' + esc(s.excuse) : ''}</div></div></li>`;
  }).join('') : empty('لا يوجد طلاب في هذه الفئة.', 'users');
  $$('#roster [data-mark]').forEach(c => c.onchange = async () => {
    const r = await rpc('mark', { p_token: TOKEN, p_session: SESSION.id, p_student: c.dataset.mark, p_present: c.checked });
    if (!r.ok) { toast(r.msg, 'err'); c.checked = !c.checked; }
    poll();
  });
}

async function decide(id, accept) {
  const ex = $(`#pending [data-ex="${id}"]`)?.value || null;
  const r = await rpc('decide', { p_token: TOKEN, p_session: SESSION.id, p_student: id, p_accept: accept, p_excuse: ex });
  r.ok ? toast(accept ? 'تم القبول' : 'تم الرفض') : toast(r.msg, 'err');
  document.activeElement?.blur(); poll();
}

let searchT = null;
$('#searchQ').oninput = () => {
  clearTimeout(searchT);
  searchT = setTimeout(async () => {
    const q = $('#searchQ').value.trim();
    if (q.length < 2) { $('#searchRes').innerHTML = ''; return; }
    const r = await rpc('search_students', { p_token: TOKEN, p_subject: SUBJ, p_query: q });
    $('#searchRes').innerHTML = (r.students || []).map(s => `<li><div class="grow"><b>${esc(s.name)}</b>
      <div class="muted small">${s.repeater ? 'معيد' : esc(s.group_label || '')}</div></div>
      <button class="sm" data-add="${s.id}">إضافة</button></li>`).join('') || empty('لا توجد نتائج من طلاب المادة أو المعيدين.');
    $$('#searchRes [data-add]').forEach(b => b.onclick = async () => {
      const ex = prompt('العذر (اختياري):') || null;
      const r = await rpc('add_to_session', { p_token: TOKEN, p_session: SESSION.id, p_student: b.dataset.add, p_excuse: ex });
      r.ok ? toast('تمت الإضافة', 'ok') : toast(r.msg, 'err');
      $('#searchQ').value = ''; $('#searchRes').innerHTML = ''; poll();
    });
  }, 300);
};

// ---------- التقرير ----------
let REPORT = null;
async function loadReport() {
  $('#report').innerHTML = '<div class="empty"><span class="spin"></span></div>';
  REPORT = await rpc('subject_report', { p_token: TOKEN, p_subject: SUBJ });
  if (!REPORT.ok) return toast(REPORT.msg, 'err');
  $('#report').innerHTML = `<p class="muted">عدد الجلسات: ${REPORT.sessions.length}</p><table><thead><tr><th>الطالب</th><th>الفئة</th><th>حضر</th><th>من</th><th>النسبة</th></tr></thead><tbody>` +
    REPORT.students.map(s => {
      const pct = s.sessions ? Math.round(s.attended / s.sessions * 100) : null;
      return `<tr><td>${esc(s.name)}</td><td>${esc(s.group_label)}</td><td>${s.attended}</td><td>${s.sessions}</td>
        <td>${pct === null ? '—' : `<span class="badge ${pct >= 75 ? 'ok' : pct >= 50 ? 'warn' : 'bad'}">${pct}%</span>`}</td></tr>`;
    }).join('') + '</tbody></table>';
}
$('#xlsBtn').onclick = () => {
  if (!REPORT?.ok || !window.XLSX) return toast('لا توجد بيانات', 'err');
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  const st = REPORT.students.map(s => ({ 'الطالب': s.name, 'الرقم الجامعي': s.uni_id || '', 'الفئة': s.group_label,
    'حضر': s.attended, 'من': s.sessions, 'النسبة %': s.sessions ? Math.round(s.attended / s.sessions * 100) : '' }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(st), 'النسب');
  const sess = Object.fromEntries(REPORT.sessions.map(s => [s.id, s]));
  const ST = { present: 'حاضر', pending: 'بانتظار', rejected: 'مرفوض' };
  const rows = REPORT.attendance.map(a => ({ 'التاريخ': sess[a.session_id]?.date, 'الفئة': sess[a.session_id]?.group, 'الطالب': a.name,
    'الحالة': ST[a.status], 'الطريقة': a.method === 'scan' ? 'تصوير' : 'يدوي',
    'النوع': a.kind === 'other_group' ? 'فئة أخرى' : a.kind === 'repeat' ? 'معيد' : '', 'العذر': a.excuse || '' }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'سجل الحضور');
  XLSX.writeFile(wb, `حضور ${DATA.subject.name}.xlsx`);
};

init();
