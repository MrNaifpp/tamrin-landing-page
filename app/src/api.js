import { t } from './words.js'
import { supabase } from './supabase.js'
import { DEMO, demoRpc, demoAuth } from './fixture.js'
import { CARD_PAYMENTS } from './config.js'
import { disable as disablePush } from './push.js'
import { forgetKept } from './kept.js'

/// Every call below goes through a SECURITY DEFINER RPC that identifies the
/// caller with auth.uid(), exactly as the iOS services do — the web client
/// gets no privilege the app does not already have.
async function rpc(name, params) {
  // `?demo=1` answers every call from the local fixture, so the whole member
  // journey works with no project behind it.
  if (DEMO) return demoRpc(name, params)
  const early = ahead.get(nameOf(name, params))
  if (early) { ahead.delete(nameOf(name, params)); return early }
  const { data, error } = await supabase.rpc(name, params)
  if (error) throw translate(error)
  return data
}

/// What the page he came for is going to ask, asked while his profile is still
/// on its way. Each answer is handed once, to the first who asks for it, and
/// only while it is new.
const ahead = new Map()
const nameOf = (name, params) => `${name} ${JSON.stringify(params ?? {})}`
export function askAhead(route, isKnown) {
  if (DEMO) return
  const calls = route.name === 'home' ? [['get_my_feed']] : []
  if (route.name === 'event') {
    for (const name of ['get_event_by_id', 'get_event_participants', 'get_event_lineup']) calls.push([name, { p_event_id: route.eventId }])
    if (!isKnown) calls.push(['get_my_workspaces'])
  }
  for (const [name, params] of calls) {
    const call = nameOf(name, params), answer = rpc(name, params)
    ahead.set(call, answer)
    // One that failed is not worth handing over: whoever needs it asks again.
    answer.catch(() => { if (ahead.get(call) === answer) ahead.delete(call) })
  }
  setTimeout(() => ahead.clear(), 8000)
}

/// What the person reads when the server refuses — ServerErrorMessage.swift,
/// line for line. A refusal a member can reach gets Arabic that says what to
/// do next; anything else gets the general apology, because an English
/// sentence from Postgres tells them nothing and reads as a crash.
export const GENERAL_ERROR = t('تعذر إكمال العملية. حاول مرة أخرى.')

