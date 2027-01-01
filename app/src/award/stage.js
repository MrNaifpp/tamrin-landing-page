import { useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { CARD } from '../card/art.js'
import { Icon, ON_ITS_SIDE, Spinner } from '../ui.js'
import { reduceMotion } from '../motion.js'
import { click, success } from '../haptics.js'
import { ARROW, ARROW_SIDE, MARGIN, awardFaces } from './faces.js'
import { lightPictures } from './light.js'
import { mapStage } from './map-stage.js'
import { el, fade, layer } from './layers.js'
import { createLean } from './lean.js'
import { between, lerp, out4, reveal, smooth, timeline } from './reveal.js'

/// The winner, announced: where he is from, his position, his rating, and then
/// the light that finds his card (MatchAwardWalkoutView.swift,
/// MatchAwardCardStage.swift, WalkoutMapStage.swift).
///
/// Everything that moves is drawn once, before it starts. A frame only places
/// it, so the page under it is free to write to him while the light breathes.

const RATIO = CARD.width / CARD.height

/// The light needs room to open between the top of the page and the card, and
/// the foot is kept clear for what the card is and for the cheers. `safe` is
/// what the screen's own edges take. On a phone lying on its side the card has
/// the height to itself, at one end of the page, and its words are at the other.
function layout(w, h, safe) {
  const isShort = h < 500, isOnSide = matchMedia(ON_ITS_SIDE).matches
  const top = isOnSide ? safe.top + 40 : isShort ? safe.top + 56 : Math.max(150, safe.top + 108)
  const bottom = safe.bottom + (isOnSide ? 24 : isShort ? 122 : 190)
  const height = Math.max(isShort ? 160 : 200, Math.min(h - top - bottom, (w * 0.84) / RATIO))
  const width = height * RATIO
  const middle = isOnSide ? w * 0.7 : w / 2
  // Out of the phone's own island or notch where there is one, and else from
  // just over the page.
  const [y, sourceHalf] = safe.top > 52 ? [safe.top - 29.5, 48] : [safe.top > 40 ? 6 : -14, 62]
  return {
    size: { w, h },
    // Room to spare goes under the card's middle and over it alike.
    card: { x: middle - width / 2, y: top + Math.max(0, h - top - bottom - height) / 2, w: width, h: height },
    corner: (width * CARD.corner) / CARD.width,
    source: { x: middle, y }, sourceHalf: Math.max(sourceHalf, width * 0.18),
    spread: Math.min(w, width / 0.84), air: Math.min(w, width * 2.2)
  }
}

const insets = () => {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)'
  document.body.append(probe)
  const { paddingTop, paddingBottom } = getComputedStyle(probe)
  probe.remove()
  return { top: parseFloat(paddingTop) || 0, bottom: parseFloat(paddingBottom) || 0 }
}

function put(parent, picture, className = '') {
  const { canvas, frame } = picture.canvas ? picture : { canvas: picture, frame: null }
  canvas.className = `walkout-layer ${className}`
  if (frame) Object.assign(canvas.style, { left: `${frame.x}px`, top: `${frame.y}px`, width: `${frame.w}px`, height: `${frame.h}px` })
  parent.append(canvas)
  return layer(canvas)
}
const copy = ({ canvas, frame }) => {
  const other = document.createElement('canvas')
  other.width = canvas.width; other.height = canvas.height
  other.getContext('2d').drawImage(canvas, 0, 0)
  return { canvas: other, frame }
}

