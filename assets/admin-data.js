/* =========================================================================
   تمرين — طبقة البيانات للوحة التحكم
   ---------------------------------------------------------------------
   هذا الملف هو نقطة الوصل الوحيدة بين الواجهة والخادم. الواجهة في
   admin.js لا تعرف من أين تأتي البيانات — تستدعي TamrinData فقط.

   المرحلة الحالية: بيانات تجريبية (MOCK) تعمل بدون خادم.
   المرحلة القادمة: استبدال أجسام الدوال في قسم «التنفيذ» بنداءات
   Supabase RPC. شكل المُخرجات لا يتغيّر، فلا تحتاج الواجهة أي تعديل.

   عقد البيانات المتوقّع من الخادم لاحقًا:
     signIn(email, password) -> { ok, error }
     signOut()               -> void
     restoreSession()        -> session | null
     overview()              -> { totalUsers, newUsersThisWeek,
                                  activeEvents, totalParticipants, revenue }
     users({ search, page, pageSize })  -> { rows, total }
     activeEvents()          -> [ event ]
     allEvents()             -> [ event + status ]
     eventDetails(eventId)   -> { event, participants, waitlist, declined, no_reply, group_size } | null
     pastEvents({ workspaceId, page, pageSize }) -> { rows, total }
     playResults()           -> [ { joined, name, phone, slots, heard_from, role, … } ]
     playerProfile(userId)   -> { user, scale, my_ratings, groups, activity }
     deleteRating({ raterId, rateeId, workspaceId }) -> { deleted }
   ========================================================================= */

