import { useLayoutEffect, useRef, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { declineEvent } from '../api.js'
import { Icon, Sheet } from '../ui.js'
import { useDismissible } from '../motion.js'
import { click, success } from '../haptics.js'
import { SheetTrouble } from './register.js'

/// MemberDeclineSheet. Two sheets, not two steps in one: the first confirms
/// the decision, and only once it is confirmed does a second come up to attach
/// an optional reason. Giving up a seat frees it for someone else, so the
/// commitment is deliberate: it takes a slide, not a tap.
const REASONS = [
  { code: null, title: t('بدون سبب') },
  { code: 'traveling', title: t('مسافر') },
  { code: 'tired', title: t('تعبان') },
  { code: 'injured', title: t('مصاب') },
  { code: 'commitment', title: t('لدي ارتباط') },
  { code: 'other', title: t('أخرى'), isFree: true }
]
const REASON_MAX = 500

export function DeclineSheet({ eventId, refundNotice = null, onChanged, onClose, onDone }) {
  const { closing, dismiss } = useDismissible(null)
  const [asks, setAsks] = useState(false)
  return html`
    <${Sheet} title="الاعتذار عن الموعد" tone="auto" onClose=${onClose} closing=${closing}
      leave="إلغاء">
      <div class="sheet-form">
        <div class="decline-words">
          <${Icon.warning} />
          <p>هل أنت متأكد من الاعتذار؟ سيتاح مكانك لبقية أعضاء التمرين، ويمكنك إضافة السبب بشكل اختياري.${refundNotice && html`<span>${refundNotice}</span>`}</p>
        </div>
        <${SlideToConfirm} title="اسحب لتأكيد الاعتذار" onConfirm=${() => setAsks(true)} />
      </div>
    <//>
    ${asks && html`<${ReasonSheet} eventId=${eventId} onChanged=${onChanged} onBack=${() => setAsks(false)} onDone=${() => dismiss(onDone)} />`}
  `
}

function ReasonSheet({ eventId, onChanged, onBack, onDone }) {
  const { closing, dismiss } = useDismissible(null)
  const [at, setAt] = useState(0)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const words = useRef(null)
  const reason = REASONS[at]
  useLayoutEffect(() => { if (reason.isFree) words.current?.focus({ preventScroll: true }) }, [at])

  async function submit() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await declineEvent(eventId, reason.code, reason.isFree ? text.trim() || null : null)
      success()
      await onChanged()
      // The question under it goes at the same time.
      dismiss()
      onDone()
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
    }
  }

  return html`
    <${Sheet} title="سبب الاعتذار" tone="auto" busy=${busy} onClose=${onBack} closing=${closing}
      leave="رجوع" action=${{ title: t('تأكيد الاعتذار'), run: submit, isDanger: true }}>
      <form class="sheet-form" onSubmit=${(event) => { event.preventDefault(); submit() }}>
        <p class="sheet-hint">تحب تضيف سبب اعتذارك؟ اختياري، ويساعد المشرف يرتب الموعد.</p>
        <label class="sheet-pick">
          <select aria-label="سبب الاعتذار" value=${at} disabled=${busy} onChange=${(event) => { click(0.4); setAt(Number(event.target.value)) }}>
            ${REASONS.map(({ title }, i) => html`<option key=${title} value=${i}>${title}</option>`)}
          </select>
          <span class="chev"><${Icon.upDown} /></span>
        </label>
        ${reason.isFree && html`
          <textarea class="sheet-words change" ref=${words} rows="2" maxlength=${REASON_MAX} placeholder="اكتب السبب" aria-label="اكتب السبب" value=${text} readonly=${busy}
                    onInput=${(event) => setText(event.target.value)}></textarea>`}
        <${SheetTrouble}>${error}<//>
      </form>
    <//>
  `
}

/// SlideToConfirmButton: nothing happens until the knob has been drawn most of
/// the way across, so a stray tap never gives up a seat. It runs the way the
/// page reads. Enter does it from a keyboard.
const KNOB = 54, THRESHOLD = 0.82
function SlideToConfirm({ title, onConfirm }) {
  const track = useRef(null)
  const drag = useRef(null)
  const [progress, setProgress] = useState(0)
  const [held, setHeld] = useState(false)
  const passed = progress > THRESHOLD

  const down = (event) => {
    if (event.button) return
    const isRtl = getComputedStyle(track.current).direction === 'rtl'
    drag.current = { from: event.clientX, sign: isRtl ? -1 : 1, travel: Math.max(track.current.clientWidth - KNOB - 8, 1), passed: false }
    event.currentTarget.setPointerCapture(event.pointerId)
    setHeld(true)
  }
  const move = (event) => {
    const now = drag.current
    if (!now) return
    const by = Math.min(Math.max(((event.clientX - now.from) * now.sign) / now.travel, 0), 1)
    if (by > THRESHOLD !== now.passed) { now.passed = by > THRESHOLD; if (now.passed) click(1) }
    setProgress(by)
  }
  const up = (event) => {
    if (!drag.current) return
    const { passed: isOver } = drag.current
    drag.current = null
    setHeld(false)
    setProgress(0)
    if (isOver && event.type === 'pointerup') { success(); onConfirm() }
  }

  return html`
    <div class="slide ${held ? 'is-held' : ''}" ref=${track} style=${`--by:${progress}`}>
      <span aria-hidden="true">${title}</span>
      <button type="button" aria-label=${title} aria-description="اسحب للتأكيد، أو اضغط Enter"
              onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up}
              onKeyDown=${(event) => { if (event.key === 'Enter' && !event.repeat) { event.preventDefault(); onConfirm() } }}>
        <${passed ? Icon.check : Icon.chevrons} />
      </button>
    </div>
  `
}
