import { html, t } from '../words.js'
import { Icon } from '../ui.js'
import { APP_STORE_URL } from '../config.js'

/// EventDetailView.statusAction: the one thing this person does with a date.
/// Register, pay, or read why not.

/// participationCTA, in the app's order: the money first while it is owed,
/// then his guests, then the seat and the way out of it.
export function MemberCTA({
  mine, myWait, myGuests, isPaid, owes, declared, settled, full, closedAtCapacity,
  opening, approval, addsGuests, request, withdrawing, rosterFailed, checking,
  busy, paying, onRetry, onRegister, onPay, onReview, onGuests, onDecline, onRemoveGuest, onWithdraw
}) {
  if (rosterFailed) {
    return html`<button class="action action-glass" onClick=${onRetry}>تعذر التحقق من تسجيلك. حاول مجددًا</button>`
  }

  if (myWait) {
    return html`
      <${SeatRow} icon=${Icon.clockFill} tone="is-waiting" title="أنت في قائمة الانتظار" leave="انسحب" disabled=${busy} onLeave=${onDecline} />`
  }

  if (mine && declared) {
    return html`
      <div class="card vstack">
        <div class="panel-title"><span class="is-waiting"><${Icon.clockFill} /></span>بانتظار تأكيد الدفع</div>
        <div class="hstack">
          <button class="pill-button grow" onClick=${onReview}><${Icon.docSearch} /> مراجعة التفاصيل</button>
          <button class="pill-button pill-danger grow" onClick=${onDecline}>إلغاء الطلب</button>
        </div>
      </div>
    `
  }

  if (mine) {
    return html`
      <div class="vstack">
        ${owes && html`<${PayControl} paying=${paying} onPay=${onPay} />`}
        ${settled && html`<div class="state-row"><span class="is-paid"><${Icon.sealFill} /></span>القطة مدفوعة</div>`}
        ${myGuests.length > 0 && html`
          <div class="my-guests">
            <div class="my-guests-title">ضيوفك</div>
            ${myGuests.map((guest) => html`
              <div class="my-guest" key=${guest.participant_id}>
                <span class="my-guest-name truncate">${guest.guest_name}</span>
                <button class="guest-minus" disabled=${busy} onClick=${() => onRemoveGuest(guest)}
                        aria-label=${t`إزالة ${guest.guest_name}`}><${Icon.minus} /></button>
              </div>
            `)}
          </div>`}
        ${addsGuests && html`
          <button class="action action-glass" onClick=${onGuests} title="يفتح تسجيل ضيوف جدد دون تغيير تسجيلك">
            <${Icon.personPlus} /> سجّل معك أحد
          </button>`}
        <${SeatRow} icon=${Icon.checkCircle} tone="is-seated" title="مكانك محفوظ" leave="اعتذر" onLeave=${onDecline} />
      </div>
    `
  }

  // closedRegistrationLabel: nothing to press until registration opens.
  if (opening) {
    return html`<div class="action action-prominent action-inert"><${Icon.lock} /> التسجيل مغلق</div>`
  }

  // Whether he has asked already is not known yet, and a button that turns
  // into «طلبك عند المشرف» under his finger would send it twice.
  if (checking) return html`<${Waiting} label="جارٍ التحقق من طلبك" />`

  // requestPendingRow: asked, not seated. Nothing here hints at how the
  // request stands against anyone else's.
  if (request === 'pending') {
    return html`
      <div class="state-row">
        <span class="is-waiting"><${Icon.hourglass} /></span>
        طلبك عند المشرف
        ${withdrawing
          ? html`<span class="spinner spinner-small" aria-label="جارٍ سحب الطلب"></span>`
          : html`<button class="leave" onClick=${onWithdraw}>اسحب الطلب</button>`}
      </div>
    `
  }

  if (request === 'declined') {
    return html`<div class="action action-quiet"><${Icon.xmarkCircle} /> لم يُقبل طلبك</div>`
  }

  if (closedAtCapacity) {
    return html`<div class="action action-quiet" role="img" aria-label="التسجيل مغلق، اكتمل العدد"><${Icon.lock} /> التسجيل مغلق</div>`
  }

  // A request says nothing about how full the list is.
  const reserve = full && !approval
  return html`
    <button class="action action-prominent" disabled=${busy} onClick=${onRegister}>
      ${reserve ? html`<${Icon.clockPerson} /> سجل كاحتياط` : html`<${Icon.plus} /> سجل في التمرين`}
    </button>
  `
}

/// The seat he holds, or his place in the queue, and the way out of it. The
/// whole row is the button, as it is on the phone.
function SeatRow({ icon, tone, title, leave, disabled, onLeave }) {
  return html`
    <button class="status-row" disabled=${disabled} onClick=${onLeave} title="يفتح تأكيد الاعتذار عن الموعد">
      <span class=${tone}><${icon} /></span>
      ${title}
      <span class="leave">${leave}</span>
    </button>
  `
}

const Waiting = ({ label }) =>
  html`<div class="action action-quiet" role="status" aria-label=${label}><span class="spinner spinner-small"></span></div>`

/// payControl: a spinner while the payment is prepared, otherwise «دفع القطة».
export const PayControl = ({ paying, onPay }) => paying
  ? html`<${Waiting} label="جارٍ تجهيز الدفع" />`
  : html`
      <button class="action action-money" onClick=${onPay} title="يجهّز الدفع ويفتح وسيلة الدفع المتاحة">
        <${Icon.banknoteFill} /> دفع القطة
      </button>`

/// overduePaymentCTA: the date is over, and his share of it is not.
export const OverduePanel = ({ paying, onPay }) => html`
  <div class="card vstack enter" style="--i:1;gap:12px">
    <div class="panel-title"><${Icon.banknoteFill} /> باقي دفع القطة</div>
    <div class="panel-body">انتهى الموعد، وتقدر تسدد قطتك الآن قبل الانتقال للموعد القادم.</div>
    <${PayControl} paying=${paying} onPay=${onPay} />
  </div>
`

export const PastPanel = () => html`
  <div class="card historical enter" style="--i:1">
    <span class="historical-icon"><${Icon.history} /></span>
    <span>
      <strong>تمرين سابق</strong>
      <span>انتهى التسجيل والتعديل لهذا الموعد</span>
    </span>
  </div>
`

const REASONS = {
  weather: t('ظرف الطقس'),
  match_or_event_conflict: t('تعارض مع مباراة أو حدث مهم'),
  low_attendance: t('قلة العدد'),
  occasion: t('وجود مناسبة'),
  other: t('سبب آخر')
}

export function CancellationPanel({ event }) {
  const reason = event.cancellation_reason_text?.trim() || REASONS[event.cancellation_reason_code]
  return html`
    <div class="card enter" style="--i:1">
      ${reason
        ? html`
            <div class="panel-title"><${Icon.info} /> سبب التخطي</div>
            <div class="panel-body">${reason}</div>
          `
        : html`<div class="panel-body">موعد هذا الأسبوع متخطّى، وتستمر المواعيد القادمة كالمعتاد.</div>`}
    </div>
  `
}

/// What he runs the exercise with is the app's.
export const OwnerNote = () => html`
  <div class="card vstack enter" style="--i:1;gap:12px">
    <div class="panel-title"><${Icon.crown} /> أنت مشرف هذا التمرين</div>
    <div class="panel-body">تعديل المواعيد وتأكيد القطات والتشكيلة وتنبيه الأعضاء، كلها في التطبيق.</div>
    <a class="action action-glass" href=${APP_STORE_URL} target="_blank" rel="noopener">افتح التطبيق</a>
  </div>
`
