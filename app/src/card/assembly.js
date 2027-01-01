import { useEffect, useRef } from '../../vendor/preact.js'
import { html } from '../words.js'
import { PlayerCard, CARD, compose, surface } from './art.js'
import { pointsOn, SOLID, smooth, levelAt, turningAt } from './points.js'
import { FULL } from './layout.js'
import { reduceMotion } from '../motion.js'
import { RATING_SPORTS, sportOfPosition, NEUTRAL } from '../sports.js'

/// The wait while a portrait is generated, told as the card making itself:
/// PlayerCardAssembly.swift.
///
/// A few points of light circle the middle. They double, then double again,
/// each time sooner than the last, until they fill the card's own shape and
/// are the card. It writes itself: the ratings count up one after another, the
/// overall, the position flicks and settles, the name is typed. The portrait
/// comes the same way: a few points turn in the card until it is in, then
/// multiply into it.

const GATHER = 2.4, MULTIPLY = 3.6, DEVELOP = 3
const WRITE = GATHER + MULTIPLY + 0.45
const SWARM = WRITE + 0.3
const PHOTO = WRITE + 4.4
const GOLD = [0.667, 0.573, 0.322]

const easeOut = (t, a, b) => 1 - (1 - Math.min(Math.max((t - a) / (b - a), 0), 1)) ** 3

/// What the card says `s` seconds into its writing.
function written(card, s) {
  const sport = RATING_SPORTS[sportOfPosition(card.position) ?? card.sport] ?? RATING_SPORTS.soccer
  // Right to left, the top row and then the bottom, the way it reads.
  const columns = [...sport.columns].reverse()
  const order = [...columns.map(([top]) => top), ...columns.map(([, bottom]) => bottom)]
  const scores = {}
  order.forEach((key, i) => {
    const start = 0.3 + i * 0.22
    scores[key] = Math.round((card.scores?.[key] ?? NEUTRAL) * easeOut(s, start, start + 0.8))
  })
  const overallAt = 0.3 + order.length * 0.22 + 0.2
  const positionAt = overallAt + 0.6
  const flicks = Math.floor((s - positionAt) / 0.12)
  const position = s < positionAt ? '' : flicks < 7 ? sport.positions[flicks % sport.positions.length] : card.position
  const typed = []
  let clock = positionAt + 0.7
  for (const word of String(card.name ?? '').trim().split(/\s+/)) {
    const letters = Math.max(0, Math.min(word.length, Math.floor((s - clock) / 0.07)))
    if (letters) typed.push(word.slice(0, letters))
    clock += word.length * 0.07 + 0.2
  }
  return {
    ...card, sport: sport.key, scores, position, name: typed.join(' '), change: null,
    overall: Math.round((card.overall ?? NEUTRAL) * easeOut(s, overallAt, overallAt + 0.9))
  }
}

