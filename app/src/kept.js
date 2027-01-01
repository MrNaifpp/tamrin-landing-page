import { DEMO } from './fixture.js'

/// What the last visit read — his profile, and Home — left on this device, so
/// the next one opens on it at once and asks again meanwhile. It belongs to one
/// person, and goes when he signs out. The walkthrough starts clean each time.

const KEY = 'tamrin.last'

export function recall(user) {
  if (DEMO) return {}
  try {
    const kept = JSON.parse(localStorage.getItem(KEY))
    return kept?.user === user ? kept : {}
  } catch { return {} }
}

/// Leaves the rest of what is kept for him as it is.
export function keep(user, what) {
  if (DEMO || !user) return
  try { localStorage.setItem(KEY, JSON.stringify({ ...recall(user), user, ...what })) } catch { forgetKept() }
}

export function forgetKept() {
  try { localStorage.removeItem(KEY) } catch {}
}