/// Builds the scene into `box` and gives back what draws one moment of it.
async function build(box, { geometry, line, place, position, overall, face, isStill, dims = true }) {
  const { w, h } = geometry.size, { card } = geometry
  const ratio = Math.min(3, globalThis.devicePixelRatio || 1)
  const [light, faces] = await Promise.all([lightPictures(geometry), awardFaces(face.card, face.portrait, card.w, ratio, face.rect)])
  box.replaceChildren()
  box.parentElement.style.setProperty('--credit', `${card.y + card.h + 14}px`)

  // ── Before the light ──────────────────────────────────────────────────
  const map = place && mapStage(box, { w, h }, place, line)
  const title = el('walkout-word', box)
  title.textContent = position ?? ''
  title.style.fontSize = `${Math.min(150, w * 0.3, h * 0.17)}px`
  const number = el('walkout-number', box)
  number.style.fontSize = `${Math.min(300, w * 0.55, h * 0.3)}px`
  const titleLayer = layer(title), numberLayer = layer(number)

  // ── The light and the card ────────────────────────────────────────────
  const dim = layer(el('walkout-dim', box))
  const glow = el('walkout-glow', box)
  const air = put(glow, light.air), beam = put(glow, light.beam, 'from-top')
  const group = el('walkout-card', box), stand = layer(group)
  Object.assign(group.style, { left: `${card.x}px`, top: `${card.y}px`, width: `${card.w}px`, height: `${card.h}px` })
  const shadow = put(group, light.shadow)
  const around = el('walkout-glow', group)
  const halo = put(around, light.halo), rim = put(around, light.rim)
  const own = { x: -MARGIN, y: -MARGIN, w: card.w + 2 * MARGIN, h: card.h + 2 * MARGIN }
  const inside = (canvas) => ({ canvas, frame: own })
  const unlit = el('walkout-side', group), unlitLayer = layer(unlit)
  put(unlit, inside(faces.dark))
  const front = copy(light.haze)
  const haze = put(unlit, light.haze)
  const arrow = arrowOfLight(unlit, card.w / CARD.width, Math.min(2, ratio))
  const edge = put(unlit, inside(faces.outline))
  put(unlit, inside(faces.unlit))
  const nearHaze = put(unlit, front)
  const lit = el('walkout-side', group), litLayer = layer(lit)
  put(lit, inside(faces.lit))
  const letters = put(lit, inside(faces.letters)), glare = put(lit, inside(faces.glare))

  let shown = null, turn = ''
  let scaled = 1, tipped = 0
  const place3d = () => stand({ transform: `scale(${scaled.toFixed(4)})${turn}${tipped > 0.01 ? ` perspective(${(card.h / 0.5).toFixed(0)}px) rotateX(${tipped.toFixed(3)}deg)` : ''}` })

  function drawBefore(t) {
    map?.draw(t)
    const word = line.hasPosition && t >= line.position.from && t < line.position.to
    if (word) {
      const enter = out4(between(t, line.position.from, line.position.in)), exit = smooth(between(t, line.position.out, line.position.to))
      const blur = lerp(8, 0, enter) + exit * 10
      titleLayer({
        opacity: fade(enter * (1 - exit)), filter: blur > 0.05 ? `blur(${blur.toFixed(1)}px)` : 'none',
        transform: `translateY(${lerp(16, 0, enter).toFixed(1)}px) scale(${(lerp(0.92, 1, enter) * (1 + 0.05 * exit)).toFixed(4)})`
      })
    }
    titleLayer({ display: word ? '' : 'none' })
    const count = line.hasRating && t >= line.rating.from && t < line.rating.to
    if (count) {
      const enter = between(t, line.rating.from, line.rating.in), exit = smooth(between(t, line.rating.out, line.rating.to))
      const scale = enter < 0.78 ? lerp(0.86, 1.03, out4(enter / 0.78)) : lerp(1.03, 1, smooth((enter - 0.78) / 0.22))
      // The number rolls up into place, straight to his overall with the
      // award in it.
      const value = Math.round(lerp(Math.max(40, overall - 25), overall, out4(Math.min(1, enter * 1.25))))
      if (shown !== value) number.textContent = shown = value
      numberLayer({
        opacity: fade(out4(enter) * (1 - exit)), transform: `scale(${(scale * (1 + 0.05 * exit)).toFixed(4)})`,
        filter: exit > 0.01 ? `blur(${(exit * 12).toFixed(1)}px)` : 'none'
      })
    }
    numberLayer({ display: count ? '' : 'none' })
  }

  /// `breath` is given where something else keeps the light breathing.
  function drawLight(t, breath) {
    const level = reveal.light(t, breath)
    if (dims) dim({ opacity: fade(reveal.dim(t)) })
    air({ opacity: fade(level) })
    scaled = reveal.scale(t)
    // It opens to the card's width, whatever that is by now.
    beam({ opacity: fade(level), transform: `scaleX(${scaled.toFixed(4)})` })
    tipped = isStill ? 0 : reveal.tilt(t)
    stand({ opacity: fade(smooth(t / 0.5)) })
    place3d()
    shadow({ opacity: fade(reveal.halo(t)) })
    halo({ opacity: fade((reveal.halo(t) * level) / 0.44) })
    rim({ opacity: fade(reveal.rim(t, level)) })

    const waiting = t < reveal.litThrough, found = t >= reveal.lit
    unlitLayer({ display: waiting ? '' : 'none' })
    if (waiting) {
      const standing = reveal.haze(t, level)
      haze({ opacity: fade(standing) })
      nearHaze({ opacity: fade(0.3 * standing) })
      edge({ opacity: fade(reveal.edge(t, level)) })
      arrow(reveal.arrow(t), t - reveal.lit)
    }
    litLayer({ display: found ? '' : 'none' })
    if (found) {
      const line = reveal.front(t), mask = waiting ? `linear-gradient(#000 ${((line - 0.34) * 100).toFixed(2)}%, transparent ${(line * 100).toFixed(2)}%)` : 'none'
      litLayer({ maskImage: mask, webkitMaskImage: mask })
      letters({ opacity: fade(reveal.letters(t)) })
      glare({ opacity: fade(reveal.glare(t)) })
    }
  }

  const glows = [glow, around]
  return {
    draw(t) {
      drawBefore(t)
      box.classList.toggle('is-lit', t >= line.light)
      if (t >= line.light) drawLight(t - line.light)
    },
    /// Nothing is arriving any more. The light is left breathing by the page
    /// itself, from where the clock had it, and nothing more is drawn.
    rest() {
      this.draw(line.rest)
      if (isStill) return
      drawLight(reveal.rest, 1)
      const at = (reveal.rest - reveal.landed) / 6.5
      for (const each of glows) { each.style.animationDelay = `${(-(at + 0.25) * 6.5).toFixed(2)}s`; each.classList.add('is-breathing') }
    },
    wake() { for (const each of glows) each.classList.remove('is-breathing') },
    lean({ yaw, pitch }) {
      // Small turns add like vectors, so the two make one rotation.
      const amount = Math.hypot(yaw, pitch)
      turn = amount < 0.01 ? '' : ` perspective(${(card.h / 0.6).toFixed(0)}px) rotate3d(${(pitch / amount).toFixed(4)}, ${(yaw / amount).toFixed(4)}, 0, ${amount.toFixed(3)}deg)`
      place3d()
    },
    geometry, box
  }
}

