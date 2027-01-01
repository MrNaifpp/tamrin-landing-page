import { useLayoutEffect, useEffect, useRef, useState } from '../../vendor/preact.js'
import { html, isEnglish, t, word } from '../words.js'
import { POSITION_WORDS, WORD_UNIT } from './words.js'
import { RATING_SPORTS, sportOfPosition, NEUTRAL } from '../sports.js'
import { FULL } from './layout.js'
import { drawable } from '../drawable.js'

/// The player's card: PlayerCardView.swift in the same units, so one drawing
/// serves the thumbnail on the profile, the card under his finger in the
/// studio, a teammate's in his sheet, and the pictures he shares.
///
/// Four layers. The ground and the portrait are pictures. The panel's glass is
/// painted here rather than left to `backdrop-filter`, because it has to come
/// out the same in an exported picture and follow a moving portrait on a phone
/// without dropping a frame. Everything written is one SVG over the top.

export const CARD = { width: 370.8218, height: 509.88, corner: 46.3527, panelTop: 301.2941, panelCorner: 32.4469 }
export const CARD_RATIO = CARD.width / CARD.height

// ── Shapes ────────────────────────────────────────────────────────────────

/// Apple's continuous corner, which leaves the straight edge earlier than an
/// arc does and is the whole look of a card on a phone.
function smoothRect(x, y, w, h, r, bottom = true) {
  const n = (v) => Math.round(v * 100) / 100
  const p = (a, b) => `${n(a)} ${n(b)}`
  const X = x + w, Y = y + h
  const A = 1.52866483 * r, B = 1.08849323 * r, C = 0.86840689 * r, D = 0.63149399 * r, E = 0.07491100 * r, F = 0.37282392 * r, G = 0.16905899 * r
  let d = `M${p(x + A, y)}L${p(X - A, y)}C${p(X - B, y)} ${p(X - C, y)} ${p(X - D, y + E)}C${p(X - F, y + G)} ${p(X - G, y + F)} ${p(X - E, y + D)}C${p(X, y + C)} ${p(X, y + B)} ${p(X, y + A)}`
  d += bottom
    ? `L${p(X, Y - A)}C${p(X, Y - B)} ${p(X, Y - C)} ${p(X - E, Y - D)}C${p(X - G, Y - F)} ${p(X - F, Y - G)} ${p(X - D, Y - E)}C${p(X - C, Y)} ${p(X - B, Y)} ${p(X - A, Y)}L${p(x + A, Y)}C${p(x + B, Y)} ${p(x + C, Y)} ${p(x + D, Y - E)}C${p(x + F, Y - G)} ${p(x + G, Y - F)} ${p(x + E, Y - D)}C${p(x, Y - C)} ${p(x, Y - B)} ${p(x, Y - A)}`
    : `L${p(X, Y)}L${p(x, Y)}`
  return `${d}L${p(x, y + A)}C${p(x, y + B)} ${p(x, y + C)} ${p(x + E, y + D)}C${p(x + G, y + F)} ${p(x + F, y + G)} ${p(x + D, y + E)}C${p(x + C, y)} ${p(x + B, y)} ${p(x + A, y)}Z`
}
export const CARD_SHAPE = smoothRect(0, 0, CARD.width, CARD.height, CARD.corner)
/// It runs on past the card's foot, where the card itself cuts it: ending
/// together, the two would let a hair of the portrait through under it.
export const PANEL_SHAPE = smoothRect(0, CARD.panelTop, CARD.width, CARD.height - CARD.panelTop + 8, CARD.panelCorner, false)