const SERVER_MESSAGES = new Map([
  [t('عليك قطة لم تُدفع من تمرين سابق. ادفعها أولاً عشان تسجّل.'), t('عليك قطة لم تُدفع من تمرين سابق. ادفعها أولاً عشان تسجّل.')],
  ['Previous event payment is required', t('عندك قطة تمرين سابق ما أعلنت دفعها. افتح التمرين السابق واضغط «حوّلت المبلغ»، وبعدها تقدر تسجل.')],
  ['Event has ended', t('انتهى هذا التمرين.')],
  ['Event is cancelled', t('هذا التمرين ملغى.')],
  ['Registration is closed for this event', t('التسجيل مقفل في هذا الموعد.')],
  ['This event closes at capacity and has no waiting list', t('اكتمل العدد، وما فيه قائمة انتظار لهذا الموعد.')],
  ['Series has ended', t('انتهت هذه السلسلة.')],
  ['Pending guest request must be resolved before self registration', t('عندك طلب ضيوف معلّق. أنهِه قبل ما تسجل نفسك.')],
  ['A guest must be added by a workspace member', t('الضيف لازم يضيفه عضو في التمرين.')],
  ['Guest registration mode is required', t('اختر طريقة تسجيل الضيوف.')],
  ['registration_not_open', t('التسجيل في هذا الموعد لم يفتح بعد.')],
  ['guests_not_allowed', t('تسجيل الضيوف موقف في هذا التمرين.')],
  ['approval_required', t('التسجيل في هذا التمرين بموافقة المشرف.')],
  ['Not authenticated', t('انتهت جلستك. سجّل الدخول مرة ثانية.')],
  ['Not a workspace member', t('ما أنت عضو في هذا التمرين.')],
  ['Player is not a workspace member', t('هذا اللاعب مو عضو في التمرين.')],
  ['Invalid invite link', t('رابط الدعوة غير صالح.')],
  ['Event not found', t('ما لقينا هذا الموعد. يمكن حُذف، أو رابطه ناقص.')],
  ['Event is not published', t('لم يُنشر هذا الموعد بعد.')],
  ['Exercise not found', t('ما لقينا التمرين. حدّث الصفحة وحاول مرة أخرى.')],
  ['Workspace not found', t('ما لقينا التمرين. حدّث الصفحة وحاول مرة أخرى.')],
  ['Template not found', t('ما لقينا قالب التمرين.')],
  ['Owner cannot leave the workspace; delete it instead', t('المشرف ما يقدر يغادر تمرينه. احذف التمرين بدل كذا.')],
  ['Owner cannot remove themselves; delete the workspace instead', t('المشرف ما يقدر يشيل نفسه. احذف التمرين بدل كذا.')],
  ['Event creator cannot leave their own event', t('ما تقدر تغادر موعدًا أنت منشئه.')],
  ['Workspace owner cannot decline an event they administer', t('ما تقدر تعتذر عن موعد أنت مشرفه.')],
  ['Workspace name is required', t('اسم التمرين مطلوب.')],
  ['Event name is required', t('اسم الموعد مطلوب.')],
  ['Event end must be after its start', t('وقت النهاية لازم يكون بعد وقت البداية.')],
  ['Total price cannot be negative', t('المبلغ ما يصير بالسالب.')],
  ['Player count must be greater than zero', t('عدد اللاعبين لازم يكون أكبر من صفر.')],
  ['Player count is required when total price is greater than zero', t('حدد عدد اللاعبين حتى نحسب قطة كل واحد.')],
  ['A payment method is required when total price is greater than zero', t('أضف طريقة دفع، لأن على التمرين قطة.')],
  ['Workspace sport symbol is invalid', t('اختر رياضة التمرين.')],
  ['Reason text is too long', t('السبب طويل. اختصره شوي.')],
  ['A valid Saudi mobile number is required', t('أدخل رقم جوال سعودي صحيح.')],
  ['A valid Saudi IBAN is required', t('أدخل آيبان سعودي صحيح.')],
  ['Account number must contain 6 to 24 digits', t('رقم الحساب لازم يكون من 6 إلى 24 رقمًا.')],
  ['Mobile wallet methods only accept a mobile number', t('محفظة الجوال تقبل رقم جوال فقط.')],
  ['Bank methods do not accept a mobile number', t('التحويل البنكي ما يقبل رقم جوال.')],
  ['Cash does not accept destination details', t('الدفع في الملعب ما يحتاج تفاصيل تحويل.')],
  ['Payment providers must be unique', t('ما ينفع تكرر نفس وسيلة الدفع.')],
  ['Unsupported payment provider', t('وسيلة الدفع هذي غير مدعومة.')],
  ['Unable to save payment method', t('ما قدرنا نحفظ طريقة الدفع. حاول مرة أخرى.')],
  ['Payment method does not belong to the event workspace', t('طريقة الدفع هذي مو تابعة لهذا التمرين.')],
  ['There is no lineup to publish yet', t('ما فيه تشكيلة تنشرها بعد.')],
  ['Every player in a lineup must hold a seat in this exercise', t('كل لاعب في التشكيلة لازم يكون مسجلًا في الموعد.')],
  ['A player cannot hold two places in one lineup', t('اللاعب ما يجي في الفريقين.')],
  ['Event not found or you are not the creator', t('ما لقينا الموعد، أو ما أنت منشئه.')],
  ['Event not found or you are not the workspace owner', t('ما لقينا الموعد، أو ما أنت مشرف التمرين.')],
  ['Event not found, cancelled, or you are not the workspace owner', t('ما لقينا الموعد، أو هو ملغى، أو ما أنت مشرف التمرين.')],
  ['Only a manually added registration can be removed this way', t('هذا التسجيل ما ينشال بهذي الطريقة. شيله من قائمة المسجلين.')],
  ['OWNS_SHARED_WORKSPACE', t('عندك تمرين فيه أعضاء آخرين. احذف التمرين أو انقل ملكيته أولًا، ثم احذف الحساب.')],
])

/// The server names the unpaid workout that blocks a registration in the
/// error's hint (guard_event_registration_insert), the same thing
/// PaymentOwed.swift reads on the phone.
const PAYMENT_OWED_PREFIX = 'payment_owed:'

export function arabicServerMessage(raw) {
  const message = String(raw ?? '').trim()
  if (!message) return GENERAL_ERROR
  if (SERVER_MESSAGES.has(message)) return SERVER_MESSAGES.get(message)
  if (message.startsWith('Not authorized') || message.startsWith('Only the ')) return t('هذا الإجراء للمشرف فقط.')
  if (message.startsWith('Not the ')) return t('هذا الإجراء لمنشئ التمرين فقط.')
  return GENERAL_ERROR
}