/// The arrow engraved in the award's card, drawn in light before the card is
/// lit: a line up each side, behind him, until the two meet at its tip.
function arrowOfLight(parent, unit, ratio) {
  const room = 50, w = ARROW.w * unit, h = ARROW.h * unit
  const canvas = el('walkout-layer', parent, 'canvas'), show = layer(canvas), paint = canvas.getContext('2d')
  canvas.width = Math.round((w + 2 * room) * ratio)
  canvas.height = Math.round((h + 2 * room) * ratio)
  show({ left: `${ARROW.x * unit - room}px`, top: `${ARROW.y * unit - room}px`, width: `${w + 2 * room}px`, height: `${h + 2 * room}px` })
  const points = ARROW_SIDE.map(([x, y]) => [x * unit, y * unit])
  const steps = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]))
  const whole = steps.reduce((sum, each) => sum + each, 0)
  const side = (progress, flip) => {
    let left = whole * progress
    const at = ([x, y]) => [flip ? w - x : x, y]
    paint.beginPath()
    paint.moveTo(...at(points[0]))
    for (let i = 0; i < steps.length && left > 0; i++) {
      const k = Math.min(1, left / steps[i])
      paint.lineTo(...at([lerp(points[i][0], points[i + 1][0], k), lerp(points[i][1], points[i + 1][1], k)]))
      left -= steps[i]
    }
  }
  // Its glow, in steps too small to see: a blur would be worked out again for
  // every frame it grows.
  const inks = [[20, 0.022], [16, 0.030], [12.5, 0.040], [9.5, 0.055], [7, 0.075], [4.8, 0.11], [3.2, 0.16], [1.6, 0.96]].map(([width, amount]) => {
    // Brightest where the line is going, and faint where it came from.
    const ink = paint.createLinearGradient(0, 0, 0, h)
    for (const [at, k] of [[0, 1], [0.5, 0.55], [1, 0.1]]) ink.addColorStop(at, `rgba(219,255,232,${amount * k})`)
    return [width, ink]
  })
  let drawn = null
  return (progress, since) => {
    // Once met it goes back into the card, where it stays engraved.
    const presence = since < 0 ? Math.min(1, progress * 6) : Math.max(0, 1 - since / 0.45)
    show({ opacity: fade(presence), display: presence > 0 ? '' : 'none' })
    const meeting = Math.exp(-Math.abs(since) / (since < 0 ? 0.1 : 0.28))
    const key = `${progress.toFixed(4)}|${meeting.toFixed(3)}`
    if (presence <= 0 || drawn === key) return
    drawn = key
    paint.setTransform(1, 0, 0, 1, 0, 0)
    paint.clearRect(0, 0, canvas.width, canvas.height)
    paint.setTransform(ratio, 0, 0, ratio, room * ratio, room * ratio)
    paint.lineCap = paint.lineJoin = 'round'
    for (const flip of [false, true]) {
      side(progress, flip)
      for (const [width, ink] of inks) { paint.lineWidth = width; paint.strokeStyle = ink; paint.stroke() }
    }
    if (meeting < 0.01) return
    const spot = paint.createRadialGradient(w / 2, 4, 0, w / 2, 4, 46)
    for (const [at, k] of [[0, 0.85], [0.5, 0.22], [1, 0]]) spot.addColorStop(at, `rgba(219,255,232,${k * meeting})`)
    paint.fillStyle = spot
    paint.fillRect(w / 2 - 46, -42, 92, 92)
  }
}

