import { useLayoutEffect, useRef, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { getEventById, getEventParticipants, joinWaitlist, registerEventGuestOnly, registerEventGuests, registerEventSeat } from '../api.js'
import { navigate } from '../router.js'
import { Icon, MemberAvatar, Sheet } from '../ui.js'
import { arabicDay, arabicTime, parseDate } from '../format.js'
import { useDismissible } from '../motion.js'
import { click, success } from '../haptics.js'
import { guestsAllowed, offersGuests } from '../registration-rules.js'
import { ConfirmSheet } from './confirm.js'

/// Taking a seat, and adding someone beside it (JoinSessionSheet and
/// ManualParticipantSheet). The action is in the bar and the sheet simply
/// closes when it is done: what came of it shows on the page under it. Money
/// is never asked for here; «دفع القطة» settles it afterwards.

const NAME_MAX = 60

/// What the server's refusals mean, worded as the app words them.
const REFUSALS = {
  request_declined: t('لم يُقبل طلبك لهذا الموعد.'),
  registration_not_open: t('التسجيل في هذا الموعد لم يفتح بعد.'),
  guests_not_allowed: t('تسجيل الضيوف موقف في هذا التمرين.'),
  registration_closed: t('التسجيل مقفل لهذا الموعد.'),
  registration_closed_full: t('اكتمل العدد، وما فيه قائمة انتظار لهذا الموعد.'),
  not_published: t('لم يُنشر هذا الموعد بعد.'),
  cancelled: t('هذا الموعد متخطى.'),
  event_terms_changed: t('غيّر المشرف مبلغ الموعد. أغلق النافذة وافتحها مجددًا لمراجعة المبلغ الجديد.'),
  seats_full: t('المقاعد المتبقية لا تكفي لكل الضيوف.'),
  not_registered: t('لازم يكون تسجيلك مؤكد قبل إضافة ضيوف.'),
  self_already_registered: t('أنت مسجل في الموعد. استخدم «سجّل معك أحد» لإضافة ضيوف.'),
  self_registration_pending: t('طلب تسجيلك ما زال بانتظار التأكيد. انتظر حسمه قبل تسجيل ضيف بدونك.'),
  empty_guests: t('أضف اسم لاعب واحد على الأقل.'),
  duplicate_name: t('فيه لاعب مسجل بنفس الاسم. ميّزه باسم العائلة أو رقم.'),
  pending_guest_request: t('عندك طلب ضيوف بانتظار تأكيد المشرف. انتظر تأكيده قبل إضافة طلب جديد.'),
  creator_missing_payment_method: t('لم يضف المشرف وسيلة دفع لهذا الموعد بعد.')
}
/// Answers that mean the page behind is out of date: the organizer changed the
/// settings, or answered the request, since it loaded.
const STALE = new Set(['request_declined', 'registration_not_open', 'guests_not_allowed', 'approval_required'])
const TAKEN = new Set(['submitted', 'already_joined', 'waitlisted', 'requested'])

/// The server refuses a wrong price rather than charging one that was not seen.
const priceOf = (event) => {
  const price = Number(event.price_per_person ?? 0)
  return Number(event.total_price ?? 0) > 0 || price > 0 ? price : null
}

/// Sends a registration, and says what came of it. The page under it is read
/// again first, so the sheet leaves onto the seat it took. An ended date of the
/// same group that is still unpaid holds every new seat back, and so does one
/// he has paid until the organizer says it came; the server names it, and which
/// of the two it is shows on his seat there.
function useRegistration({ me, destination, onChanged, onDone }) {
  const { closing, dismiss } = useDismissible(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [owed, setOwed] = useState(null) // { id, title, isSent }

  async function send(call) {
    if (busy) return
    if (destination?.status === 'payment_method_required') { setError(REFUSALS.creator_missing_payment_method); return }
    setBusy(true)
    setError(null)
    try {
      const status = (await call())?.status
      if (TAKEN.has(status)) { success(); await onChanged(); dismiss(onDone); return }
      setError(REFUSALS[status] ?? t('تعذر إكمال التسجيل.'))
      if (STALE.has(status)) onChanged()
    } catch (failure) {
      if (failure.paymentOwedEventId) {
        const id = failure.paymentOwedEventId
        const [held, rows] = await Promise.all([getEventById(id), getEventParticipants(id)].map((each) => each.catch(() => null)))
        const unsettled = (rows ?? []).filter((row) => (row.user_id === me || row.added_by === me) && row.payment_status === 'pending')
        setOwed({ id, title: held?.name ?? t('تمرين سابق'), isSent: unsettled.length > 0 && unsettled.every((row) => row.payment_declared_at) })
        return
      }
      setError(failure.message)
      if (STALE.has(failure.cause?.message)) onChanged()
    } finally {
      setBusy(false)
    }
  }

  const debt = owed && html`
    <${ConfirmSheet} tone="auto" kind="action-blue"
      ...${owed.isSent
        ? { title: t('باقي تأكيد المشرف'), confirm: t('تفاصيل الدفع'), cancel: t('حسنًا'), message: t`قطتك في ${owed.title} بانتظار تأكيد المشرف. أول ما يأكدها تقدر تسجّل.` }
        : { title: t('عليك قطة سابقة'), confirm: t('ادفع الآن'), cancel: t('لاحقًا'), message: t`ما دفعت قطتك في ${owed.title}. ادفعها عشان تقدر تسجّل.` }}
      onConfirm=${() => navigate({ name: 'event', eventId: owed.id, entry: 'pay' })}
      onClose=${() => setOwed(null)} />`
  return { closing, dismiss, busy, error, setError, send, debt }
}

export const SheetTrouble = ({ children }) => children && html`
  <p class="sheet-trouble change" role="alert"><${Icon.exclamation} /><span>${children}</span></p>`

const clip = (text) => [...text].slice(0, NAME_MAX).join('')
const PLACEHOLDER = t('مثلًا: خالد العتيبي')

/// «سجّل في الموعد»: his own seat, and anyone he brings.
export function RegisterSheet({ event, me, profile, destination, onChanged, onClose, onDone }) {
  const { closing, busy, error, setError, send, debt } = useRegistration({ me, destination, onChanged, onDone })
  // While the date takes guests there is a choice to make, since he may bring
  // someone and stay out himself, so his own seat is a tap on his own card.
  // With guests off there is nothing to pick: no circle, and nothing to press
  // but the action.
  const chooses = guestsAllowed(event)
  const [picked, setPicked] = useState(false)
  const [guests, setGuests] = useState([])
  const takesSeat = !chooses || picked
  const takesGuests = offersGuests(event, takesSeat)
  const named = takesGuests ? guests.map((guest) => guest.trim()).filter(Boolean) : []
  const ready = takesSeat || named.length > 0
  const startAt = parseDate(event.start_date)
  const name = profile?.name || t('أنا')

  const fields = useRef([])
  const [fresh, setFresh] = useState(null) // the field just added takes the keyboard
  useLayoutEffect(() => { if (fresh != null) fields.current[fresh]?.focus({ preventScroll: true }) }, [fresh, guests.length])
  const addGuest = () => { click(0.4); setGuests([...guests, '']); setFresh(guests.length) }

  const pick = () => {
    click()
    setError(null)
    setPicked(!picked)
    // Guests on their own are not offered on a date the organizer approves by
    // hand, so their names go with the seat they were riding on.
    if (picked && !offersGuests(event, false)) setGuests([])
  }

  const submit = () => ready && send(async () => {
    if (!takesSeat) return registerEventGuestOnly(event.id, named, priceOf(event))
    const answer = await registerEventSeat(event.id, named, priceOf(event))
    // Registering late means the queue, where the date keeps one.
    if (answer?.status !== 'seats_full') return answer
    await joinWaitlist(event.id, profile?.user_id)
    return { status: 'waitlisted' }
  })

  const face = html`
    <${MemberAvatar} name=${name} url=${profile?.avatar_url} />
    <span class="two-lines"><strong class="truncate">${name}</strong>
      ${chooses && html`<small class="change" key=${picked}>${picked ? t('مقعدك محجوز') : t('اضغط لتحجز مقعدك')}</small>`}</span>`

  return html`
    <${Sheet} title="سجّل في الموعد" subtitle=${t`يوم ${arabicDay(startAt)}، الساعة ${arabicTime(startAt)}`} tone="auto" busy=${busy} onClose=${onClose} closing=${closing}
      leave="إلغاء" action=${{ title: t('تسجيل'), run: submit, ready }}>
      <form class="sheet-form" onSubmit=${(submitted) => { submitted.preventDefault(); document.activeElement?.blur() }}>
        ${chooses
          ? html`<button type="button" class="seat-card" aria-pressed=${picked} disabled=${busy} onClick=${pick}>${face}<span class="seat-tick">${picked && html`<${Icon.check} />`}</span></button>`
          : html`<div class="seat-card">${face}</div>`}

        ${takesGuests && (guests.length
          ? html`
              <div class="guest-list">
                <span class="field-label">اسم اللاعب</span>
                ${guests.map((guest, at) => html`
                  <div class="guest-line" key=${at}>
                    <input class="sheet-field" ref=${(node) => { fields.current[at] = node }} enterkeyhint="done" autocomplete="off" placeholder=${PLACEHOLDER} aria-label="اسم اللاعب"
                           value=${guest} disabled=${busy}
                           onInput=${(typed) => { typed.target.value = clip(typed.target.value); setGuests(guests.map((each, i) => (i === at ? typed.target.value : each))) }} />
                    <button type="button" class="guest-drop" disabled=${busy} aria-label="حذف اللاعب" title="حذف اللاعب"
                            onClick=${() => { setFresh(null); setGuests(guests.filter((_, i) => i !== at)) }}><${Icon.minus} /></button>
                  </div>`)}
                <button type="button" class="guest-more" disabled=${busy} onClick=${addGuest}><${Icon.plus} /> إضافة لاعب آخر</button>
              </div>`
          : html`
              <button type="button" class="sheet-row" disabled=${busy} onClick=${addGuest}>
                <${Icon.personPlus} /> <span class="change" key=${picked}>${picked ? t('بسجل معي أحد') : t('سجّل ضيف بدونك')}</span>
              </button>`)}
        <${SheetTrouble}>${error}<//>
      </form>
    <//>
    ${debt}
  `
}

/// «سجّل معك أحد»: one more name beside a seat he already holds.
export function CompanionSheet({ event, me, destination, onChanged, onClose, onDone }) {
  const { closing, busy, error, send, debt } = useRegistration({ me, destination, onChanged, onDone })
  const [name, setName] = useState('')
  const field = useRef(null)
  const typed = name.trim()
  useLayoutEffect(() => { if (!busy) field.current.focus({ preventScroll: true }) }, [busy])
  const submit = () => typed && send(() => registerEventGuests(event.id, [typed], priceOf(event)))

  return html`
    <${Sheet} title="سجّل معك أحد" subtitle="أضف لاعبًا يحضر معك في هذا الموعد" tone="auto" busy=${busy} onClose=${onClose} closing=${closing}
      leave="إلغاء" action=${{ title: t('إضافة'), run: submit, ready: Boolean(typed) }}>
      <form class="sheet-form" onSubmit=${(submitted) => { submitted.preventDefault(); submit() }}>
        <div>
          <label class="field-label" for="companion">اسم اللاعب</label>
          <input class="sheet-field" id="companion" ref=${field} enterkeyhint="done" autocomplete="off" placeholder=${PLACEHOLDER} value=${name} readonly=${busy}
                 onInput=${(event) => { event.target.value = clip(event.target.value); setName(event.target.value) }} />
        </div>
        <p class="sheet-hint">يحجز له مقعدًا في هذا الموعد فقط، ولا يحتاج حساب في التطبيق.</p>
        <${SheetTrouble}>${error}<//>
      </form>
    <//>
    ${debt}
  `
}
