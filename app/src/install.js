import { useEffect, useState } from '../vendor/preact.js'

/// تمرين on the home screen: its own icon, and no browser around it. A phone
/// with no app of ours gets the nearest thing to one, and an iPhone gives
/// notifications only to a site that was put there.

/// Whether that is where it was opened from.
export const isInstalled = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches

/// Safari on an iPhone or an iPad, where there is the app itself.
export const isOnApple = 'standalone' in navigator

// The browser hands over its question once, and it can be asked once.
let question = null
const heard = new Set()
function hold(event) {
  question = event
  for (const hear of heard) hear(Boolean(question))
}
addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); hold(event) })
addEventListener('appinstalled', () => hold(null))

/// Asks, where this browser can put it there and it is not there yet. Nothing
/// where it cannot.
export function useInstall() {
  const [can, setCan] = useState(Boolean(question))
  useEffect(() => {
    heard.add(setCan)
    setCan(Boolean(question))
    return () => heard.delete(setCan)
  }, [])
  return can ? ask : null
}

async function ask() {
  const asked = question
  hold(null)
  await asked?.prompt()
  // Turned down, it can be asked again only with another from the browser.
  return (await asked?.userChoice)?.outcome === 'accepted'
}
