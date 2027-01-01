// A deterministic member journey that runs with no backend at all.
//
// Same idea as HomeDebugMemberFixture on iOS: open the site with `?demo=1`
// and every RPC is answered from memory, so the whole walk — the shelf and
// the archive, register, add and remove a guest, pay by card or by transfer,
// an older workout that blocks registering until it is paid, decline, the
// waiting list, a published lineup, rating a player, a registration that
// opens later, guests switched off, asking an organizer who approves by
// hand, and man of the match from either side — can be exercised on a
// laptop with no Supabase project, no email code, no card, and no risk of
// writing to a real group. The flag is sticky for the tab so navigation keeps
// it. `?demo=new` is the same walk by someone signing in for the first time,
// and `?demo=nominee` by someone the organizer has just named, who has neither
// a card nor a place; `nominee-card` and `nominee-place` miss only that one.
// `?demo=card` is by someone who made his card before and has two portraits to
// choose from, and `?demo=login` starts before signing in: any address and any
// six digits but 000000 get in, and signing out leads back there. Invite links
// to try at `/join/<code>`: DEMOOPENJOIN lets him in, DEMOAPPROVAL asks its
// admin, DEMODECLINED was told no, and DEMO-VOLL is a group he is already in.

import { t } from './words.js'
import { RATING_SPORTS, overallFor } from './sports.js'
import { talkRpc } from './demo/talk.js'
import { awardBonus, awardOptions, awardRpc, seedAwards } from './demo/award.js'

const FLAG_KEY = 'tamrin.demo'

function readFlag() {
  const params = new URLSearchParams(location.search)
  if (params.has('demo')) {
    const on = params.get('demo') !== '0'
    sessionStorage.setItem(FLAG_KEY, on ? '1' : '0')
    return on
  }
  return sessionStorage.getItem(FLAG_KEY) === '1'
}

export const DEMO = readFlag()

const ME = '11111111-1111-4111-8111-111111111111'
const OWNER = '22222222-2222-4222-8222-222222222222'
const FREE_WS = '33333333-3333-4333-8333-333333333333'
const PAID_WS = '99999999-9999-4999-8999-999999999999'
const OWED_WS = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const VOLLEY_WS = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const SETTINGS_WS = 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c4c4'
/// The one group here that is mine.
const MINE_WS = '12121212-1212-4212-8212-121212121212'

const PAID_EVENT = '44444444-4444-4444-8444-444444444444'
const FREE_EVENT = '55555555-5555-4555-8555-555555555555'
const FULL_EVENT = '66666666-6666-4666-8666-666666666666'
const LINEUP_EVENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const OWED_EVENT = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const NEXT_OWED_EVENT = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const VOLLEY_EVENT = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'
const APPROVAL_EVENT = 'd5d5d5d5-d5d5-4d5d-8d5d-d5d5d5d5d5d5'
const OPENING_EVENT = 'e6e6e6e6-e6e6-4e6e-8e6e-e6e6e6e6e6e6'
const DECLINED_EVENT = 'f7f7f7f7-f7f7-4f7f-8f7f-f7f7f7f7f7f7'
const PAST_A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'
const PAST_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'
const PAST_C = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3'
const VOTE_EVENT = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7'
const MINE_EVENT = 'a8a8a8a8-a8a8-4a8a-8a8a-a8a8a8a8a8a8'
const MINE_NEXT = 'a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9'

const STC_METHOD = '77777777-7777-4777-8777-777777777777'
const CASH_METHOD = '88888888-8888-4888-8888-888888888888'

const hoursFromNow = (hours) => new Date(Date.now() + hours * 3_600_000).toISOString()

const WALK = new URLSearchParams(location.search).get('demo')
const named = WALK?.startsWith('nominee')
let profile = WALK === 'new' ? null : {
  user_id: ME, name: 'فارس', postion: 'وسط', avatar_url: null, stc_pay_number: null,
  player_card_url: null, player_card_generated_at: null,
  hometown_name: null, hometown_lat: null, hometown_lng: null, hometown_region_id: null, hometown_boundary: null,
  ...(['nominee-place', 'card'].includes(WALK) && { player_card_url: new URL('../assets/demo/me-card.webp', import.meta.url).href, player_card_generated_at: new Date().toISOString() }),
  ...(WALK === 'nominee-card' && { hometown_name: 'حائل', hometown_lat: 27.5219, hometown_lng: 41.6907, hometown_region_id: 'SA-06' })
}

const workspace = (fields) => ({
  owner_id: OWNER,
  image_url: null,
  color: 'lime',
  member_count: 14,
  created_at: hoursFromNow(-900),
  ...fields
})

// The groups HomeDebugMemberFixture builds on the phone, plus the two the
// newer walkthroughs need: an unpaid older workout, and a non-football sport.
const workspaces = [
  workspace({ id: FREE_WS, name: 'عضو: قبول فوري وتقييم', invite_code: 'DEMO-USER', sport: 'soccer', symbol: 'figure.soccer', member_count: 18 }),
  workspace({ id: PAID_WS, name: 'عضو: القطة والضيوف', invite_code: 'DEMO-PAID', sport: 'soccer', symbol: 'figure.soccer', color: 'orange', member_count: 16 }),
  workspace({ id: OWED_WS, name: 'عضو: قطة سابقة', invite_code: 'DEMO-OWED', sport: 'basketball', symbol: 'figure.basketball', color: 'red', member_count: 10 }),
  workspace({ id: VOLLEY_WS, name: 'طائرة الشاطئ', invite_code: 'DEMO-VOLL', sport: 'volleyball', symbol: 'figure.volleyball', color: 'blue', member_count: 12 }),
  workspace({ id: SETTINGS_WS, name: 'عضو: إعدادات التسجيل', invite_code: 'DEMO-RULE', sport: 'soccer', symbol: 'figure.soccer', color: 'purple', member_count: 20 }),
  workspace({ id: MINE_WS, name: 'مشرف: رجل المباراة', invite_code: 'DEMO-MINE', sport: 'soccer', symbol: 'figure.soccer', color: 'green', member_count: 11, owner_id: ME, join_policy: 'approval' })
]

