import { useEffect, useLayoutEffect, useRef } from '../../vendor/preact.js'
import { html, isEnglish, t } from '../words.js'
import { COLUMNS, ROWS, ZOOMS } from './layout.js'
import { Spring, runner, springOf } from '../spring.js'
import { reduceMotion } from '../motion.js'
import { click } from '../haptics.js'

/// Moves the portrait on the card: PortraitPad.swift. A small field of points
/// under the card, and a knob the finger carries from one to the next.
///
/// The portrait moves a whole click at a time and each click is felt. The knob
/// itself follows the finger freely and only lands on a point when let go. The
/// points it passes swell toward it and settle behind it. While the finger is
/// down the field grows and the two middle lines light up, because lining the
/// face up with the middle is most of what anyone comes here for. The ring is
/// where the portrait was placed for him.
///
/// Everything is measured in cells, the gap from one point to the next.

const WIDE = COLUMNS * 2 + 1, HIGH = ROWS * 2 + 1
/// Clear around the points, close to the corner's radius, so the last point of
/// a corner is as far from the curve as the others are from the edges.
const MARGIN = 1.5
const ACROSS = { width: COLUMNS * 2 + 2 * MARGIN, height: ROWS * 2 + 2 * MARGIN }
export const PAD_ASPECT = ACROSS.height / ACROSS.width
/// Drawn past the field's edge, or the knob in the hand would be cut straight
/// across at the outermost points.
const SPILL = 40

const clamp = (v, low, high) => Math.min(Math.max(v, low), high)
/// A little past halfway before it lets go of a point, so a finger resting
/// between two of them does not chatter.
const stop = (value, current) => (Math.abs(value - current) > 0.6 ? Math.round(value) : current)