/// What turns the card: the phone, a finger across the page, or the pointer.
/// Where a finger has other things to do on the page, it is left out of it.
function useLean(page, scene, lean, active, byFinger = true) {
  useEffect(() => {
    if (!active) return
    const node = page.current, made = createLean((angle) => scene.current?.lean(angle))
    lean.current = made
    let from = null, moved = 0, isHere = false
    const over = ({ clientX, clientY }) => {
      const { card } = scene.current.geometry, { left, top } = scene.current.box.getBoundingClientRect()
      const near = (at, middle, half) => Math.min(1.4, Math.max(-1.4, (at - middle) / half))
      made.point(near(clientX - left, card.x + card.w / 2, card.w * 0.62), near(clientY - top, card.y + card.h / 2, card.h * 0.62))
    }
    const down = (event) => { from = event.pointerType === 'mouse' || !byFinger ? null : { x: event.clientX, y: event.clientY }; moved = 0; isHere = true }
    const move = (event) => {
      if (event.pointerType === 'mouse') { over(event); return }
      if (!from) return
      made.drag(event.clientX - from.x, event.clientY - from.y)
      moved += Math.hypot(event.clientX - from.x, event.clientY - from.y)
      from = { x: event.clientX, y: event.clientY }
    }
    const up = () => { from = null }
    const leave = (event) => { if (event.pointerType === 'mouse') made.leave() }
    // What closes as it is pressed leaves the rest of its press to the card under
    // it: that is no tap of the card's.
    const elsewhere = () => { isHere = false }
    const tap = () => { if (isHere && moved < 8 && byFinger) made.ask() }
    const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, pointerleave: leave, click: tap }
    for (const [type, act] of Object.entries(events)) node.addEventListener(type, act)
    window.addEventListener('pointerdown', elsewhere, true)
    return () => {
      made.stop()
      lean.current = null
      for (const [type, act] of Object.entries(events)) node.removeEventListener(type, act)
      window.removeEventListener('pointerdown', elsewhere, true)
    }
  }, [active])
}

