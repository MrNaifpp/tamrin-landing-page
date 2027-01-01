import { useLayoutEffect, useRef } from '../vendor/preact.js'
import { html, t } from './words.js'
import { bandColor, bandLabel, bandRank } from './sports.js'
import { useDark } from './ui.js'
import { reduceMotion } from './motion.js'
import { click } from './haptics.js'

/// RatingRuler: a scale from 0 to 100 that scrubs under a fixed mark, so the
/// number under the mark is always the answer. Dragging moves the scale and
/// not a knob.
///
/// It grows the way the page reads: 100 is on the left in Arabic and on the
/// right in English. `place` is where the scale stands, in ticks from the
/// left, and means the same in both.

const UNIT = 11
const SIZES = { compact: { height: 58, short: 3, needle: 30 }, tall: { height: 92, short: 6, needle: 66 } }
const clamp = (value, least, most) => Math.min(Math.max(value, least), most)

/// How the rise around the needle carries itself: RatingRulerWave, in the same
/// numbers. The needle is its crest in every frame, however fast the scale
/// goes by. What is free is the shape on either side: moving, the rise opens
/// and runs out a little longer behind than ahead; stopped, it gathers and
/// sways once before it is still.
class Wave {
  spread = { value: 0.62, speed: 0 }
  lean = { value: 0, speed: 0 }
  pace = 0
  passed = null

  climb(away) {
    const side = away * this.lean.value < 0 ? 0.055 : -0.03
    return Math.min(this.spread.value + side * Math.abs(this.lean.value), 0.85) ** (Math.abs(away) ** 0.85)
  }

  /// Answers whether anything is still moving.
  advance(place, time, held) {
    if (this.passed === null || !time) { this.passed = place; return true }
    this.pace += ((place - this.passed) / time - this.pace) * (1 - Math.exp(-time / 0.045))
    this.passed = place
    const going = Math.tanh(this.pace / 22), rest = (held ? 0.68 : 0.62) + 0.05 * Math.abs(going)
    move(this.spread, rest, 300, 19, time)
    move(this.lean, going, 360, 16, time)
    return Math.abs(this.pace) > 0.02 || Math.abs(this.spread.value - rest) > 0.0005 || Math.abs(this.spread.speed) > 0.005 || Math.abs(this.lean.value) > 0.0005
  }
}
function move(spring, goal, pull, drag, time) {
  // Short steps, or a slow frame would throw it.
  const steps = Math.max(1, Math.ceil(time * 240)), slice = time / steps
  for (let i = 0; i < steps; i++) {
    spring.speed += ((goal - spring.value) * pull - spring.speed * drag) * slice
    spring.value += spring.speed * slice
  }
}

/// The scale itself, off the render path: a finger on the ruler redraws the
/// ticks alone.
class Scale {
  mode = 'still' // held | gliding (still his doing) | carried (sent to a number)
  wave = new Wave()
  trail = []
  frame = 0
  width = 0

  constructor(canvas, size, value, report) {
    this.canvas = canvas
    this.size = size
    this.report = report
    this.value = value
    this.rtl = getComputedStyle(canvas.closest('.ruler').parentElement).direction === 'rtl'
    this.place = this.goal = this.placeOf(value)
    this.still = reduceMotion()
    this.watch = new ResizeObserver(() => this.measure())
    this.watch.observe(canvas.parentElement)
    this.measure()
  }
  end() { cancelAnimationFrame(this.frame); this.watch.disconnect(); clearTimeout(this.wheeling) }

  placeOf = (value) => (this.rtl ? 100 - value : value)

  measure() {
    const ratio = Math.min(devicePixelRatio || 1, 3)
    this.width = this.canvas.parentElement.clientWidth
    this.canvas.width = Math.round(this.width * ratio)
    this.canvas.height = Math.round(this.size.height * ratio)
    this.context = this.canvas.getContext('2d')
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.ink = getComputedStyle(this.canvas).color
    this.draw()
  }