(function (global) {
  'use strict';

  /* ------------------------------------------------------------------
     إعدادات الخادم — تُملأ في مرحلة الربط.
     المفتاح المسموح به هنا هو anon فقط. لا تضع service_role إطلاقًا:
     الموقع ثابت وعام، وأي مفتاح هنا يصل إلى كل زائر.
     ------------------------------------------------------------------ */
  const SUPABASE_URL = 'https://hzsxwnmbdkrmipjtfzlp.supabase.co';
  // مفتاح anon — عام بطبيعته ومقصود وصوله إلى المتصفح. الحماية كلها في RLS
  // وفي دوال admin_* التي ترفض غير المشرفين. لا تضع service_role هنا أبدًا.
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh6c3h3bm1iZGtybWlwanRmemxwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU2NTcwOTksImV4cCI6MjEwMTIzMzA5OX0.Opjcn6HMOWdw07RPDEXGaytKziAsnvvJSzpzuw8NiPY';
  const USE_MOCK = !SUPABASE_ANON_KEY;     // يتحوّل تلقائيًا عند وضع المفتاح

  /* ==================================================================
     بيانات تجريبية
     ================================================================== */
  const FIRST = ['نايف', 'عبدالله', 'محمد', 'سلطان', 'فهد', 'خالد', 'تركي', 'ريان',
                 'عمر', 'بدر', 'يزيد', 'مشعل', 'سعود', 'راكان', 'أنس', 'زياد',
                 'ماجد', 'وليد', 'هيثم', 'صالح'];
  const LAST = ['الشهراني', 'القحطاني', 'العتيبي', 'الدوسري', 'الغامدي', 'الحربي',
                'المطيري', 'الزهراني', 'السبيعي', 'البقمي'];
  const POSITIONS = ['مهاجم', 'وسط', 'مدافع', 'حارس', 'جناح'];
  const WORKSPACES = ['شباب الحي', 'دفعة 2015', 'زملاء العمل', 'نادي الأربعاء', 'عيال الفريج'];

  // معرّفات للمجموعات: الحمولة الحقيقية تُرجع workspace_id، والحذف يحتاجه.
  const MOCK_WORKSPACES = WORKSPACES.map((name, i) => ({ id: `w-${i + 1}`, name }));

  // نفس الحدود المُثبَّتة في admin_get_player_profile. تُرسل في الحمولة
  // لأنّ الواجهة لا يجوز أن تُثبّت مقامًا للأشرطة.
  const MOCK_SCALE = { min: 1, max: 99 };

  const DAY = 86400000;
  const now = Date.now();

  function seeded(i) {           // عشوائية ثابتة — نفس البيانات في كل تحميل
    const x = Math.sin(i * 9301 + 49297) * 233280;
    return x - Math.floor(x);
  }

  const MOCK_USERS = Array.from({ length: 47 }, (_, i) => {
    const first = FIRST[Math.floor(seeded(i + 1) * FIRST.length)];
    const last = LAST[Math.floor(seeded(i + 31) * LAST.length)];
    const hasPay = seeded(i + 77) > 0.28;
    return {
      user_id: `u-${String(i + 1).padStart(3, '0')}`,
      name: `${first} ${last}`,
      postion: POSITIONS[Math.floor(seeded(i + 13) * POSITIONS.length)],
      stc_pay_number: hasPay
        ? '05' + String(Math.floor(seeded(i + 53) * 90000000) + 10000000)
        : null,
      avatar_url: null,
      created_at: new Date(now - Math.floor(seeded(i + 7) * 96) * DAY).toISOString(),
      workspace_count: 1 + Math.floor(seeded(i + 91) * 3),
      workspaces: (() => {
        const n = 1 + Math.floor(seeded(i + 91) * 3);
        const first = Math.floor(seeded(i + 97) * MOCK_WORKSPACES.length);
        return Array.from({ length: n }, (_, k) => MOCK_WORKSPACES[(first + k) % MOCK_WORKSPACES.length])
          .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
      })()
    };
  }).sort((a, b) => b.created_at.localeCompare(a.created_at));

  /* تقييمات تجريبية. المقيّمون مستخدمون حقيقيون من MOCK_USERS حتى تعمل
     أسماؤهم وصفوفهم كما في الإنتاج. المستخدم الأول u-001 هو «أنا» في
     وضع التجربة، فيظهر مسار «تقييمي» وشارة «أنت» بلا خادم. */
  const MOCK_ME = 'u-001';

  const MOCK_RATINGS = (() => {
    const rows = [];
    MOCK_USERS.forEach((ratee, ri) => {
      const groupCount = Math.floor(seeded(ri + 101) * 3);      // 0..2
      for (let g = 0; g < groupCount; g++) {
        const ws = MOCK_WORKSPACES[Math.floor(seeded(ri * 7 + g + 103) * MOCK_WORKSPACES.length)];
        const raterCount = 1 + Math.floor(seeded(ri * 11 + g + 107) * 4);   // 1..4
        for (let k = 0; k < raterCount; k++) {
          const rater = MOCK_USERS[Math.floor(seeded(ri * 13 + g * 5 + k + 109) * MOCK_USERS.length)];
          if (rater.user_id === ratee.user_id) continue;         // لا أحد يقيّم نفسه
          if (rows.some((x) => x.rater_id === rater.user_id
                            && x.ratee_id === ratee.user_id
                            && x.workspace_id === ws.id)) continue;   // المفتاح مركّب
          const at = (n) => 20 + Math.floor(seeded(ri * 17 + g * 3 + k + n) * 79);
          rows.push({
            rater_id: rater.user_id,
            ratee_id: ratee.user_id,
            workspace_id: ws.id,
            pace: at(1), shooting: at(2), passing: at(3),
            defending: at(4), stamina: at(5), awareness: at(6),
            created_at: new Date(now - Math.floor(seeded(ri + k + 131) * 60) * DAY).toISOString(),
            updated_at: new Date(now - Math.floor(seeded(ri + k + 137) * 30) * DAY).toISOString()
          });
        }
      }
    });
    // «أنا» أقيّم بعض اللاعبين، حتى لا تكون بطاقة «تقييمي» فارغة دائمًا
    rows.slice(0, 40).forEach((r, i) => {
      if (i % 9 !== 0 || r.ratee_id === MOCK_ME) return;
      if (rows.some((x) => x.rater_id === MOCK_ME
                        && x.ratee_id === r.ratee_id
                        && x.workspace_id === r.workspace_id)) return;
      rows.push(Object.assign({}, r, { rater_id: MOCK_ME }));
    });
    return rows;
  })();

  /* متوسّط بسيط — وضع التجربة لا يعرف الصيغة الموزونة بالمركز، وهي على
     الخادم. مقصود ألّا يتطابق الرقمان: هذا مسار العرض لا مسار الحساب. */
  function mockOverall(r) {
    const keys = ['pace', 'shooting', 'passing', 'defending', 'stamina', 'awareness'];
    return Math.round(keys.reduce((s, k) => s + Number(r[k] || 0), 0) / keys.length);
  }

  const LOCATIONS = ['ملعب الروضة', 'ملاعب النخبة — حي الياسمين', 'صالة بادل تايم',
                     'ملعب الملقا', 'أكاديمية الصقور', 'ملاعب قرطبة', 'نادي حطين'];

  // بداية اليوم الحالي — حتى تقع المواعيد في ساعات المساء لا في وقت التحميل
  const dayStart = (() => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime(); })();

  const MOCK_EVENTS = Array.from({ length: 9 }, (_, i) => {
    const capacity = [10, 12, 14, 16, 22][Math.floor(seeded(i + 3) * 5)];
    const joined = Math.max(3, Math.floor(seeded(i + 41) * capacity));
    const price = [25, 30, 35, 40, 45, 60][Math.floor(seeded(i + 17) * 6)];
    const hour = [18, 19, 20, 21, 22][Math.floor(seeded(i + 37) * 5)];
    const start = dayStart + (1 + Math.floor(seeded(i + 23) * 12)) * DAY + hour * 3600000;
    return {
      id: `e-${String(i + 1).padStart(3, '0')}`,
      // أسماء محايدة — المواعيد عشوائية فلا تُقيَّد بيوم أو وقت
      name: ['تمرين الأسبوع', 'مباراة ودية', 'تمرين اللياقة',
             'مباراة الحي', 'بادل', 'تمرين مفتوح'][Math.floor(seeded(i + 5) * 6)],
      workspace_id: MOCK_WORKSPACES[Math.floor(seeded(i + 11) * WORKSPACES.length)].id,
      workspace_name: WORKSPACES[Math.floor(seeded(i + 11) * WORKSPACES.length)],
      creator_name: `${FIRST[Math.floor(seeded(i + 47) * FIRST.length)]} `
                  + `${LAST[Math.floor(seeded(i + 83) * LAST.length)]}`,
      location: LOCATIONS[Math.floor(seeded(i + 19) * LOCATIONS.length)],
      start_date: new Date(start).toISOString(),
      end_date: new Date(start + 7200000).toISOString(),
      price_per_person: price,
      total_price: price * joined,
      max_participants: capacity,
      participant_count: joined,
      waitlist_count: joined >= capacity ? Math.floor(seeded(i + 61) * 4) : 0,
      paid_count: Math.floor(joined * (0.4 + seeded(i + 67) * 0.6)),
      registration_locked: seeded(i + 71) > 0.78,
      published_at: new Date(now - Math.floor(seeded(i + 29) * 6) * DAY).toISOString()
    };
  }).sort((a, b) => a.start_date.localeCompare(b.start_date));

  /* فعاليات سابقة تجريبية لأول أربع مجموعات؛ الخامسة بلا تاريخ حتى تظهر
     حالة الفراغ. بعضها ملغى. */
  const MOCK_PAST_EVENTS = Array.from({ length: 44 }, (_, k) => {
    const ws = MOCK_WORKSPACES[k % 4];
    const capacity = [10, 12, 14, 16][Math.floor(seeded(k + 201) * 4)];
    const cancelled = seeded(k + 203) > 0.86;
    const joined = cancelled ? Math.floor(seeded(k + 205) * 4) : Math.max(4, Math.floor(seeded(k + 207) * (capacity + 1)));
    const price = [25, 30, 35, 40][Math.floor(seeded(k + 209) * 4)];
    const hour = [18, 19, 20, 21][Math.floor(seeded(k + 211) * 4)];
    const start = dayStart - (1 + Math.floor(k / 4) * 6 + Math.floor(seeded(k + 213) * 5)) * DAY + hour * 3600000;
    return {
      id: `p-${String(k + 1).padStart(3, '0')}`,
      name: ['تمرين الأسبوع', 'مباراة ودية', 'تمرين اللياقة', 'مباراة الحي'][Math.floor(seeded(k + 215) * 4)],
      workspace_id: ws.id,
      workspace_name: ws.name,
      creator_name: `${FIRST[Math.floor(seeded(k + 217) * FIRST.length)]} ${LAST[Math.floor(seeded(k + 219) * LAST.length)]}`,
      location: LOCATIONS[Math.floor(seeded(k + 221) * LOCATIONS.length)],
      start_date: new Date(start).toISOString(),
      end_date: new Date(start + 7200000).toISOString(),
      price_per_person: price,
      total_price: price * joined,
      max_participants: capacity,
      participant_count: joined,
      waitlist_count: 0,
      paid_count: Math.floor(joined * (0.5 + seeded(k + 223) * 0.5)),
      registration_locked: true,
      published_at: new Date(start - 3 * DAY).toISOString(),
      cancelled_at: cancelled ? new Date(start - DAY).toISOString() : null
    };
  });

  // بذرة الفعالية: النشطة e-001 → 1، والسابقة p-001 → 501 حتى لا تتكرّر البيانات
  const mockSeed = (id) => Number(id.slice(2)) + (id[0] === 'p' ? 500 : 0);

  // حالة الدفع للمقعد k — مشتركة بين التفاصيل وصفّ القائمة حتى تتطابق الأعداد
  function mockPayStatus(ev, k) {
    if (k < ev.paid_count) return 'confirmed';
    return seeded(mockSeed(ev.id) * 17 + k) > 0.6 ? 'waived' : 'pending';
  }

  /* تفاصيل فعالية تجريبية. تُبنى من صف القائمة نفسه حتى تتطابق الأرقام:
     عدد المسجّلين = participant_count، والمدفوعون = paid_count. */
  function mockEventDetails(id) {
    const ev = MOCK_EVENTS.concat(MOCK_PAST_EVENTS).find((e) => e.id === id);
    if (!ev) return null;
    const i = mockSeed(id);

    // ترتيب ثابت للمستخدمين خاص بهذه الفعالية
    const pool = MOCK_USERS
      .map((u, k) => ({ u, r: seeded(i * 97 + k) }))
      .sort((a, b) => a.r - b.r)
      .map((x) => x.u);

    const guests = Math.min(2, Math.floor(seeded(i + 131) * 3));
    const memberSeats = ev.participant_count - guests;
    const published = Date.parse(ev.published_at);
    // التسجيلات موزّعة بين النشر والآن. الفعالية المنشورة اليوم تُمدّ نافذتها
    // إلى الوراء حتى لا تقع كل التسجيلات في اللحظة نفسها.
    // نهاية النافذة: الآن للفعالية القادمة، وموعدها للسابقة
    const until = Math.min(now, Date.parse(ev.start_date));
    const span = Math.max(until - published, 6 * 3600000);
    const step = span / (ev.participant_count + ev.waitlist_count + 4);
    const base = until - span;
    const at = (k) => new Date(base + (k + 1) * step).toISOString();
    const status = (k) => mockPayStatus(ev, k);

    const participants = [];
    for (let k = 0; k < ev.participant_count; k++) {
      const st = status(k);
      if (k < memberSeats) {
        const u = pool[k];
        participants.push({
          id: `${id}-p${k}`, user_id: u.user_id, name: u.name, avatar_url: null,
          postion: u.postion, is_guest: false, added_manually: false, added_by_name: null,
          payment_status: st, paid_amount: st === 'confirmed' ? ev.price_per_person : 0,
          registered_at: at(k)
        });
      } else {
        const host = pool[k - memberSeats];
        participants.push({
          id: `${id}-p${k}`, user_id: null, name: `ضيف ${k - memberSeats + 1}`, avatar_url: null,
          postion: null, is_guest: true, added_manually: false, added_by_name: host.name,
          payment_status: st, paid_amount: st === 'confirmed' ? ev.price_per_person : 0,
          registered_at: at(k)
        });
      }
    }

    let next = memberSeats;
    const take = (n) => { const out = pool.slice(next, next + n); next += n; return out; };
    const waitlist = take(ev.waitlist_count).map((u, k) => ({
      user_id: u.user_id, name: u.name, avatar_url: null,
      joined_at: at(ev.participant_count + k)
    }));
    const reasons = ['مسافر', 'عندي دوام', null, 'إصابة'];
    const declined = take(1 + Math.floor(seeded(i + 139) * 3)).map((u, k) => ({
      user_id: u.user_id, name: u.name, avatar_url: null,
      reason_code: null, reason_text: reasons[(i + k) % reasons.length],
      responded_at: at(k + 1)
    }));
    const noReply = take(Math.floor(seeded(i + 149) * 5)).map((u) => ({
      user_id: u.user_id, name: u.name, avatar_url: null
    }));

    return {
      event: {
        id: ev.id, name: ev.name, description: '', workspace_id: ev.workspace_id,
        workspace_name: ev.workspace_name, creator_name: ev.creator_name,
        location: ev.location, start_date: ev.start_date, end_date: ev.end_date,
        price_per_person: ev.price_per_person, total_price: ev.total_price,
        max_participants: ev.max_participants, registration_locked: ev.registration_locked,
        published_at: ev.published_at, cancelled_at: ev.cancelled_at || null
      },
      participants,
      waitlist,
      declined,
      no_reply: noReply,
      group_size: memberSeats + waitlist.length + declined.length + noReply.length
    };
  }

  /* ==================================================================
     التنفيذ — استبدل الأجسام هنا عند الربط بالخادم
     ================================================================== */

  const SESSION_KEY = 'tamrin.admin.session';
  let session = null;

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function persist() {
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) {}
  }

  async function signIn(email, password) {
    if (USE_MOCK) {
      await wait(420);                                  // محاكاة زمن الشبكة
      if (!email || !password) {
        return { ok: false, error: 'أدخل البريد وكلمة المرور.' };
      }
      session = { email, token: 'mock-token', mock: true };
      persist();
      return { ok: true };
    }

    let res;
    try {
      res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
    } catch (e) {
      return { ok: false, error: 'تعذّر الاتصال بالخادم.' };
    }

    if (!res.ok) return { ok: false, error: 'البريد أو كلمة المرور غير صحيحة.' };

    const data = await res.json();
    session = { email, token: data.access_token, refresh: data.refresh_token };

    // التحقق من الصلاحية فورًا: الحساب قد يكون سليمًا لكنه ليس مشرفًا.
    // الرفض يأتي من الخادم لا من الواجهة — الدوال ترفض غير المشرف.
    try {
      await rpc('admin_overview');
    } catch (e) {
      signOut();   // يمسح الجلسة المخزّنة أيضًا، لا المتغيّر فقط
      return { ok: false, error: 'هذا الحساب ليس حساب مشرف.' };
    }

    persist();
    return { ok: true };
  }

  /** تجديد الجلسة عند انتهاء صلاحية الرمز (ساعة واحدة افتراضيًا). */
  async function refresh() {
    if (!session || !session.refresh) return false;
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh })
    });
    if (!res.ok) return false;
    const data = await res.json();
    session.token = data.access_token;
    session.refresh = data.refresh_token;
    persist();
    return true;
  }

  function signOut() {
    session = null;
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  function restoreSession() {
    if (session) return session;
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) session = JSON.parse(raw);
    } catch (e) { session = null; }
    /* جلسة تجريبية محفوظة لا تصلح بعد الربط بالخادم، ولا العكس: الرمز
       'mock-token' يُرسَل إلى Supabase فيردّه بـ 400، فتظهر اللوحة كأنها
       داخلة وهي فارغة بلا سبب ظاهر. نُسقط الجلسة المخالفة بدل تمريرها. */
    if (session && !!session.mock !== USE_MOCK) signOut();
    return session;
  }

  function isMock() { return USE_MOCK; }

  /**
   * نداء RPC موحّد. يُجدّد الرمز مرة واحدة عند 401 ثم يعيد المحاولة.
   * المفتاح المُرسل هو anon فقط — الصلاحية تأتي من رمز الجلسة.
   */
  async function rpc(fn, args, retried) {
    if (!session) throw new Error('لا توجد جلسة');

    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(args || {})
    });

    if (res.status === 401 && !retried && await refresh()) {
      return rpc(fn, args, true);
    }
    // 403 أو خطأ الدالة نفسها (42501) = ليس مشرفًا
    if (res.status === 401 || res.status === 403) throw new Error('غير مصرّح');
    if (!res.ok) throw new Error('تعذّر جلب البيانات');

    return res.json();
  }

  async function overview() {
    if (USE_MOCK) {
      await wait(260);
      const weekAgo = now - 7 * DAY;
      return {
        totalUsers: MOCK_USERS.length,
        newUsersThisWeek: MOCK_USERS.filter((u) => Date.parse(u.created_at) >= weekAgo).length,
        activeEvents: MOCK_EVENTS.length,
        totalParticipants: MOCK_EVENTS.reduce((s, e) => s + e.participant_count, 0),
        revenue: MOCK_EVENTS.reduce((s, e) => s + e.total_price, 0)
      };
    }
    return rpc('admin_overview');
  }

  /* أرقام تبويب «نظرة عامة». الشكل مطابق لما تُرجعه admin_home_insights. */
  async function homeInsights() {
    if (!USE_MOCK) return rpc('admin_home_insights');
    await wait(300);
    const weekStart = (k) => new Date(now - (k + 1) * 7 * DAY).toISOString();
    const series = (vals, key, extra) => vals.map((v, i) => ({
      start: weekStart(vals.length - 1 - i), [key]: v, ...(extra ? extra(v, i) : {})
    }));
    const firsts = [19, 18, 21, 20, 25, 22, 27, 25, 29, 30, 29, 36];
    return {
      generatedAt: new Date(now).toISOString(),
      features: {
        events: 82, recurring: 56, mapLink: 43, lineup: 30, manual: 9,
        seats: 940, guestSeats: 169, players: 277, raters: 80,
        feedback: [{ feature: 'lineup', avg: 4.6, count: 31 }]
      },
      reach: {
        users: 486, pushUsers: 360, ios: 328, web: 32, sent7: 1842, failed7: 77,
        openToday: 96, openWeek: 211, openOlder: 53
      },
      life: { total: 486, noGroup: 97, notRegistered: 58, active: 214, slipping: 63, gone: 54 },
      journey: { signups: 142, joined: 96, registered: 71, registeredTwice: 44, joinedFirstHour: 79 },
      noGroup: { total: 97, d7: 21, d30: 33, older: 43, opened7: 34, reachable: 61 },
      activity: {
        weeks: series([148, 160, 171, 186, 198, 214, 229, 245, 262, 281, 297, 318], 'total',
          (v, i) => ({ first: firsts[i] })),
        active7: 318, prev7: 297,
        actions: { open: 307, register: 171, rate: 64, decline: 41, join: 38, create: 19, signup: 38 },
        prevMonth: 352, prevMonthBack: 275, olderMonth: 310, olderMonthBack: 226
      },
      rating: {
        members: 389, raters: 138, rated: 251, ratings: 1264, ratings7: 118, perRater: 9.2,
        repeatRaters: 57, since: new Date(now - 84 * DAY).toISOString(),
        weeks: series([212, 164, 121, 96, 88, 79, 84, 71, 66, 73, 92, 118], 'count'),
        coverNone: 138, coverFew: 97, coverMany: 154,
        groupsTotal: 41, groupsRating: 17,
        groups: MOCK_WORKSPACES.slice(0, 5).map((w, i) => ({
          name: w.name, members: [26, 22, 18, 14, 9][i],
          raters: [19, 13, 8, 3, 1][i], ratings: [312, 201, 96, 27, 4][i]
        })),
        topRaters: MOCK_USERS.slice(0, 5).map((u, i) => ({
          user_id: u.user_id, name: u.name, ratees: [41, 36, 29, 25, 22][i],
          last_at: new Date(now - [0, 1, 3, 5, 6][i] * DAY).toISOString()
        }))
      }
    };
  }

  /* workspace: '' الكل، 'active' في مجموعة نشطة، 'none' بلا مجموعة، أو معرّف مجموعة. */
  async function users({ search = '', page = 1, pageSize = 12, workspace = '' } = {}) {
    if (USE_MOCK) {
      await wait(200);
      const q = search.trim();
      const active = new Set(MOCK_EVENTS.map((e) => e.workspace_id));
      const filtered = MOCK_USERS
        .filter((u) => !q || u.name.includes(q) || (u.stc_pay_number || '').includes(q))
        .filter((u) => !workspace
          || (workspace === 'active' ? u.workspaces.some((w) => active.has(w.id))
              : workspace === 'none' ? u.workspaces.length === 0
              : u.workspaces.some((w) => w.id === workspace)));
      const start = (page - 1) * pageSize;
      return { rows: filtered.slice(start, start + pageSize), total: filtered.length };
    }
    const args = { p_search: search, p_page: page, p_page_size: pageSize };
    // يُرسل فقط عند اختيار فلتر، فتبقى الصفحة تعمل قبل تشغيل admin-users-groups.sql.
    if (workspace) args.p_workspace = workspace;
    return rpc('admin_list_users', args);
  }

  async function activeWorkspaces() {
    if (USE_MOCK) {
      await wait(120);
      const ids = new Set(MOCK_EVENTS.map((e) => e.workspace_id));
      return MOCK_WORKSPACES.filter((w) => ids.has(w.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    }
    return rpc('admin_list_active_workspaces');
  }

  async function activeEvents() {
    if (USE_MOCK) {
      await wait(240);
      return MOCK_EVENTS;
    }
    return rpc('admin_list_active_events');
  }

  /* كل الفعاليات مع status: active | draft | cancelled | small | ended.
     النشطة أولًا بالأقرب موعدًا، ثم البقية بالأحدث موعدًا.
     قبل تشغيل admin-all-events.sql تبقى القائمة النشطة وحدها. */
  async function allEvents() {
    if (USE_MOCK) {
      await wait(240);
      const active = MOCK_EVENTS.map((e) => ({ ...e, status: 'active' }));
      const rest = MOCK_PAST_EVENTS
        .map((e) => ({ ...e, status: e.cancelled_at ? 'cancelled' : 'ended' }))
        .sort((a, b) => b.start_date.localeCompare(a.start_date));
      return active.concat(rest);
    }
    try {
      return await rpc('admin_list_all_events');
    } catch (e) {
      const active = await rpc('admin_list_active_events');
      return active.map((ev) => ({ ...ev, status: 'active' }));
    }
  }

  async function eventDetails(eventId) {
    if (USE_MOCK) {
      await wait(260);
      return mockEventDetails(eventId);
    }
    return rpc('admin_event_details', { p_event_id: eventId });
  }

  async function pastEvents({ workspaceId, page = 1, pageSize = 10 } = {}) {
    if (USE_MOCK) {
      await wait(280);
      const all = MOCK_PAST_EVENTS
        .filter((e) => e.workspace_id === workspaceId)
        .sort((a, b) => b.start_date.localeCompare(a.start_date) || a.id.localeCompare(b.id));
      const rows = all.slice((page - 1) * pageSize, page * pageSize).map((e) => {
        let waived = 0;
        for (let k = 0; k < e.participant_count; k++) if (mockPayStatus(e, k) === 'waived') waived++;
        return {
          id: e.id, name: e.name, location: e.location,
          start_date: e.start_date, end_date: e.end_date,
          max_participants: e.max_participants, price_per_person: e.price_per_person,
          cancelled_at: e.cancelled_at,
          participant_count: e.participant_count, paid_count: e.paid_count, waived_count: waived
        };
      });
      return { rows, total: all.length };
    }
    return rpc('admin_list_workspace_past_events', {
      p_workspace_id: workspaceId, p_page: page, p_page_size: pageSize
    });
  }

  /* نتائج صفحة /play، الأحدث أولًا. joined = false لمن ضغط «لا، مو الحين»
     وأجاب عن السؤالين فقط، فلا اسم له ولا جوال. */
  async function playResults() {
    if (!USE_MOCK) return rpc('admin_list_play_results');
    await wait(220);
    const SLOTS = ['الأحد 6 إلى 7:30 م', 'الأربعاء 7:30 إلى 9 م', 'السبت 7:30 إلى 9 م'];
    const HEARD = ['من صديق', 'من السوشل ميديا', 'من تمرين أو مجموعة', 'غير كذا: يوتيوب'];
    const ROLES = ['أبغى أبدأ تمرين مع الشباب', 'عضو وأبغى أستكشف', 'مشرف وأبغى أنقل فريقي'];
    const SPOTS = ['وسط', 'هجوم', 'حارس', 'دفاع'];
    return Array.from({ length: 14 }, (_, i) => {
      const joined = i % 4 !== 3;
      const answered = !joined || i !== 5;      // طلب أُرسل بلا إجابات
      return {
        id: `play-${i + 1}`, joined,
        created_at: new Date(now - i * 0.4 * DAY).toISOString(),
        name: joined ? MOCK_USERS[i].name : null,
        player_position: joined ? SPOTS[i % 4] : null,
        city: joined ? 'الرياض' : null,
        venue: joined ? 'أكاديمية فارس' : null,
        slots: joined ? SLOTS.filter((_, k) => k === i % 3 || (i % 2 === 0 && k === 2)) : null,
        phone: joined ? `+9665000000${String(i + 10)}` : null,
        source: joined ? 'email' : null,
        heard_from: answered ? HEARD[i % 3 === 2 ? 3 : i % 3] : null,
        role: answered ? ROLES[i % 3] : null
      };
    });
  }

  async function playerProfile(userId) {
    if (USE_MOCK) {
      await wait(260);
      const user = MOCK_USERS.find((u) => u.user_id === userId);
      if (!user) throw new Error('المستخدم غير موجود');

      const mine = MOCK_RATINGS
        .filter((r) => r.ratee_id === userId && r.rater_id === MOCK_ME)
        .map((r) => {
          const ws = MOCK_WORKSPACES.find((w) => w.id === r.workspace_id);
          return Object.assign({}, r, {
            workspace_name: ws ? ws.name : '—',
            overall: mockOverall(r)
          });
        });

      const byWorkspace = new Map();
      MOCK_RATINGS.filter((r) => r.ratee_id === userId).forEach((r) => {
        if (!byWorkspace.has(r.workspace_id)) byWorkspace.set(r.workspace_id, []);
        byWorkspace.get(r.workspace_id).push(r);
      });

      const ATTR = ['pace', 'shooting', 'passing', 'defending', 'stamina', 'awareness'];
      const groups = [...byWorkspace.entries()].map(([wsId, list]) => {
        const ws = MOCK_WORKSPACES.find((w) => w.id === wsId);
        const averages = {};
        ATTR.forEach((k) => {
          averages[k] = Math.round(
            (list.reduce((s, r) => s + Number(r[k] || 0), 0) / list.length) * 10) / 10;
        });
        return {
          workspace_id: wsId,
          name: ws ? ws.name : '—',
          rater_count: list.length,
          overall: mockOverall(averages),
          averages: averages,
          raters: list.map((r) => {
            const ru = MOCK_USERS.find((u) => u.user_id === r.rater_id);
            return Object.assign({}, r, {
              name: ru ? ru.name : 'مستخدم محذوف',
              avatar_url: null,
              is_me: r.rater_id === MOCK_ME,
              overall: mockOverall(r)
            });
          })
        };
      });

      return {
        user: {
          user_id: user.user_id, name: user.name, postion: user.postion,
          avatar_url: user.avatar_url, stc_pay_number: user.stc_pay_number,
          created_at: user.created_at
        },
        scale: MOCK_SCALE,
        my_ratings: mine,
        groups: groups,
        activity: {
          workspace_count: user.workspace_count,
          events_joined: 1 + Math.floor(seeded(MOCK_USERS.indexOf(user) + 151) * 14),
          events_created: Math.floor(seeded(MOCK_USERS.indexOf(user) + 157) * 5)
        }
      };
    }
    return rpc('admin_get_player_profile', { p_user_id: userId });
  }

  async function deleteRating({ raterId, rateeId, workspaceId }) {
    if (USE_MOCK) {
      await wait(300);
      const i = MOCK_RATINGS.findIndex((r) => r.rater_id === raterId
                                           && r.ratee_id === rateeId
                                           && r.workspace_id === workspaceId);
      if (i < 0) throw new Error('التقييم غير موجود');
      MOCK_RATINGS.splice(i, 1);
      return { deleted: 1 };
    }
    return rpc('admin_delete_player_rating', {
      p_rater_id: raterId, p_ratee_id: rateeId, p_workspace_id: workspaceId
    });
  }

  global.TamrinData = {
    signIn, signOut, restoreSession, isMock,
    overview, homeInsights, users, activeWorkspaces, activeEvents, allEvents, eventDetails, pastEvents,
    playResults, playerProfile, deleteRating
  };
})(window);
