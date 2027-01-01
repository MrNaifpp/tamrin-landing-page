import { useEffect, useRef, useState } from '../vendor/preact.js'
import { html } from './words.js'
import { Over, readArt } from './ui.js'

/// The browser's own bars — Safari's status bar and toolbar, Android Chrome's
/// toolbar — sit outside the page and cannot show the artwork behind them.
/// Each screen hands over the colour its edges actually are, and the bars read
/// as part of the screen instead of two black bands. Chrome paints its bar with
/// theme-color. Safari paints both of its own with the page's background
/// colour, unless something is fixed to that edge of the screen: see BarEdges.

let page = null      // the page's own colour, under everything
const covers = []    // what lies on it, { top, foot, gone }, the uppermost last
const heard = new Set()

const rgb = (channels) => `rgb(${channels.map(Math.round).join(', ')})`
const shaded = (color, share, ground = 0) => color && rgb(color.match(/[\d.]+/g).slice(0, 3).map((channel) => channel * share + ground * (1 - share)))

/// The colour on that side under a cover, or under nothing: what shows.
function beneath(cover, side) {
  const at = covers.indexOf(cover)
  return covers.slice(0, at < 0 ? covers.length : at).findLast((each) => !each.gone && each[side])?.[side] ?? page
}

/// What lies over the rest begins to leave, and the bars go back to what was
/// under it. Its strips stay until it has gone, in the other's colours: Safari
/// hears nothing from under a page that is still there.
export function barsLeave() {
  const cover = covers.at(-1)
  if (cover) { cover.gone = true; tell() }
}
function useGone(cover) {
  return [useHeard(() => Boolean(cover.gone)), useHeard(() => beneath(cover, 'top')), useHeard(() => beneath(cover, 'foot'))]
}

function tell() {
  const color = beneath(null, 'top')
  if (color) {
    document.documentElement.style.setProperty('--bar-top', color)
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = color
  }
  for (const hear of [...heard]) hear()
}

function paint(color) {
  page = color
  // Also for the page's own chrome that should run on into the browser's.
  document.documentElement.style.setProperty('--bar', color)
  document.documentElement.style.backgroundColor = color
  document.body.style.backgroundColor = color
  tell()
  if (!isOpen) { isOpen = true; setTimeout(wipe, 1000) }
}

/// Opened by its address while Safari still fades its bar from the page before,
/// a page keeps a breath of that one's colour there, until it is given another.
/// One step of blue is another to Safari and the same to the eye.
let isOpen = false
function wipe() {
  const [r, g, b] = page.match(/[\d.]+/g).map(Number)
  document.body.style.backgroundColor = rgb([r, g, b > 127 ? b - 1 : b + 1])
}

/// `source` is either a selector, whose element's computed background is used
/// (so a screen's dark-mode colour comes along for free), or `{ art, dim }`:
/// a picture's average colour under the same black veil the screen lays over
/// it — `dim` is how much of the picture's light survives the veil. Where the
/// page shows under the toolbar what comes next, `end: 'foot'` continues the
/// picture there.
export function useBarColor(source) {
  const key = typeof source === 'string' ? source : `${source.art}|${source.dim}`
  useEffect(() => {
    let live = true
    if (typeof source === 'string') {
      const element = document.querySelector(source)
      if (element) paint(getComputedStyle(element).backgroundColor)
    } else {
      readArt(source.art)
        .then((colors) => { if (live) paint(rgb(colors[source.end ?? 'average'].map((channel) => channel * source.dim))) }, () => {})
    }
    return () => { live = false }
  }, [key])
}

/// A colour that is kept elsewhere, as it changes.
function useHeard(read) {
  const [color, setColor] = useState(read)
  useEffect(() => {
    const hear = () => setColor(read())
    heard.add(hear)
    hear()
    return () => heard.delete(hear)
  }, [])
  return color
}

/// Whether that long has passed since it came.
function useAfter(ms) {
  const [passed, setPassed] = useState(!ms)
  useEffect(() => {
    if (passed) return
    const timer = setTimeout(() => setPassed(true), ms)
    return () => clearTimeout(timer)
  }, [])
  return passed
}