/// `portrait` is null while it is being made, and then the lifted portrait
/// with its `rect`. `onFinished` is called once the card is whole with it in.
/// `moment` holds the story at one second of it, and `arrived` says when the
/// portrait came in, for looking at one part without waiting for it.
export function CardAssembly({ card, portrait, rect = FULL, onFinished, moment = null, arrived = null }) {
  const host = useRef(null), cover = useRef(null), swarm = useRef(null), glow = useRef(null), live = useRef(null)
  const inside = useRef({})
  inside.current = { card, portrait, rect, onFinished }

  useEffect(() => {
    const calm = reduceMotion() && moment == null
    const began = performance.now()
    const scale = Math.min(window.devicePixelRatio || 1, 2.5)
    const wide = host.current.clientWidth || 220
    const width = Math.round(wide * scale), height = Math.round((wide * CARD.height) / CARD.width * scale)
    for (const canvas of [cover.current, swarm.current]) { canvas.width = width; canvas.height = height }

    const blank = surface(width, height)
    compose(blank.getContext('2d'), 0, 0, width, null, null)
    const body = host.current.querySelector('.pc')
    const letters = host.current.querySelector('.pc-letters')
    const figure = () => host.current.querySelector('.pc-figure')
    let first = calm ? null : pointsOn(cover.current)
    let second = null, readyAt = null, shownPortrait = null, lastWritten = '', done = false, frame = 0, heavy = null
    first?.show(blank)

    const draw = (now) => {
      const t = moment ?? (calm ? 1000 : (now - began) / 1000)
      const { card, portrait, rect, onFinished } = inside.current
      if (portrait && readyAt == null) readyAt = moment == null ? t : arrived ?? 0
      const level = levelAt(t, GATHER, MULTIPLY)
      const whole = calm || level >= SOLID

      // The card, seen through its points until they have closed up.
      if (first && !whole) {
        first.draw({ size: [wide, (wide * CARD.height) / CARD.width], centre: [wide / 2, (wide * CARD.height) / CARD.width / 2],
          corner: (CARD.corner * wide) / CARD.width, level, clock: turningAt(t, GATHER, MULTIPLY), time: t, alpha: smooth(t, 0, 0.8) })
      } else if (first && whole) { first.end(); first = null }
      cover.current.style.visibility = whole ? 'hidden' : 'visible'
      body.style.opacity = whole ? 1 : first ? 0 : smooth(t, GATHER, GATHER + MULTIPLY)
      glow.current.style.opacity = smooth(t, 0, 0.8) * (1 - smooth(level, 0.8, 3.4)) * (0.85 + 0.15 * Math.sin(t * 1.8))

      // Its writing.
      const state = calm ? { ...card, change: null } : written(card, t - WRITE)
      const key = JSON.stringify([state.name, state.position, state.overall, state.scores])
      if (key !== lastWritten) { lastWritten = key; live.current?.write(state) }
      letters.style.opacity = calm ? 1 : smooth(t, WRITE, WRITE + 0.25)

      // The portrait's place: points turning while it is on its way, and then
      // the portrait seen through them as they multiply.
      const start = readyAt == null ? null : calm ? t : Math.max(PHOTO, readyAt)
      const developing = start == null ? 0 : calm ? SOLID : levelAt(t, start, DEVELOP)
      const developed = developing >= SOLID
      if (!calm && t >= SWARM && !developed) {
        second ??= pointsOn(swarm.current)
        if (second && portrait && shownPortrait !== portrait) {
          shownPortrait = portrait
          // As much of it as the card has pixels for.
          const need = Math.min(1, (width * Math.max(rect.w, 0.5) * 1.5) / portrait.width)
          heavy = surface(Math.round(portrait.width * need), Math.round(portrait.height * need))
          const context = heavy.getContext('2d')
          context.imageSmoothingQuality = 'high'
          context.drawImage(portrait.image, 0, 0, heavy.width, heavy.height)
          second.show(heavy)
        }
        const since = t - SWARM, colour = smooth(developing, 0.3, 2.4)
        second?.draw({ size: [CARD.width, CARD.height], centre: [CARD.width / 2, CARD.height * 0.446], unit: CARD.width / wide,
          swarm: 0.62, dot: 0.8, level: developing, clock: turningAt(since, start == null ? null : start - SWARM, DEVELOP), time: t,
          colour: shownPortrait ? colour : 0, ink: GOLD, alpha: smooth(since, 0, 1.2), place: [rect.x, rect.y, rect.w, rect.h] })
        if (portrait && start != null && t > start) live.current?.place(rect, colour)
      }
      swarm.current.style.visibility = !calm && t >= SWARM && !developed ? 'visible' : 'hidden'
      if (figure()) figure().style.opacity = developed ? 1 : 0
      if (developed && second) { second.end(); second = null; live.current?.place(rect) }

      if (!done && start != null && t >= (calm ? start : start + DEVELOP + 0.5)) {
        done = true
        onFinished?.()
      }
      if (moment == null && !done) frame = requestAnimationFrame(draw)
    }
    if (moment == null) frame = requestAnimationFrame(draw)
    else { const hold = setTimeout(() => draw(0), 400); return () => { clearTimeout(hold); first?.end(); second?.end() } }
    return () => { cancelAnimationFrame(frame); first?.end(); second?.end() }
  }, [])

  return html`
    <div class="assembly" ref=${host} aria-hidden="true">
      <div class="assembly-glow" ref=${glow}></div>
      <${PlayerCard} card=${card} portrait=${portrait} rect=${rect} letters=${false} handle=${live} hushed decorative
                     middle=${html`<canvas class="pc-layer" ref=${swarm}></canvas>`} />
      <canvas class="assembly-cover" ref=${cover}></canvas>
    </div>
  `
}