/// `rest` is the field's width at rest and `grown` in the hand, in pixels.
export function PortraitPad({ framing, rest, grown, onFrame, onTracking }) {
  const canvas = useRef(null), surface = useRef(null)
  const field = useRef(null)
  const now = useRef({})
  now.current = { framing, rest, grown, onFrame, onTracking }

  useEffect(() => {
    const { framing } = now.current
    const grow = new Spring(0, springOf(0.34, 0.18))
    const swell = new Float32Array(WIDE * HIGH)
    const knob = { x: framing.column, y: framing.row, vx: 0, vy: 0 }
    const state = { finger: null, grip: null, tracking: false, held: 0, heldSpeed: 0 }
    const context = canvas.current.getContext('2d')
    let idleAt = performance.now() + 1200

    const size = () => now.current.rest + (now.current.grown - now.current.rest) * (reduceMotion() ? 0 : grow.value)

    const advance = (dt) => {
      const { framing } = now.current
      const goal = state.finger ?? { x: framing.column, y: framing.row }
      grow.goal = state.tracking ? 1 : 0
      if (reduceMotion()) {
        Object.assign(knob, { x: goal.x, y: goal.y, vx: 0, vy: 0 })
        state.held = state.tracking ? 1 : 0
        grow.jump(grow.goal)
      } else {
        grow.step(dt)
        // In the hand the knob keeps up with the finger; let go, it drops onto
        // its point with a small give.
        const pull = state.finger ? 1500 : 420, drag = state.finger ? 74 : 28
        const steps = Math.max(1, Math.ceil(dt * 240)), slice = dt / steps
        for (let i = 0; i < steps; i++) {
          knob.vx += ((goal.x - knob.x) * pull - knob.vx * drag) * slice
          knob.vy += ((goal.y - knob.y) * pull - knob.vy * drag) * slice
          knob.x += knob.vx * slice
          knob.y += knob.vy * slice
          state.heldSpeed += (((state.tracking ? 1 : 0) - state.held) * 380 - state.heldSpeed * 26) * slice
          state.held += state.heldSpeed * slice
        }
      }
      const rise = 1 - Math.exp(-34 * dt), fall = 1 - Math.exp(-6.5 * dt)
      for (let row = 0; row < HIGH; row++) for (let column = 0; column < WIDE; column++) {
        const away = Math.hypot(column - COLUMNS - knob.x, row - ROWS - knob.y)
        const near = state.tracking ? Math.max(0, 1 - Math.max(0, away - 1.1) / 2.1) : 0
        const i = row * WIDE + column
        swell[i] += (near - swell[i]) * (near > swell[i] ? rise : fall)
      }
    }

    const draw = () => {
      const element = canvas.current
      const scale = Math.min(window.devicePixelRatio || 1, 3)
      const full = { w: now.current.grown + SPILL * 2, h: now.current.grown * PAD_ASPECT + SPILL * 2 }
      if (element.width !== Math.round(full.w * scale)) {
        element.width = Math.round(full.w * scale)
        element.height = Math.round(full.h * scale)
      }
      const width = size(), height = width * PAD_ASPECT, cell = width / ACROSS.width
      const held = clamp(state.held, 0, 1.15), hand = Math.min(held, 1)
      const middle = full.w / 2, centre = SPILL + height / 2
      const at = (x, y) => [middle + x * cell, centre + y * cell]
      const disc = (x, y, radius) => { context.beginPath(); context.arc(x, y, Math.max(0, radius), 0, 7) }
      const white = (alpha) => `rgba(255,255,255,${clamp(alpha, 0, 1)})`
      context.setTransform(scale, 0, 0, scale, 0, 0)
      context.clearRect(0, 0, full.w, full.h)
      context.fillStyle = white(0.1)
      context.beginPath()
      context.roundRect ? context.roundRect(middle - width / 2, SPILL, width, height, 21 + 7 * hand) : context.rect(middle - width / 2, SPILL, width, height)
      context.fill()

      // At rest the lines cross at the knob and say where it is. In the hand
      // they move to the middle and say where it could go.
      const line = (value, here) => Math.max(0, 1 - Math.abs(value - here) * 1.6) * (1 - hand) + (value === 0 ? hand : 0)
      for (let row = 0; row < HIGH; row++) for (let column = 0; column < WIDE; column++) {
        const x = column - COLUMNS, y = row - ROWS, raised = swell[row * WIDE + column]
        if (!x && !y) {
          context.strokeStyle = white(0.55 + 0.45 * hand)
          context.lineWidth = Math.max(1.5, cell * 0.12)
          disc(...at(0, 0), cell * (0.3 + 0.12 * raised))
          context.stroke()
          continue
        }
        const lit = Math.max(line(x, knob.x), line(y, knob.y))
        context.fillStyle = white(0.3 + 0.58 * lit + 0.6 * raised)
        disc(...at(x, y), cell * (0.115 + 0.045 * lit + 0.27 * raised))
        context.fill()
      }
      const [x, y] = at(knob.x, knob.y)
      if (hand > 0.01) {
        const glow = context.createRadialGradient(x, y, cell, x, y, cell * 3.4)
        glow.addColorStop(0, white(0.42 * hand))
        glow.addColorStop(1, white(0))
        context.fillStyle = glow
        disc(x, y, cell * 3.4)
        context.fill()
      }
      context.fillStyle = '#fff'
      disc(x, y, cell * (0.62 + 0.98 * held))
      context.fill()
    }

    const motion = runner((dt, time) => {
      advance(dt)
      draw()
      return state.tracking || time < idleAt
    })
    const wake = () => { idleAt = performance.now() + 1200; motion.wake() }

    const move = (x, y) => {
      const { framing, onFrame } = now.current
      const point = { x: clamp(x, -COLUMNS, COLUMNS), y: clamp(y, -ROWS, ROWS) }
      state.finger = point
      const next = { ...framing, column: stop(point.x, framing.column), row: stop(point.y, framing.row) }
      if (next.column === framing.column && next.row === framing.row) return
      const lined = (!next.column && framing.column) || (!next.row && framing.row)
      click(!next.column && !next.row ? 1 : lined ? 0.8 : 0.5)
      onFrame(next)
    }

    /// The finger, from the middle of the field at rest. The field grows
    /// around it, so the growing never moves the portrait by itself.
    const fromMiddle = (event) => {
      const box = surface.current.getBoundingClientRect()
      return { x: event.clientX - (box.left + box.width / 2), y: event.clientY - (box.top + box.height / 2) }
    }

    field.current = {
      wake,
      // Touching the knob, or near enough, picks it up where it is. Touching
      // anywhere else brings it there.
      down(event) {
        if (event.button > 0) return
        try { surface.current.setPointerCapture(event.pointerId) } catch {}
        const finger = fromMiddle(event), cell = now.current.rest / ACROSS.width
        const aimed = { x: finger.x / cell, y: finger.y / cell }
        const { framing } = now.current
        const holds = Math.hypot(aimed.x - framing.column, aimed.y - framing.row) < 2
        state.grip = { finger, knob: holds ? { x: framing.column, y: framing.row } : aimed, id: event.pointerId }
        state.tracking = true
        now.current.onTracking(true)
        if (holds) click(0.45)
        else move(aimed.x, aimed.y)
        wake()
      },
      drag(event) {
        if (!state.grip || event.pointerId !== state.grip.id) return
        const finger = fromMiddle(event), cell = (reduceMotion() ? now.current.rest : now.current.grown) / ACROSS.width
        move(state.grip.knob.x + (finger.x - state.grip.finger.x) / cell, state.grip.knob.y + (finger.y - state.grip.finger.y) / cell)
      },
      up() {
        if (!state.grip) return
        state.grip = null
        state.finger = null
        state.tracking = false
        now.current.onTracking(false)
        wake()
      },
      key(event) {
        const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
        const { framing, onFrame } = now.current
        if (!step && event.key !== 'Home') return
        event.preventDefault()
        onFrame(step
          ? { ...framing, column: clamp(framing.column + step[0], -COLUMNS, COLUMNS), row: clamp(framing.row + step[1], -ROWS, ROWS) }
          : { ...framing, column: 0, row: 0 })
      }
    }
    wake()
    return () => motion.stop()
  }, [])

  useLayoutEffect(() => { field.current?.wake() }, [framing.column, framing.row, rest, grown])

  const height = rest * PAD_ASPECT
  return html`
    <div class="pad" style=${`width:${rest + 16}px;height:${height}px`} ref=${surface}
         role="slider" tabindex="0" aria-label="موضع الصورة" aria-valuemin=${-COLUMNS} aria-valuemax=${COLUMNS}
         aria-valuenow=${framing.column} aria-valuetext=${spoken(framing)}
         onPointerDown=${(e) => field.current.down(e)} onPointerMove=${(e) => field.current.drag(e)}
         onPointerUp=${() => field.current.up()} onPointerCancel=${() => field.current.up()}
         onLostPointerCapture=${() => field.current.up()} onKeyDown=${(e) => field.current.key(e)}>
      <canvas ref=${canvas} aria-hidden="true"
              style=${`width:${grown + SPILL * 2}px;height:${grown * PAD_ASPECT + SPILL * 2}px;top:${-SPILL}px`}></canvas>
    </div>
  `
}

