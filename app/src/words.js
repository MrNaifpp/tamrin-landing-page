import { html as raw } from '../vendor/preact.js'

/// The language the site runs in: Arabic, unless he picked English for Tamrin
/// in «الإعدادات». AppLanguage.swift, with its rule: an English computer opens
/// it in Arabic too, for its owner has asked for nothing else here.
///
/// The Arabic is the key to the English, as in the app's own catalogue. What is
/// written in a template, or inside t(…), is the site's own wording and is
/// looked up. What people wrote (their names, groups, places and thoughts)
/// comes in as a value, and values are never touched.
///
/// The English is a file of its own, en.js, which index.html brings in before
/// anything else and only for who chose it. The language never changes while
/// the page is open: picking the other one opens it again.

const KEPT = 'tamrin.language'
const book = globalThis.tamrinEnglish ?? null
// It was asked for and did not come: then all of it is Arabic, the page too.
if (!book && globalThis.document?.documentElement.lang === 'en') Object.assign(document.documentElement, { lang: 'ar', dir: 'rtl' })

export const isEnglish = Boolean(book)
/// Western digits in both.
export const LOCALE = isEnglish ? 'en-US' : 'ar-SA-u-nu-latn-ca-gregory'
/// Each language by its own name, for who reads only that one.
export const LANGUAGES = [{ key: 'ar', name: 'العربية' }, { key: 'en', name: 'English' }]
export const language = isEnglish ? 'en' : 'ar'
/// The way it reads, for a piece that stands inside one pinned to the other.
export const DIRECTION = isEnglish ? 'ltr' : 'rtl'

export function speak(key) {
  if (key === language) return
  try { localStorage.setItem(KEPT, key) } catch { return }
  location.reload()
}
// Back can bring a page from before he changed it, just as it was left.
globalThis.addEventListener?.('pageshow', ({ persisted }) => {
  try { if (persisted && (localStorage.getItem(KEPT) ?? 'ar') !== language) location.reload() } catch {}
})

const ARABIC = /[\u0600-\u06FF]/
const missing = new Set()
function find(key) {
  const said = book[key]
  if (said == null && !missing.has(key)) { missing.add(key); console.warn(`no English for «${key}»`) }
  return said ?? null
}

/// A text as it is looked up, and the space that stood around it.
function look(text) {
  if (!ARABIC.test(text)) return text
  const key = text.trim().replace(/\s+/g, ' ')
  return text.replace(text.trim(), () => find(key) ?? text.trim())
}

/// `{}` takes the next value and `{2}` the second. `{1|second|seconds}` is a
/// word that goes with the first one's number.
function fill(text, values) {
  let next = 0
  return text.replace(/\{(\d*)(?:\|([^|}]*)\|([^}]*))?\}/g, (_, at, one, many) => {
    if (one != null) return Number(values[at - 1]) === 1 ? one : many
    return values[at ? at - 1 : next++]
  })
}

/// t('نص'), or t`نص ${value}`.
export function t(text, ...values) {
  if (typeof text === 'string') return book ? look(text) : text
  return book ? fill(look(text.join('{}')), values) : text.reduce((said, part, i) => said + values[i - 1] + part)
}

/// A word that is kept in Arabic wherever it is stored, such as a position, as
/// it is shown.
export const word = (kept) => book?.[kept] ?? kept

const HOLE = /\uE000(\d+)\uE001/

/// The wording in a template, each piece through `say`: what stands between
/// two tags, and what stands in quotes inside one. `{}` is where a value goes.
/// A piece that is not known whole is asked for in the parts its values leave.
export function reworded(statics, say) {
  const inWords = (text) => {
    const key = text.trim().replace(/\s+/g, ' '), holes = []
    const whole = key.replace(new RegExp(HOLE, 'g'), (_, at) => { holes.push(at); return '{}' })
    const said = say(whole, holes.length > 0)
    if (said != null) {
      let next = 0
      return text.replace(text.trim(), () => said.replace(/\{(\d*)\}/g, (_, at) => `\uE000${holes[at ? at - 1 : next++]}\uE001`))
    }
    return holes.length ? text.replace(/[^\uE000\uE001]+(?=\uE000|$)/g, (part) => (ARABIC.test(part) ? part.replace(part.trim(), () => say(part.trim().replace(/\s+/g, ' '), false) ?? part.trim()) : part)) : text
  }
  return statics
    .reduce((text, part, i) => `${text}\uE000${i - 1}\uE001${part}`)
    .replace(/(<(?:[^<>"]|"[^"]*")*>)|[^<>]+/g, (text, tag) => {
      if (!ARABIC.test(text)) return text
      return tag ? tag.replace(/"([^"]*)"/g, (quoted, value) => (ARABIC.test(value) ? `"${inWords(value)}"` : quoted)) : inWords(text)
    })
}

const pages = new Map()
function inEnglish(statics) {
  const text = reworded(statics, (key, mayBeParts) => (mayBeParts ? book[key] : find(key)))
  const parts = text.split(HOLE)
  return { statics: parts.filter((_, i) => i % 2 === 0), order: parts.filter((_, i) => i % 2).map(Number) }
}

/// Every template of the site. In Arabic it is the library's own.
export const html = !book ? raw : (statics, ...values) => {
  let page = pages.get(statics)
  if (!page) pages.set(statics, (page = inEnglish(statics)))
  return raw(page.statics, ...page.order.map((i) => values[i]))
}
