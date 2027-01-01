import { useEffect, useRef, useState } from '../../vendor/preact.js'
import { DIRECTION, html, t } from '../words.js'
import { createCardPayment, verifyCardPayment } from '../api.js'
import { DEMO } from '../fixture.js'
import { Sheet, Icon } from '../ui.js'
import { useDismissible } from '../motion.js'
import { success } from '../haptics.js'
import { SheetTrouble } from './register.js'
import { href } from '../router.js'
import { cleanAmount, asciiDigits, counted, NOUNS } from '../format.js'

// CardPaymentSheet, for the browser.
//
// The app authorizes on the device with MoyasarSdk and settles on the server;
// the web does the same thing the SDK does underneath: it POSTs the card to
// Moyasar with the publishable key create-payment handed back, `manual: true`
// so nothing is captured until verify-payment has checked the amount, the
// currency and the split, and `given_id` as the idempotency key. A card that
// needs 3-D Secure leaves the page for the bank and comes back to the
// exercise's own URL, where `resumeCardPayment` picks the payment up again.

const MOYASAR_API = 'https://api.moyasar.com/v1/payments'
const PENDING_KEY = 'tamrin.card-payment'

/// What verify-payment's answer means to the person paying.
export function verifyMessage(answer) {
  if (answer?.status === 'paid') return null
  if (answer?.status === 'processing') return t('تأخر التحقق من الدفع. سيتأكد مقعدك تلقائيًا عند وصول التأكيد.')
  if (answer?.reason === 'amount' || answer?.reason === 'recipient') return t('تعذر التحقق من الدفع. لم يُخصم أي مبلغ.')
  return t('لم تنجح عملية الدفع.')
}

/// verifyUntilSettled: Moyasar can still say `initiated` for a moment after
/// the bank returns, so ask again a few times before giving the answer.
export async function verifyUntilSettled(paymentId, moyasarId) {
  let answer = null
  for (let attempt = 0; attempt < 4; attempt++) {
    answer = await verifyCardPayment(paymentId, moyasarId)
    if (answer?.status !== 'processing') return answer
    await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 1000))
  }
  return answer
}