/// What signing in by email answers with, which is not one of the database's
/// own sentences.
function signInMessage(error) {
  const code = String(error?.code ?? ''), raw = String(error?.message ?? '')
  const wait = /after (\d+) seconds?/.exec(raw)
  if (wait) return t`انتظر ${wait[1]} ثانية، ثم اطلب رمزًا جديدًا.`
  if (code === 'otp_expired' || /token has expired or is invalid/i.test(raw)) return t('الرمز غير صحيح أو انتهت مدته. تأكد منه أو اطلب رمزًا جديدًا.')
  if (/rate.?limit/i.test(`${code} ${raw}`)) return t('طلبت رموزًا كثيرة. انتظر قليلًا ثم حاول مرة أخرى.')
  if (/email_address|invalid format|unable to validate email/i.test(`${code} ${raw}`)) return t('تأكد من كتابة بريدك، ثم حاول مرة أخرى.')
  return null
}

function translate(error) {
  const raw = String(error?.message ?? '')
  let message = signInMessage(error)
  const isConnection = /Failed to fetch|NetworkError|Load failed/i.test(raw) || navigator.onLine === false
  if (isConnection) {
    message = navigator.onLine === false
      ? t('ما فيه اتصال بالإنترنت. تأكد من الشبكة وحاول مرة أخرى.')
      : t('تعذر الاتصال بالخادم. حاول مرة أخرى.')
  } else {
    message ??= arabicServerMessage(raw)
  }
  const wrapped = new Error(message)
  wrapped.cause = error
  wrapped.isConnection = isConnection
  const hint = String(error?.hint ?? '')
  if (hint.startsWith(PAYMENT_OWED_PREFIX)) wrapped.paymentOwedEventId = hint.slice(PAYMENT_OWED_PREFIX.length)
  return wrapped
}

// ── Auth ──────────────────────────────────────────────────────────────────

/// Who was signed in on this device last, without asking anybody.
export function lastSession() {
  if (DEMO) return null
  try {
    const last = JSON.parse(localStorage.getItem(supabase.auth.storageKey))
    return last?.user?.id && last.refresh_token ? last : null
  } catch { return null }
}

/// A session an hour old is renewed first. With no network it cannot be, and the
/// library then says there is none: he is signed in all the same.
export async function getSession() {
  if (DEMO) return demoAuth.session()
  const { data, error } = await supabase.auth.getSession()
  return data.session ?? (error?.name === 'AuthRetryableFetchError' ? lastSession() : null)
}

export function onAuthChange(handler) {
  if (DEMO) return demoAuth.onChange(handler)
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') forgetKept()
    // The first of them says what getSession does, less the case above.
    if (event !== 'INITIAL_SESSION') handler(session)
  })
  return () => data.subscription.unsubscribe()
}

/// Sends the six-digit code. The project's email template carries {{ .Token }}
/// because the app verifies a code rather than following a magic link, so the
/// same call serves both clients.
export async function requestOtp(email) {
  // The walkthrough must never send a real email, so the fixture answers here.
  if (DEMO) return demoAuth.sendCode()
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true }
  })
  if (error) throw translate(error)
}

export async function verifyOtp(email, token) {
  if (DEMO) return demoAuth.signIn(token)
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
  if (error) throw translate(error)
  return data.session
}

/// He asked to leave, and a server that is slow to answer, or has gone, does
/// not keep him.
const atMost = (ms, work) => Promise.race([work, new Promise((done) => setTimeout(done, ms))]).catch(() => {})

export async function signOut() {
  if (DEMO) return demoAuth.signOut()
  // While the session still exists, so the delete RPC knows who is asking.
  // Not remembered as «off»: the next account on this browser gets repaired.
  await atMost(4000, disablePush({ rememberOff: false }))
  // Off this device first and then on the server, as the app does it. Left to
  // itself the library keeps him signed in when the server cannot be asked, and
  // when it answers that the session is over already: an account he has just
  // deleted, or one he left on his phone.
  const last = lastSession(), key = supabase.auth.storageKey
  localStorage.removeItem(key)
  if (last) await atMost(4000, supabase.auth.admin.signOut(last.access_token, 'global'))
  // With nothing kept this tells the page, and his other tabs, and no more.
  await atMost(1000, supabase.auth.signOut())
  localStorage.removeItem(key)
  forgetKept()
}