  draw() {
    const { context: c, width, size, wave, place } = this, middle = width / 2, line = size.height / 2
    c.clearRect(0, 0, width, size.height)
    c.strokeStyle = this.ink
    c.lineCap = 'round'
    const reach = Math.ceil(middle / UNIT) + 1, near = Math.round(place)
    for (let tick = Math.max(near - reach, 0); tick <= Math.min(near + reach, 100); tick++) {
      const climb = wave.climb(tick - place), wide = 2.6 + 0.9 * climb
      const half = Math.max((size.short + (size.needle - size.short) * climb - wide) / 2, 0.01)
      const x = middle + (tick - place) * UNIT
      c.globalAlpha = 0.13 + 0.33 * climb
      c.lineWidth = wide
      c.beginPath(); c.moveTo(x, line - half); c.lineTo(x, line + half); c.stroke()
    }
  }

  run() {
    if (this.frame) return
    this.last = performance.now()
    this.frame = requestAnimationFrame(this.step)
  }
  step = (now) => {
    // A pause between frames is a pause in the motion, not a leap.
    const time = clamp((now - this.last) / 1000, 0, 1 / 30)
    this.last = now
    if (this.mode === 'gliding' || this.mode === 'carried') {
      this.place = this.goal + (this.place - this.goal) * Math.exp(-time / this.pull)
      if (Math.abs(this.place - this.goal) < 0.012) this.place = this.goal
    }
    if (this.mode === 'held' || this.mode === 'gliding') this.tell()
    if (this.place === this.goal && this.mode !== 'held') this.mode = 'still'
    const moving = this.still ? false : this.wave.advance(this.place, time, this.mode === 'held')
    this.draw()
    this.frame = moving || this.mode !== 'still' ? requestAnimationFrame(this.step) : 0
  }

  /// Every stop is felt, and crossing into another band more than the rest.
  tell() {
    const stop = clamp(Math.round(this.place), 0, 100), value = this.rtl ? 100 - stop : stop
    if (value === this.value) return
    click(bandRank(value) === bandRank(this.value) ? 0.3 : 1)
    this.value = value
    this.report(value)
  }

  glide(to, pull) {
    this.goal = clamp(Math.round(to), 0, 100)
    this.pull = pull
    this.mode = 'gliding'
    this.run()
  }
  /// Sent to a number: what it passes on the way is not his choice.
  carry(value) {
    this.value = value
    this.goal = this.placeOf(value)
    this.pull = 0.055
    this.mode = 'carried'
    this.run()
  }

  press(x, time) {
    this.mode = 'held'
    this.from = { x, place: clamp(this.place, 0, 100), time }
    this.trail = [{ x, time }]
    this.run()
  }
  drag(x, time) {
    if (!this.from) return
    const to = this.from.place - (x - this.from.x) / UNIT, over = to - clamp(to, 0, 100)
    // Pulled past an end it gives, and less the further it goes.
    this.place = clamp(to, 0, 100) + Math.sign(over) * (1 - 1 / (Math.abs(over) * 0.05 + 1)) * 9
    this.trail.push({ x, time })
    while (this.trail.length > 2 && time - this.trail[0].time > 90) this.trail.shift()
  }
  letGo(x, time, left) {
    if (!this.from) return
    const { from, trail } = this, first = trail[0], last = trail.at(-1)
    this.from = null
    // Touched and not moved: he wants the tick he touched.
    if (Math.abs(x - from.x) < 4 && time - from.time < 400) { this.glide(this.place + (x - left - this.width / 2) / UNIT, 0.085); return }
    const speed = time - last.time > 60 ? 0 : -((last.x - first.x) / UNIT) / Math.max((last.time - first.time) / 1000, 0.012)
    const to = clamp(Math.round(this.place + speed * 0.26), 0, 100), gap = to - this.place
    this.glide(to, Math.abs(speed) > 1 && gap * speed > 0 ? clamp(gap / speed, 0.05, 0.4) : 0.07)
  }
  wheel(by) {
    this.from = null
    this.mode = 'held'
    this.place = clamp(this.place + clamp(by / (UNIT * 1.5), -3, 3), 0, 100)
    this.run()
    clearTimeout(this.wheeling)
    this.wheeling = setTimeout(() => this.glide(this.place, 0.06), 110)
  }
}