const asMask = (shape) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD.width} ${CARD.height}" preserveAspectRatio="none"><path d="${shape}"/></svg>`)}")`

// ── Light: the ground, the panel's shadow and its glass ───────────────────

/// A quarter of the card's own size. Everything painted at it is a blur far
/// wider than one of its pixels.
const GW = 93, GH = 128, Q = GW / CARD.width
const GROUND = 0.96 * 255, TINT = 0.98953 * 255
const PANEL_ROW = CARD.panelTop * Q

const phi = (z) => { // the normal curve's running total
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2)
  const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2)
  return z >= 0 ? (1 + e) / 2 : (1 - e) / 2
}

/// How dark the panel's shadow is at each point: 13% black, 34.76 wide, lifted
/// 9.27, thinned by the panel's own 80%.
let shadeMap = null
function shade() {
  if (shadeMap) return shadeMap
  shadeMap = new Float32Array(GW * GH)
  const s = 34.76 * Q, top = PANEL_ROW - 9.271 * Q, bottom = GH - 9.271 * Q
  for (let y = 0; y < GH; y++) {
    const down = phi((y + 0.5 - top) / s) - phi((y + 0.5 - bottom) / s)
    for (let x = 0; x < GW; x++) shadeMap[y * GW + x] = 0.13 * 0.8 * down * (phi((x + 0.5) / s) - phi((x + 0.5 - GW) / s))
  }
  return shadeMap
}

let shadeCanvas = null
export function shadePicture() {
  if (shadeCanvas) return shadeCanvas
  shadeCanvas = surface(GW, GH)
  const context = shadeCanvas.getContext('2d')
  const picture = context.createImageData(GW, GH)
  shade().forEach((dark, p) => { picture.data[p * 4 + 3] = Math.round(dark * 255) })
  context.putImageData(picture, 0, 0)
  return shadeCanvas
}

export function surface(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/// Three box blurs are a Gaussian to the eye. Past the edge there is nothing,
/// which is what lightens the glass towards the card's edges on the phone.
function blur(plane, sigma) {
  const size = Math.max(3, 2 * Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2) + 1)
  const reach = (size - 1) / 2
  let from = plane, to = new Float32Array(plane.length)
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < GH; y++) {
      let sum = 0
      for (let x = 0; x < Math.min(GW, reach); x++) sum += from[y * GW + x]
      for (let x = 0; x < GW; x++) {
        if (x + reach < GW) sum += from[y * GW + x + reach]
        if (x - reach - 1 >= 0) sum -= from[y * GW + x - reach - 1]
        to[y * GW + x] = sum / size
      }
    }
    ;[from, to] = [to, from]
    for (let x = 0; x < GW; x++) {
      let sum = 0
      for (let y = 0; y < Math.min(GH, reach); y++) sum += from[y * GW + x]
      for (let y = 0; y < GH; y++) {
        if (y + reach < GH) sum += from[(y + reach) * GW + x]
        if (y - reach - 1 >= 0) sum -= from[(y - reach - 1) * GW + x]
        to[y * GW + x] = sum / size
      }
    }
    ;[from, to] = [to, from]
  }
  return from
}

let scratch = null
/// Paints what the portrait does to the card around it: a breath of shadow on
/// the ground behind him, and the panel's glass in front. `small` is the
/// portrait, or a small copy of it; null is an empty card. `strength` is how
/// much of him is there yet, while he is still coming in.
export function paintLight(under, glass, small, rect, strength = 1) {
  scratch ??= surface(GW, GH).getContext('2d', { willReadFrequently: true })
  scratch.clearRect(0, 0, GW, GH)
  let him = null
  if (small) {
    scratch.imageSmoothingQuality = 'medium'
    scratch.globalAlpha = strength
    scratch.drawImage(small, rect.x * GW, rect.y * GH, rect.w * GW, rect.h * GH)
    scratch.globalAlpha = 1
    // A picture from somewhere that does not allow reading stays unread: the
    // card is then drawn with plain glass.
    try { him = scratch.getImageData(0, 0, GW, GH).data } catch { him = null }
  }

  const size = GW * GH
  const aura = new Float32Array(size)
  if (him) {
    const lift = Math.round(4.635 * Q)
    for (let y = lift; y < GH; y++) for (let x = 0; x < GW; x++) aura[y * GW + x] = him[((y - lift) * GW + x) * 4 + 3] / 255
  }
  const halo = him ? blur(aura, 34.76 * Q) : aura

  const ground = under.getContext('2d')
  const picture = ground.createImageData(GW, GH)
  const planes = [new Float32Array(size), new Float32Array(size), new Float32Array(size)]
  const cover = new Float32Array(size).fill(1)
  for (let p = 0; p < size; p++) {
    const base = GROUND * (1 - 0.05 * halo[p])
    picture.data[p * 4] = picture.data[p * 4 + 1] = picture.data[p * 4 + 2] = base
    picture.data[p * 4 + 3] = 255
    const a = him ? him[p * 4 + 3] / 255 : 0
    for (let c = 0; c < 3; c++) planes[c][p] = base * (1 - a) + (him ? him[p * 4 + c] * a : 0)
  }
  ground.putImageData(picture, 0, 0)

  const sharp = planes.map((plane) => plane.slice())
  const soft = planes.map((plane) => blur(plane, 46.353 * Q))
  const there = blur(cover, 46.353 * Q)
  const dark = shade()
  const pane = glass.getContext('2d')
  const frost = pane.createImageData(GW, GH)
  for (let p = Math.floor(PANEL_ROW - 2) * GW; p < size; p++) {
    for (let c = 0; c < 3; c++) {
      const behind = (sharp[c][p] * (1 - dark[p])) * 0.2 + TINT * 0.8
      frost.data[p * 4 + c] = ((1 - there[p]) * behind + soft[c][p]) * 0.2 + TINT * 0.8
    }
    frost.data[p * 4 + 3] = 255
  }
  pane.putImageData(frost, 0, 0)
}

// ── What is written ───────────────────────────────────────────────────────

const RIGHT = 343.01           // the name's and the position's shared edge
const NAME_WIDTH = 149.49
const COLUMN_X = [78.707, 193.331, 299.454]
const ROW_Y = [328.365, 417.176] // top of a label's 28 points
const NAME_STYLE = "font-family:'Thmanyah Sans';font-weight:700;font-feature-settings:'ss01' 1,'salt' 1"
const LABEL_STYLE = "font-family:'Thmanyah Sans';font-weight:500;font-feature-settings:'ss01' 0"
const DIGITS = "font-family:'Tamrin Card Digits'"

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const round = (v) => Math.round(v * 100) / 100

/// The gold of the Overall, pressed a little into the card.
const DEFS = `<defs><filter id="pc-pressed" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
<feComponentTransfer in="SourceAlpha" result="outside"><feFuncA type="linear" slope="-1.54" intercept="1"/></feComponentTransfer>
<feGaussianBlur in="outside" stdDeviation="1.9"/><feOffset dy="1.16"/><feComposite in2="SourceAlpha" operator="in"/>
<feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .3 0" result="inner"/>
<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="inner"/></feMerge></filter></defs>`

const LOCK = 'M7 10V8a5 5 0 0 1 10 0v2h.6a1.8 1.8 0 0 1 1.8 1.8v7.4a1.8 1.8 0 0 1-1.8 1.8H6.4a1.8 1.8 0 0 1-1.8-1.8v-7.4A1.8 1.8 0 0 1 6.4 10zm2.2 0h5.6V8a2.8 2.8 0 0 0-5.6 0z'

/// His name as the card breaks it: the first word, then the rest.
export function nameLines(name) {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  return parts.length > 1 ? [parts[0], parts.slice(1).join(' ')] : [parts[0] ?? '']
}

/// How wide a line of the name is drawn, asked of the browser once per line.
let ruler = null
const widths = new Map()
function nameWidth(line) {
  if (!widths.has(line)) {
    if (!ruler) {
      const holder = document.createElement('div')
      holder.setAttribute('aria-hidden', 'true')
      holder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden'
      // The shared filter lives here too, where no hidden card can take it away.
      holder.innerHTML = `<svg width="0" height="0">${DEFS}<text style="${NAME_STYLE};font-size:32.447px;direction:rtl"></text></svg>`
      document.body.append(holder)
      ruler = holder.querySelector('text')
    }
    ruler.textContent = line
    const width = ruler.getComputedTextLength()
    if (!document.fonts || document.fonts.check("700 32px 'Thmanyah Sans'", line || 'ا')) widths.set(line, width)
    return width
  }
  return widths.get(line)
}

/// Shrunk to half at most, and cut with «…» past that, as the card does.
function fitted(line) {
  let text = line, scale = NAME_WIDTH / Math.max(nameWidth(line), 1)
  if (scale >= 1) return { text, scale: 1 }
  if (scale >= 0.5) return { text, scale }
  while (text.length > 1 && nameWidth(`${text}…`) * 0.5 > NAME_WIDTH) text = text.slice(0, -1).trimEnd()
  return { text: `${text}…`, scale: 0.5 }
}

/// A word faded as one: joined Arabic letters overlap, and `fill-opacity` would
/// show every join as a darker seam. Safari cuts what it fades to the line's own
/// height, which is less than a «ع» reaches down, so the empty box says how much
/// room the word really takes.
const faded = (opacity, x, y, w, h, word) =>
  `<g opacity="${opacity}"><rect x="${round(x)}" y="${round(y)}" width="${w}" height="${h}" fill="none"/>${word}</g>`

/// The card's writing. `card` is { name, position, sport, scores, overall,
/// locked, unknown, change } and, while he is being rated, { focus, shown, tones }:
/// the attribute in hand, the ones reached so far, and the colour of each.
/// `award` letters the man of the match's green card: white, with its Overall in
/// the award's pale green.
export function lettering(card) {
  const sport = RATING_SPORTS[sportOfPosition(card.position) ?? card.sport] ?? RATING_SPORTS.soccer
  const out = []

  // The Overall, or the lock where it sits.
  if (card.locked) {
    out.push(`<path d="${LOCK}" transform="translate(${70.97 - 22.8} ${64.7 - 24.7}) scale(1.9)" fill="#aa9252" fill-opacity=".65" filter="url(#pc-pressed)"/>`)
  } else {
    const number = card.unknown || card.overall == null ? '—' : String(Math.round(card.overall))
    const scale = Math.min(1, 84 / (number.length * 69.529 * 0.6))
    out.push(`<text class="pc-overall" x="112.97" y="${round(12.748 + 52 + 23.29 * scale)}" text-anchor="end" direction="ltr" style="${DIGITS};font-weight:500;font-size:${round(69.529 * scale)}px" ${card.award ? 'fill="#cef3da"' : 'fill="#aa9252" fill-opacity=".65" filter="url(#pc-pressed)"'}>${number}</text>`)
  }
  if (card.change && !card.locked) out.push(changeMark(card.change))

  nameLines(card.name).forEach((line, i) => {
    const { text, scale } = fitted(line)
    out.push(faded('.85', RIGHT - 170, 6 + i * 42, 190, 76,
      `<text class="pc-name" x="${RIGHT}" y="${round(22.18 + i * 42 + 21 + 12.17 * scale)}" direction="rtl" text-anchor="start" style="${NAME_STYLE};font-size:${round(32.447 * scale)}px">${escape(text)}</text>`))
  })
  // The drawn words are Arabic ones; in English the position is set in type.
  const drawn = !isEnglish && POSITION_WORDS[String(card.position ?? '').trim()]
  if (drawn) out.push(`<path class="pc-position" d="${drawn.d}" transform="translate(${RIGHT} 146) scale(${1 / WORD_UNIT})" opacity=".5"/>`)
  else if (card.position) out.push(faded('.5', RIGHT - 170, 118, 190, 50, `<text class="pc-position" x="${RIGHT}" y="146" direction="rtl" text-anchor="start" style="${isEnglish ? NAME_STYLE : LABEL_STYLE};font-size:20px">${escape(word(card.position))}</text>`))

  sport.columns.forEach((column, c) => column.forEach((key, r) => {
    const { card: label } = sport.attributes.find((attribute) => attribute.key === key)
    const x = COLUMN_X[c], y = ROW_Y[r]
    const aside = card.focus && card.focus !== key ? ' opacity=".48"' : ''
    const value = card.unknown || (card.shown && !card.shown.includes(key)) ? '—' : Math.round(card.scores?.[key] ?? NEUTRAL)
    const tone = card.tones?.[key]
    out.push(`<g data-stat="${key}"${aside}>${faded('.4', x - 62, y - 8, 124, 44,
      `<text x="${x}" y="${round(y + 18.24)}" text-anchor="middle" direction="rtl" style="${LABEL_STYLE};font-size:18.541px">${label}</text>`)}`)
    out.push(card.locked
      ? `<rect x="${x - 18}" y="${round(y + 42.1)}" width="36" height="14" rx="7" fill-opacity=".09"/></g>`
      : `<text class="pc-stat" x="${x}" y="${round(y + 58.46)}" text-anchor="middle" direction="ltr" style="${DIGITS};font-weight:600;font-size:27.812px" ${tone ? `fill="${tone}"` : 'fill-opacity=".75"'}>${value}</text></g>`)
  }))
  return card.award ? `<g fill="#fff">${out.join('')}</g>` : out.join('')
}

/// The middle of an attribute on the card, in the card's own units: what the
/// card comes in close on while that attribute is being rated.
export function centerOf(sport, key) {
  const column = RATING_SPORTS[sport].columns.findIndex((pair) => pair.includes(key))
  return { x: COLUMN_X[column], y: ROW_Y[RATING_SPORTS[sport].columns[column].indexOf(key)] + 32.8 }
}

/// Up or down since it last moved, under the Overall.
function changeMark({ previous_overall: before, current_overall: now }) {
  const by = Math.round(now) - Math.round(before)
  if (!by) return ''
  const up = by > 0, tint = up ? '#22a855' : '#e3403d'
  const text = String(Math.abs(by)), w = 23.5, h = 21, span = w + 7 + text.length * 18
  const x = 70.97 - span / 2, y = 128.6
  const d = up
    ? `M${x + w / 2 - 2.6} ${y - h + 2}q2.6 -4 5.2 0L${x + w - 1} ${y - 4.4}q2 4.4 -2.6 4.4H${x + 3.6}q-4.6 0 -2.6 -4.4z`
    : `M${x + w / 2 - 2.6} ${y - 2}q2.6 4 5.2 0L${x + w - 1} ${y - h + 4.4}q2 -4.4 -2.6 -4.4H${x + 3.6}q-4.6 0 -2.6 4.4z`
  return `<g fill="${tint}"><path d="${d}"/><text x="${round(x + w + 7)}" y="${y}" direction="ltr" style="font-family:'Thmanyah Sans';font-weight:700;font-size:30px">${text}</text></g>`
}

// ── The card on the page ──────────────────────────────────────────────────

/// What a card says to someone who cannot see it.
export function cardLabel(card) {
  const numbers = card.locked ? t('التقييم مقفل') : card.unknown || card.overall == null ? '' : t`التقييم ${Math.round(card.overall)}`
  return [t`بطاقة ${String(card.name ?? '').trim()}`, word(card.position), numbers].filter(Boolean).join(t('، '))
}

/// `portrait` is what `readPortrait` gives, or null while there is none. `rect`
/// places a cut-out; a saved portrait already fills the card. `handle` receives
/// { place(rect, strength), write(card, strength) } for whoever moves the
/// portrait or the writing frame by frame, outside a render. `stir` is what the
/// card is about: when it changes, the new writing comes in softly. `middle` stands
/// where the portrait does, between the ground and the panel, and `hushed`
/// keeps a portrait that has not come in yet from darkening either.
export function PlayerCard({ card, portrait, rect = FULL, handle, middle, hushed = false, letters = true, stir, class: extra = '', decorative = false }) {
  const under = useRef(null), glass = useRef(null), figure = useRef(null), writing = useRef(null)
  const fontsIn = useCardFonts()
  const markup = letters ? lettering(card) : ''

  // The portrait he had gives way to the one he chose, never to an empty card.
  const last = useRef(null)
  const leaving = last.current && portrait && last.current.url !== portrait.url ? last.current : null
  // One that was still on its way when the card was first seen comes in softly.
  const waited = useRef(!portrait)
  useEffect(() => { last.current = portrait ? { url: portrait.url, rect } : null })

  const place = (to, strength = 1) => {
    if (last.current) last.current.rect = to
    if (figure.current) figure.current.style.transform = placing(to)
    if (under.current) paintLight(under.current, glass.current, portrait?.small ?? null, to, strength)
  }
  useLayoutEffect(() => { place(rect, hushed ? 0 : 1) }, [portrait, rect.x, rect.y, rect.w, rect.h])
  useLayoutEffect(() => {
    if (handle) handle.current = { place, write: (to) => { writing.current.innerHTML = lettering(to) } }
  })
  useLayoutEffect(() => { if (writing.current) writing.current.innerHTML = markup }, [markup, fontsIn, stir])
  const first = useRef(stir)
  const stirred = stir !== first.current

  return html`
    <div class="pc ${extra}" ...${decorative ? { 'aria-hidden': 'true' } : { role: 'img', 'aria-label': cardLabel(card) }}>
      <div class="pc-body">
        <canvas class="pc-layer" ref=${under} width=${GW} height=${GH}></canvas>
        ${leaving && html`<img class="pc-layer pc-figure pc-leaving" key=${`was-${leaving.url}`} src=${leaving.url} alt=""
                               style=${`transform:${placing(leaving.rect)}`} />`}
        ${portrait && html`<img class="pc-layer pc-figure ${leaving || waited.current ? 'pc-coming' : ''}" key=${portrait.url} ref=${figure}
                                src=${portrait.url} alt="" draggable="false" crossorigin=${portrait.remote ? 'anonymous' : undefined} />`}
        ${middle}
        <div class="pc-layer pc-shade"></div>
        <canvas class="pc-layer pc-glass" ref=${glass} width=${GW} height=${GH}></canvas>
        <svg class="pc-layer pc-letters ${stirred ? 'is-new' : ''}" key=${stir ?? 'letters'} ref=${writing} viewBox=${`0 0 ${CARD.width} ${CARD.height}`}></svg>
      </div>
    </div>
  `
}
const placing = (to) => `translate(${to.x * 100}%, ${to.y * 100}%) scale(${to.w}, ${to.h})`

/// The masks and the panel's shadow are the same for every card, so they are
/// one stylesheet, written the first time a card is needed.
if (typeof document !== 'undefined') {
  const GLASS_MASK = `${asMask(PANEL_SHAPE)} 0 0/100% calc(100% - 2px) no-repeat,linear-gradient(#000 0 0) 0 100%/100% 4px no-repeat`
  const style = document.createElement('style')
  style.textContent = `.pc-body{-webkit-mask:${asMask(CARD_SHAPE)} 0 0/100% 100% no-repeat;mask:${asMask(CARD_SHAPE)} 0 0/100% 100% no-repeat}
.pc-glass.pc-glass{height:calc(100% + 2px);-webkit-mask:${GLASS_MASK};mask:${GLASS_MASK}}
.pc-shade{background:url(${shadePicture().toDataURL()}) 0 0/100% 100% no-repeat}`
  document.head.append(style)
}