// ── Profile (public.users) ────────────────────────────────────────────────

const PROFILE = 'user_id, name, postion, avatar_url, stc_pay_number'
const PROFILE_MORE = 'player_card_url, player_card_generated_at, hometown_name, hometown_lat, hometown_lng, hometown_region_id, hometown_boundary'

export async function getProfile(userId) {
  if (DEMO) return demoAuth.profile()
  const ask = (columns) => supabase.from('users').select(columns).eq('user_id', userId).limit(1)
  let { data, error } = await ask(`${PROFILE}, ${PROFILE_MORE}`)
  // 42703: the card's and the hometown's columns arrive with a migration run
  // by hand. Without them he still has a name and a position.
  if (error?.code === '42703') ({ data, error } = await ask(PROFILE))
  if (error) throw translate(error)
  return data?.[0] ?? null
}

/// Writes only the columns it is handed, so saving a name never touches the
/// picture beside it.
///
/// Update first, insert only when nothing matched. `public.users` was created
/// by hand and its user_id carries no unique constraint in this project, so
/// upsert fails with 42P10 — the same reason AuthService.swift walks this way.
export async function updateProfile(userId, columns) {
  if (DEMO) return demoAuth.update(columns)
  const { data, error } = await supabase
    .from('users')
    .update(columns)
    .eq('user_id', userId)
    .select('user_id')
  // A server without the border column yet still keeps the place itself; the
  // map then lights his region.
  if (error && 'hometown_boundary' in columns && /hometown_boundary/.test(error.message ?? '')) {
    const { hometown_boundary: _, ...rest } = columns
    return updateProfile(userId, rest)
  }
  if (error) throw translate(error)
  if (data?.length) return

  const { error: insertError } = await supabase
    .from('users')
    .insert({ user_id: userId, ...columns })
  if (insertError) throw translate(insertError)
}

/// Strips every personal field, blocks sign-in and unlinks the identities. One
/// anonymous row stays behind, so the history other members share does not go
/// with it. Refused while he still owns a group other people are in.
export const deleteAccount = () => rpc('delete_account')

// ── Workspaces ────────────────────────────────────────────────────────────

export const getMyWorkspaces = () => rpc('get_my_workspaces')
export const getWorkspace = (workspaceId) => rpc('get_workspace', { p_workspace_id: workspaceId })
export const getInvitePreview = (code) => rpc('get_workspace_by_invite', { p_code: code })

/// Uses an invite code. A group whose admin lets people in by hand answers
/// «requested» or «declined»: neither of the two has let anybody in.
export async function joinWorkspace(code) {
  const answer = await rpc('join_workspace', { p_code: code })
  if (answer?.status === 'requested' || answer?.status === 'declined') return { status: answer.status }
  if (!answer?.workspace_id) throw new Error(GENERAL_ERROR)
  return { status: 'joined', workspaceId: answer.workspace_id }
}
/// Takes back my own request while it still waits.
export const withdrawJoinRequest = (workspaceId) => rpc('withdraw_workspace_join_request', { p_workspace_id: workspaceId })

/// Admin only: who waits to be let in, oldest first, and the answer to one of
/// them. «not_found» is somebody already answered, on another device maybe.
export const getJoinRequests = async (workspaceId) => (await rpc('get_workspace_join_requests', { p_workspace_id: workspaceId })) ?? []
export const answerJoinRequest = (requestId, accept) => rpc('respond_workspace_join_request', { p_request_id: requestId, p_accept: accept })

export const leaveWorkspace = (workspaceId) => rpc('leave_workspace', { p_workspace_id: workspaceId })

// ── Events ────────────────────────────────────────────────────────────────

export const getWorkspaceEvents = (workspaceId) =>
  rpc('get_workspace_events', { p_workspace_id: workspaceId })

export async function getEventById(eventId) {
  const event = await rpc('get_event_by_id', { p_event_id: eventId })
  if (!event) throw translate({ message: 'Event not found' })
  return event
}

export const getEventParticipants = (eventId) =>
  rpc('get_event_participants', { p_event_id: eventId })

/// Takes a seat without paying for it: a paid exercise is joined first and
/// settled afterwards. Returns the server's status string — 'submitted',
/// 'waitlisted', 'already_joined', 'registration_closed_full', … — which the
/// screen reads rather than guessing from the roster.
export const registerEventSeat = (eventId, guestNames = [], expectedPricePerPerson = null) =>
  rpc('register_event_seat', {
    p_event_id: eventId,
    p_guest_names: guestNames,
    ...(expectedPricePerPerson == null ? {} : { p_expected_price_per_person: expectedPricePerPerson })
  })