const event = (fields) => ({
  creator_id: OWNER,
  description: '',
  image_url: null,
  registration_locked: false,
  total_price: 0,
  price_per_person: 0,
  latitude: null,
  longitude: null,
  payment_method_id: null,
  payment_method_ids: [],
  is_recurring: false,
  published_at: hoursFromNow(-40),
  is_published: true,
  cancelled_at: null,
  is_cancelled: false,
  cancellation_reason_code: null,
  cancellation_reason_text: null,
  my_response_status: null,
  capacity_policy: 'waitlist',
  requires_payment_action: false,
  registration_opens_at: null,
  approval_mode: 'auto',
  guests_allowed: true,
  ...fields
})

const events = [
  event({
    id: OWED_EVENT, workspace_id: OWED_WS, name: 'سلة الأسبوع الماضي',
    location: 'صالة الملقا', start_date: hoursFromNow(-52), end_date: hoursFromNow(-50.5),
    max_participants: 10, total_price: 300, price_per_person: 30,
    payment_method_id: CASH_METHOD, payment_method_ids: [STC_METHOD, CASH_METHOD],
    requires_payment_action: true
  }),
  event({
    id: PAID_EVENT, workspace_id: PAID_WS, name: 'مدفوع: جرّب القطة وإضافة ضيف',
    location: 'ملعب الندى', start_date: hoursFromNow(30), end_date: hoursFromNow(31.5),
    max_participants: 16, total_price: 480, price_per_person: 30, latitude: 24.82, longitude: 46.63,
    payment_method_id: STC_METHOD, payment_method_ids: [STC_METHOD, CASH_METHOD], is_recurring: true
  }),
  event({
    id: LINEUP_EVENT, workspace_id: FREE_WS, name: 'التشكيلة نزلت',
    location: 'ملعب الريان', start_date: hoursFromNow(40), end_date: hoursFromNow(41.5),
    max_participants: 12, latitude: 24.7, longitude: 46.68
  }),
  event({
    id: FREE_EVENT, workspace_id: FREE_WS, name: 'مجاني: سجّل ويتأكد فورًا',
    location: 'ملعب النخيل', start_date: hoursFromNow(54), end_date: hoursFromNow(55),
    max_participants: 18, latitude: 24.77, longitude: 46.72
  }),
  event({
    id: NEXT_OWED_EVENT, workspace_id: OWED_WS, name: 'سلة نص الأسبوع',
    location: 'صالة الملقا', start_date: hoursFromNow(64), end_date: hoursFromNow(65.5),
    max_participants: 10, total_price: 300, price_per_person: 30,
    payment_method_ids: [STC_METHOD, CASH_METHOD]
  }),
  event({
    id: FULL_EVENT, workspace_id: FREE_WS, name: 'مكتمل: جرّب قائمة الانتظار',
    location: 'ملعب الروابي', start_date: hoursFromNow(78), end_date: hoursFromNow(79.5),
    max_participants: 2
  }),
  event({
    id: VOLLEY_EVENT, workspace_id: VOLLEY_WS, name: 'طائرة مفتوحة على الرمل',
    location: 'شاطئ نصف القمر', start_date: hoursFromNow(90), end_date: hoursFromNow(92),
    max_participants: 12, cancelled_at: hoursFromNow(-2), is_cancelled: true,
    cancellation_reason_code: 'weather'
  }),
  // The organizer approves every seat by hand: registering sends a request.
  event({
    id: APPROVAL_EVENT, workspace_id: SETTINGS_WS, name: 'بموافقة المشرف: أرسل طلبك',
    location: 'ملعب الياسمين', start_date: hoursFromNow(46), end_date: hoursFromNow(47.5),
    max_participants: 14, approval_mode: 'manual'
  }),
  // Opens two minutes after the page loads, so both sides of the countdown
  // can be seen; guests are switched off.
  event({
    id: OPENING_EVENT, workspace_id: SETTINGS_WS, name: 'يفتح بعد شوي: بدون ضيوف',
    location: 'ملعب الياسمين', start_date: hoursFromNow(70), end_date: hoursFromNow(71.5),
    max_participants: 14, registration_opens_at: hoursFromNow(2 / 60), guests_allowed: false
  }),
  event({
    id: DECLINED_EVENT, workspace_id: SETTINGS_WS, name: 'طلب ما انقبل',
    location: 'ملعب الياسمين', start_date: hoursFromNow(118), end_date: hoursFromNow(119.5),
    max_participants: 14, approval_mode: 'manual'
  }),
  // A group of mine, with people waiting to be let in.
  event({
    id: MINE_NEXT, workspace_id: MINE_WS, name: 'مشرف: طلبات الانضمام', creator_id: ME,
    location: 'ملعب الرواد', start_date: hoursFromNow(100), end_date: hoursFromNow(101.5), max_participants: 14
  })
]