/// The name is measured to fit, and measured wrong until its font is in.
let fontsReady = false
function useCardFonts() {
  const [ready, setReady] = useState(fontsReady)
  useEffect(() => {
    if (ready || !document.fonts) return
    let live = true
    Promise.all(["700 32px 'Thmanyah Sans'", "500 18px 'Thmanyah Sans'"].map((font) => document.fonts.load(font, t('بطاقة'))))
      .then(() => { fontsReady = true; if (live) setReady(true) }, () => {})
    return () => { live = false }
  }, [])
  return ready
}

// ── Reading a portrait ────────────────────────────────────────────────────

const read = new Map()
/// A portrait ready to draw: the picture itself and a small copy for the
/// glass, which is repainted on every frame he moves.
export function readPortrait(url) {
  if (!read.has(url)) {
    const image = new Image()
    const remote = /^https?:/.test(url) && !url.startsWith(location.origin)
    if (remote) image.crossOrigin = 'anonymous'
    image.decoding = 'async'
    image.src = url
    read.set(url, drawable(image).then(
      () => ({ ...portraitOf(image, url), remote }),
      () => { read.delete(url); throw new Error('portrait') }
    ))
    if (read.size > 60) read.delete(read.keys().next().value)
  }
  return read.get(url)
}

export function portraitOf(image, url) {
  const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height
  const small = surface(GW * 2, Math.round((GW * 2 * height) / width))
  const context = small.getContext('2d')
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, small.width, small.height)
  return { image, url, small, width, height }
}

