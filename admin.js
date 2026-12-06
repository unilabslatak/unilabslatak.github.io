// لوحة المشرف
let TOKEN = store.get('adm_token'), OV = null, setupMode = false;
const call = (fn, args = {}) => rpc(fn, { p_token: TOKEN, ...args });
const YEARS = { 1: 'الأولى', 2: 'الثانية', 3: 'الثالثة', 4: 'الرابعة', 5: 'الخامسة', 6: 'السادسة', 7: 'السابعة' };
const specName = id => OV?.specialties.find(s => s.id === id)?.name || '';

// ---------- نافذة ----------
function modal(html, onReady) {
  $('#modalBody').innerHTML = html + '<div class="row" style="margin-top:14px"><button class="ghost" id="mClose">إغلاق</button></div>';
  $('#modal').hidden = false; $('#mClose').onclick = closeModal;
  if (onReady) onReady($('#modalBody'));
}
function closeModal() { $('#modal').hidden = true; }

// ---------- الدخول ----------
$('#setupLink').onclick = () => {
  setupMode = !setupMode;
  $('#loginTitle').textContent = setupMode ? 'إنشاء حساب المشرف (لمرة واحدة)' : 'دخول المشرف';
  $('#loginBtn').textContent = setupMode ? 'إنشاء' : 'دخول';
  $('#setupLink').textContent = setupMode ? 'العودة إلى تسجيل الدخول' : 'أول استخدام؟ إنشاء حساب المشرف';
};
$('#loginForm').onsubmit = async e => {
  e.preventDefault(); $('#aMsg').hidden = true;
  const u = $('#aUser').value, p = $('#aPass').value;
  if (setupMode) {
    const s = await rpc('admin_setup', { p_username: u, p_password: p });
    if (!s.ok) { $('#aMsg').hidden = false; $('#aMsg').textContent = s.msg; return; }
  }
  const r = await busy(e.submitter, () => rpc('admin_login', { p_username: u, p_password: p }));
  if (!r.ok) { $('#aMsg').hidden = false; $('#aMsg').textContent = r.msg; return; }
  TOKEN = r.token; store.set('adm_token', TOKEN); load();
};
function logout() { call('admin_logout'); store.del('adm_token'); TOKEN = null; location.reload(); }

// ---------- تحميل ----------
async function load() {
  if (!TOKEN) { $('#loginView').hidden = false; $('#mainView').hidden = true; return; }
  const r = await call('admin_overview');
  if (!r.ok) { store.del('adm_token'); TOKEN = null; return load(); }
  OV = r;
  $('#loginView').hidden = true; $('#mainView').hidden = false;
  $('#who').innerHTML = '<button class="ghost sm" id="docBtn">صفحة الدكتور</button><button class="iconbtn" id="outBtn" title="تسجيل الخروج" aria-label="تسجيل الخروج">' + icon('logout') + '</button>';
  $('#outBtn').onclick = logout; $('#docBtn').onclick = () => window.open('doctor.html', '_blank');
  const sem = OV.semesters.find(s => s.id === OV.settings.active_semester);
  $('#semName').textContent = sem ? sem.name : 'لا يوجد فصل حالي';
  $('#semInfo').innerHTML = sem ? `الفصل الحالي: <b>${esc(sem.name)}</b>` : '<span class="msg warn">يُرجى إنشاء فصل دراسي أولاً</span>';
  const subs = OV.subjects.filter(s => s.semester_id === OV.settings.active_semester);
  $('#stats').innerHTML = [['الطلاب', OV.counts.students], ['بانتظار التأكيد', OV.counts.pending], ['مواد الفصل', subs.length],
    ['المحجوز', subs.reduce((a, s) => a + s.groups.reduce((b, g) => b + g.taken, 0), 0)]].map(([k, v]) => `<div class="stat"><b>${v}</b>${k}</div>`).join('');
  renderSpecs(); renderSubjects(); fillSubjectSelects();
  $('#stQr').value = OV.settings.qr_seconds; $('#stIp').value = OV.settings.ip_daily_accounts; $('#stTz').value = OV.settings.tz;
}

$$('.tabs [data-tab]').forEach(b => b.onclick = () => {
  $$('.tabs [data-tab]').forEach(x => x.classList.toggle('on', x === b));
  ['structure', 'students', 'distribute', 'announce', 'audit', 'settings'].forEach(t => $('#tab-' + t).hidden = t !== b.dataset.tab);
  if (b.dataset.tab === 'students') loadStudents();
  if (b.dataset.tab === 'announce') loadAnnouncements();
  if (b.dataset.tab === 'audit') loadAudit();
});