const pastEvents = [
  event({ id: PAST_A, workspace_id: VOLLEY_WS, name: 'طائرة الأسبوع الماضي', location: 'شاطئ نصف القمر',
          start_date: hoursFromNow(-72), end_date: hoursFromNow(-70), max_participants: 12 }),
  event({ id: PAST_B, workspace_id: FREE_WS, name: 'كورة الخميس', location: 'ملعب النخيل',
          start_date: hoursFromNow(-240), end_date: hoursFromNow(-238.5), max_participants: 18 }),
  event({ id: PAST_C, workspace_id: PAID_WS, name: 'مدفوع: الجولة الأولى', location: 'ملعب الندى',
          start_date: hoursFromNow(-960), end_date: hoursFromNow(-958.5), max_participants: 16,
          cancelled_at: hoursFromNow(-970), is_cancelled: true }),
  // A season behind them, so the archive has months to turn.
  ...Array.from({ length: 26 }, (_, i) => {
    const [workspaceId, title, location, seats] = [
      [FREE_WS, 'كورة الخميس', 'ملعب النخيل', 18], [VOLLEY_WS, 'طائرة الشاطئ', 'شاطئ نصف القمر', 12],
      [PAID_WS, 'كورة الأحد', 'ملعب الندى', 16], [OWED_WS, 'سلة نص الأسبوع', 'صالة الملقا', 10]
    ][i % 4]
    const start = -24 * (13 + i * 5) + (i % 3)
    return event({
      id: `0d0d0d0d-0d0d-4d0d-8d0d-${String(i + 1).padStart(12, '0')}`, workspace_id: workspaceId, name: title, location,
      start_date: hoursFromNow(start), end_date: hoursFromNow(start + 1.5), max_participants: seats
    })
  }),
  // Just over: one whose vote is out, and one of mine that waits for its three.
  event({ id: VOTE_EVENT, workspace_id: FREE_WS, name: 'خلص: صوّت لرجل المباراة', location: 'ملعب النخيل',
          start_date: hoursFromNow(-1.9), end_date: hoursFromNow(-0.4), max_participants: 14 }),
  event({ id: MINE_EVENT, workspace_id: MINE_WS, name: 'خلص: رشّح رجل المباراة', location: 'ملعب الرواد', creator_id: ME,
          start_date: hoursFromNow(-2.1), end_date: hoursFromNow(-0.17), max_participants: 14 })
]

/// Drawn people, so a walk with no server still has teammates with cards. The
/// rest of the cast has neither a picture nor a card, as some always will.
const FACES = { p0: 'p0', p1: 'p1', p2: 'p2', p3: 'p3', p6: 'p6', [OWNER]: 'owner' }
const faceOf = (userId, kind) => (FACES[userId] ? new URL(`../assets/demo/${FACES[userId]}-${kind}.webp`, import.meta.url).href : null)
const facesOf = (userId) => ({
  avatar_url: userId === ME ? profile?.avatar_url ?? null : faceOf(userId, 'avatar'),
  player_card_url: userId === ME ? profile?.player_card_url ?? null : faceOf(userId, 'card')
})
const withFaces = (rows) => rows.map((row) => (row.user_id && !row.guest_name ? { ...row, ...facesOf(row.user_id) } : row))

let seq = 0
const seat = (fields) => ({
  participant_id: `seat-${String(++seq).padStart(4, '0')}`,
  user_id: null,
  joined_at: hoursFromNow(-6 + seq * 0.1),
  display_name: null,
  avatar_url: null,
  player_position: null,
  payment_status: 'confirmed',
  payment_provider: null,
  payment_declared_at: hoursFromNow(-5),
  payment_method_id: null,
  paid_to_number: null,
  paid_to_iban: null,
  paid_to_account_number: null,
  paid_price_per_person: null,
  payment_group_size: null,
  guest_name: null,
  added_by: null,
  added_manually: false,
  guest_only: false,
  payment_reminder_sent_at: null,
  is_waitlisted: false,
  ...fields
})

const CAST = [
  ['سلمان العتيبي', 'وسط'], ['عبدالعزيز القحطاني', 'هجوم'], ['تركي الشهري', 'دفاع'], ['ماجد الدوسري', 'حارس'],
  ['خالد الحربي', 'وسط'], ['نواف المطيري', 'دفاع'], ['ريان الزهراني', 'هجوم'], ['حمزة الغامدي', 'وسط'],
  ['ياسر العنزي', 'دفاع'], ['زياد السبيعي', 'هجوم']
]
const VOLLEY_CAST = ['معدّ', 'ضارب يسار', 'صادّ', 'ليبرو', 'مستقبل', 'ضارب يمين', 'ضارب يسار', 'صادّ', 'مستقبل', 'ضارب يمين']
const castSeat = ([name, position], i, extra = {}) =>
  seat({ user_id: `p${i}`, display_name: name, player_position: position, ...extra })

