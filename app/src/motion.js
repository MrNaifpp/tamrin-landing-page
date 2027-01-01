import { useState, useCallback, useEffect } from '../vendor/preact.js'

/// Everything in the app arrives and leaves on a curve. The helpers here are
/// what let the web do the same: a screen change is a view transition rather
/// than a repaint, and a sheet is kept on screen long enough to slide out
/// instead of vanishing between two renders.

export const reduceMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/// The app's spring with no bounce in it, as a curve an animation made in code
/// can follow.
export const SETTLE = (() => {
  const points = Array.from({ length: 31 }, (_, i) => { const x = (i / 30) * 9.4; return (1 - (1 + x) * Math.exp(-x)).toFixed(4) })
  const curve = `linear(${points.join(',')},1)`
  return globalThis.CSS?.supports?.('transition-timing-function', curve) ? curve : 'cubic-bezier(0.22, 1, 0.36, 1)'
})()

/// How long a sheet, drawer or toast is given to leave. Matches the exit
/// keyframes in styles.css.
export const EXIT_MS = 240

/// Runs a route change inside a View Transition.
///
/// `direction` tells the stylesheet how the two screens trade places. 'forward'
/// slides the incoming one in from the leading edge and 'back' reverses it.
/// 'zoom' grows a card of Home into its page and 'unzoom' takes the page back
/// into it, which is what `.navigationTransition(.zoom(sourceID:))` does on the
/// phone.
export function withTransition(direction, change) {
  if (reduceMotion() || !document.startViewTransition) {
    change()
    return
  }
  const root = document.documentElement
  root.style.setProperty('--scrolled', `${window.scrollY}px`)
  root.dataset.nav = direction
  const transition = document.startViewTransition(change)
  // A transition that is skipped — a hidden tab, or a second navigation
  // starting on top of this one — rejects all three of its promises. That is a
  // normal outcome, not an error, so each is caught rather than left to
  // surface as an unhandled rejection.
  const done = () => { delete root.dataset.nav; root.style.removeProperty('--scrolled') }
  // Safari can hold the last frame a quarter of a second more, and no tap is
  // heard until it lets go.
  transition.ready?.then(() => {
    const all = document.getAnimations().filter(({ effect }) => effect?.pseudoElement?.startsWith('::view-transition'))
    if (all.length) Promise.allSettled(all.map(({ finished }) => finished)).then(() => transition.skipTransition())
  }).catch(() => {})
  transition.updateCallbackDone?.catch(() => {})
  transition.finished.then(done, done)
}

/// Keeps a dismissible surface mounted while it plays its exit, then hands
/// control back. `closing` drives the class the exit keyframes hang off.
export function useDismissible(onClosed, duration = EXIT_MS) {
  const [closing, setClosing] = useState(false)

  const dismiss = useCallback((then) => {
    if (reduceMotion()) {
      onClosed?.()
      then?.()
      return
    }
    setClosing(true)
    setTimeout(() => {
      onClosed?.()
      then?.()
    }, duration)
  }, [onClosed, duration])

  return { closing, dismiss }
}

/// A value that should animate when it changes rather than swap in place —
/// the app's `.contentTransition(.numericText())`. Returns a key that changes
/// with the value, so the element can be re-created and re-animated.
export function useChangeKey(value) {
  const [key, setKey] = useState(0)
  const [previous, setPrevious] = useState(value)
  useEffect(() => {
    if (value !== previous) {
      setPrevious(value)
      setKey((k) => k + 1)
    }
  }, [value])
  return key
}

/// Which card of Home the last page grew out of. On the way back the page
/// collapses into the same card.
let zoomedEvent = null
export const isZoomed = (id) => zoomedEvent != null && zoomedEvent === id
export function zoomFrom(card, id) {
  document.querySelector('.is-zoomed')?.classList.remove('is-zoomed')
  card.classList.add('is-zoomed')
  document.documentElement.style.setProperty('--corner', getComputedStyle(card).borderTopLeftRadius)
  zoomedEvent = id
}