// ---------- الفصل والتخصصات ----------
$('#newSem').onclick = async () => {
  const n = prompt('اسم الفصل الجديد (مثال: الفصل الثاني 2026-2027).\nسيُؤرشف الفصل الحالي مع الاحتفاظ بتقاريره.');
  if (!n) return;
  const r = await call('admin_semester_new', { p_name: n }); r.ok ? load() : toast(r.msg, 'err');
};
function renderSpecs() {
  $('#specs').innerHTML = OV.specialties.map(s => `<span class="badge info" style="font-size:.9rem">${esc(s.name)}</span>`).join(' ') || '<span class="muted">لا توجد تخصصات</span>';
}
$('#specAdd').onclick = async () => {
  const n = $('#specName').value.trim(); if (!n) return;
  const r = await call('admin_specialty_save', { p_id: null, p_name: n });
  r.ok ? ($('#specName').value = '', load()) : toast(r.msg, 'err');
};

// ---------- المواد ----------
const STATE = { not_yet: ['لم يفتح', 'warn'], open: ['الحجز مفتوح', 'ok'], closed: ['الحجز مغلق', 'bad'], locked: ['مثبتة', 'info'] };
function fillSubjectSelects() {
  $('#fSpec').innerHTML = '<option value="">جميع التخصصات</option>' + OV.specialties.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  const subs = OV.subjects.filter(s => s.semester_id === OV.settings.active_semester);
  const opts = subs.map(s => `<option value="${s.id}">${esc(s.name)} (السنة ${s.year})</option>`).join('');
  $('#dSubj').innerHTML = opts; $('#rSubj').innerHTML = opts;
  $('#nSubj').innerHTML = '<option value="">كل الطلاب</option>' + opts;
}
$('#fSpec').onchange = renderSubjects; $('#fYear').onchange = renderSubjects;

function renderSubjects() {
  const sp = Number($('#fSpec').value) || null, yr = Number($('#fYear').value) || null;
  const subs = OV.subjects.filter(s => s.semester_id === OV.settings.active_semester
    && (!sp || s.specialties.includes(sp)) && (!yr || s.year === yr));
  $('#subjects').innerHTML = subs.length ? '' : empty('لا توجد مواد.');
  for (const s of subs) {
    const el = h(`<div class="subj"><div class="subj-head"><div><b>${esc(s.name)}</b>
      <span class="badge ${STATE[s.state][1]}">${STATE[s.state][0]}</span>
      <div class="muted small">السنة ${YEARS[s.year]} • ${s.specialties.map(specName).map(esc).join('، ')}
      ${s.soft_cap ? ` • فتح متدرج: ${s.soft_cap}، وتُفتح الزيادة عند بلوغ ${s.unlock_count} فئات ${s.unlock_at} طالباً` : ''}
      ${s.has_code ? '' : ' • <span class="badge warn">بلا رمز</span>'}</div></div>
      <div class="row subj-actions">
        <button class="sm ghost" data-a="edit">تعديل</button><button class="sm ghost" data-a="code">رمز جديد</button>
        <button class="sm ghost" data-a="lock">${s.locked ? 'فك التثبيت' : 'تثبيت المادة'}</button>
        <button class="sm" data-a="doctor">فتح بصفة دكتور</button></div></div>
      <ul class="list">${s.groups.map(g => `<li><div class="grow"><b>${esc(g.label)}</b>
        <span class="muted small">${groupWhen(g)}</span></div><span class="small">${g.taken} / ${g.limit}${g.limit < g.capacity ? ` (السعة ${g.capacity})` : ''}</span>
        <button class="sm ghost" data-g="${g.id}">تعديل</button></li>`).join('')}</ul>
      <button class="sm ghost" data-a="group">+ فئة</button></div>`);
    el.querySelector('[data-a=edit]').onclick = () => subjectForm(s);
    el.querySelector('[data-a=code]').onclick = () => newCode(s);
    el.querySelector('[data-a=lock]').onclick = async () => {
      if (!s.locked && !confirm(`تثبيت "${s.name}"؟ سيُغلق الحجز، وتتحول صفحة الطلاب إلى عرض جداولهم وتسجيل الحضور.`)) return;
      const r = await call('admin_subject_lock', { p_subject: s.id, p_locked: !s.locked }); r.ok ? load() : toast(r.msg, 'err');
    };
    el.querySelector('[data-a=doctor]').onclick = () => window.open('doctor.html?subject=' + s.id, '_blank');
    el.querySelector('[data-a=group]').onclick = () => groupForm(s, null);
    $$('[data-g]', el).forEach(b => b.onclick = () => groupForm(s, s.groups.find(g => g.id === Number(b.dataset.g))));
    $('#subjects').appendChild(el);
  }
}
$('#subjAdd').onclick = () => subjectForm(null);