const rosters = {
  [PAID_EVENT]: [
    seat({ user_id: OWNER, display_name: 'نايف', player_position: 'هجوم' }),
    ...CAST.slice(0, 8).map((person, i) =>
      castSeat(person, i, {
        payment_status: i > 5 ? 'pending' : 'confirmed',
        payment_declared_at: i === 6 ? hoursFromNow(-2) : i > 5 ? null : hoursFromNow(-5)
      })
    ),
    seat({ guest_name: 'ضيف تركي', added_by: 'p2', payment_status: 'pending', payment_declared_at: null })
  ],
  [LINEUP_EVENT]: [
    seat({ user_id: OWNER, display_name: 'نايف', player_position: 'هجوم' }),
    seat({ user_id: ME, display_name: 'فارس', player_position: 'وسط' }),
    ...CAST.map((person, i) => castSeat(person, i))
  ],
  [FREE_EVENT]: CAST.map((person, i) => castSeat(person, i)),
  [FULL_EVENT]: [
    seat({ user_id: OWNER, display_name: 'نايف', player_position: 'هجوم' }),
    seat({ user_id: 'a1', display_name: 'مشعل', player_position: 'دفاع' }),
    seat({ user_id: 'a3', display_name: 'سلطان', is_waitlisted: true, payment_status: null, payment_declared_at: null })
  ],
  [OWED_EVENT]: [
    seat({ user_id: OWNER, display_name: 'نايف' }),
    seat({ user_id: ME, display_name: 'فارس', player_position: 'وسط', payment_status: 'pending', payment_declared_at: null,
           paid_price_per_person: 30, payment_group_size: 1 }),
    ...CAST.slice(0, 6).map((person, i) => castSeat(person, i))
  ],
  [NEXT_OWED_EVENT]: CAST.slice(0, 5).map((person, i) => castSeat(person, i, { payment_status: 'pending', payment_declared_at: null })),
  [VOLLEY_EVENT]: CAST.slice(0, 7).map(([name], i) => castSeat([name, VOLLEY_CAST[i]], i)),
  [APPROVAL_EVENT]: CAST.slice(0, 6).map((person, i) => castSeat(person, i)),
  [DECLINED_EVENT]: CAST.slice(0, 9).map((person, i) => castSeat(person, i)),
  [MINE_NEXT]: CAST.slice(2, 8).map((person, i) => castSeat(person, i + 2))
}

pastEvents.forEach(({ id, workspace_id: group, max_participants: most }, i) => {
  rosters[id] = [
    seat({ user_id: OWNER, display_name: 'نايف', player_position: group === VOLLEY_WS ? 'صادّ' : 'هجوم' }),
    ...(i % 3 === 1 ? [] : [seat({ user_id: ME, display_name: 'فارس', player_position: 'وسط' })]),
    ...CAST.slice(0, Math.min(most - 2, 5 + (i * 3) % 6)).map(([name, position], at) =>
      castSeat([name, group === VOLLEY_WS ? VOLLEY_CAST[at] : position], at))
  ]
})

rosters[VOTE_EVENT] = [
  seat({ user_id: OWNER, display_name: 'نايف', player_position: 'هجوم' }),
  seat({ user_id: ME, display_name: 'فارس', player_position: 'وسط' }),
  ...CAST.map((person, i) => castSeat(person, i))
]
rosters[MINE_EVENT] = [
  seat({ user_id: ME, display_name: 'فارس', player_position: 'وسط' }),
  ...CAST.map((person, i) => castSeat(person, i)),
  seat({ guest_name: 'ضيف سلمان', added_by: 'p0' })
]

/// event_registration_requests, the member's own: pending | declined.
const requests = { [DECLINED_EVENT]: 'declined' }

/// The split on LINEUP_EVENT, published: the member is on the second side.
const lineupSeats = rosters[LINEUP_EVENT]
const lineups = {
  [LINEUP_EVENT]: {
    status: 'published',
    published_at: hoursFromNow(-1),
    updated_at: hoursFromNow(-1),
    first: [0, 2, 4, 6, 8, 10].map((i) => lineupSeats[i].participant_id),
    second: [1, 3, 5, 7, 9, 11].map((i) => lineupSeats[i].participant_id),
    positions: { [lineupSeats[5].participant_id]: 'goalkeeper' }
  }
}

const methods = {
  [STC_METHOD]: { payment_method_id: STC_METHOD, provider: 'stc_bank', mobile_number: '0551234567', iban: null, account_number: null },
  [CASH_METHOD]: { payment_method_id: CASH_METHOD, provider: 'cash', mobile_number: null, iban: null, account_number: null }
}

/// Ratings the member can reveal by giving their own, and what the group gave
/// before that. Each person's six are spread around one level of their own,
/// so no two cards read the same.
const ratings = {}
const seedAverage = (userId, sport) => {
  const base = userId === ME ? 74 : 55 + (String(userId).charCodeAt(1) % 30)
  return Object.fromEntries(RATING_SPORTS[sport].attributes.map(({ key }, i) => [key, Math.min(99, base + ((i * 7) % 13) - 4)]))
}

/// The sports on my profile beyond football: [{ sport, position }].
let mySports = []

const castIndex = (userId) => Number(/^p(\d+)$/.exec(userId)?.[1] ?? -1)
const positionOf = (sport, userId) => (userId === ME
  ? (sport === 'soccer' ? profile.postion : mySports.find((row) => row.sport === sport)?.position) ?? ''
  : (sport === 'soccer' ? CAST[castIndex(userId)]?.[1] : VOLLEY_CAST[castIndex(userId)]) ?? RATING_SPORTS[sport].fallback)

function ratingFor(sport, userId, workspaceId) {
  const record = ratings[`${sport}:${workspaceId}:${userId}`]
  const index = castIndex(userId), position = positionOf(sport, userId)
  // Man of the match puts the same few points on each of the six.
  const award = sport === 'soccer' ? awardBonus(userId) : 0
  const average = Object.fromEntries(Object.entries(seedAverage(userId, sport)).map(([key, value]) => [key, Math.max(value, Math.min(99, value + award))]))
  const overall = overallFor(average, position, sport)
  return {
    position,
    has_rated: Boolean(record),
    // Nobody has rated the last of them yet.
    ratings_count: (index === 9 ? 0 : 4) + (record ? 1 : 0),
    mine: record ? { ...record, overall: overallFor(record, position, sport), updated_at: hoursFromNow(0) } : null,
    average: { ...average, overall },
    trend: userId === ME || index % 3 === 0
      ? { previous_overall: overall - (index % 2 ? 2 : -3), current_overall: overall, changed_at: hoursFromNow(-30) }
      : null
  }
}

