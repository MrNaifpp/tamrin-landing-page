/* =========================================================================
   تمرين — لوحة التحكم: تبويب «طلبات اللعب» (نتائج صفحة /play)
   يرسم ما تُرجعه TamrinData.playResults() (الدالة admin_list_play_results).
   لا يجلب شيئًا بنفسه: admin.js يجلب ثم ينادي TamrinPlay.render.

   الصفحة عامة وأي أحد يكتب فيها، فكل نصّ يُهرَّب قبل الإدراج.
   ========================================================================= */

(function (global) {
  'use strict';

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const nf = new Intl.NumberFormat('ar-SA-u-nu-latn');
  const num = (n) => nf.format(n ?? 0);
  const whenFmt = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'
  });
  const dayFmt = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short' });
  const none = '<span class="pay-none">—</span>';

  const FILTERS = {
    '': 'الكل',
    yes: 'ودّه يلعب',
    no: 'مو الحين'
  };

  let rows = [];
  let filter = '';

  /** عدد كل قيمة، الأكثر أولًا. */
  function tally(values) {
    const counts = new Map();
    values.filter(Boolean).forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
    return [...counts].sort((a, b) => b[1] - a[1]);
  }

  /* «غير كذا: يوتيوب» تُعدّ مع «غير كذا»، والنص نفسه يظهر في الجدول. */
  const heardGroup = (v) => (String(v || '').startsWith('غير كذا') ? 'غير كذا' : v);

  function card(title, sub, counts, whole) {
    const body = counts.length
      ? `<ul class="rows play">${counts.map(([label, n]) => `
          <li><span>${esc(label)}</span>
              <span class="bar"><i style="width: ${Math.round((n / whole) * 100)}%"></i></span>
              <span class="pc num">${num(n)}</span></li>`).join('')}</ul>`
      : '<p class="ov-empty">لا إجابات بعد.</p>';
    return `
      <section class="panel">
        <div class="panel-head"><div><h2>${title}</h2><span class="count num">${sub}</span></div></div>
        <div class="ov-body">${body}</div>
      </section>`;
  }

  /* الرقم محفوظ بصيغة ‎+9665XXXXXXXX، ويفتح محادثة واتساب للتنسيق. */
  function phoneCell(phone) {
    if (!phone) return none;
    return `<a class="pay ov-link" dir="ltr" target="_blank" rel="noopener noreferrer"
               href="https://wa.me/${String(phone).replace(/\D/g, '')}">${esc(phone)}</a>`;
  }

  function resultRow(r) {
    const at = new Date(r.created_at);
    const who = r.joined
      ? `<b>${esc(r.name)}</b>`
      : '<span class="tag tag-flat">مو الحين</span>';
    const slots = (r.slots || []).length
      ? `<span class="groups">${r.slots.map((s) => `<span class="tag tag-green">${esc(s)}</span>`).join('')}</span>`
      : none;
    return `
      <tr>
        <td>${who}</td>
        <td>${r.player_position ? `<span class="tag tag-flat">${esc(r.player_position)}</span>` : none}</td>
        <td class="num">${phoneCell(r.phone)}</td>
        <td>${slots}</td>
        <td>${r.heard_from ? esc(r.heard_from) : none}</td>
        <td>${r.role ? esc(r.role) : none}</td>
        <td class="num" title="${esc(whenFmt.format(at))}">${esc(dayFmt.format(at))}</td>
      </tr>`;
  }

  function tableBody() {
    const shown = rows.filter((r) => !filter || r.joined === (filter === 'yes'));
    return shown.length
      ? shown.map(resultRow).join('')
      : '<tr><td colspan="7"><div class="empty"><b>لا نتائج</b>لا أحد في هذا الاختيار حتى الآن.</div></td></tr>';
  }

  function render(el, data) {
    rows = data;
    const joined = rows.filter((r) => r.joined);
    const answered = rows.filter((r) => r.heard_from);
    const count = { '': rows.length, yes: joined.length, no: rows.length - joined.length };

    el.innerHTML = `
      <div class="ov-row three">
        ${card('الأوقات المطلوبة', 'يمكن اختيار أكثر من وقت',
          tally(joined.flatMap((r) => r.slots || [])), joined.length)}
        ${card('من وين سمعوا عن تمرين؟', `عدد الإجابات: ${num(answered.length)}`,
          tally(answered.map((r) => heardGroup(r.heard_from))), answered.length)}
        ${card('ايش يوصفهم؟', `عدد الإجابات: ${num(answered.length)}`,
          tally(answered.map((r) => r.role)), answered.length)}
      </div>
      <section class="panel">
        <div class="panel-head">
          <div><h2>طلبات اللعب</h2>
            <span class="count num">ودّه يلعب: ${num(count.yes)} · مو الحين: ${num(count.no)}</span></div>
          <label class="ws-filter">
            <span class="sr-only">فلتر الطلبات</span>
            <select data-play-filter>${Object.entries(FILTERS).map(([k, label]) =>
              `<option value="${k}"${k === filter ? ' selected' : ''}>${label} (${num(count[k])})</option>`).join('')}</select>
          </label>
        </div>
        <div class="table-scroll">
          <table class="data play">
            <thead><tr>
              <th scope="col">الاسم</th><th scope="col">المركز</th><th scope="col">الجوال</th>
              <th scope="col">الأوقات</th><th scope="col">من وين سمع</th>
              <th scope="col">ايش يوصفه</th><th scope="col">التاريخ</th>
            </tr></thead>
            <tbody>${tableBody()}</tbody>
          </table>
        </div>
      </section>`;
  }

  function init(el) {
    el.addEventListener('change', (e) => {
      if (!e.target.matches('[data-play-filter]')) return;
      filter = e.target.value;
      el.querySelector('tbody').innerHTML = tableBody();
    });
  }

  global.TamrinPlay = { init, render };
})(window);