/// The bank sends the browser back to the exercise with `?id=…&status=…`.
/// Returns the verify answer when this page load is that return, else null.
export async function resumeCardPayment(eventId) {
  const params = new URLSearchParams(location.search)
  const moyasarId = params.get('id')
  let pending = null
  try { pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') } catch {}
  if (!moyasarId || !pending || pending.eventId !== eventId) return null

  sessionStorage.removeItem(PENDING_KEY)
  // Leave a clean address behind: a reload must not verify twice.
  history.replaceState(history.state, '', location.pathname + location.hash)

  if (params.get('status') === 'failed') {
    return { status: 'failed', reason: 'status', message: params.get('message') }
  }
  return verifyUntilSettled(pending.paymentId, moyasarId)
}

/// The browser's own side of it fills the card in, so the fields say which is
/// which, and Enter in any of them pays once the card is whole.
export function CardPaymentSheet({ event, quote: first, onChanged, onClose, onPaid }) {
  const { closing, dismiss } = useDismissible(null)
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  const [expiry, setExpiry] = useState('')
  const [cvc, setCvc] = useState('')
  const [state, setState] = useState('form') // form | processing | paid | late | failed
  const [error, setError] = useState(null)
  const [quote, setQuote] = useState(first)
  const used = useRef(false)

  // Back from the bank's page by the browser's own button, this one is as it
  // was left, and nothing is being checked any more.
  useEffect(() => {
    const back = (event) => { if (event.persisted) setState((now) => (now === 'processing' ? 'form' : now)) }
    window.addEventListener('pageshow', back)
    return () => window.removeEventListener('pageshow', back)
  }, [])

  const digits = asciiDigits(number)
  const [month, year] = asciiDigits(expiry).match(/^(\d{2})(\d{2})$/)?.slice(1) ?? []
  const valid = name.trim().split(/\s+/).length >= 2
    && luhn(digits) && digits.length >= 15
    && month && Number(month) >= 1 && Number(month) <= 12 && year
    && asciiDigits(cvc).length >= 3

  async function pay(submitEvent) {
    submitEvent.preventDefault()
    if (!valid || state === 'processing') return
    setState('processing')
    setError(null)
    const paid = () => {
      success()
      setState('paid')
      onChanged()
      setTimeout(() => dismiss(onPaid), 1100)
    }
    try {
      // Every try is a payment of its own: Moyasar knows one by its number, so
      // after the first the server is asked for another. It may also answer
      // that the last one went through after all.
      let now = quote
      if (used.current) {
        now = await createCardPayment(event.id)
        if (['already_paid', 'nothing_due'].includes(now?.status)) { paid(); return }
        if (now?.status !== 'ready') throw new Error(now?.status === 'event_closed' ? t('أُغلق التسجيل لهذا الموعد.') : t('الدفع بالبطاقة غير متاح لهذه المجموعة بعد.'))
        setQuote(now)
      }
      used.current = true
      const moyasar = DEMO ? demoAuthorize(now) : await authorize({
        quote: now,
        eventId: event.id,
        card: { name: name.trim(), number: digits, month, year: `20${year}`, cvc: asciiDigits(cvc) }
      })

      // A card that needs the bank's own check leaves the page here and comes
      // back through resumeCardPayment.
      const transactionUrl = moyasar?.source?.transaction_url
      if (moyasar?.status === 'initiated' && transactionUrl) {
        sessionStorage.setItem(PENDING_KEY, JSON.stringify({ paymentId: now.payment_id, eventId: event.id }))
        location.assign(transactionUrl)
        return
      }
      if (moyasar?.status === 'failed') {
        setState('failed')
        setError(moyasar?.source?.message ? t('لم تنجح عملية الدفع. تحقق من البطاقة وحاول مرة أخرى.') : t('لم تنجح عملية الدفع.'))
        return
      }

      const answer = await verifyUntilSettled(now.payment_id, moyasar.id)
      const message = verifyMessage(answer)
      if (!message) { paid(); return }
      // The money may be on its way, so it is not asked for again.
      setState(answer?.status === 'processing' ? 'late' : 'failed')
      setError(message)
    } catch (failure) {
      setState('failed')
      setError(failure.message || t('لم تنجح عملية الدفع. تحقق من البطاقة وحاول مرة أخرى.'))
    }
  }

  const amount = (quote.amount ?? 0) / 100
  const busy = state === 'processing'

  const field = (label, value, onInput, more) => html`
    <input class="sheet-field" dir="ltr" aria-label=${label} placeholder=${label} value=${value}
           onInput=${(event) => { onInput(event.target.value); setError(null) }} ...${more} />`

  return html`
    <${Sheet} title="" label=${state === 'paid' ? t('دُفعت القطة وتأكد مقعدك') : busy ? t('نتحقق من الدفع…') : state === 'late' ? t('تأخر التحقق من الدفع') : t('الدفع بالبطاقة')} busy=${busy || state === 'paid'} onClose=${onClose} closing=${closing} class="pay">
      ${state === 'paid'
        ? html`<div class="pay-checks change" key="paid"><span class="pay-seal is-paid"><${Icon.check} /></span>دُفعت القطة وتأكد مقعدك</div>`
        : state === 'late'
          ? html`
              <div class="pay-done change" key="late">
                <span class="pay-seal is-waiting"><${Icon.hourglass} /></span>
                <h3>تأخر التحقق من الدفع</h3>
                <p>سيتأكد مقعدك تلقائيًا عند وصول التأكيد</p>
                <button class="action action-prominent" onClick=${() => dismiss(() => { onChanged(); onClose() })}>تم</button>
              </div>`
        : busy
          ? html`<div class="pay-checks change" key="busy"><span class="spinner"></span>نتحقق من الدفع…</div>`
          : html`
              <form class="pay-step is-account change" key="form" onSubmit=${pay}>
                <h3>الدفع بالبطاقة</h3>
                <p class="pay-event">${event.name}</p>
                <strong class="pay-amount">${cleanAmount(amount)} ر.س</strong>
                ${quote.seat_count > 1 && html`<small>لعدد ${counted(quote.seat_count, NOUNS.player)}</small>`}
                <div class="pay-card">
                  ${field(t('الاسم على البطاقة'), name, setName, { autocomplete: 'cc-name', dir: name ? 'auto' : DIRECTION })}
                  ${field(t('رقم البطاقة'), number, (text) => setNumber(groupDigits(text)), { autocomplete: 'cc-number', inputmode: 'numeric', dir: number ? 'ltr' : DIRECTION })}
                  <div class="pay-pair">
                    ${field('MM / YY', expiry, (text) => setExpiry(formatExpiry(text)), { autocomplete: 'cc-exp', inputmode: 'numeric', 'aria-label': t('تاريخ الانتهاء') })}
                    ${field('CVC', cvc, (text) => setCvc(asciiDigits(text).slice(0, 4)), { autocomplete: 'cc-csc', inputmode: 'numeric', 'aria-label': t('رمز الأمان') })}
                  </div>
                  <small>مدى · Visa · Mastercard</small>
                </div>
                <${SheetTrouble}>${error}<//>
                <button class="action action-money" type="submit" disabled=${!valid}>${state === 'failed' ? t('حاول مرة أخرى') : t`ادفع ${cleanAmount(amount)} ر.س`}</button>
              </form>`}
    <//>
  `
}

/// The same request the SDK builds: authorize only, keyed by given_id, with
/// the split when the group has a recipient and without the field when not.
async function authorize({ quote, eventId, card }) {
  const callback = new URL(href({ name: 'event', eventId }), location.origin).toString()
  const body = {
    given_id: quote.given_id,
    amount: quote.amount,
    currency: quote.currency ?? 'SAR',
    description: quote.description,
    callback_url: callback,
    metadata: quote.metadata ?? {},
    ...(quote.splits?.length ? { splits: quote.splits } : {}),
    source: {
      type: 'creditcard',
      name: card.name,
      number: card.number,
      month: card.month,
      year: card.year,
      cvc: card.cvc,
      '3ds': true,
      manual: true
    }
  }
  let response
  try {
    response = await fetch(MOYASAR_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${btoa(`${quote.publishable_key}:`)}`
      },
      body: JSON.stringify(body)
    })
  } catch {
    throw new Error(t('تعذر الاتصال بالخادم. حاول مرة أخرى.'))
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(t('لم تنجح عملية الدفع. تحقق من البطاقة وحاول مرة أخرى.'))
  return payload
}

/// The walkthrough never touches Moyasar: an authorized payment comes back at
/// once and the fixture's verify-payment settles it.
function demoAuthorize(quote) {
  return { id: `demo-${quote.payment_id}`, status: 'authorized', source: { type: 'creditcard' } }
}

function luhn(digits) {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9 }
    sum += d
  }
  return digits.length > 0 && sum % 10 === 0
}

const groupDigits = (raw) => asciiDigits(raw).slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ')

function formatExpiry(raw) {
  const digits = asciiDigits(raw).slice(0, 4)
  return digits.length > 2 ? `${digits.slice(0, 2)} / ${digits.slice(2)}` : digits
}
