import { useEffect, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { declareEventPayment } from '../api.js'
import { FitLine, Icon, RowCard, Sheet, providerOf } from '../ui.js'
import { cleanAmount, counted, NOUNS, isPast } from '../format.js'
import { useDismissible } from '../motion.js'
import { click, success } from '../haptics.js'
import { SheetTrouble } from './register.js'

/// Paying the organizer by hand (RegistrationFlowSheet, its review steps):
/// pick where the money goes, see the account and copy it, then say it is on
/// its way. «دفع القطة» opens this in every group that does not take cards.
///
/// A transfer already declared comes back with the account it went to, and
/// has nothing left to press.
export function PaymentSheet({ event, destination, mine, myGuests, onChanged, onClose, onDone }) {
  const { closing, dismiss } = useDismissible(null)
  const settled = Boolean(mine?.payment_declared_at)
  // What he sent the money to is kept with his seat, whatever the organizer
  // changed since. Everyone else chooses among today's.
  const sent = destination?.provider ? destination : null
  const methods = destination?.payment_methods?.length ? destination.payment_methods : sent ? [sent] : []
  const only = methods.length === 1 ? methods[0] : null
  const [picked, setPicked] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [isDone, setDone] = useState(false)
  const method = picked ?? only // one account is nothing to choose from
  const meta = method && providerOf(method.provider)
  const isCash = method?.provider === 'cash'
  const past = isPast(event)

  const people = mine?.payment_group_size ?? 1 + myGuests.length
  const amount = Number(mine?.paid_price_per_person ?? event.price_per_person ?? 0) * people

  async function declare() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const status = (await declareEventPayment(event.id, method.payment_method_id))?.status
      if (['declared', 'nothing_due', 'free_event'].includes(status)) { success(); setDone(true); onChanged(); return }
      setError(status === 'payment_method_required' || status === 'event_terms_changed'
        ? t('تغيّرت وسائل الدفع لهذا الموعد. أغلق النافذة وافتحها مجددًا.')
        : t('تعذر تسجيل التحويل.'))
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  const finish = () => dismiss(onDone)
  // A date that is over leaves for the archive once its debt is answered, so
  // the good news goes on by itself.
  useEffect(() => {
    if (!isDone || !past) return
    const timer = setTimeout(finish, 1100)
    return () => clearTimeout(timer)
  }, [isDone])

  if (isDone) {
    return html`
      <${Sheet} title="" label="سُجّل تحويلك" onClose=${finish} closing=${closing} class="pay">
        <div class="pay-done change" key="done">
          <span class="pay-seal"><${isCash ? Icon.banknoteFill : Icon.check} /></span>
          <h3>سُجّل تحويلك</h3>
          <p>${!isCash ? t('طلبك الآن بانتظار تأكيد وصول القطة من المشرف') : past ? t('سُجّل سدادك للمشرف، وينتظر تأكيده') : t('تسدد للمشرف في الملعب، وينتظر تأكيده')}</p>
          <button class="action action-prominent" onClick=${finish}>تم</button>
        </div>
      <//>
    `
  }

  if (!method) {
    return html`
      <${Sheet} title="وسيلة الدفع" onClose=${onClose} closing=${closing} class="pay">
        <div class="pay-step change" key="methods">
          ${methods.length
            ? html`
                <p class="pay-hint">اختر وسيلة الدفع لعرض بياناتها</p>
                <div class="pay-methods">
                  ${methods.map((each, at) => html`
                    <${RowCard} key=${each.payment_method_id} index=${at} name=${providerOf(each.provider).name} subtitle=${summary(each)}
                      leading=${html`<${Mark} provider=${each.provider} size=${44} />`} accessory=${html`<span class="chev"><${Icon.chevronStart} /></span>`}
                      onClick=${() => { click(); setPicked(each) }} />`)}
                </div>
                <div class="pay-sum"><span>المبلغ المطلوب</span><strong>${cleanAmount(amount)} ر.س</strong></div>`
            : html`<p class="pay-none">${destination ? t('لم يضف المشرف وسيلة دفع لهذا الموعد بعد.') : t('تعذر تحميل وسيلة الدفع')}</p>`}
        </div>
      <//>
    `
  }

  const back = picked && (() => { setPicked(null); setError(null) })
  return html`
    <${Sheet} title="تفاصيل الدفع" busy=${busy} onClose=${onClose} onBack=${back || undefined} closing=${closing} class="pay"
      leading=${back ? html`<button type="button" class="is-round" disabled=${busy} onClick=${back} aria-label="رجوع" title="رجوع"><${Icon.chevronEnd} /></button>` : undefined}>
      <div class="pay-step is-account change" key=${method.payment_method_id} style=${`--brand:${meta.brand}`}>
        <${Mark} provider=${method.provider} size=${66} />
        <h3>${meta.name}</h3>
        <strong class="pay-amount">${cleanAmount(amount)} ر.س</strong>
        ${people > 1 && html`<small>لعدد ${counted(people, NOUNS.player)}</small>`}
        <div class="pay-fields">
          ${isCash && html`<div class="pay-cash"><${Icon.person} /> ادفع المبلغ للمشرف عند وصولك للملعب</div>`}
          ${method.mobile_number && html`<${Account} title="رقم الجوال" shown=${phone(method.mobile_number)} value=${method.mobile_number} copied="نُسخ رقم الجوال" onError=${setError} />`}
          ${method.iban && html`<${Account} title="IBAN" shown=${compact(method.iban).replace(/(.{4})(?=.)/g, '$1 ')} value=${compact(method.iban)} copied="نُسخ الآيبان" onError=${setError} />`}
          ${method.account_number && html`<${Account} title="رقم الحساب" shown=${method.account_number} value=${method.account_number} copied="نُسخ رقم الحساب" onError=${setError} />`}
        </div>
        <${SheetTrouble}>${error}<//>
        ${settled
          ? html`<p class="pay-waits"><${Icon.clockFill} /> بانتظار تأكيد المشرف</p>`
          : html`
              <button class="action pay-action" aria-busy=${busy} disabled=${busy} onClick=${declare}>
                ${busy ? html`<span class="card-spin" aria-label="لحظة…"></span>` : !isCash ? t('حوّلت المبلغ') : past ? t('سددت للمشرف') : t('سأسدد في الملعب')}
              </button>`}
      </div>
    <//>
  `
}

/// PaymentProviderLogo.
const Mark = ({ provider, size }) => {
  const { surface, logo } = providerOf(provider)
  return html`<span class="pay-mark" style=${`--side:${size}px;background:${surface}`} aria-hidden="true">${logo ? html`<img src=${logo} alt="" />` : html`<${Icon.banknoteFill} />`}</span>`
}

/// Where the money goes, and one press to take it along. Pressing anywhere on
/// it copies: it is the one thing it is for.
function Account({ title, shown, value, copied, onError }) {
  const [told, setTold] = useState(0)
  async function copy() {
    try { await navigator.clipboard.writeText(value) } catch { onError(t`تعذر نسخ ${title}. انسخه يدويًا.`); return }
    success()
    const now = Date.now()
    setTold(now)
    setTimeout(() => setTold((last) => (last === now ? 0 : last)), 1600)
  }
  return html`
    <button type="button" class="pay-field" onClick=${copy} aria-label=${t`نسخ ${title} ${shown}`}>
      <span class="two-lines"><small class="change" key=${Boolean(told)} role="status">${told ? copied : title}</small><bdi dir="ltr"><${FitLine}>${shown}<//></bdi></span>
      <span class="pay-copy ${told ? 'is-copied' : ''}"><${told ? Icon.check : Icon.copy} /></span>
    </button>
  `
}

const compact = (iban) => String(iban).replace(/\s/g, '').toUpperCase()
const phone = (number) => String(number).replace(/^\+966(5\d{2})(\d{3})(\d{3})$/, '+966 $1 $2 $3')

/// The row's second line: where the money goes, all but its end covered.
function summary(method) {
  if (method.provider === 'cash') return t('الدفع عند الحضور')
  if (method.mobile_number) return t`رقم الجوال •••• ${String(method.mobile_number).slice(-4)}`
  if (method.iban) return `IBAN •••• ${compact(method.iban).slice(-4)}`
  if (method.account_number) return t`رقم الحساب •••• ${String(method.account_number).slice(-4)}`
  return t('تحويل بنكي')
}
