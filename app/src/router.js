import { useState, useEffect } from '../vendor/preact.js'
import { withTransition } from './motion.js'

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

/// How many of this site's own pages are under the one on screen. It travels
/// in the history entry, so it survives a reload. A page opened straight from a
/// link has none, and «رجوع» there leads into the app, not back out to
/// whatever the tab was showing before.
const depth = () => Number(history.state?.depth ?? 0)
let here = location.href

/// Navigation is pushState when the page was served over http(s) — a plain
/// path is what makes a link shareable — and a hash otherwise.
export function navigate(route, { replace = false, direction = 'forward' } = {}) {
  const usesHash = location.protocol === 'file:' || location.hash.startsWith('#/')
  const target = usesHash ? `#/${routePath(route)}` : href(route)
  navDirection = direction
  if (replace) history.replaceState({ depth: depth() }, '', target)
  else history.pushState({ depth: depth() + 1 }, '', target)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

/// Back to the page this one came from, or to `parent` when it came from
/// outside.
export function goBack(parent = { name: 'home' }) {
  navDirection = 'back'
  if (depth() > 0) history.back()
  else navigate(parent, { replace: true, direction: 'back' })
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
  useEffect(() => {
    // popstate fires for our own navigate() and for the browser's own back
    // and forward buttons; both are animated from here.
    const sync = () => {
      const direction = navDirection ?? 'back'
      const byHand = navDirection == null
      navDirection = null
      if (byHand && guard) {
        const ask = guard
        history.pushState({ depth: depth() + 1 }, '', here)
        ask()
        return
      }
      here = location.href
      // The scroll reset belongs inside the transition: the old screen is
      // captured where the reader left it, and the new one starts at its top.
      withTransition(direction, () => {
        setRoute(currentRoute())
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
