/* =========================================================================
   تمرين — منطق لوحة التحكم
   يعتمد على TamrinData فقط (assets/admin-data.js). لا يعرف شيئًا عن مصدر
   البيانات، فاستبدال المصدر لا يمسّ هذا الملف.
   ========================================================================= */

(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  /* ------------------------------------------------------------ أدوات */

  /** الأسماء تأتي من المستخدمين — تُهرَّب دائمًا قبل الإدراج. */
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  // أرقام لاتينية لتطابق بقيّة الموقع
  const nf = new Intl.NumberFormat('ar-SA-u-nu-latn');
  const num = (n) => nf.format(n ?? 0);

  const dateFmt = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
    year: 'numeric', month: 'short', day: 'numeric'
  });
  const whenFmt = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit'
  });
  const asDate = (iso) => dateFmt.format(new Date(iso));
  const asWhen = (iso) => whenFmt.format(new Date(iso));

  const initials = (name) => String(name || '؟').trim().charAt(0);

  function colspanRow(tbody, cols, html) {
    tbody.innerHTML = `<tr><td colspan="${cols}"><div class="empty">${html}</div></td></tr>`;
  }

  /* ------------------------------------------------------ بوابة الدخول */

  const loginWrap = $('login');
  const dash = $('dash');

  function showDash(session) {
    loginWrap.hidden = true;
    loginWrap.style.display = 'none';
    dash.hidden = false;
    $('whoEmail').textContent = session.email || '';
    $('demoBanner').hidden = !TamrinData.isMock();
    loadAll();
    route();
  }

  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('loginBtn');
    const err = $('loginError');
    err.classList.remove('on');
    btn.disabled = true;
    btn.textContent = 'جارٍ الدخول…';

    const res = await TamrinData.signIn($('email').value.trim(), $('password').value);

    btn.disabled = false;
    btn.textContent = 'دخول';
    if (!res.ok) {
      err.textContent = res.error || 'تعذّر الدخول.';
      err.classList.add('on');
      return;
    }
    showDash(TamrinData.restoreSession());
  });

  $('signOutBtn').addEventListener('click', () => {
    TamrinData.signOut();
    location.reload();
  });

  /* --------------------------------------------------------- الأرقام */

  async function loadStats() {
    const cards = document.querySelectorAll('.stat-card');
    try {
      const o = await TamrinData.overview();
      $('sUsers').textContent = num(o.totalUsers);
      $('sUsersSub').innerHTML = o.newUsersThisWeek > 0
        ? `<span class="up">+${num(o.newUsersThisWeek)}</span> هذا الأسبوع`
        : 'لا انضمام هذا الأسبوع';
      $('sEvents').textContent = num(o.activeEvents);
      $('sParts').textContent = num(o.totalParticipants);
      $('sRev').textContent = num(o.revenue);
    } catch (e) {
      $('sUsersSub').textContent = 'تعذّر الجلب';
    } finally {
      cards.forEach((c) => c.classList.remove('loading'));
    }
  }

  /* ----------------------------------------------------- المستخدمون */

  const PAGE_SIZE = 12;
  let page = 1;
  let search = '';
  let workspace = '';   // '' الكل، 'active'، أو معرّف مجموعة
  let total = 0;

  /* أسماء المجموعات. قبل تشغيل admin-users-groups.sql لا تأتي القائمة،
     فيبقى العدد كما كان. */
  function groupsCell(u) {
    if (!Array.isArray(u.workspaces)) return `<span class="num">${num(u.workspace_count)}</span>`;
    if (!u.workspaces.length) return '<span class="pay-none">—</span>';
    return `<span class="groups">${u.workspaces
      .map((w) => `<span class="tag tag-flat">${esc(w.name)}</span>`).join('')}</span>`;
  }

  function userRow(u) {
    const pay = u.stc_pay_number
      ? `<span class="pay" dir="ltr">${esc(u.stc_pay_number)}</span>`
      : '<span class="pay-none">—</span>';
    return `
      <tr>
        <td>
          <button type="button" class="who row-open" data-id="${esc(u.user_id)}">
            <span class="avatar" aria-hidden="true">${esc(initials(u.name))}</span>
            <b>${esc(u.name)}</b>
          </button>
        </td>
        <td><span class="tag tag-flat">${esc(u.postion || '—')}</span></td>
        <td class="num">${pay}</td>
        <td>${groupsCell(u)}</td>
        <td class="num">${asDate(u.created_at)}</td>
      </tr>`;
  }

  async function loadUsers() {
    const body = $('usersBody');
    colspanRow(body, 5, '<span class="skel" style="width:180px;margin-inline:auto"></span>');
    try {
      const res = await TamrinData.users({ search, page, pageSize: PAGE_SIZE, workspace });
      total = res.total;

      if (!res.rows.length) {
        colspanRow(body, 5, search
          ? `<b>لا نتائج</b>لا يوجد مستخدم يطابق «${esc(search)}».`
          : workspace
            ? '<b>لا نتائج</b>لا يوجد مستخدم في هذا الاختيار.'
            : '<b>لا مستخدمين بعد</b>لم ينضم أحد حتى الآن.');
      } else {
        body.innerHTML = res.rows.map(userRow).join('');
      }

      $('usersCount').textContent = `${num(total)} مستخدم`;
      const from = total ? (page - 1) * PAGE_SIZE + 1 : 0;
      const to = Math.min(page * PAGE_SIZE, total);
      $('usersInfo').textContent = `${num(from)}–${num(to)} من ${num(total)}`;
      $('prevBtn').disabled = page <= 1;
      $('nextBtn').disabled = to >= total;
    } catch (e) {
      colspanRow(body, 5, '<b>تعذّر جلب المستخدمين</b>تحقّق من الاتصال وحاول مجددًا.');
    }
  }

  let searchTimer;
  $('userSearch').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    const v = e.target.value;
    searchTimer = setTimeout(() => { search = v; page = 1; loadUsers(); }, 220);
  });

  $('wsFilter').addEventListener('change', (e) => {
    workspace = e.target.value; page = 1; loadUsers();
  });

  /* قائمة الفلتر: «الكل»، «في مجموعة نشطة»، ثم كل مجموعة نشطة باسمها.
     لو فشل الجلب (مثلًا قبل تشغيل الـSQL) يبقى الخياران الأولان فقط. */
  async function loadWorkspaceFilter() {
    const sel = $('wsFilter');
    try {
      const list = await TamrinData.activeWorkspaces();
      sel.querySelectorAll('option[data-ws]').forEach((o) => o.remove());
      sel.insertAdjacentHTML('beforeend', list
        .map((w) => `<option data-ws value="${esc(w.id)}">${esc(w.name)}</option>`).join(''));
    } catch (e) { /* يبقى الخياران الأولان */ }
  }

  /* اسم المستخدم يفتح ورقته. زرّ حقيقي: Enter و Space يعملان من نفسهما،
     والصفّ يبقى صفًّا في شجرة الوصول. */
  $('usersBody').addEventListener('click', (e) => {
    const btn = e.target.closest('.row-open');
    if (btn && btn.dataset.id) TamrinPlayer.open(btn.dataset.id);
  });

  $('prevBtn').addEventListener('click', () => { if (page > 1) { page--; loadUsers(); } });
  $('nextBtn').addEventListener('click', () => { page++; loadUsers(); });

  /* ------------------------------------------------------ الفعاليات */

  // حالة كل فعالية كما يحسبها admin_list_all_events، بترتيب قائمة الفلتر.
  const EVENT_STATUS = {
    active:    { label: 'نشطة',          tag: 'tag-green' },
    small:     { label: 'مجموعة صغيرة',  tag: 'tag-peach' },
    draft:     { label: 'مسودة',          tag: 'tag-flat' },
    ended:     { label: 'منتهية',         tag: 'tag-flat' },
    cancelled: { label: 'ملغاة',          tag: 'tag-flat' }
  };

  let allEventRows = [];
  let eventStatus = '';   // '' الكل، أو مفتاح من EVENT_STATUS
  let eventQuery = '';    // نصّ البحث بعد التوحيد

  /* توحيد للبحث العربي: الهمزات على الألف، التاء المربوطة، الألف المقصورة،
     والتشكيل والتطويل، حتى يجد «اساطير» «أساطير». */
  const fold = (v) => String(v ?? '').toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .trim();

  // الحقول التي يبحث فيها: اسم الفعالية والمجموعة والمنظّم والموقع
  const eventText = (ev) => fold(
    [ev.name, ev.workspace_name, ev.creator_name, ev.location].join(' '));

  function eventRow(ev) {
    const cap = ev.max_participants;
    const pct = cap ? Math.min(100, Math.round((ev.participant_count / cap) * 100)) : 0;
    const full = cap && ev.participant_count >= cap;

    const seats = cap
      ? `<span class="meter">
           <span class="bar"><i class="${full ? 'full' : ''}" style="width:${pct}%"></i></span>
           <span class="txt">${num(ev.participant_count)}/${num(cap)}</span>
         </span>`
      : `<span class="meter"><span class="txt">${num(ev.participant_count)}</span></span>`;

    const wait = ev.waitlist_count > 0
      ? ` <span class="tag tag-peach">+${num(ev.waitlist_count)} انتظار</span>` : '';

    const paidAll = ev.paid_count >= ev.participant_count;
    const pay = `<span class="tag ${paidAll ? 'tag-green' : 'tag-flat'}">${num(ev.paid_count)}/${num(ev.participant_count)}</span>`;

    // التسجيل لا معنى له لفعالية انتهت أو أُلغيت
    const reg = ev.status === 'ended' || ev.status === 'cancelled'
      ? '<span class="pay-none">—</span>'
      : ev.registration_locked
        ? '<span class="tag tag-flat">مقفل</span>'
        : '<span class="tag tag-lime">مفتوح</span>';

    const st = EVENT_STATUS[ev.status] || EVENT_STATUS.active;
    const status = ` <span class="tag ${st.tag}">${st.label}</span>`;

    return `
      <tr class="row-link" tabindex="0" data-event="${esc(ev.id)}">
        <td><b>${esc(ev.name)}</b>${status}${wait}</td>
        <td>
          <span class="who">
            <span class="avatar sm" aria-hidden="true">${esc(initials(ev.creator_name))}</span>
            ${esc(ev.creator_name || '—')}
          </span>
        </td>
        <td>${esc(ev.workspace_name)}</td>
        <td>${esc(ev.location)}</td>
        <td class="num">${asWhen(ev.start_date)}</td>
        <td>${seats}</td>
        <td class="num">${num(ev.price_per_person)} ريال</td>
        <td>${pay}</td>
        <td>${reg}</td>
      </tr>`;
  }

  function renderEvents() {
    const body = $('eventsBody');
    const rows = allEventRows.filter((ev) =>
      (!eventStatus || ev.status === eventStatus)
      && (!eventQuery || eventText(ev).includes(eventQuery)));

    if (!rows.length) {
      colspanRow(body, 9, eventQuery
        ? `<b>لا نتائج</b>لا توجد فعالية تطابق «${esc($('eventSearch').value.trim())}».`
        : eventStatus
          ? `<b>لا نتائج</b>لا توجد فعالية «${EVENT_STATUS[eventStatus].label}».`
          : '<b>لا فعاليات بعد</b>لم تُنشأ أي فعالية حتى الآن.');
    } else {
      body.innerHTML = rows.map(eventRow).join('');
    }

    const active = allEventRows.filter((ev) => ev.status === 'active').length;
    $('eventsCount').textContent = eventStatus || eventQuery
      ? `${num(rows.length)} من ${num(allEventRows.length)} فعالية`
      : `${num(allEventRows.length)} فعالية · ${num(active)} نشطة`;
  }

  /* خيارات الفلتر بعدد كل حالة. الحالات الغائبة لا تظهر. */
  function fillStatusFilter() {
    const sel = $('evStatusFilter');
    const counts = {};
    allEventRows.forEach((ev) => { counts[ev.status] = (counts[ev.status] || 0) + 1; });
    if (eventStatus && !counts[eventStatus]) eventStatus = '';
    sel.innerHTML = `<option value="">كل الفعاليات (${num(allEventRows.length)})</option>`
      + Object.keys(EVENT_STATUS).filter((k) => counts[k])
        .map((k) => `<option value="${k}">${EVENT_STATUS[k].label} (${num(counts[k])})</option>`)
        .join('');
    sel.value = eventStatus;
  }

  async function loadEvents() {
    const body = $('eventsBody');
    colspanRow(body, 9, '<span class="skel" style="width:180px;margin-inline:auto"></span>');
    try {
      allEventRows = await TamrinData.allEvents();
      fillStatusFilter();
      renderEvents();
    } catch (e) {
      colspanRow(body, 9, '<b>تعذّر جلب الفعاليات</b>تحقّق من الاتصال وحاول مجددًا.');
    }
  }

  // البيانات كلها في الصفحة، فالبحث محلّي ولا يحتاج انتظارًا طويلًا
  let eventSearchTimer;
  $('eventSearch').addEventListener('input', (e) => {
    clearTimeout(eventSearchTimer);
    const v = e.target.value;
    eventSearchTimer = setTimeout(() => { eventQuery = fold(v); renderEvents(); }, 120);
  });

  $('evStatusFilter').addEventListener('change', (e) => {
    eventStatus = e.target.value; renderEvents();
  });

  // يُعلَّم عند الدخول من الجدول حتى يعود «رجوع» بالمتصفّح بدل مسح العنوان
  let cameFromDash = false;

  function openEventRow(tr) {
    if (!tr || !tr.dataset.event) return;
    cameFromDash = true;
    location.hash = `event/${encodeURIComponent(tr.dataset.event)}`;
  }

  $('eventsBody').addEventListener('click', (e) => openEventRow(e.target.closest('tr.row-link')));
  $('eventsBody').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const tr = e.target.closest('tr.row-link');
    if (!tr) return;
    e.preventDefault();
    openEventRow(tr);
  });

  /* --------------------------------------------------------- الأقسام */

  const TABS = { home: ['tabHome', 'panelHome'], users: ['tabUsers', 'panelUsers'], events: ['tabEvents', 'panelEvents'], play: ['tabPlay', 'panelPlay'] };
  let lastTab = 'home';

  function selectTab(which) {
    lastTab = which;
    Object.entries(TABS).forEach(([name, [tab, panel]]) => {
      $(tab).setAttribute('aria-selected', String(name === which));
      $(panel).hidden = name !== which;
    });
  }
  $('tabHome').addEventListener('click', () => selectTab('home'));
  $('tabUsers').addEventListener('click', () => selectTab('users'));
  $('tabEvents').addEventListener('click', () => selectTab('events'));
  $('tabPlay').addEventListener('click', () => {
    selectTab('play');
    $('tabPlay').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  /* ------------------------------------------------------- الموجّه */

  function route() {
    const m = /^#event\/(.+)$/.exec(location.hash);
    const onEvent = !!m;
    $('stats').hidden = onEvent;
    $('segTabs').hidden = onEvent;
    if (onEvent) {
      lastTab = 'events';            // «رجوع» يعيد إلى جدول الفعاليات
      $('panelHome').hidden = true;
      $('panelUsers').hidden = true;
      $('panelEvents').hidden = true;
      $('panelPlay').hidden = true;
      TamrinEvent.open(decodeURIComponent(m[1]));
    } else {
      TamrinEvent.close();
      selectTab(lastTab);
    }
  }

  function backToDash() {
    if (cameFromDash) {
      cameFromDash = false;
      history.back();
      return;
    }
    history.pushState(null, '', location.pathname + location.search);
    route();
  }

  window.addEventListener('hashchange', () => { if (!dash.hidden) route(); });

  /* ---------------------------------------------------- البحث الشامل */

  TamrinPlayer.init();
  TamrinEvent.init({
    onBack: backToDash,
    onOpenPlayer: (userId) => TamrinPlayer.open(userId)
  });
  TamrinSearch.init({
    onSelect: (userId) => TamrinPlayer.open(userId)
  });

  $('searchTrigger').addEventListener('click', () => TamrinSearch.open());

  /* ⌘K / Ctrl+K في أي مكان، و«/» فقط خارج حقول الكتابة حتى لا تُختطف
     الشرطة من حقل بحث المستخدمين. */
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')
                || document.activeElement?.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      TamrinSearch.open();
      return;
    }
    if (e.key === '/' && !typing && !TamrinSearch.isOpen()) {
      e.preventDefault();
      TamrinSearch.open();
    }
  });

  /* ----------------------------------------------------------- إقلاع */

  /* ------------------------------------------------------- نظرة عامة */

  TamrinHome.init($('panelHome'), {
    onShowNoGroup: () => {
      workspace = 'none';
      $('wsFilter').value = 'none';
      page = 1;
      loadUsers();
      selectTab('users');
    },
    onOpenPlayer: (userId) => TamrinPlayer.open(userId)
  });

  async function loadHome() {
    const el = $('panelHome');
    TamrinHome.message(el, 'جارٍ التحميل…', '');
    try {
      TamrinHome.render(el, await TamrinData.homeInsights());
    } catch (e) {
      TamrinHome.message(el, 'تعذّر جلب الأرقام',
        'إن لم يُنفَّذ الملف supabase/admin-home-insights.sql على قاعدة الإنتاج بعد، نفّذه ثم حدّث الصفحة.');
    }
  }

  /* ---------------------------------------------------- طلبات اللعب */

  TamrinPlay.init($('panelPlay'));

  async function loadPlay() {
    const el = $('panelPlay');
    TamrinHome.message(el, 'جارٍ التحميل…', '');
    try {
      TamrinPlay.render(el, await TamrinData.playResults());
    } catch (e) {
      TamrinHome.message(el, 'تعذّر جلب طلبات اللعب',
        'إن لم يُنفَّذ الملف supabase/admin-play-results.sql على قاعدة الإنتاج بعد، نفّذه ثم حدّث الصفحة.');
    }
  }

  function loadAll() {
    loadStats();
    loadHome();
    loadUsers();
    loadWorkspaceFilter();
    loadEvents();
    loadPlay();
  }

  const existing = TamrinData.restoreSession();
  if (existing) showDash(existing);
})();