const eventById = (id) => events.find((e) => e.id === id) ?? pastEvents.find((e) => e.id === id)
const rosterOf = (id) => (rosters[id] ??= [])
const mySeat = (id) => rosterOf(id).find((row) => row.user_id === ME && !row.guest_name && !row.is_waitlisted)
const liveSeats = (id) => rosterOf(id).filter((row) => !row.is_waitlisted)
const isOver = (e) => new Date(e.end_date ?? e.start_date).getTime() < Date.now()
const myPending = (id) => rosterOf(id).filter((row) => (row.user_id === ME || row.added_by === ME) && row.payment_status === 'pending')

/// guard_event_registration_insert: an ended, unpaid workout in the same
/// group refuses the insert and names itself in the hint.
function guardDebt(eventId) {
  const target = eventById(eventId)
  const owed = events.find((e) => e.workspace_id === target.workspace_id && e.id !== eventId &&
    !e.cancelled_at && isOver(e) && myPending(e.id).length)
  if (!owed) return
  const error = new Error(t('عليك قطة لم تُدفع من تمرين سابق. ادفعها أولاً عشان تسجّل.'))
  error.paymentOwedEventId = owed.id
  throw error
}

const opensLater = (e) => Boolean(e.registration_opens_at) && new Date(e.registration_opens_at).getTime() > Date.now()

/// guard_registration_settings: the seat guard's refusals on guests and the
/// waiting list, raised and translated the way api.js translates the server's.
const GUARD_MESSAGES = {
  registration_not_open: t('التسجيل في هذا الموعد لم يفتح بعد.'),
  guests_not_allowed: t('تسجيل الضيوف موقف في هذا التمرين.'),
  approval_required: t('التسجيل في هذا التمرين بموافقة المشرف.')
}
function guardSettings(e, { guests = false } = {}) {
  const code = opensLater(e) ? 'registration_not_open'
    : guests && e.guests_allowed === false ? 'guests_not_allowed'
      : e.approval_mode === 'manual' ? 'approval_required'
        : null
  if (!code) return
  const error = new Error(GUARD_MESSAGES[code])
  error.cause = { message: code }
  throw error
}

/// A demo payment settles every pending seat the member is responsible for.
function settle(eventId) {
  myPending(eventId).forEach((row) => { row.payment_status = 'confirmed'; row.payment_declared_at = hoursFromNow(0) })
  const e = eventById(eventId)
  if (e) e.requires_payment_action = false
}

const payments = {}

const OUT_KEY = 'tamrin.demo.out'
if (DEMO && WALK) {
  WALK === 'login' ? sessionStorage.setItem(OUT_KEY, '1') : sessionStorage.removeItem(OUT_KEY)
  // A walk starts at its beginning; only a reload goes on from where it was.
  if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') sessionStorage.removeItem('tamrin.code')
}
const SESSION = { user: { id: ME, email: 'demo@tamrien.app', user_metadata: {} } }
const pause = (ms) => new Promise((done) => setTimeout(done, ms))
let tell = null

export const demoAuth = {
  session: () => (sessionStorage.getItem(OUT_KEY) ? null : SESSION),
  onChange(handler) { tell = handler; return () => { tell = null } },
  async sendCode() { await pause(600); refuse('send_code') },
  async signIn(token) {
    await pause(700)
    refuse('sign_in')
    if (token === '000000') throw new Error(t('الرمز غير صحيح أو انتهت مدته. تأكد منه أو اطلب رمزًا جديدًا.'))
    sessionStorage.removeItem(OUT_KEY)
    tell?.(SESSION)
    return SESSION
  },
  async signOut() { sessionStorage.setItem(OUT_KEY, '1'); tell?.(null) },
  profile: () => profile,
  /// Columns of `users`, exactly as they would be written.
  update: async (columns) => { refuse('users'); profile = { ...profile, ...columns } }
}

/// Names of calls, or `users` for the profile, kept in this tab's storage under
/// `tamrin.demo.fail`: those come back as a lost connection, so what a page
/// says then can be tried too.
function refuse(name) {
  if ((sessionStorage.getItem('tamrin.demo.fail') ?? '').split(',').includes(name)) throw new Error(t('تعذر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.'))
}

// ── Being let into a group ────────────────────────────────────────────────

/// The three groups an invite can lead to that he is not in, by the app's own
/// trial codes.
const DOORS = {
  DEMOOPENJOIN: { group: workspace({ id: 'd3b00000-0000-4000-8000-00000a990002', name: 'كورة الأحد مع الربع', invite_code: 'DEMOOPENJOIN', sport: 'soccer', symbol: 'figure.soccer', member_count: 12 }) },
  DEMOAPPROVAL: { policy: 'approval', group: workspace({ id: 'd3b00000-0000-4000-8000-00000a990001', name: 'مجموعة بموافقة المشرف', invite_code: 'DEMOAPPROVAL', sport: 'soccer', symbol: 'figure.soccer', member_count: 14 }) },
  DEMODECLINED: { policy: 'approval', group: workspace({ id: 'd3b00000-0000-4000-8000-00000a990003', name: 'مجموعة ردّت طلبك', invite_code: 'DEMODECLINED', sport: 'soccer', symbol: 'figure.soccer', member_count: 9 }) }
}
function invited(code) {
  const group = workspaces.find(({ invite_code: own }) => own === code)
  const door = DOORS[code] ?? (group && { group })
  if (!door) throw Object.assign(new Error(t('رابط الدعوة غير صالح.')), { cause: { message: 'Invalid invite link' } })
  return door
}
/// workspace_join_requests, the member's own: pending | declined.
const asked = { [DOORS.DEMODECLINED.group.id]: 'declined' }

