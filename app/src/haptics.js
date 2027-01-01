/// A click the hand feels, for the few controls that move in clicks.
///
/// Android's browsers can buzz. Safari on an iPhone has no call for it, but it
/// plays the system's own click when a native switch is turned, so there one is
/// kept out of sight and turned. A computer has neither and stays quiet.

const OFF = 'tamrin.haptics.off'
const canBuzz = typeof navigator !== 'undefined' && 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches
const isPhoneSafari = typeof navigator !== 'undefined' && /iP(hone|od|ad)/.test(navigator.userAgent)

export const hapticsAvailable = canBuzz || isPhoneSafari
export const hapticsOn = () => { try { return localStorage.getItem(OFF) !== '1' } catch { return true } }
export const setHaptics = (on) => { try { on ? localStorage.removeItem(OFF) : localStorage.setItem(OFF, '1') } catch {} }

let label = null
function turnSwitch() {
  if (!label) {
    label = document.createElement('label')
    label.setAttribute('aria-hidden', 'true')
    // Turned, not shown: one that is on the page takes the focus as it turns,
    // and with it the keyboard of whoever is typing.
    label.style.display = 'none'
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.setAttribute('switch', '')
    label.append(input)
    document.body.append(label)
  }
  label.click()
}

/// `strength` from 0 to 1: passing a place that matters is a firmer click.
export function click(strength = 0.5) {
  if (!hapticsAvailable || !hapticsOn()) return
  if (canBuzz) navigator.vibrate(Math.round(5 + strength * 9))
  else turnSwitch()
}
export const success = () => {
  if (!hapticsAvailable || !hapticsOn()) return
  if (canBuzz) navigator.vibrate([10, 70, 16])
  else turnSwitch()
}