/// The end of the reveal on its own, in a part of another page: the light comes
/// down onto the winner's card (AnnouncementAwardArt). It is the reveal's own
/// light and the reveal's own card, so the two can never look different.
/// `height` says how tall the card stands in a band this high.
const ALONE = timeline({ hasMap: false, hasPosition: false, hasRating: false })
/// The wait in the dark is the reveal's to build up to. Here the light is
/// already on its way when the page opens.
const LEAD = 0.75
/// How far over the band the light starts. It comes from behind the words
/// there, so it comes up from nothing.
const OVERHANG = 96

export function AwardLight({ face, height, label }) {
  const page = useRef(null), box = useRef(null), scene = useRef(null), lean = useRef(null), start = useRef(null)
  const [size, setSize] = useState(null)
  const [landed, setLanded] = useState(false)
  const still = reduceMotion()
  useLayoutEffect(() => {
    const measure = () => { const { clientWidth: w, clientHeight: h } = page.current; setSize((last) => (last?.w === w && last.h === h ? last : { w, h })) }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(page.current)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    if (!size?.h) return
    let live = true, frame = 0
    const h = height(size.h), w = h * RATIO
    const geometry = {
      size: { w: size.w, h: size.h + OVERHANG }, source: { x: size.w / 2, y: 0 }, sourceHalf: 66,
      card: { x: (size.w - w) / 2, y: OVERHANG + (size.h - h) / 2, w, h }, corner: (w * CARD.corner) / CARD.width,
      fadeIn: OVERHANG + 10, fadeOut: 110, spread: Math.min(size.w, w / 0.6), air: Math.min(size.w, w * 2.2)
    }
    build(box.current, { geometry, line: ALONE, face, isStill: still, dims: false }).then((made) => {
      if (!live) return
      scene.current = made
      if (still) { made.rest(); return }
      const isFirst = start.current == null
      start.current ??= performance.now()
      let felt = !isFirst
      const draw = (now) => {
        const t = LEAD + Math.max(0, now - start.current) / 1000
        // The one beat worth feeling: the light reaching him.
        if (!felt && t >= reveal.lit) { felt = true; click(0.7) }
        if (t >= reveal.landed) setLanded(true)
        if (t >= reveal.rest) { made.rest(); return }
        made.draw(ALONE.light + t)
        frame = requestAnimationFrame(draw)
      }
      draw(performance.now())
    }).catch((failure) => console.error(failure))
    return () => { live = false; cancelAnimationFrame(frame) }
  }, [size])
  useLean(page, scene, lean, landed && !still, false)
  return html`
    <div class="award-light" ref=${page} role="img" aria-label=${label}>
      <div class="award-light-fade"><div>
        <div class="walkout-scene" ref=${box} dir="ltr" aria-hidden="true" style=${`top:${-OVERHANG}px`}></div>
      </div></div>
    </div>
  `
}

