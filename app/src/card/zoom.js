import { html, useLayoutEffect, useRef } from '../../vendor/preact.js'
import { PlayerCard, CARD_RATIO } from './art.js'
import { Icon, Over, useModal } from '../ui.js'
import { reduceMotion } from '../motion.js'

/// The card opened large out of the small one it was: PlayerCardZoomPresenter.
/// Only the card moves; what is behind it darkens on the same clock.

/// The app's spring with no bounce in it, as a curve CSS can follow.
const SETTLE = (() => {
  const points = Array.from({ length: 31 }, (_, i) => { const x = (i / 30) * 9.4; return (1 - (1 + x) * Math.exp(-x)).toFixed(4) })
  const curve = `linear(${points.join(',')},1)`
  return globalThis.CSS?.supports?.('transition-timing-function', curve) ? curve : 'cubic-bezier(0.22, 1, 0.36, 1)'
})()

export const CardZoom = (props) => html`<${Over}><${Zoomed} ...${props} /><//>`

function Zoomed({ from, card, portrait, rect, edit, onClose }) {
  const layer = useRef(null), stage = useRef(null), leaving = useRef(false)

  /// Where the small one is, from where the large one stands.
  const small = () => {
    const a = from.current?.getBoundingClientRect(), b = stage.current.getBoundingClientRect()
    if (!a?.width || reduceMotion()) return null
    return `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width})`
  }
  const run = (into, duration) => {
    const at = small()
    const steps = at ? [{ transform: at }, { transform: 'none' }] : [{ opacity: 0 }, { opacity: 1 }]
    const around = [{ opacity: 0 }, { opacity: 1 }]
    const how = { duration: at ? duration : 180, easing: at ? SETTLE : 'ease', fill: 'both', direction: into ? 'normal' : 'reverse' }
    // Backwards the spring has to start fast too, so the steps turn and not
    // the clock.
    if (!into) { steps.reverse(); around.reverse(); how.direction = 'normal' }
    for (const each of layer.current.querySelectorAll('.zoom-around')) each.animate(around, how)
    return stage.current.animate(steps, how).finished
  }

  useLayoutEffect(() => {
    if (from.current) from.current.style.visibility = 'hidden'
    run(true, 720)
    return () => { if (from.current) from.current.style.visibility = '' }
  }, [])

  const close = (then) => {
    if (leaving.current) return
    leaving.current = true
    run(false, 560).catch(() => {}).then(() => { onClose(); then?.() })
  }
  const box = useModal(() => close())

  return html`
    <div class="zoom" ref=${(node) => { layer.current = node; box.current = node }} tabindex="-1" role="dialog" aria-modal="true" aria-label="البطاقة">
      <div class="zoom-scrim zoom-around" onClick=${() => close()}></div>
      <div class="zoom-stage" onClick=${() => close()}>
        <div class="zoom-card" ref=${stage} style=${`aspect-ratio:${CARD_RATIO}`}>
          <${PlayerCard} card=${card} portrait=${portrait} rect=${rect ?? undefined} />
        </div>
      </div>
      <button class="zoom-close zoom-around" onClick=${() => close()} aria-label="إغلاق البطاقة"><${Icon.close} /></button>
      ${edit && html`<button class="zoom-edit zoom-around" onClick=${() => close(edit)}><${Icon.pencil} /> تعديل البطاقة</button>`}
    </div>
  `
}