/// Who waits at the door of my own group, and who I let in.
const joiners = {
  [MINE_WS]: [['فهد السالم', 'هجوم'], ['عمر الحازمي', 'وسط'], ['بندر العمري', 'دفاع']].map(([name, position], i) => ({
    id: `a9900000-0000-4000-8000-00000000000${i}`, user_id: `j${i}`, display_name: name, avatar_url: null, player_position: position, created_at: hoursFromNow(-9 + i * 3)
  }))
}
const admitted = {}
const groupsNow = () => workspaces.map((group) => ({ join_policy: 'open', ...group, pending_join_requests: joiners[group.id]?.length ?? 0 }))

function feedEvents() {
  return events.filter((e) => !isOver(e) || (!e.cancelled_at && myPending(e.id).length))
    .map((e) => ({ ...e, requires_payment_action: isOver(e) && !e.cancelled_at && myPending(e.id).length > 0 }))
}

/// Answers an RPC out of the fixture. Unknown names throw, so a call this
/// walkthrough has not thought about is loud rather than silently empty.
export async function demoRpc(name, params = {}) {
  refuse(name)
  switch (name) {
    case 'get_my_workspaces':
      return groupsNow()
    case 'get_my_feed': {
      const list = feedEvents()
      return {
        workspaces: groupsNow(),
        events: list,
        participants: list.flatMap((e) => withFaces(rosterOf(e.id)).map((row) => ({ ...row, event_id: e.id }))),
        responses: []
      }
    }
    case 'get_workspace_past_events':
      return pastEvents.filter((e) => e.workspace_id === params.p_workspace_id && new Date(e.start_date) < new Date(params.p_before ?? Date.now()))
        .sort((a, b) => b.start_date.localeCompare(a.start_date))
        .slice(params.p_offset ?? 0, (params.p_offset ?? 0) + (params.p_limit ?? 60))
    case 'get_event_map_link':
      return params.p_event_id === LINEUP_EVENT ? 'https://l.hudhud.sa/p/demo' : null
    case 'get_workspace': {
      const found = workspaces.find((w) => w.id === params.p_workspace_id) ?? workspaces[0]
      return {
        workspace: found,
        members: withFaces([
          ...(found.owner_id === ME ? [] : [{ user_id: OWNER, display_name: 'نايف', postion: found.sport === 'volleyball' ? 'صادّ' : 'هجوم', is_owner: true }]),
          { user_id: ME, display_name: profile.name, postion: found.sport === 'volleyball' ? positionOf('volleyball', ME) : profile.postion, is_owner: found.owner_id === ME },
          ...CAST.map(([memberName, position], i) => ({
            user_id: `p${i}`, display_name: memberName, postion: found.sport === 'volleyball' ? VOLLEY_CAST[i] : position, is_owner: false
          })),
          ...(admitted[found.id] ?? [])
        ])
      }
    }
    case 'get_workspace_events':
      return feedEvents().filter((e) => e.workspace_id === params.p_workspace_id)
    case 'get_event_by_id':
      return eventById(params.p_event_id)
    case 'get_event_participants':
      return withFaces(rosterOf(params.p_event_id))
    case 'get_event_lineup':
      return mySeat(params.p_event_id) ? lineups[params.p_event_id] ?? null : null
    case 'get_event_payment_destination': {
      const e = eventById(params.p_event_id)
      const mine = mySeat(e.id)
      if (mine?.payment_method_id) {
        const method = methods[mine.payment_method_id]
        return {
          status: 'available', provider: method.provider, payment_method_id: method.payment_method_id,
          mobile_number: method.mobile_number, iban: null, account_number: null, payment_methods: [],
          total_price: e.total_price, price_per_person: mine.paid_price_per_person, group_size: mine.payment_group_size
        }
      }
      if (e.total_price <= 0) return { status: 'free', payment_methods: [] }
      return {
        status: 'available', provider: null, payment_method_id: null,
        payment_methods: e.payment_method_ids.map((id) => methods[id]),
        total_price: e.total_price, price_per_person: e.price_per_person, group_size: null
      }
    }
    case 'register_event_seat': {
      const e = eventById(params.p_event_id)
      if (mySeat(e.id)) return { status: 'already_joined', payment_status: 'pending' }
      const guests = (params.p_guest_names ?? []).map((raw) => raw.trim()).filter(Boolean)
      // register_event_seat's settings checks, in the server's order.
      if (opensLater(e)) return { status: 'registration_not_open', registration_opens_at: e.registration_opens_at }
      if (guests.length && e.guests_allowed === false) return { status: 'guests_not_allowed' }
      if (e.approval_mode === 'manual') {
        if (requests[e.id] === 'declined') return { status: 'request_declined' }
        guardDebt(e.id)
        requests[e.id] = 'pending'
        e.my_response_status = null
        return { status: 'requested', event_id: e.id }
      }
      guardDebt(e.id)
      const groupSize = 1 + guests.length
      const paid = e.total_price > 0
      if (e.max_participants != null && liveSeats(e.id).length + groupSize > e.max_participants) {
        if (e.capacity_policy === 'closed') return { status: 'registration_closed_full' }
        rosterOf(e.id).push(seat({
          participant_id: ME, user_id: ME, display_name: profile.name, player_position: profile.postion,
          is_waitlisted: true, payment_status: null, payment_declared_at: null
        }))
        return { status: 'waitlisted', group_size: 1 }
      }
      rosterOf(e.id).push(seat({
        user_id: ME, display_name: profile.name, player_position: profile.postion, joined_at: hoursFromNow(0),
        payment_status: paid ? 'pending' : 'confirmed', payment_declared_at: paid ? null : hoursFromNow(0),
        paid_price_per_person: e.price_per_person, payment_group_size: groupSize
      }))
      guests.forEach((guestName) => rosterOf(e.id).push(seat({
        guest_name: guestName, added_by: ME, joined_at: hoursFromNow(0),
        payment_status: paid ? 'pending' : 'confirmed', payment_declared_at: paid ? null : hoursFromNow(0),
        paid_price_per_person: e.price_per_person
      })))
      e.my_response_status = null
      return { status: 'submitted', group_size: groupSize, requires_payment: paid }
    }
    case 'register_event_guests':
    case 'register_event_guest_only': {
      const e = eventById(params.p_event_id)
      const guests = (params.p_guest_names ?? []).map((raw) => raw.trim()).filter(Boolean)
      if (!guests.length) return { status: 'empty_guests' }
      if (name === 'register_event_guests' && !mySeat(e.id)) return { status: 'not_registered' }
      if (name === 'register_event_guest_only' && mySeat(e.id)) return { status: 'self_already_registered' }
      guardSettings(e, { guests: true })
      guardDebt(e.id)
      if (e.max_participants != null && liveSeats(e.id).length + guests.length > e.max_participants) return { status: 'seats_full' }
      const paid = e.total_price > 0
      guests.forEach((guestName) => rosterOf(e.id).push(seat({
        guest_name: guestName, added_by: ME, joined_at: hoursFromNow(0), guest_only: name === 'register_event_guest_only',
        payment_status: paid ? 'pending' : 'confirmed', payment_declared_at: paid ? null : hoursFromNow(0),
        paid_price_per_person: e.price_per_person
      })))
      return { status: 'submitted', group_size: guests.length }
    }
    case 'remove_my_guest': {
      const list = Object.values(rosters).find((rows) => rows.some((row) => row.participant_id === params.p_participant_id))
      if (!list) return { status: 'not_found', refund_id: null }
      const index = list.findIndex((row) => row.participant_id === params.p_participant_id)
      const [row] = list.splice(index, 1)
      return { status: 'removed', refund_id: row.payment_status === 'confirmed' ? 'demo-refund' : null }
    }
    case 'declare_event_payment': {
      const e = eventById(params.p_event_id)
      const method = methods[params.p_payment_method_id]
      const due = myPending(e.id).filter((row) => !row.payment_declared_at)
      if (!due.length) return { status: 'nothing_due' }
      due.forEach((row) => {
        row.payment_declared_at = hoursFromNow(0)
        row.payment_method_id = method.payment_method_id
        row.payment_provider = method.provider
        row.paid_to_number = method.mobile_number
      })
      return { status: 'declared', seats: due.length }
    }
    case 'decline_event': {
      const e = eventById(params.p_event_id)
      rosters[e.id] = rosterOf(e.id).filter((row) => row.user_id !== ME && row.added_by !== ME)
      e.my_response_status = 'declined'
      return { status: 'declined' }
    }
    case 'join_waitlist':
      guardSettings(eventById(params.p_event_id))
      guardDebt(params.p_event_id)
      rosterOf(params.p_event_id).push(seat({
        participant_id: ME, user_id: ME, display_name: profile.name,
        is_waitlisted: true, payment_status: null, payment_declared_at: null
      }))
      return { status: 'joined' }
    case 'get_my_registration_request':
      return requests[params.p_event_id] ? { status: requests[params.p_event_id] } : null
    case 'withdraw_registration_request': {
      if (requests[params.p_event_id] !== 'pending') return { status: 'not_found' }
      delete requests[params.p_event_id]
      return { status: 'withdrawn' }
    }
    case 'leave_waitlist':
      rosters[params.p_event_id] = rosterOf(params.p_event_id).filter((row) => !(row.user_id === ME && row.is_waitlisted))
      return { status: 'left' }
    case 'get_player_rating':
      return ratingFor('soccer', params.p_user_id, params.p_workspace_id)
    case 'get_volleyball_rating':
      return ratingFor('volleyball', params.p_user_id, params.p_workspace_id)
    case 'submit_player_rating':
    case 'submit_volleyball_rating': {
      if (params.p_user_id === ME) return { status: 'is_self' }
      const sport = name === 'submit_player_rating' ? 'soccer' : 'volleyball'
      ratings[`${sport}:${params.p_workspace_id}:${params.p_user_id}`] =
        Object.fromEntries(RATING_SPORTS[sport].attributes.map(({ key }) => [key, params[`p_${key}`]]))
      return { status: 'saved', rating: ratingFor(sport, params.p_user_id, params.p_workspace_id) }
    }
    case 'get_my_sports':
      return mySports
    case 'set_my_sport_position': {
      const kept = mySports.find((row) => row.sport === params.p_sport)
      mySports = kept
        ? mySports.map((row) => (row === kept ? { ...row, position: params.p_position ?? row.position } : row))
        : [...mySports, { sport: params.p_sport, position: params.p_position }]
      return mySports
    }
    case 'remove_my_sport':
      mySports = mySports.filter((row) => row.sport !== params.p_sport)
      return mySports
    case 'delete_account':
      return null
    // Edge functions, answered the same way.
    case 'fn:create-payment': {
      const e = eventById(params.event_id)
      const due = myPending(e.id)
      if (!due.length) return { status: 'nothing_due' }
      // The unpaid basketball group takes transfers by hand; the paid football
      // group has a verified recipient and takes cards.
      if (e.workspace_id === OWED_WS) return { status: 'recipient_not_onboarded' }
      const id = `pay-${e.id.slice(0, 8)}`
      payments[id] = e.id
      return {
        status: 'ready', payment_id: id, given_id: `given-${id}`,
        amount: Math.round(Number(e.price_per_person) * 100) * due.length, currency: 'SAR', seat_count: due.length,
        publishable_key: 'pk_test_demo', description: `تمرين: ${e.name}`,
        metadata: { payment_id: id, event_id: e.id, user_id: ME }, splits: []
      }
    }
    case 'fn:verify-payment': {
      const eventId = payments[params.payment_id]
      if (!eventId) return { status: 'failed', reason: 'status' }
      settle(eventId)
      return { status: 'paid' }
    }
    case 'get_workspace_by_invite': {
      const { group, policy = 'open' } = invited(params.p_code)
      const isMember = workspaces.some(({ id }) => id === group.id)
      return {
        id: group.id, name: group.name, owner_name: group.owner_id === ME ? profile?.name : 'نايف', member_count: group.member_count,
        is_member: !demoAuth.session() ? false : isMember, join_policy: policy, my_request_status: isMember ? null : asked[group.id] ?? null
      }
    }
    case 'join_workspace': {
      const { group, policy } = invited(params.p_code)
      if (policy === 'approval') {
        asked[group.id] ??= 'pending'
        return { status: asked[group.id] === 'declined' ? 'declined' : 'requested', name: group.name }
      }
      if (!workspaces.some(({ id }) => id === group.id)) {
        workspaces.push(group)
        events.push(event({
          id: 'ab0ab0ab-ab0a-4ab0-8ab0-ab0ab0ab0ab0', workspace_id: group.id, name: 'كورة الأحد مع الربع', location: 'ملعب الواحة',
          start_date: hoursFromNow(20), end_date: hoursFromNow(21.5), max_participants: 14
        }))
        rosters['ab0ab0ab-ab0a-4ab0-8ab0-ab0ab0ab0ab0'] = CAST.slice(0, 7).map((person, i) => castSeat(person, i))
      }
      return { status: 'joined', workspace_id: group.id, name: group.name }
    }
    case 'withdraw_workspace_join_request': {
      const waits = asked[params.p_workspace_id] === 'pending'
      if (waits) delete asked[params.p_workspace_id]
      return { status: waits ? 'withdrawn' : 'not_found' }
    }
    case 'leave_workspace': {
      const at = workspaces.findIndex(({ id }) => id === params.p_workspace_id)
      if (at >= 0) workspaces.splice(at, 1)
      for (const list of [events, pastEvents]) {
        for (let i = list.length - 1; i >= 0; i--) if (list[i].workspace_id === params.p_workspace_id) list.splice(i, 1)
      }
      return null
    }
    case 'get_workspace_join_requests':
      return joiners[params.p_workspace_id] ?? []
    case 'respond_workspace_join_request': {
      const [groupId, list] = Object.entries(joiners).find(([, rows]) => rows.some(({ id }) => id === params.p_request_id)) ?? []
      if (!list) return { status: 'not_found' }
      const [person] = list.splice(list.findIndex(({ id }) => id === params.p_request_id), 1)
      if (params.p_accept) (admitted[groupId] ??= []).push({ user_id: person.user_id, display_name: person.display_name, postion: person.player_position, is_owner: false })
      return { status: params.p_accept ? 'accepted' : 'declined', workspace_id: groupId, user_id: person.user_id }
    }
    default: {
      for (const part of [talkRpc, awardRpc]) {
        const answer = part(name, params, world)
        if (answer !== undefined) return answer
      }
      throw new Error(`نداء غير مغطى في وضع التجربة: ${name}`)
    }
  }
}