/// A page whose top and foot are not the one colour. Safari gives each bar the
/// colour of what is fixed to its edge of the screen: once, as that appears, and
/// only if it is six points tall or more. So these are two such strips, and a
/// new colour is a new strip. They lie over the page, since one inside a page
/// that scrolls is not seen. Each melts into the picture beside it: that goes
/// where this is written, right after the picture and under everything else, or
/// over it all (`front`).
///
/// `over` is for a page that comes up over another. `now` is what shows at the
/// top where that is no longer the picture's own.
export function BarEdges({ top, foot, now = top, over = false, front = false }) {
  const cover = useRef({}).current
  useEffect(() => {
    // The page may be the later of the two to know its colours.
    over ? covers.push(cover) : covers.unshift(cover)
    return () => { covers.splice(covers.indexOf(cover), 1); tell() }
  }, [])
  useEffect(() => { Object.assign(cover, { top: now, foot }); tell() }, [now, foot])
  const [isGone, above, below] = useGone(cover)

  const tail = (side, color) => color && html`<i class="bar-tail is-${side} ${front ? 'is-front' : ''}" key=${side} style=${`--edge:${color}`} aria-hidden="true"></i>`
  const edge = over ? 'bar-edge is-over' : 'bar-edge'
  return html`
    ${tail('top', top)}
    ${tail('foot', foot)}
    <${Over}>${[strip(edge, 'top', isGone ? above : now), strip(edge, 'foot', isGone ? below : foot)]}<//>`
}

const strip = (kind, side, color) => color && html`
  <i class="${kind} is-${side}" key=${`${side} ${color}`} style=${`--edge:${color}`} aria-hidden="true"></i>`

/// The bars over a page that something darkens: as dark as the page under it.
/// `share` is how much of its light is left, and they come once the dark has
/// fallen (`after`). What darkens the page's foot too says so; a sheet stands
/// on it, and gives its own colour. `high` is for the card opened over all, and
/// `gone` for what has begun to leave.
export function BarVeil({ share, after, foot = false, high = false, gone = false }) {
  const fallen = useAfter(after)
  const cover = useRef({}).current
  useEffect(() => {
    covers.push(cover)
    return () => { covers.splice(covers.indexOf(cover), 1); tell() }
  }, [])
  const [hasLeft, above, below] = useGone(cover)
  const isGone = gone || hasLeft
  const top = isGone ? above : shaded(above, share)
  const under = isGone ? below : foot === true ? shaded(below, share) : foot
  useEffect(() => { Object.assign(cover, { top, foot: under, gone: isGone }); tell() }, [top, under, isGone])
  const edge = `bar-edge is-veil ${high ? 'is-high' : ''}`
  return html`<${Over}>${[fallen && strip(edge, 'top', top), (fallen || foot !== true) && strip(edge, 'foot', under)]}<//>`
}

/// For a picture that fills the screen: `dim` is how much of its light is left
/// at the top, and at the foot. Once it has `gone` from the top, what is there
/// is the page.
export function ArtEdges({ art, dim: [above, below], gone, over, front }) {
  const [ends, setEnds] = useState(null)
  const under = useHeard(() => page)
  useEffect(() => {
    let live = true
    readArt(art).then(({ head, foot }) => { if (live) setEnds([head, foot]) }, () => {})
    return () => { live = false }
  }, [art])
  if (!ends) return null
  const tone = (end, dim) => dim && rgb(end.map((channel) => channel * dim))
  const top = tone(ends[0], above)
  return html`<${BarEdges} top=${top} now=${gone ? under : top} foot=${tone(ends[1], below)} over=${over} front=${front} />`
}

/// For what stands on the page itself, far out of focus under a near-black:
/// the page's own colour, through as much of it.
export function MistEdges({ shares: [above, below] }) {
  const under = useHeard(() => page)
  return html`<${BarEdges} top=${shaded(under, above, 12)} foot=${shaded(under, below, 12)} over />`
}