/// The destination the member is asked to transfer to, plus the price snapshot
/// their own seat was taken at.
export const getEventPaymentDestination = (eventId) =>
  rpc('get_event_payment_destination', { p_event_id: eventId })

/// «حوّلت المبلغ» — stamps the member's seat and the guest seats they are
/// responsible for as declared, awaiting the organizer's confirmation.
export const declareEventPayment = (eventId, paymentMethodId) =>
  rpc('declare_event_payment', { p_event_id: eventId, p_payment_method_id: paymentMethodId })

export const declineEvent = (eventId, reasonCode = null, reasonText = null) =>
  rpc('decline_event', {
    p_event_id: eventId,
    p_reason_code: reasonCode,
    p_reason_text: reasonText
  })

export const joinWaitlist = (eventId, userId) =>
  rpc('join_waitlist', { p_event_id: eventId, p_user_id: userId })

/// A guest this member added, taken back off the roster. The seat is freed
/// for the waiting list, and a card-paid seat is refunded before kickoff —
/// `refund_id` is set when money is on its way back.
export const removeMyGuest = (participantId) =>
  rpc('remove_my_guest', { p_participant_id: participantId })

// ── Registration requests ─────────────────────────────────────────────────

/// On an exercise the organizer approves by hand, register_event_seat answers
/// 'requested' instead of seating anyone. This reads where the member's own
/// request stands: { status: 'pending' | 'declined' }, or null when none.
export const getMyRegistrationRequest = (eventId) =>
  rpc('get_my_registration_request', { p_event_id: eventId })

/// «اسحب الطلب»: takes back the member's request and the guests still
/// waiting with it.
export const withdrawRegistrationRequest = (eventId) =>
  rpc('withdraw_registration_request', { p_event_id: eventId })

// ── Home feed ─────────────────────────────────────────────────────────────

/// The whole shelf in one request: every group, every live workout across
/// them, their rosters and the member's own responses — the same call
/// EventService.getMyFeed makes on the phone.
export const getMyFeed = () => rpc('get_my_feed')

export const getWorkspacePastEvents = (workspaceId, { before, offset = 0, limit = 60 }) =>
  rpc('get_workspace_past_events', { p_workspace_id: workspaceId, p_before: before, p_limit: limit, p_offset: offset })

// ── Lineup ────────────────────────────────────────────────────────────────

/// The split, once the organizer publishes it. Null for anyone without a seat
/// and for a draft — a player never sees a lineup that is still being made.
export const getEventLineup = (eventId) => rpc('get_event_lineup', { p_event_id: eventId })

/// «خواطر التشكيلة». Every one of these answers with the whole conversation,
/// or null for someone who may not take part in it.
export const getLineupTalk = (eventId) => rpc('get_lineup_talk', { p_event_id: eventId })
export const setLineupThought = (eventId, body) => rpc('set_lineup_thought', { p_event_id: eventId, p_body: body })
export const reactToLineupThought = (eventId, authorId, emoji) =>
  rpc('react_to_lineup_thought', { p_event_id: eventId, p_author_id: authorId, p_emoji: emoji })
export const replyToLineupThought = (eventId, authorId, body) =>
  rpc('reply_to_lineup_thought', { p_event_id: eventId, p_author_id: authorId, p_body: body })
export const deleteLineupReply = (replyId) => rpc('delete_lineup_thought_reply', { p_reply_id: replyId })
export const setLineupVerdict = (eventId, verdict) => rpc('set_lineup_verdict', { p_event_id: eventId, p_verdict: verdict })

// ── Man of the match ──────────────────────────────────────────────────────

/// Every one of these answers with the whole award as this person may see it.
export const getMatchAward = (eventId) => rpc('get_match_award', { p_event_id: eventId })
export const voteMatchAward = (eventId, playerId) =>
  rpc('vote_match_award', { p_event_id: eventId, p_participant_id: playerId })
/// No emoji and no note takes the cheer down.
export const cheerMatchAward = (eventId, emoji, note) =>
  rpc('cheer_match_award', { p_event_id: eventId, p_emoji: emoji ?? null, p_note: note ?? null })

const isMissing = (failure) => failure.cause?.code === 'PGRST202'