/// What the parts of the demo kept in their own files ask of this one.
const world = {
  me: ME,
  name: () => profile?.name,
  profile: () => profile ?? {},
  seats: liveSeats,
  event: eventById,
  isOwner: (groupId) => workspaces.find(({ id }) => id === groupId)?.owner_id === ME,
  /// Dates of mine that are over, whose three are still to be named.
  toName: () => [MINE_EVENT],
  nameOf: (userId) => (userId === ME ? profile?.name : CAST[castIndex(userId)]?.[0] ?? 'نايف'),
  faces: (userId) => (userId ? facesOf(userId) : { avatar_url: null, player_card_url: null }),
  /// His Overall in football, or null when nobody has rated him.
  overall(userId) {
    const rating = userId && ratingFor('soccer', userId)
    return rating?.ratings_count ? rating.average.overall : null
  },
  hasLineup: (id) => lineups[id]?.status === 'published' && Boolean(mySeat(id))
}

if (DEMO) seedAwards(world, { open: VOTE_EVENT, old: PAST_B, named })
// Someone signing in for the first time is in no group yet.
if (WALK === 'new') for (const list of [workspaces, events, pastEvents]) list.length = 0
/// «خيارات التجربة» on the award's page: the hour of a vote in one tap.
export const demoAwardOptions = (eventId, award) => (DEMO ? awardOptions(world, eventId, award) : [])