export function RatingRuler({ value, onChange, label, tall = false }) {
  const canvas = useRef(null), box = useRef(null), scale = useRef(null), put = useRef(onChange), typed = useRef({ text: '', at: 0 })
  const dark = useDark()
  const size = tall ? SIZES.tall : SIZES.compact
  put.current = onChange

  useLayoutEffect(() => {
    scale.current = new Scale(canvas.current, size, value, (next) => put.current(next))
    const node = box.current
    const wheel = (event) => {
      event.preventDefault()
      const side = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      // Sideways the scale follows the hand; up and down it is more and less.
      scale.current.wheel(side ? event.deltaX : scale.current.rtl ? event.deltaY : -event.deltaY)
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => { node.removeEventListener('wheel', wheel); scale.current.end() }
  }, [size])
  useLayoutEffect(() => { scale.current.measure() }, [dark])
  useLayoutEffect(() => { if (value !== scale.current.value) scale.current.carry(value) }, [value])

  const set = (next) => {
    const to = clamp(next, 0, 100)
    if (to === value) return
    click(bandRank(to) === bandRank(value) ? 0.3 : 1)
    scale.current.carry(to)
    onChange(to)
  }
  const key = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const ahead = scale.current.rtl ? -1 : 1
    const by = { ArrowUp: 1, ArrowDown: -1, ArrowRight: ahead, ArrowLeft: -ahead, PageUp: 10, PageDown: -10 }[event.key]
    if (by) { event.preventDefault(); set(value + by); return }
    if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); set(event.key === 'Home' ? 0 : 100); return }
    // Typed, as he would say it: 8 then 5 is 85.
    if (!/^[0-9]$/.test(event.key)) return
    const now = Date.now(), before = now - typed.current.at < 900 ? typed.current.text : ''
    const text = Number(before + event.key) > 100 ? event.key : before + event.key
    typed.current = { text, at: now }
    set(Number(text))
  }
  const at = (event) => [event.clientX, performance.now()]

  return html`
    <div class="ruler" ref=${box} dir="ltr" style=${`height:${size.height}px`} tabindex="0" role="slider" aria-label=${label}
         aria-valuemin="0" aria-valuemax="100" aria-valuenow=${value} aria-valuetext=${t`${value}، ${bandLabel(value)}`}
         onPointerDown=${(event) => { if (event.button > 0) return; event.currentTarget.setPointerCapture(event.pointerId); scale.current.press(...at(event)) }}
         onPointerMove=${(event) => scale.current.drag(...at(event))}
         onPointerUp=${(event) => scale.current.letGo(...at(event), box.current.getBoundingClientRect().left)}
         onPointerCancel=${(event) => scale.current.letGo(...at(event), box.current.getBoundingClientRect().left)}
         onKeyDown=${key}>
      <div class="ruler-ticks"><canvas ref=${canvas}></canvas></div>
      <i style=${`height:${size.needle}px;background:${bandColor(value, dark ? 'dark' : 'light')}`}></i>
    </div>
  `
}

/// The one word that says what the number means, in its band's colour. Up the
/// scale the words rise, down it they sink.
export function BandWord({ value }) {
  const dark = useDark()
  const rank = bandRank(value), word = bandLabel(value)
  const was = useRef({ rank, word, turn: 0 })
  if (was.current.rank !== rank) {
    was.current = { rank, word, turn: was.current.turn + 1, leaving: was.current.word, way: rank > was.current.rank ? 1 : -1 }
  }
  const { turn, leaving, way } = was.current
  return html`
    <div class="band-word" style=${`--way:${way ?? 1};color:${bandColor(value, dark ? 'dark' : 'light')}`} aria-hidden="true">
      ${leaving && html`<span class="is-leaving" key=${`out-${turn}`}>${leaving}</span>`}
      <span class=${turn ? 'is-coming' : ''} key=${`in-${turn}`}>${word}</span>
    </div>
  `
}