const toLocal = d => { if (!d) return ''; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const fromLocal = v => v ? new Date(v).toISOString() : null;

function subjectForm(s) {
  modal(`<h2>${s ? 'تعديل مادة' : 'مادة جديدة'}</h2>
    <label>اسم المادة<input id="fName" value="${esc(s?.name || '')}"></label>
    <label>السنة<select id="fY">${Object.entries(YEARS).slice(0, 5).map(([k, v]) => `<option value="${k}" ${s?.year == k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>التخصصات</label><div class="checks">${OV.specialties.map(x => `<label><input type="checkbox" value="${x.id}" ${s?.specialties.includes(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('')}</div>
    <div class="grid2"><label>فتح الحجز<input type="datetime-local" id="fOpen" value="${toLocal(s?.open_at)}"></label>
    <label>إغلاق الحجز<input type="datetime-local" id="fClose" value="${toLocal(s?.close_at)}"></label></div>
    <h3>الفتح المتدرج (اختياري)</h3>
    <p class="muted small">مثال: تُغلق كل فئة عند 50 طالباً، وتُفتح المقاعد الإضافية عند بلوغ 3 فئات أخرى 45 طالباً. اترك الحقول فارغة لإلغاء الفتح المتدرج.</p>
    <div class="grid2"><label>الحد الأول للفئة<input type="number" id="fSoft" value="${s?.soft_cap ?? ''}"></label>
    <label>عدد الفئات المطلوب<input type="number" id="fCnt" value="${s?.unlock_count ?? ''}"></label></div>
    <label>العدد الذي تبلغه<input type="number" id="fAt" value="${s?.unlock_at ?? ''}"></label>
    <div id="fMsg" class="msg err" hidden></div>
    <button class="big" id="fSave">حفظ</button>`, box => {
    $('#fSave', box).onclick = async () => {
      const n = v => v === '' ? null : Number(v);
      const r = await call('admin_subject_save', { p_id: s?.id ?? null, p_name: $('#fName').value, p_year: Number($('#fY').value),
        p_specialties: $$('.checks input:checked', box).map(c => Number(c.value)),
        p_open_at: fromLocal($('#fOpen').value), p_close_at: fromLocal($('#fClose').value),
        p_soft_cap: n($('#fSoft').value), p_unlock_at: n($('#fAt').value), p_unlock_count: n($('#fCnt').value) });
      if (!r.ok) { $('#fMsg').hidden = false; $('#fMsg').textContent = r.msg; return; }
      closeModal(); await load();
      if (!s) newCode(OV.subjects.find(x => x.id === r.id));
    };
  });
}

async function newCode(s) {
  if (s.has_code && !confirm(`إنشاء رمز جديد لمادة "${s.name}"؟ سيتوقف الرمز القديم، ويجب على الدكاترة الدخول بالرمز الجديد.`)) return;
  const r = await call('admin_subject_new_code', { p_subject: s.id });
  if (!r.ok) return toast(r.msg, 'err');
  modal(`<h2>رمز مادة ${esc(s.name)}</h2><div class="code">${esc(r.code)}</div>
    <p class="muted">سلّم الرمز لدكتور المادة ومعيديها. <b>لن يُعرض الرمز مرة أخرى</b>، وفي حال فقدانه يمكنك إنشاء رمز جديد.</p>`);
  load();
}

function groupForm(s, g) {
  modal(`<h2>${g ? 'تعديل فئة' : 'فئة جديدة'} • ${esc(s.name)}</h2>
    <label>الاسم<input id="gL" value="${esc(g?.label || 'فئة ' + (s.groups.length + 1))}"></label>
    <div class="grid2"><label>اليوم<select id="gD">${WEEKDAYS.map((d, i) => `<option value="${i}" ${g?.weekday === i ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
    <label>الأسبوع<select id="gW"><option value="">كل أسبوع</option>${[1, 2, 3, 4].map(w => `<option value="${w}" ${g?.week === w ? 'selected' : ''}>الأسبوع ${w}</option>`).join('')}</select></label>
    <label>من<input type="time" id="gS" value="${g?.start || '08:00'}"></label><label>إلى<input type="time" id="gE" value="${g?.end || '09:30'}"></label></div>
    <div class="grid2"><label>القاعة (اختياري)<input id="gR" value="${esc(g?.room || '')}" placeholder="مثال: المخبر 3"></label>
    <label>عدد المقاعد<input type="number" id="gC" value="${g?.capacity || 50}"></label></div>
    <div id="gMsg" class="msg err" hidden></div>
    <div class="row"><button id="gSave">حفظ</button>${g ? '<button class="danger" id="gDel">حذف الفئة</button>' : ''}</div>`, box => {
    $('#gSave').onclick = async () => {
      const r = await call('admin_group_save', { p_id: g?.id ?? null, p_subject: s.id, p_label: $('#gL').value, p_weekday: Number($('#gD').value),
        p_start: $('#gS').value, p_end: $('#gE').value, p_week: $('#gW').value ? Number($('#gW').value) : null, p_capacity: Number($('#gC').value), p_room: $('#gR').value || null });
      if (!r.ok) { $('#gMsg').hidden = false; $('#gMsg').textContent = r.msg; return; }
      closeModal(); load();
    };
    if (g) $('#gDel').onclick = async () => {
      if (!confirm('هل تريد حذف الفئة؟')) return;
      const r = await call('admin_group_delete', { p_id: g.id }); r.ok ? (closeModal(), load()) : ($('#gMsg').hidden = false, $('#gMsg').textContent = r.msg);
    };
  });
}

// ---------- الطلاب ----------
let sT = null;
$('#sQ').oninput = () => { clearTimeout(sT); sT = setTimeout(loadStudents, 300); };
$('#sSus').onchange = loadStudents;
async function loadStudents() {
  const r = await call('admin_students', { p_query: $('#sQ').value.trim() || null, p_only_suspicious: $('#sSus').checked });
  if (!r.ok) return toast(r.msg, 'err');
  const subj = id => OV.subjects.find(s => s.id === id);
  $('#students').innerHTML = r.students.length ? `<table><thead><tr><th>الطالب</th><th>التخصص والسنة</th><th>الحالة</th><th>الحجوزات</th><th></th></tr></thead><tbody>` +
    r.students.map(s => `<tr><td><b>${esc(s.name)}</b>${s.uni_id ? `<div class="muted small">${esc(s.uni_id)}</div>` : ''}</td>
      <td class="small">${esc(specName(s.specialty_id))} • ${YEARS[s.year]}</td>
      <td>${s.suspicious ? '<span class="badge bad">مشتبه به</span>' : s.status === 'verified' ? '<span class="badge ok">مؤكد</span>' : '<span class="badge warn">بانتظار</span>'}</td>
      <td class="small">${s.bookings.map(b => { const su = subj(b.subject_id); const g = su?.groups.find(x => x.id === b.group_id);
        return `${esc(su?.name || '')}: ${esc(g?.label || '')}${b.source === 'auto' ? ' (تلقائي)' : b.source === 'admin' ? ' (مشرف)' : ''}`; }).join('<br>') || '—'}</td>
      <td><button class="sm ghost" data-st="${s.id}">إجراءات</button></td></tr>`).join('') + '</tbody></table>'
    : empty('لا توجد نتائج.', 'users');
  $$('#students [data-st]').forEach(b => b.onclick = () => studentActions(r.students.find(s => s.id === b.dataset.st)));
}

function studentActions(s) {
  const subs = OV.subjects.filter(x => x.semester_id === OV.settings.active_semester);
  modal(`<h2>${esc(s.name)}</h2>
    <h3>وضعه في فئة (نقل أو مقعد شاغر)</h3>
    <div class="row"><select id="aSub">${subs.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><select id="aGrp"></select></div>
    <label style="font-weight:400"><input type="checkbox" id="aClash"> تجاهل تعارض المواعيد</label>
    <div class="row"><button id="aSet">وضع في الفئة</button><button class="ghost" id="aUnbook">حذف حجزه في هذه المادة</button></div>
    <h3>الحساب</h3>
    <div class="row"><button class="ghost" id="aPass">كلمة مرور جديدة</button><button class="ghost" id="aDev">فقدان الهاتف (فك الربط)</button><button class="danger" id="aDel">حذف الحساب</button></div>
    <div id="aOut"></div>`, () => {
    const fillG = () => { const su = subs.find(x => x.id === Number($('#aSub').value));
      $('#aGrp').innerHTML = (su?.groups || []).map(g => `<option value="${g.id}">${esc(g.label)} (${g.taken}/${g.capacity})</option>`).join(''); };
    $('#aSub').onchange = fillG; fillG();
    const out = (r, ok) => { $('#aOut').innerHTML = `<div class="msg ${r.ok ? 'ok' : 'err'}">${esc(r.ok ? ok : r.msg)}</div>`; };
    $('#aSet').onclick = async () => out(await call('admin_set_booking', { p_student: s.id, p_group: Number($('#aGrp').value), p_ignore_clash: $('#aClash').checked }), 'تم.');
    $('#aUnbook').onclick = async () => out(await call('admin_remove_booking', { p_student: s.id, p_subject: Number($('#aSub').value) }), 'تم حذف الحجز.');
    $('#aPass').onclick = async () => {
      const r = await call('admin_reset_password', { p_student: s.id });
      $('#aOut').innerHTML = r.ok ? `<p>كلمة المرور المؤقتة:</p><div class="code">${esc(r.password)}</div><p class="muted small">سلّمها للطالب ليتمكن من الدخول بها من هاتفه.</p>` : `<div class="msg err">${esc(r.msg)}</div>`;
    };
    $('#aDev').onclick = async () => out(await call('admin_revoke_devices', { p_student: s.id }), 'تم فك ربط الهاتف. يمكن للطالب الآن الدخول من هاتفه الجديد.');
    $('#aDel').onclick = async () => {
      if (!confirm(`هل تريد حذف حساب "${s.name}" نهائياً؟ ستُحذف حجوزاته وسجل حضوره.`)) return;
      const r = await call('admin_student_delete', { p_student: s.id }); if (r.ok) { closeModal(); loadStudents(); load(); } else out(r);
    };
  });
  const orig = closeModal;
}

$('#sNew').onclick = () => modal(`<h2>إنشاء حساب لطالب</h2><p class="muted">مثلاً لطالب لا يملك هاتفاً. ستظهر لك كلمة مرور مؤقتة لتسلّمها له.</p>
  <label>الاسم الثلاثي<input id="nName"></label>
  <div class="grid2"><label>التخصص<select id="nSpec">${OV.specialties.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
  <label>السنة<select id="nYear">${[1, 2, 3, 4, 5].map(y => `<option value="${y}">${YEARS[y]}</option>`).join('')}</select></label></div>
  <label>الرقم الجامعي (اختياري)<input id="nUni" inputmode="numeric"></label>
  <button id="nCreate">إنشاء</button><div id="nOut"></div>`, () => {
  $('#nCreate').onclick = async () => {
    const r = await call('admin_student_create', { p_name: $('#nName').value, p_specialty: Number($('#nSpec').value), p_year: Number($('#nYear').value), p_uni_id: $('#nUni').value || null });
    $('#nOut').innerHTML = r.ok ? `<p>كلمة المرور المؤقتة:</p><div class="code">${esc(r.password)}</div>` : `<div class="msg err">${esc(r.msg)}</div>`;
    if (r.ok) load();
  };
});

// ---------- التوزيع والمعيدون ----------
async function distribute(apply) {
  const id = Number($('#dSubj').value); if (!id) return;
  if (apply && !confirm('تطبيق التوزيع؟ سيُوزَّع الطلاب على الفئات وستظهر لهم في صفحاتهم.')) return;
  const r = await call('admin_auto_distribute', { p_subject: id, p_dry_run: !apply });
  if (!r.ok) return toast(r.msg, 'err');
  const su = OV.subjects.find(s => s.id === id), gl = gid => su.groups.find(g => g.id === gid)?.label || '';
  $('#dOut').innerHTML = `<div class="msg ${apply ? 'ok' : 'info'}">${apply ? 'تم التوزيع' : 'معاينة'}: طلاب حصلوا على مقعد: ${r.assigned.length}${r.no_seat.length ? `، ودون مقعد: ${r.no_seat.length}` : ''}.</div>
    <ul class="list">${r.assigned.map(a => `<li><div class="grow">${esc(a.name)}</div><span class="badge info">${esc(gl(a.group_id))}</span></li>`).join('')}
    ${r.no_seat.map(a => `<li><div class="grow">${esc(a.name)}</div><span class="badge bad">لا يوجد مقعد</span></li>`).join('')}</ul>`;
  $('#dApply').disabled = apply || !r.assigned.length;
  if (apply) load();
}
$('#dPreview').onclick = () => distribute(false);
$('#dApply').onclick = () => distribute(true);
$('#dSubj').onchange = () => { $('#dOut').innerHTML = ''; $('#dApply').disabled = true; };

$('#rLoad').onclick = async () => {
  const id = Number($('#rSubj').value);
  const r = await call('admin_repeaters', { p_subject: id });
  $('#rOut').innerHTML = r.repeaters?.length ? '<ul class="list">' + r.repeaters.map(x => `<li><div class="grow"><b>${esc(x.name)}</b>
    <span class="muted small">السنة ${x.year}</span></div><button class="danger sm" data-un="${x.id}">إزالة صفة المعيد</button></li>`).join('') + '</ul>'
    : empty('لا يوجد معيدون في هذه المادة.', 'users');
  $$('#rOut [data-un]').forEach(b => b.onclick = async () => {
    const r2 = await call('admin_unset_repeat', { p_student: b.dataset.un, p_subject: id }); r2.ok ? $('#rLoad').click() : toast(r2.msg, 'err');
  });
};

// ---------- الإعلانات ----------
$('#nSend').onclick = async () => {
  const r = await call('admin_announce', { p_subject: $('#nSubj').value ? Number($('#nSubj').value) : null, p_body: $('#nBody').value });
  r.ok ? ($('#nBody').value = '', toast('تم نشر الإعلان', 'ok'), loadAnnouncements()) : toast(r.msg, 'err');
};
async function loadAnnouncements() {
  const r = await call('admin_announcements');
  $('#nList').innerHTML = r.announcements?.length ? '<ul class="list">' + r.announcements.map(a => `<li><div class="grow">${esc(a.body)}
    <div class="muted small">${esc(a.subject || 'كل الطلاب')} • ${esc(fmtDate(a.at))}</div></div><button class="danger sm" data-del="${a.id}">حذف</button></li>`).join('') + '</ul>'
    : empty('لا توجد إعلانات.', 'bell');
  $$('#nList [data-del]').forEach(b => b.onclick = async () => { await call('admin_announcement_delete', { p_id: Number(b.dataset.del) }); loadAnnouncements(); });
}

// ---------- السجل والإعدادات ----------
const ACTIONS = { session_open: 'فتح جلسة', mark_present: 'تعليم حضور', mark_absent: 'إلغاء حضور', accept_other: 'قبول من فئة أخرى',
  reject_other: 'رفض من فئة أخرى', add_to_session: 'إضافة إلى جلسة', subject_save: 'حفظ مادة', subject_new_code: 'رمز مادة جديد',
  subject_lock: 'تثبيت مادة', student_delete: 'حذف طالب', reset_password: 'كلمة مرور جديدة', revoke_devices: 'فك ربط هاتف',
  student_create: 'حساب طالب', set_booking: 'وضع في فئة', remove_booking: 'حذف حجز', unset_repeat: 'إزالة صفة معيد',
  auto_distribute: 'توزيع تلقائي', semester_new: 'فصل جديد' };
async function loadAudit() {
  const r = await call('admin_audit', { p_limit: 300 });
  $('#audit').innerHTML = `<table><thead><tr><th>الوقت</th><th>المنفّذ</th><th>الإجراء</th></tr></thead><tbody>` +
    (r.log || []).map(l => `<tr><td class="small">${esc(fmtDate(l.at))} ${esc(fmtTime(l.at))}</td>
      <td class="small" dir="ltr">${esc(l.actor.startsWith('doctor:') ? 'دكتور (رمز مادة)' : l.actor.replace('admin:', 'مشرف: '))}</td>
      <td>${esc(ACTIONS[l.action] || l.action)}</td></tr>`).join('') + '</tbody></table>';
}
$('#stSave').onclick = async () => {
  const r = await call('admin_settings', { p_active_semester: null, p_tz: $('#stTz').value || null,
    p_qr_seconds: Number($('#stQr').value) || null, p_ip_daily: Number($('#stIp').value) || null });
  r.ok ? toast('تم الحفظ', 'ok') : toast(r.msg, 'err');
};
$('#exportBtn').onclick = async () => {
  const r = await call('admin_export');
  if (!r.ok) return toast(r.msg, 'err');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' }));
  a.download = `نسخة-احتياطية-${new Date().toISOString().slice(0, 10)}.json`; a.click();
};

load();
