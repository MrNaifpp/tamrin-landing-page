import { useState, useEffect, useLayoutEffect, useRef } from '../vendor/preact.js'
import { withTransition, isZoomed } from './motion.js'

/// Routes are real paths, because the invite and event links people already
/// share are real paths: /event/<id> and /join/<code> are what the app's
/// apple-app-site-association claims, and on a non-Apple device the same URL
/// has to land here instead. A hash form (#/event/<id>) is accepted too, so
/// the site still works when it is opened from the filesystem or served
/// without a rewrite rule.

/// The directory the app is served from, so it works at the domain root and
/// under a sub-path alike.
const BASE = new URL('.', import.meta.url).pathname.replace(/src\/$/, '')

function stripBase(pathname) {
  return pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname.replace(/^\//, '')
}

export function currentRoute() {
  const hash = location.hash.replace(/^#\/?/, '')
  const raw = hash || stripBase(location.pathname)
  const parts = raw.split('/').filter(Boolean).map(decodeURIComponent)

  if (parts[0] === 'event' && parts[1]) {
    // A third segment is the sheet the card's button asked for — «سجّل حضورك»
    // and «دفع القطة» open the detail page already on that step.
    return { name: 'event', eventId: parts[1], entry: parts[2] ?? null }
  }
  if (parts[0] === 'join' && parts[1]) return { name: 'join', code: parts[1] }
  // The details page carries the exercise it was opened from, so its plan
  // card describes that exercise rather than whichever one is next.
  if (parts[0] === 'team' && parts[1]) return { name: 'team', workspaceId: parts[1], eventId: parts[2] ?? null }
  // «حسابي», and the two pages that open from it. The card can be opened for
  // one of his sports: same portrait, that sport's position and numbers.
  if (parts[0] === 'settings') return { name: parts[1] === 'app' ? 'app-settings' : 'settings' }
  if (parts[0] === 'player-card') return { name: 'player-card', sport: parts[1] ?? null }
  return { name: 'home' }
}

function routePath(route) {
  switch (route.name) {
    case 'event': return `event/${encodeURIComponent(route.eventId)}${route.entry ? `/${route.entry}` : ''}`
    case 'join': return `join/${encodeURIComponent(route.code)}`
    case 'team': return `team/${encodeURIComponent(route.workspaceId)}${route.eventId ? `/${encodeURIComponent(route.eventId)}` : ''}`
    case 'settings': return 'settings'
    case 'app-settings': return 'settings/app'
    case 'player-card': return `player-card${route.sport ? `/${encodeURIComponent(route.sport)}` : ''}`
    default: return ''
  }
}

/// /event/<id> and /join/<code> stay at the site root even though the app is
/// served from a sub-folder: those are the paths apple-app-site-association
/// claims, so the address a web member copies and shares still opens the app
/// on an iPhone. Every other screen lives under the app's own folder.
const AT_SITE_ROOT = new Set(['event', 'join'])

export function href(route) {
  return (AT_SITE_ROOT.has(route.name) ? '/' : BASE) + routePath(route)
}

/// Which way the next route change should travel. Set by navigate/goBack and
/// consumed by the popstate listener, which is the single place a transition
/// is started — a browser back or forward button leaves it null and reads as
/// a pop.
let navDirection = null

/// Between Home and a page that grew out of one of its cards, the page comes
/// out of the card and goes back into it, whichever button asked.
function journey(from, to, direction) {
  if (from.name === 'home' && to.name === 'event' && isZoomed(to.eventId)) return 'zoom'
  if (from.name === 'event' && to.name === 'home' && isZoomed(from.eventId)) return 'unzoom'
  return direction
}

/// How many of this site's own pages are under the one on screen. It travels
/// in the history entry, so it survives a reload. A page opened straight from a
/// link has none, and «رجوع» there leads into the app, not back out to
/// whatever the tab was showing before.
const depth = () => Number(history.state?.depth ?? 0)
let here = location.href, showing = null

/// Navigation is pushState when the page was served over http(s) — a plain
/// path is what makes a link shareable — and a hash otherwise.
export function navigate(route, { replace = false, direction = 'forward' } = {}) {
  const usesHash = location.protocol === 'file:' || location.hash.startsWith('#/')
  const target = usesHash ? `#/${routePath(route)}` : href(route)
  navDirection = direction
  if (replace) history.replaceState({ depth: depth() }, '', target)
  // From inside a sheet the next page takes the sheet's own place in history.
  else if (level()) history.replaceState({ depth: depth() + 1 }, '', target)
  else history.pushState({ depth: depth() + 1 }, '', target)
  layers.length = 0
  window.dispatchEvent(new PopStateEvent('popstate'))
}

/// The address without the step it was opened on: what that step opened is on
/// screen now, and the page under it is what a reload or a copied link is for.
export function settleAddress(route) {
  if (location.protocol === 'file:' || location.hash.startsWith('#/')) return
  history.replaceState(history.state, '', href(route))
  here = location.href
}

/// Home, as the page under everything: what was stepped through to get here
/// goes with it, so going back from Home cannot lead to a group he has just
/// left.
let landing = null
export function goHome() {
  const steps = depth() + level()
  navDirection = 'back'
  layers.length = 0
  landing = { name: 'home' }
  if (steps) history.go(-steps)
  else window.dispatchEvent(new PopStateEvent('popstate'))
}

/// Back to the page this one came from, or to `parent` when it came from
/// outside.
export function goBack(parent = { name: 'home' }) {
  navDirection = 'back'
  layers.length = 0
  if (depth() > 0) history.go(-1 - level())
  else navigate(parent, { replace: true, direction: 'back' })
}

// ── What covers a page ────────────────────────────────────────────────────

/// A sheet, or a page drawn over another, answers the back button before the
/// page under it does, so each takes an entry in history while it is open.
/// Closed by its own button it leaves that entry behind: the next one to open
/// takes it over, and going back steps past it.
const layers = []
const level = () => Number(history.state?.layer ?? 0)
let levelHere = level()

/// `close` may return false when it only went back a step and stays open.
export function useLayer(close) {
  const leave = useRef(close)
  leave.current = close
  useLayoutEffect(() => {
    const layer = { close: () => leave.current() }
    layers.push(layer)
    if (level() < layers.length) history.pushState({ ...history.state, layer: layers.length }, '')
    levelHere = level()
    return () => { if (layers.includes(layer)) layers.splice(layers.indexOf(layer), 1) }
  }, [])
}

/// Whether a step through history stayed on this page, and only closed what
/// was over it.
function stayed() {
  const was = levelHere
  levelHere = level()
  if (location.href !== here) return false
  if (layers.length > levelHere) {
    for (const layer of layers.slice(levelHere).reverse()) {
      if (layer.close() === false) { history.pushState({ ...history.state, layer: layers.length }, ''); levelHere = level() }
    }
  } else if (levelHere < was) history.back()
  return true
}

/// A page with something unsaved asks before the browser's own back button
/// takes it away: the page stays, and `ask` is called to put the question.
/// Closing the tab asks too, in the browser's own words.
let guard = null
export function useLeaveGuard(active, ask) {
  useEffect(() => {
    if (!active) return
    guard = ask
    const warn = (event) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => {
      guard = null
      window.removeEventListener('beforeunload', warn)
    }
  }, [active])
}

export function useRoute() {
  const [route, setRoute] = useState(currentRoute)
  showing = route
  useEffect(() => {
    // popstate fires for our own navigate() and for the browser's own back
    // and forward buttons; both are animated from here.
    const sync = () => {
      const direction = navDirection ?? 'back'
      const byHand = navDirection == null
      navDirection = null
      if (byHand && stayed()) return
      if (byHand && guard) {
        const ask = guard
        history.pushState({ depth: depth() + 1 }, '', here)
        levelHere = level()
        ask()
        return
      }
      if (landing) {
        // The tab may have been opened on another page than Home.
        if (currentRoute().name !== landing.name) {
          const usesHash = location.protocol === 'file:' || location.hash.startsWith('#/')
          history.replaceState({ depth: 0 }, '', usesHash ? `#/${routePath(landing)}` : href(landing))
        }
        landing = null
      }
      here = location.href
      levelHere = level()
      layers.length = 0
      // The scroll reset belongs inside the transition: the old screen is
      // captured where the reader left it, and the new one starts at its top.
      const next = currentRoute()
      withTransition(journey(showing, next, direction), () => {
        setRoute(next)
        window.scrollTo(0, 0)
      })
    }
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('hashchange', sync)
    }
  }, [])
  return route
}