function spoken({ column, row }) {
  if (!column && !row) return t('في الموضع الأصلي')
  return [
    column && `${column > 0 ? t('يمين') : t('يسار')} ${Math.abs(column)}`,
    row && `${row < 0 ? t('أعلى') : t('أسفل')} ${Math.abs(row)}`
  ].filter(Boolean).join(t('، '))
}

/// How large the player stands on the card: a press for one click, or a finger
/// along the marks. It grows the way the language reads, as the rating ruler
/// does, so larger is on the left.
///
/// The chosen mark and the rise beside it are both read from one moving place,
/// so the mark stays in the middle of its rise on the way there too.
export function PortraitSize({ zoom, width, onZoom, label = t('حجم اللاعب'), percent = (at) => 1.07 ** at * 100 }) {
  const marks = useRef(null)
  const place = useRef(null)
  const again = useRef(0)
  const now = useRef({})
  now.current = { zoom, onZoom }

  const draw = (at) => {
    const bars = marks.current?.children ?? []
    for (let i = 0; i < bars.length; i++) {
      const past = at - (i - ZOOMS), near = Math.max(0, 1 - Math.abs(past) / 4), chosen = Math.max(0, 1 - Math.abs(past))
      // The marks up to the place are filled in, the rest are not.
      const filled = 0.22 + 0.4 * clamp(past + 1, 0, 1)
      bars[i].style.cssText = `width:${3 + chosen}px;height:${10 + 16 * near * near}px;opacity:${filled + (1 - filled) * chosen}`
    }
  }

  useLayoutEffect(() => {
    const spring = new Spring(zoom, springOf(0.26, 0.24))
    const motion = runner((dt) => { const moving = spring.step(dt); draw(spring.value); return moving })
    place.current = {
      go(to) { if (reduceMotion()) { spring.jump(to); draw(to) } else { spring.goal = to; motion.wake() } }
    }
    draw(zoom)
    return () => motion.stop()
  }, [])
  useEffect(() => { place.current?.go(zoom) }, [zoom])

  const set = (value) => {
    const to = clamp(value, -ZOOMS, ZOOMS)
    if (to === now.current.zoom) return
    click(to === 0 ? 1 : 0.5)
    now.current.onZoom(to)
  }
  /// Held down, a button goes on pressing itself.
  const hold = (by) => ({
    onPointerDown: (event) => {
      if (event.button > 0) return
      set(now.current.zoom + by)
      clearTimeout(again.current)
      const more = () => { set(now.current.zoom + by); again.current = setTimeout(more, 90) }
      again.current = setTimeout(more, 420)
    },
    onPointerUp: () => clearTimeout(again.current),
    onPointerLeave: () => clearTimeout(again.current),
    onPointerCancel: () => clearTimeout(again.current)
  })
  useEffect(() => () => clearTimeout(again.current), [])

  const along = (event) => {
    if (event.type === 'pointerdown') { try { event.currentTarget.setPointerCapture(event.pointerId) } catch {} }
    else if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) return
    const box = event.currentTarget.getBoundingClientRect()
    // The marks start on the side he reads from.
    const at = Math.floor(((event.clientX - box.left) / box.width) * (ZOOMS * 2 + 1)) - ZOOMS
    set(isEnglish ? at : -at)
  }
  const key = (event) => {
    const ahead = isEnglish ? 1 : -1, by = { ArrowUp: 1, ArrowDown: -1, ArrowRight: ahead, ArrowLeft: -ahead }[event.key]
    if (by) set(zoom + by)
    else if (event.key === 'Home') set(0)
    else return
    event.preventDefault()
  }

  return html`
    <div class="size" style=${`width:${width}px`}>
      <button type="button" tabindex="-1" aria-hidden="true" disabled=${zoom <= -ZOOMS} ...${hold(-1)}>
        <svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 12h14" /></svg></button>
      <div class="size-marks" ref=${marks} role="slider" tabindex="0" aria-label=${label}
           aria-valuemin=${-ZOOMS} aria-valuemax=${ZOOMS} aria-valuenow=${zoom} aria-valuetext=${`${Math.round(percent(zoom))}%`}
           onPointerDown=${along} onPointerMove=${along} onKeyDown=${key}>
        ${Array.from({ length: ZOOMS * 2 + 1 }, (_, i) => html`<span key=${i}></span>`)}
      </div>
      <button type="button" tabindex="-1" aria-hidden="true" disabled=${zoom >= ZOOMS} ...${hold(1)}>
        <svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 5v14M5 12h14" /></svg></button>
    </div>
  `
}