/// `face` is { card, portrait, rect }, `place` what walkoutPlace answered.
/// `onMoment` hears 'playing', 'light' and 'revealed'. `held` stops everything
/// under a sheet or a keyboard. A new `run` plays it again.
export function WinnerStage({ name, place, placeName, position, overall, face, startsRevealed, held, run, onMoment }) {
  const page = useRef(null), box = useRef(null), scene = useRef(null), lean = useRef(null)
  const clock = useRef({ start: 0, frame: 0, played: -1, heldAt: null, resting: false })
  const [size, setSize] = useState(null)
  const [ready, setReady] = useState(false)
  const [credit, setCredit] = useState(false)
  const still = reduceMotion()
  const line = useRef(null)
  line.current ??= timeline({ hasMap: Boolean(place), hasPosition: Boolean(position), hasRating: overall != null })

  useLayoutEffect(() => {
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = page.current
      setSize((last) => (last && last.w === w && last.h === h ? last : { w, h }))
    }
    measure()
    let wait
    const watch = new ResizeObserver(() => { clearTimeout(wait); wait = setTimeout(measure, 160) })
    watch.observe(page.current)
    return () => { clearTimeout(wait); watch.disconnect() }
  }, [])

  // The scene is made again when the window changes size, and goes on from
  // where it was.
  useEffect(() => {
    if (!size?.w) return
    let live = true
    build(box.current, { geometry: layout(size.w, size.h, insets()), line: line.current, place, position, overall, face, isStill: still })
      .then((made) => {
        if (!live) return
        scene.current = made
        if (clock.current.resting) made.rest()
        setReady(true)
      })
      .catch((failure) => console.error(failure))
    return () => { live = false }
  }, [size])

  const play = () => {
    const time = clock.current, steps = line.current
    cancelAnimationFrame(time.frame)
    scene.current.wake()
    time.played = run
    if ((startsRevealed && run === 0) || still) {
      time.resting = true
      scene.current.rest()
      setCredit(true)
      onMoment('revealed')
      return
    }
    time.resting = false
    time.heldAt = null
    time.start = performance.now()
    setCredit(false)
    lean.current?.face()
    onMoment('playing')
    // The hand follows the picture: a thud for each word, a heartbeat for each
    // step the light climbs, and the moment it reaches him. One the page was
    // too late for is dropped, never felt afterwards.
    const felt = [
      steps.hasMap && [steps.arrival, () => click(0.4)],
      steps.hasPosition && [steps.position.from + 0.1, () => click(0.6)],
      steps.hasRating && [steps.rating.from + 0.15, () => click(1)],
      ...reveal.beats.map((beat, i) => [steps.light + beat, () => click(0.35 + (0.6 * (i + 1)) / reveal.beats.length)]),
      [steps.light + reveal.lit, () => click(1)],
      [steps.light + reveal.landed - 0.35, success]
    ].filter(Boolean).map(([at, act]) => [at, act, 0.2])
    const told = [
      [steps.light - 0.15, () => onMoment('light')],
      [steps.light + reveal.landed, () => setCredit(true)],
      [steps.settled, () => onMoment('revealed')]
    ].map(([at, act]) => [at, act, Infinity])
    let due = [...felt, ...told].sort((a, b) => a[0] - b[0])
    const frame = (now) => {
      const t = Math.max(0, (now - time.start) / 1000)
      if (t >= steps.rest) { time.resting = true; scene.current.rest() } else { scene.current.draw(t); time.frame = requestAnimationFrame(frame) }
      while (due.length && due[0][0] <= t) { const [at, act, late] = due.shift(); if (t - at <= late) act() }
    }
    time.go = () => { cancelAnimationFrame(time.frame); time.frame = requestAnimationFrame(frame) }
    time.go()
  }

  useEffect(() => { if (ready && clock.current.played !== run) play() }, [ready, run])
  useEffect(() => () => { cancelAnimationFrame(clock.current.frame); clock.current.played = -1 }, [])

  // Under a sheet, a keyboard or another tab, time stands still.
  useEffect(() => {
    const time = clock.current
    const hold = (stopped) => {
      page.current?.classList.toggle('is-held', stopped)
      lean.current?.hold(stopped)
      if (stopped && time.heldAt == null) { time.heldAt = performance.now(); cancelAnimationFrame(time.frame) }
      if (!stopped && time.heldAt != null) {
        time.start += performance.now() - time.heldAt
        time.heldAt = null
        if (!time.resting) time.go?.()
      }
    }
    const look = () => hold(held || document.hidden)
    look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [held, ready])

  useLean(page, scene, lean, ready && !still)

  return html`
    <div class="walkout" ref=${page}>
      <div class="walkout-scene" ref=${box} dir="ltr" aria-hidden="true"></div>
      ${!ready && html`<div class="walkout-wait"><${Spinner} /></div>`}
      <p class="walkout-credit ${credit ? 'is-in' : ''}" aria-label=${t`رجل المباراة: ${name}${placeName ? t`، من ${placeName}` : ''}`}>
        <b>رجل المباراة</b>
        ${placeName && html`<span><${Icon.pin} />${placeName}</span>`}
      </p>
    </div>
  `
}