/// `p_wait` holds the vote until the three have a card and a place. A server
/// that does not know the word yet opens it at once, as it always did.
export async function nominateMatchAward(eventId, playerIds) {
  const params = { p_event_id: eventId, p_participant_ids: playerIds }
  try {
    return await rpc('nominate_match_award', { ...params, p_wait: true })
  } catch (failure) {
    if (!isMissing(failure)) throw failure
    return rpc('nominate_match_award', params)
  }
}

/// The vote that waits for me: I am one of its three and my card or my place
/// is missing. Null when none does, and on a server that holds none back.
let hasTodo = true
export const getMatchAwardTodo = async () => {
  if (!hasTodo) return null
  try { return await rpc('my_match_award_todo') } catch (failure) {
    if (!isMissing(failure)) throw failure
    // A project that does not know the question is not asked it again.
    hasTodo = false
    return null
  }
}

/// The awards that matter to me now: votes still open, and the results of the
/// last day.
export const getMyMatchAwards = () => rpc('get_my_match_awards').catch((failure) => {
  if (isMissing(failure)) return []
  throw failure
})

/// The map link the organizer pasted for this date's venue, or null.
export const getEventMapLink = (eventId) => rpc('get_event_map_link', { p_event_id: eventId })

// ── Card payments (Moyasar) ───────────────────────────────────────────────

/// Edge functions answer with a status the screen reads rather than an
/// exception; a non-2xx is a failure worth one sentence, not a stack.
async function invoke(name, body) {
  if (DEMO) return demoRpc(`fn:${name}`, body)
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let payload = null
    try { payload = await error.context?.json?.() } catch {}
    if (payload?.status) return payload
    const status = error.context?.status
    throw new Error(status === 401 ? t('انتهت الجلسة. سجّل الدخول مرة أخرى.') : GENERAL_ERROR)
  }
  return data
}

/// The demo answers create-payment itself, so it keeps the card walk on a
/// production config.
export const cardPaymentsEnabled = DEMO || CARD_PAYMENTS

/// Prices every unpaid seat the member is responsible for, on the server.
/// `ready` carries what the Moyasar form needs; `recipient_not_onboarded`
/// means the organizer takes transfers by hand, and the manual flow stands in.
export const createCardPayment = (eventId) => invoke('create-payment', { event_id: eventId })

export const verifyCardPayment = (paymentId, moyasarPaymentId) =>
  invoke('verify-payment', { payment_id: paymentId, moyasar_payment_id: moyasarPaymentId })

// ── Player ratings ────────────────────────────────────────────────────────

/// The group's anonymous verdict on a player, and the caller's own when they
/// have given one. Rater ids never leave the server. Each sport is rated on
/// its own six, so each has a table and a pair of calls of its own.
export const getRating = (sport, workspaceId, userId) =>
  rpc(sport === 'volleyball' ? 'get_volleyball_rating' : 'get_player_rating', { p_workspace_id: workspaceId, p_user_id: userId })

export const submitRating = (sport, workspaceId, userId, values) =>
  rpc(sport === 'volleyball' ? 'submit_volleyball_rating' : 'submit_player_rating', {
    p_workspace_id: workspaceId,
    p_user_id: userId,
    ...Object.fromEntries(Object.entries(values).map(([key, value]) => [`p_${key}`, value]))
  })

/// The sports on my profile and my position in each: [{ sport, position }].
/// Football's position lives on the profile itself, in `users.postion`.
export const getMySports = () => rpc('get_my_sports')
export const setMySport = (sport, position) => rpc('set_my_sport_position', { p_sport: sport, p_position: position })
export const removeMySport = (sport) => rpc('remove_my_sport', { p_sport: sport })

// ── Guests ────────────────────────────────────────────────────────────────

/// Guests alongside a seat the member already holds. On a paid exercise they
/// take their seats unpaid and are settled with the member's own payment.
export const registerEventGuests = (eventId, guestNames, expectedPricePerPerson = null) =>
  rpc('register_event_guests', {
    p_event_id: eventId,
    p_guest_names: guestNames,
    p_payment_method_id: null,
    p_expected_payment_method_id: null,
    p_expected_price_per_person: expectedPricePerPerson
  })

/// Guests without the member: «سجّل ضيف بدونك».
export const registerEventGuestOnly = (eventId, guestNames, expectedPricePerPerson = null) =>
  rpc('register_event_guest_only', {
    p_event_id: eventId,
    p_guest_names: guestNames,
    p_payment_method_id: null,
    p_expected_payment_method_id: null,
    p_expected_price_per_person: expectedPricePerPerson
  })
