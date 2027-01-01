import { useEffect, useLayoutEffect, useRef } from '../vendor/preact.js'
import { t } from './words.js'

/// What the tab is called, and what a screen reader is told without having to
/// look for it.

const BRAND = t('تمرين')
/// Every page on screen that has a name, the one on top last.
const pages = []
let told = null

/// Words read out, and seen by nobody. An open dialog has its own, because it
/// keeps readers from everything outside it.
function region() {
  const box = [...document.querySelectorAll('[aria-modal="true"]')].at(-1) ?? document.body
  const standing = box.querySelector(':scope > .said')
  if (standing) return standing
  const made = document.createElement('p')
  made.className = 'said'
  made.setAttribute('role', 'status')
  return box.appendChild(made)
}
region()

const waiting = []
let saying
/// Read out once whatever is being read is done. Two at the same moment, a page
/// and the notice it came with, are read one after the other. A region that
/// arrives together with its words is passed over, so it comes first.
export function say(words) {
  waiting.push(words)
  region()
  clearTimeout(saying)
  saying = setTimeout(tell, 150)
}

function tell() {
  // A dialog on its way out would take the words with it.
  if (document.querySelector('.is-closing[aria-modal="true"]')) { saying = setTimeout(tell, 150); return }
  const place = region(), all = waiting.splice(0).join('. ')
  place.textContent = all
  setTimeout(() => { if (place.textContent === all) place.textContent = '' }, 6000)
}

/// What changed on a page that stays: `words` as they are now, nothing while
/// they are not known. How they stood to begin with is the reader's to find.
export function useSpoken(words) {
  const last = useRef(words)
  useEffect(() => {
    if (!words || words === last.current) return
    if (last.current) say(words)
    last.current = words
  }, [words])
}

/// The same from among a page's pieces, where the words are known only then.
export function Spoken({ words }) {
  useSpoken(words)
  return null
}

function name() {
  const page = pages.findLast((each) => each.name)
  document.title = page ? `${page.name} · ${BRAND}` : BRAND
  if (!page || page.isOver || page.name === told) return
  // The first page is read by the browser itself.
  if (told !== null) say(page.name)
  told = page.name
}

/// Names the page on screen. What opens over one (`isOver`) has the tab while it
/// is there, and is not read out: a dialog says its own name.
export function useTitle(text, isOver = false) {
  const page = useRef(null)
  page.current ??= { isOver }
  page.current.name = text
  useLayoutEffect(() => {
    pages.push(page.current)
    return () => { pages.splice(pages.indexOf(page.current), 1); name() }
  }, [])
  useLayoutEffect(name, [text])
  useSpoken(isOver && text)
}