/// The portrait behind a url, or null until it is in. A card without one is
/// still a card: it never waits for its picture. `onLost` hears of one that
/// will never come.
export function usePortrait(url, onLost) {
  const [portrait, setPortrait] = useState(null)
  useEffect(() => {
    if (!url) { setPortrait(null); return }
    let live = true
    readPortrait(url).then((ready) => { if (live) setPortrait(ready) }, () => { if (live) { setPortrait(null); onLost?.(url) } })
    return () => { live = false }
  }, [url])
  return url ? portrait : null
}

// ── The card as a picture ─────────────────────────────────────────────────

/// The two faces the card is lettered in, as the page's own stylesheets carry
/// them. An SVG drawn as a picture can reach no font outside itself.
let faces = null
function cardFaces() {
  faces ??= Promise.all([
    fetch(new URL('../../card-fonts.css', import.meta.url)).then((r) => r.text()),
    fetch('/assets/fonts.css?v=2').then((r) => r.text())
  ]).then(([digits, text]) =>
    digits + (text.match(/@font-face\s*{[^}]*}/g) ?? []).filter((face) => /font-weight:\s*(500|700)/.test(face)).join('')
  ).catch((failure) => { faces = null; throw failure })
  return faces
}

/// Everything written on the card, as a picture `width` across.
export async function letteringPicture(card, width) {
  await Promise.all(["700 32px 'Thmanyah Sans'", "500 18px 'Thmanyah Sans'"].map((font) => document.fonts?.load(font, t('بطاقة'))))
  const height = width / CARD_RATIO
  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${CARD.width} ${CARD.height}"><style>${await cardFaces()}</style>${DEFS}${lettering(card)}</svg>`
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }))
  const image = new Image(width, height)
  image.src = url
  await image.decode?.().catch(() => {})
  if (!image.complete) await new Promise((done) => { image.onload = image.onerror = done })
  const canvas = surface(Math.round(width), Math.round(height))
  const context = canvas.getContext('2d')
  // WebKit hands the picture over before the fonts inside it are ready, and
  // draws them on the next asking.
  for (let n = 0; n < (/AppleWebKit/.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent) ? 4 : 1); n++) {
    if (n) await new Promise((done) => setTimeout(done, 90))
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
  }
  URL.revokeObjectURL(url)
  return canvas
}

/// Draws the finished card into `context`, its top left corner at x, y.
export async function drawCard(context, x, y, width, card, portrait, rect = FULL) {
  compose(context, x, y, width, await letteringPicture(card, width), portrait, rect)
}

/// The same with the writing already drawn, or with none: a blank card.
export function compose(context, x, y, width, letters, portrait, rect = FULL) {
  const under = surface(GW, GH), glass = surface(GW, GH)
  paintLight(under, glass, portrait?.small ?? null, rect)
  context.save()
  context.translate(x, y)
  context.scale(width / CARD.width, width / CARD.width)
  context.clip(new Path2D(CARD_SHAPE))
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(under, 0, 0, CARD.width, CARD.height)
  if (portrait) context.drawImage(portrait.image, rect.x * CARD.width, rect.y * CARD.height, rect.w * CARD.width, rect.h * CARD.height)
  context.drawImage(shadePicture(), 0, 0, CARD.width, CARD.height)
  context.save()
  context.clip(new Path2D(PANEL_SHAPE))
  context.drawImage(glass, 0, 0, CARD.width, CARD.height + 2)
  context.restore()
  if (letters) context.drawImage(letters, 0, 0, CARD.width, CARD.height)
  context.restore()
}
