import { render, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact.js'
import { html, LANGUAGES, language, speak, t, word } from './words.js'
import { BarVeil } from './chrome.js'
import { drawable } from './drawable.js'
import { useDismissible, reduceMotion, EXIT_MS } from './motion.js'
import { useLayer } from './router.js'
import { POSITION_TINTS } from './sports.js'
import { say, useSpoken } from './title.js'

/// Preact's own Fragment, which the standalone bundle does not export: a
/// component that renders exactly its children, so a row can hand back three
/// siblings without a wrapper element.
const Fragment = (props) => props.children

/// Draws its children at the end of the page. What opens over a screen must not
/// live inside it: a parent that is still moving, or that clips, would carry it
/// along.
export function Over({ children }) {
  const host = useRef(null)
  useLayoutEffect(() => {
    host.current = document.body.appendChild(document.createElement('div'))
    return () => { render(null, host.current); host.current.remove() }
  }, [])
  useLayoutEffect(() => { render(children, host.current) })
  return null
}

/// The app's own images live beside src/, under whatever folder the app is
/// served from — /app/ on the site — so they never collide with the landing
/// page's /assets/.
export const ASSETS = new URL('../assets/', import.meta.url).pathname

/// The sports a group can be, in the order SportPicker lists them. The server
/// stores the key (`workspaces.sport`) and derives the SF Symbol from it; the
/// web has no SF Symbols, so each carries the nearest glyph.
export const SPORTS = [
  { key: 'soccer', name: t('كرة القدم'), symbol: 'figure.soccer', glyph: '⚽️' },
  { key: 'basketball', name: t('كرة السلة'), symbol: 'figure.basketball', glyph: '🏀' },
  { key: 'volleyball', name: t('الكرة الطائرة'), symbol: 'figure.volleyball', glyph: '🏐' },
  { key: 'padel', name: t('البادل'), symbol: 'figure.pickleball', glyph: '🎾' },
  { key: 'tennis', name: t('التنس'), symbol: 'figure.tennis', glyph: '🎾' },
  { key: 'cricket', name: t('الكريكيت'), symbol: 'figure.cricket', glyph: '🏏' },
  { key: 'running', name: t('الجري'), symbol: 'figure.run', glyph: '🏃' },
  { key: 'cycling', name: t('الدراجات'), symbol: 'figure.outdoor.cycle', glyph: '🚴' }
]

/// A group's sport key, from the column when the server sent it and from the
/// symbol otherwise — `ws.sport ?? Sport.named(ws.symbol)?.key ?? "soccer"`.
export function sportOf(workspace) {
  if (workspace?.sport) return workspace.sport
  return SPORTS.find((sport) => sport.symbol === workspace?.symbol)?.key ?? 'soccer'
}

/// Football is the only sport with positions, ratings and a pitch.
export const usesFootballFeatures = (sportKey) => sportKey === 'soccer'

/// The four positions the app offers.
export const POSITIONS = ['حارس', 'دفاع', 'وسط', 'هجوم']

/// Payment destinations, mirroring PaymentProvider in ManualPaymentModels.swift.
/// PaymentProviderLogo draws each wordmark on a square tile: white, except
/// STC Bank which sits on its own purple, and cash which is a glyph on green.
export const PROVIDERS = {
  cash: { name: t('الدفع كاش في الملعب'), surface: '#1f3b2b', brand: '#1f3b2b', logo: null },
  stc_bank: { name: 'STC Bank', surface: '#4f008c', brand: '#4f008c', logo: `${ASSETS}payment/STCBank.svg` },
  barq: { name: t('برق'), surface: '#ffffff', brand: '#7338e6', logo: `${ASSETS}payment/Barq.svg` },
  al_rajhi: { name: t('مصرف الراجحي'), surface: '#ffffff', brand: '#140fe0', logo: `${ASSETS}payment/AlRajhi.svg` },
  snb: { name: t('البنك الأهلي السعودي'), surface: '#ffffff', brand: '#006b3b', logo: `${ASSETS}payment/SNB.svg` },
  alinma: { name: t('مصرف الإنماء'), surface: '#ffffff', brand: '#6b4d3d', logo: `${ASSETS}payment/Alinma.svg` },
  riyad: { name: t('بنك الرياض'), surface: '#ffffff', brand: '#26006e', logo: `${ASSETS}payment/Riyad.svg` }
}
export const providerOf = (raw) => PROVIDERS[raw] ?? PROVIDERS.cash

/// Workspace symbols are stored as SF Symbol names, which the web has no font
/// for, so the ones the app offers map to their nearest glyph.
const SYMBOL_GLYPHS = {
  'figure.soccer': '⚽️',
  'soccerball': '⚽️',
  'person.3.fill': '👥',
  'shield.checkered': '🛡️',
  'figure.run': '🏃',
  'basketball.fill': '🏀',
  'tennis.racket': '🎾',
  'volleyball.fill': '🏐',
  'bicycle': '🚴',
  'dumbbell.fill': '🏋️',
  ...Object.fromEntries(SPORTS.map((sport) => [sport.symbol, sport.glyph]))
}
export const symbolGlyph = (raw) => SYMBOL_GLYPHS[raw] ?? (raw && raw.length <= 2 ? raw : '⚽️')

/// Marks an <img> so it fades in on decode. Cached images are already
/// complete by the time this runs, and take the class immediately.
export const fadeInImage = (node) => {
  if (!node) return
  if (node.complete) node.classList.add('is-loaded')
  else node.addEventListener('load', () => node.classList.add('is-loaded'), { once: true })
}

export const Spinner = () => html`<div class="center-pad"><div class="spinner"></div></div>`

/// A page that could not be read: why, and the way on from it.
export const TroubleNote = ({ text, action = t('إعادة المحاولة'), onAction }) => html`
  <div class="trouble enter-fade">
    <${Icon.retry} />
    <p>${text}</p>
    <button class="action action-blue" onClick=${onAction}>${action}</button>
  </div>`
export const Trouble = (props) => html`<div class="app is-wide"><${TroubleNote} ...${props} /></div>`

/// The one place a person is drawn: their photo when there is one, their
/// initial when there is not. An address can outlive its picture, so one that
/// will not load is the same as none.
export function MemberAvatar({ name, url, size }) {
  const [broken, setBroken] = useState(null)
  const initial = String(name ?? '').trim().slice(0, 1)
  return html`
    <div class="member-avatar" style=${size ? `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.44)}px` : ''}>
      ${url && broken !== url
        ? html`<img src=${url} alt="" loading="lazy" onError=${() => setBroken(url)} />`
        : initial || html`<${Icon.person} />`}
    </div>
  `
}

/// The word, on the colour that stands for the position everywhere.
export const PositionTag = ({ position }) => {
  const tint = POSITION_TINTS[position] ?? 'currentColor'
  return html`<span class="position-tag" style=${`--tag:${tint}`} aria-label=${t`مركزه: ${word(position)}`}>${word(position)}</span>`
}

/// TamrinRowCard — the app's list row, used by every list that names things.
export const RowCard = ({ name, subtitle, avatarUrl, leading, accessory, onClick, index }) => {
  const inner = html`
    <${Fragment}>
      ${leading ?? html`<${MemberAvatar} name=${name} url=${avatarUrl} />`}
      <span class="grow">
        <span class="title truncate" style="display:block">${name}</span>
        ${subtitle && html`<span class="sub truncate" style="display:block">${subtitle}</span>`}
      </span>
      ${accessory}
    <//>
  `
  const stagger = index == null ? {} : { class: 'row-card enter', style: `--i:${index}` }
  return onClick
    ? html`<button class="row-card" ...${stagger} onClick=${onClick}>${inner}</button>`
    : html`<div class="row-card" ...${stagger}>${inner}</div>`
}

export const Icon = {
  menu: () => html`<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
      stroke-width="2.1" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`,
  // `turns`: it points the way the page reads (styles.css).
  back: () => html`<svg class="turns" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
      stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>`,
  chevronStart: () => html`<svg class="turns" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
      stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
  chevronEnd: () => html`<svg class="turns" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
      stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>`,
  person: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6z"/></svg>`,
  personPlus: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9.5" cy="8" r="3.4"/><path d="M3.4 20c.7-3.4 3.2-5.2 6.1-5.2 1 0 2 .2 2.8.6M17.5 13.5v6M14.5 16.5h6"/></svg>`,
  banknote: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="1.9"><rect x="2.6" y="6" width="18.8" height="12" rx="3"/><circle cx="12" cy="12" r="2.6"/></svg>`,
  directions: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linejoin="round"><path d="M12 2.6 21.4 12 12 21.4 2.6 12z"/><path d="M9.4 13.6v-2.2a1.6 1.6 0 0 1 1.6-1.6h3.6" stroke-linecap="round"/><path d="M12.8 8.2 14.9 9.8 12.8 11.4" stroke-linecap="round"/></svg>`,
  seal: () => html`<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor"
      stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17l9-10"/></svg>`,
  clock: () => html`<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor"
      stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3 2"/></svg>`,
  hourglass: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5h11M6.5 20.5h11"/><path d="M7.5 3.5c0 4.6 4.5 5.6 4.5 8.5S7.5 15.9 7.5 20.5M16.5 3.5c0 4.6-4.5 5.6-4.5 8.5s4.5 3.9 4.5 8.5"/></svg>`,
  xmarkCircle: () => html`<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path fill-rule="evenodd" d="M12 2.6a9.4 9.4 0 1 1 0 18.8 9.4 9.4 0 0 1 0-18.8zm-2.9 5.2a.9.9 0 0 0-1.3 1.3L10.7 12l-2.9 2.9a.9.9 0 1 0 1.3 1.3l2.9-2.9 2.9 2.9a.9.9 0 0 0 1.3-1.3L13.3 12l2.9-2.9a.9.9 0 0 0-1.3-1.3L12 10.7z"/></svg>`,
  paperplane: () => html`<svg viewBox="0 0 24 24" width="48" height="48" fill="currentColor"><path d="M21.2 3.1a.9.9 0 0 0-1-.2L3.4 9.9a.9.9 0 0 0 0 1.7l6.6 2.4 2.4 6.6a.9.9 0 0 0 1.7 0l7-16.8a.9.9 0 0 0 .1-.7zm-10.4 9.6-4.2-1.5 10.2-4.3z"/></svg>`,
  close: () => html`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
      stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  calendar: () => html`<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linecap="round"><rect x="3.4" y="5" width="17.2" height="15.4" rx="3"/><path d="M8 3v3.4M16 3v3.4M3.4 10h17.2"/></svg>`,
  people: () => html`<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><circle cx="9" cy="8.4" r="3.3"/><circle cx="16.6" cy="9.2" r="2.6"/><path d="M2.6 19.4c.5-3.3 3.1-5 6.4-5s5.9 1.7 6.4 5z"/><path d="M16.6 13.2c2.4 0 4.2 1.2 4.8 3.6h-4z"/></svg>`,
  pencil: () => html`<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10-10-4-4L4 16z"/></svg>`,
  plus: () => html`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
      stroke-width="2.3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  minus: () => html`<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
      stroke-width="3" stroke-linecap="round"><path d="M6 12h12"/></svg>`,
  chevrons: () => html`<svg class="turns" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5.5 5.5 12l6.5 6.5M19 5.5 12.5 12l6.5 6.5"/></svg>`,
  copy: () => html`<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.4" y="8.4" width="12" height="12" rx="2.8"/><path d="M15.6 5.2v-.1A1.9 1.9 0 0 0 13.7 3.2H5.6a2.4 2.4 0 0 0-2.4 2.4v8.1c0 1.1.8 1.9 1.9 1.9h.1"/></svg>`,
  warning: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path fill-rule="evenodd" d="M10 4.1a2.3 2.3 0 0 1 4 0l7.3 12.7a2.3 2.3 0 0 1-2 3.5H4.7a2.3 2.3 0 0 1-2-3.5zM12 8.4a1.1 1.1 0 0 0-1.1 1.2l.3 3.9a.8.8 0 0 0 1.6 0l.3-3.9A1.1 1.1 0 0 0 12 8.4zm0 6.7a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z"/></svg>`,
  upDown: () => html`<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
      stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9l5-5 5 5M7 15l5 5 5-5"/></svg>`,
  chevronDown: () => html`<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor"
      stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10l7 4 7-4"/></svg>`,
  crown: () => html`<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M3 7.5l4.6 3.6L12 5l4.4 6.1L21 7.5l-1.8 10.2H4.8zM5 19.2h14v1.8H5z"/></svg>`,
  link: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="2.1" stroke-linecap="round"><path d="M10 14a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1 1"/><path d="M14 10a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1-1"/></svg>`,
  retry: () => html`<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7.5v5M12 16v.2"/><path d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3L19.5 9M19.5 4.5V9H15"/><path d="M19.5 12a7.5 7.5 0 0 1-12.8 5.3L4.5 15M4.5 19.5V15H9"/></svg>`,
  install: () => html`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7.6v8M8.8 12.6 12 15.8l3.2-3.2"/><rect x="5.6" y="2.8" width="12.8" height="18.4" rx="3.2"/></svg>`,
  history: () => html`<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.8 12a8.2 8.2 0 1 0 2.4-5.8L3.8 8.6M3.8 4v4.6h4.6"/><path d="M12 8v4.4l3 1.8"/></svg>`,
  details: () => html`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round"><rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>`,
  card: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linecap="round"><rect x="2.6" y="5" width="18.8" height="14" rx="3"/><path d="M2.6 9.6h18.8M6.4 15h4"/></svg>`,
  court: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="1.9"><rect x="3" y="5" width="18" height="14" rx="2.4"/><path d="M12 5v14"/><circle cx="12" cy="12" r="2.6"/></svg>`,
  star: () => html`<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/></svg>`,
  lockOpen: () => html`<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path d="M7 10V8a5 5 0 0 1 9.7-1.7l-2 .8A2.8 2.8 0 0 0 9.2 8v2h8.4a1.8 1.8 0 0 1 1.8 1.8v7.4a1.8 1.8 0 0 1-1.8 1.8H6.4a1.8 1.8 0 0 1-1.8-1.8v-7.4A1.8 1.8 0 0 1 6.4 10z"/></svg>`,
  exclamation: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path fill-rule="evenodd" d="M12 2.6a9.4 9.4 0 1 1 0 18.8 9.4 9.4 0 0 1 0-18.8zm0 4.3a1.1 1.1 0 0 0-1.1 1.2l.3 5a.8.8 0 0 0 1.6 0l.3-5A1.1 1.1 0 0 0 12 6.9zm0 8a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z"/></svg>`,
  flag: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 21V4.2M5.5 4.6c3-1.5 5.4-.9 7.4.1s4 1.3 5.9.3v8.7c-1.9 1-3.9.7-5.9-.3s-4.4-1.6-7.4-.1"/></svg>`,
  checkCircle: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path fill-rule="evenodd" d="M12 2.6a9.4 9.4 0 1 1 0 18.8 9.4 9.4 0 0 1 0-18.8zM16.6 9.1a.95.95 0 0 0-1.5-1.2l-4.3 5.4-1.9-2a.95.95 0 0 0-1.4 1.3l2.7 2.8a.95.95 0 0 0 1.4-.1z"/></svg>`,
  sealFill: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path fill-rule="evenodd" d="M20.04 15.33A3.75 3.75 0 0 1 15.33 20.04A3.75 3.75 0 0 1 8.67 20.04A3.75 3.75 0 0 1 3.96 15.33A3.75 3.75 0 0 1 3.96 8.67A3.75 3.75 0 0 1 8.67 3.96A3.75 3.75 0 0 1 15.33 3.96A3.75 3.75 0 0 1 20.04 8.67A3.75 3.75 0 0 1 20.04 15.33zM16.6 9.1a.95.95 0 0 0-1.5-1.2l-4.3 5.4-1.9-2a.95.95 0 0 0-1.4 1.3l2.7 2.8a.95.95 0 0 0 1.4-.1z"/></svg>`,
  clockFill: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path fill-rule="evenodd" d="M12 2.6a9.4 9.4 0 1 1 0 18.8 9.4 9.4 0 0 1 0-18.8zm.9 4.5a.9.9 0 0 0-1.8 0v5c0 .3.1.6.4.8l3.3 2.3a.9.9 0 0 0 1-1.5l-2.9-2z"/></svg>`,
  clockPerson: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="9.6" cy="7.4" r="3.9"/><path d="M2.4 19.3c.4-3.9 3.3-6.1 7.2-6.1 1 0 1.9.1 2.7.4a6.2 6.2 0 0 0-1.1 6.7H3.3c-.6 0-1-.4-.9-1z"/><path fill-rule="evenodd" d="M17 12.8a4.7 4.7 0 1 1 0 9.4 4.7 4.7 0 0 1 0-9.4zm.7 2.2a.7.7 0 0 0-1.4 0v2.6c0 .2.1.4.3.6l1.5 1.1a.7.7 0 0 0 .8-1.2l-1.2-.8z"/></svg>`,
  banknoteFill: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path fill-rule="evenodd" d="M4.6 5.6h14.8a2.6 2.6 0 0 1 2.6 2.6v7.6a2.6 2.6 0 0 1-2.6 2.6H4.6A2.6 2.6 0 0 1 2 15.8V8.2a2.6 2.6 0 0 1 2.6-2.6zM12 8.7a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6zM5.7 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm12.6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/></svg>`,
  info: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path fill-rule="evenodd" d="M12 2.6a9.4 9.4 0 1 1 0 18.8 9.4 9.4 0 0 1 0-18.8zm0 7.8a.95.95 0 0 0-.95.95v5a.95.95 0 0 0 1.9 0v-5a.95.95 0 0 0-.95-.95zm0-3.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z"/></svg>`,
  trophy: () => html`<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path fill-rule="evenodd" d="M7.2 3.2h9.6c.5 0 .9.4.9.9v.7h2c.6 0 1 .4 1 1 0 3.1-1.5 5.2-4 5.8a5.2 5.2 0 0 1-3.6 2.9v2.7h1.6c1.1 0 2 .9 2 2v.7c0 .5-.4.9-.9.9H8.2a.9.9 0 0 1-.9-.9v-.7c0-1.1.9-2 2-2h1.6v-2.7a5.2 5.2 0 0 1-3.6-2.9c-2.5-.6-4-2.7-4-5.8 0-.6.4-1 1-1h2v-.7c0-.5.4-.9.9-.9zM5.2 6.6c.2 1.5.8 2.5 1.6 3-.3-.8-.5-1.7-.5-2.7v-.3zm13.6 0h-1.1v.3c0 1-.2 1.9-.5 2.7.8-.5 1.4-1.5 1.6-3z"/></svg>`,
  docSearch: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10.4 21H7.2a2.7 2.7 0 0 1-2.7-2.7V5.7A2.7 2.7 0 0 1 7.2 3h9.6a2.7 2.7 0 0 1 2.7 2.7v4.1M8.2 7.6h7.6M8.2 11.3h3"/><circle cx="15.2" cy="15.6" r="3.3"/><path d="M17.7 18.1 20 20.5"/></svg>`,
  hudhud: () => html`<svg viewBox="79.28 79.28 241.44 241.44" width="20" height="20" fill="currentColor"><path d="M79.27 177.6C79.27 177.6 153.52 177.51 200.88 177.51C203.2 177.51 204.5 177.73 206.83 177.88C209.15 178.03 210.46 177.99 212.78 178.25C214.74 178.48 215.84 178.66 217.78 179.03C220.82 179.61 222.52 179.99 225.46 180.93C229.29 182.15 231.33 183.17 234.95 184.9C237.33 186.03 238.66 186.69 240.95 187.99C243.69 189.56 245.25 190.44 247.78 192.34C249.32 193.5 250.1 194.25 251.59 195.48C253.08 196.71 253.97 197.32 255.4 198.62C258 200.97 259.28 202.49 261.53 205.18C264.41 208.62 265.96 210.64 268.26 214.5C269.31 216.26 269.79 217.31 270.76 219.11C271.74 220.91 272.38 221.88 273.27 223.73C274.72 226.78 275.31 228.6 276.29 231.84C277.21 234.92 277.58 236.7 278.18 239.86C278.63 242.21 278.85 243.53 279.13 245.9C279.48 248.86 279.58 250.53 279.65 253.5C279.73 256.87 279.69 258.77 279.41 262.14C279.17 264.99 278.46 269.41 278.46 269.41L264.58 320.72L221.14 320.72C221.14 320.72 230.93 288.58 235.48 267.57C236.1 264.75 236.64 263.2 237 260.34C237.45 256.85 237.62 254.84 237.28 251.34C236.97 248.23 236.64 246.46 235.6 243.51C234.63 240.77 233.82 239.31 232.29 236.84C230.13 233.35 228.65 231.48 225.62 228.71C223.41 226.7 222.08 225.62 219.46 224.19C217.83 223.3 216.86 222.9 215.11 222.27C212.28 221.24 210.65 220.91 207.6 220.48C205.24 220.14 201.5 220.03 201.5 220.03H177.06H79.27V177.6Z"/><path d="M172.04 42.18L213.1 52.41L137.94 332.04L97.13 321.99L172.04 42.18Z"/></svg>`,
  googleMaps: () => html`<svg viewBox="79.28 79.28 241.44 241.44" width="20" height="20" fill="currentColor"><path fill-rule="evenodd" d="M199.99 79.28C252.27 79.28 294.65 121.65 294.65 173.93C294.65 193.34 288.81 211.4 278.78 226.42C258.94 256.13 227.92 278.46 211.94 310.41L209.83 314.63C207.8 318.69 203.89 320.72 199.98 320.72C196.07 320.72 192.18 318.69 190.15 314.63L188.03 310.41C172.05 278.46 141.05 256.13 121.21 226.42C111.18 211.4 105.34 193.34 105.34 173.93C105.34 121.65 147.71 79.28 199.99 79.28ZM199.99 123.16C171.97 123.16 149.24 145.89 149.24 173.92C149.24 201.94 171.95 224.68 199.99 224.68C228.02 224.68 250.75 201.94 250.75 173.92C250.75 145.89 228.02 123.16 199.99 123.16Z"/></svg>`,
  sliders: () => html`<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>`,
  lock: () => html`<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M7 10V8a5 5 0 0 1 10 0v2h.6A1.8 1.8 0 0 1 19.4 11.8v7.4A1.8 1.8 0 0 1 17.6 21H6.4a1.8 1.8 0 0 1-1.8-1.8v-7.4A1.8 1.8 0 0 1 6.4 10zm2.2 0h5.6V8a2.8 2.8 0 0 0-5.6 0z"/></svg>`,
  gear: () => html`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linejoin="round"><path d="M10.2 3.2h3.6l.5 2.5 1.7.7 2.1-1.4 2.5 2.5-1.4 2.1.7 1.7 2.5.5v.4 3.2l-2.5.5-.7 1.7 1.4 2.1-2.5 2.5-2.1-1.4-1.7.7-.5 2.5h-3.6l-.5-2.5-1.7-.7-2.1 1.4-2.5-2.5 1.4-2.1-.7-1.7-2.5-.5v-3.6l2.5-.5.7-1.7-1.4-2.1 2.5-2.5 2.1 1.4 1.7-.7z" transform="translate(.4 0) scale(.967)"/><circle cx="12" cy="12" r="3.1"/></svg>`,
  camera: () => html`<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path fill-rule="evenodd" d="M9 4.2h6l1.5 2.2h2.3A3.2 3.2 0 0 1 22 9.6v7.6a3.2 3.2 0 0 1-3.2 3.2H5.2A3.2 3.2 0 0 1 2 17.2V9.6a3.2 3.2 0 0 1 3.2-3.2h2.3zM12 8.9a4.3 4.3 0 1 0 0 8.6 4.3 4.3 0 0 0 0-8.6zm0 2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6z"/></svg>`,
  photo: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><rect x="3" y="4.5" width="18" height="15" rx="3.4"/><circle cx="8.6" cy="9.6" r="1.6"/><path d="M4 17l4.6-4.2 3.2 2.8 3.6-3.8L20.6 17"/></svg>`,
  cardPerson: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><rect x="4.6" y="2.8" width="14.8" height="18.4" rx="3.6"/><circle cx="12" cy="9.4" r="2.7"/><path d="M7.4 17.4c.5-2.5 2.3-3.7 4.6-3.7s4.1 1.2 4.6 3.7"/></svg>`,
  trash: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 6.6h15.2M9.4 6.4V4.6c0-.7.5-1.2 1.2-1.2h2.8c.7 0 1.2.5 1.2 1.2v1.8M6.4 6.8l.8 11.6c.1 1.2 1 2.2 2.3 2.2h5c1.3 0 2.2-1 2.3-2.2l.8-11.6M10.2 10.6v6M13.8 10.6v6"/></svg>`,
  pin: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linejoin="round"><path d="M12 21.2c4.2-4.3 6.6-7.7 6.6-11.1a6.6 6.6 0 1 0-13.2 0c0 3.4 2.4 6.8 6.6 11.1z"/><circle cx="12" cy="10" r="2.4"/></svg>`,
  search: () => html`<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round"><circle cx="10.8" cy="10.8" r="6.3"/><path d="M15.6 15.6 20.4 20.4"/></svg>`,
  bell: () => html`<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10.4a6 6 0 0 1 12 0c0 4.6 1.7 5.6 1.7 6.8H4.3c0-1.2 1.7-2.2 1.7-6.8zM9.8 20.4c.5.7 1.3 1.1 2.2 1.1s1.7-.4 2.2-1.1"/></svg>`,
  hand: () => html`<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 12.6V6.1a1.5 1.5 0 0 1 3 0v5l4.3.9c1.2.3 2 1.4 1.8 2.6l-.7 4c-.2 1.1-1.1 1.9-2.3 1.9h-3.8c-.8 0-1.5-.3-2-.9l-3.7-4.5c-.5-.6-.4-1.5.2-2 .6-.4 1.3-.4 1.8.1z"/><path d="M7.4 8.4a4.3 4.3 0 1 1 8.3-.8"/></svg>`,
  phone: () => html`<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6.4" y="2.6" width="11.2" height="18.8" rx="3"/><path d="M10.6 18.4h2.8"/></svg>`,
  exit: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10.4 4.2H7.6a3 3 0 0 0-3 3v9.6a3 3 0 0 0 3 3h2.8M15.2 8.2 19 12l-3.8 3.8M18.6 12H9.8"/></svg>`,
  globe: () => html`<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
      stroke-width="1.7"><circle cx="12" cy="12" r="8.8"/><path d="M3.4 12h17.2M12 3.2c2.4 2.4 3.6 5.3 3.6 8.8s-1.2 6.4-3.6 8.8c-2.4-2.4-3.6-5.3-3.6-8.8s1.2-6.4 3.6-8.8z"/></svg>`,
  soccer: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8.3l3.6 2.6-1.4 4.2H9.8l-1.4-4.2zM12 8.3V4.2M15.6 10.9l4.2-1.3M14.2 15.1l2.6 3.6M9.8 15.1l-2.6 3.6M8.4 10.9 4.2 9.6"/></svg>`,
  volleyball: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 12c0-3.8 1.6-6.7 4.3-8M12 12c3.3 1.9 5 4.7 4.7 7.6M12 12c-3.3 1.9-6.6 2-9 .5M8.6 3.7c-1.2 2.6-1.1 5.6.3 9.1M20.9 11c-2.8-.3-5.5.9-7.8 3.7M6.9 19.4c1.7 2.2 4.7-.1 6.6-3.7"/></svg>`,
  eye: () => html`<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linejoin="round"><path d="M2.2 12C3 9.6 7 5 12 5s9 4.6 9.8 7c-.8 2.4-4.8 7-9.8 7s-9-4.6-9.8-7z"/><circle cx="12" cy="12" r="3"/></svg>`,
  more: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="5.4" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.6" cy="12" r="1.9"/></svg>`,
  check: () => html`<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor"
      stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.6 10 17.4l9-10.4"/></svg>`,
  refresh: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M18.9 8.4A7.9 7.9 0 1 0 19.9 12"/><path d="M19.5 3.9v4.7h-4.7"/></svg>`,
  replay: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M5.1 8.4A7.9 7.9 0 1 1 4.1 12"/><path d="M4.5 3.9v4.7h4.7"/></svg>`,
  /// A smiling face with a plus at its corner: there to add one.
  smile: () => html`<svg viewBox="0 0 27 27" width="27" height="27" fill="none" stroke="currentColor"
      stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22.55 13.2A10.53 10.53 0 1 1 13.8 4.45"/><path d="M19.7 3.65h7.3M23.35 0v7.3" transform="translate(-.4 .6)"/><path d="M7.52 17.38q4.63 5.48 9.26 0"/><g fill="currentColor" stroke="none"><ellipse cx="8.57" cy="12.53" rx="1.26" ry="1.69"/><ellipse cx="15.73" cy="12.53" rx="1.26" ry="1.69"/></g></svg>`,
  arrowUp: () => html`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
      stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5.4M5.8 11.4 12 5.2l6.2 6.2"/></svg>`,
  eyeSlash: () => html`<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round"><path d="M3 3l18 18M10.6 5.2A9.6 9.6 0 0 1 12 5c5 0 9 4.6 9.8 7-.3.9-1.1 2.2-2.3 3.5M6.4 6.6C4.3 8 2.8 10.1 2.2 12c.8 2.4 4.8 7 9.8 7 1.6 0 3-.4 4.3-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`
}

/// The app's floating confirmation capsule. It owns its own life: it shows,
/// waits, then leaves the way it came in and tells the caller it is gone.
/// `text` is what to say, or `done('…')` for something that went through: that
/// one wears the app's check mark.
export const Toast = (props) => html`<${Over}><${ToastPill} ...${props} /><//>`
export const done = (words) => ({ words, isDone: true })

function ToastPill({ text, onDone, duration = 2400 }) {
  const [closing, setClosing] = useState(false)
  useEffect(() => say(text.words ?? text), [text])

  useEffect(() => {
    setClosing(false)
    const leave = setTimeout(() => setClosing(true), duration)
    const gone = setTimeout(() => onDone?.(), duration + EXIT_MS)
    return () => { clearTimeout(leave); clearTimeout(gone) }
  }, [text])

  return html`
    <div class="toast" aria-hidden="true">
      <span class=${closing ? 'is-closing' : ''}>${text.isDone && html`<${Icon.checkCircle} />`}${text.words ?? text}</span>
    </div>
  `
}

/// Runs `measure` again when the letters change: on a weak connection the
/// page's own come after its first words, and a box does not feel them come.
function onLetters(measure) {
  document.fonts?.addEventListener('loadingdone', measure)
  return () => document.fonts?.removeEventListener('loadingdone', measure)
}

/// Two lines at most (lineLimit(2)). The room a last «ي» needs under its line
/// is given only where no third line waits to show itself in it.
export function TwoLines({ as = 'span', class: extra = '', children, ...rest }) {
  const words = useRef(null)
  useLayoutEffect(() => {
    const node = words.current
    const measure = () => {
      node.classList.remove('is-whole')
      node.classList.toggle('is-whole', node.scrollHeight <= node.clientHeight + 1)
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(node.parentElement)
    const deaf = onLetters(measure)
    return () => { watch.disconnect(); deaf() }
  }, [children])
  return html`<${as} ...${rest} class="two-at-most ${extra}" ref=${words}>${children}</${as}>`
}

/// One line that gets smaller before it is cut short (minimumScaleFactor).
export function FitLine({ least = 0.7, class: extra = '', children }) {
  const line = useRef(null)
  useLayoutEffect(() => {
    const node = line.current
    const fit = () => {
      node.style.fontSize = ''
      // To the fraction of a pixel, for a line longer by less than one is cut
      // too, and as it stands at rest: a sheet that is coming up is smaller.
      const style = getComputedStyle(node), words = document.createRange()
      const [size, room, before, after] = [style.fontSize, style.width, style.paddingLeft, style.paddingRight].map(parseFloat)
      words.selectNodeContents(node)
      const width = (words.getBoundingClientRect().width / node.getBoundingClientRect().width) * (before + room + after)
      if (width - room > 0.02) node.style.fontSize = `${size * Math.max((room / width) * 0.99, least)}px`
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(node.parentElement)
    const deaf = onLetters(fit)
    return () => { watch.disconnect(); deaf() }
  }, [children])
  return html`<strong class="truncate fit-line ${extra}" ref=${line}>${children}</strong>`
}

const TYPED = 'textarea, input:not([type=checkbox], [type=radio], [type=range], [type=file], [type=button])'
let touchedAt = -1e4
addEventListener('touchend', () => { touchedAt = performance.now() }, { capture: true, passive: true })

/// Scrolls whatever holds the field being typed in, and never the page, until
/// the field shows.
function reveal(box) {
  const field = document.activeElement
  if (!field?.matches(TYPED) || !box?.contains(field)) return
  let scroller = field.parentElement
  while (scroller !== box && !(scroller.scrollHeight > scroller.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement
  const room = scroller.getBoundingClientRect(), at = field.getBoundingClientRect()
  const isTight = box.dataset.tight != null
  const bar = scroller === box && !isTight ? box.querySelector('.sheet-top')?.offsetHeight ?? 0 : 0
  const over = at.top - (isTight ? 4 : 16) - room.top - bar
  const by = Math.min(Math.max(0, at.bottom + 72 - room.bottom), over) || Math.min(0, over)
  if (by) scroller.scrollBy({ top: by, behavior: reduceMotion() ? 'auto' : 'smooth' })
}

/// How much the phone's keyboard hides of a box fixed to the whole window: of
/// its foot, and of its head where the page under it had already moved up for a
/// field of its own. Measured on the page, since a browser that moves it may
/// count the window's height with or without the keyboard.
export function keyboardOver(box) {
  const view = window.visualViewport
  if (!view || view.scale > 1.01) return [0, 0]
  const { top, bottom } = box.getBoundingClientRect()
  return [bottom + scrollY - view.pageTop - view.height, view.pageTop - top - scrollY].map((px) => Math.max(0, Math.round(px)))
}

/// Safari raises the phone's keyboard only for a focus given while a touch is
/// still being answered. Where the field comes a moment after the touch, this
/// takes the focus and holds the keyboard for it.
export function holdKeyboard(mode) {
  if (!matchMedia('(pointer: coarse)').matches) return
  const stand = document.createElement('input')
  stand.className = 'keyboard-stand'
  stand.inputMode = mode
  stand.onblur = () => stand.remove()
  document.body.append(stand)
  stand.focus({ preventScroll: true })
  setTimeout(() => stand.remove(), 12e3)
}

/// Keeps the keyboard inside whatever is open over the page, and gives the
/// focus back to where it was when that closes. `dismiss` is what Escape does.
export function useModal(dismiss) {
  const box = useRef(null)
  const leave = useRef(dismiss)
  leave.current = dismiss
  useLayoutEffect(() => {
    const before = document.activeElement
    if (!box.current.contains(before)) box.current.focus({ preventScroll: true })
    const onKey = (event) => {
      // The one on top answers; a menu or a second sheet may be over this one.
      if (event.defaultPrevented || !box.current || openBoxes.at(-1) !== box.current) return
      if (event.key === 'Escape') { event.preventDefault(); leave.current?.(); return }
      if (event.key !== 'Tab') return
      const all = [...box.current.querySelectorAll('button:not([disabled]),[href],input:not([type=hidden]):not([hidden]),textarea,select,[tabindex="0"]')]
        .filter((each) => each.offsetParent !== null)
      if (!all.length) { event.preventDefault(); return }
      const edge = event.shiftKey ? all[0] : all.at(-1)
      if (document.activeElement === edge || !box.current.contains(document.activeElement) || (event.shiftKey && document.activeElement === box.current)) {
        event.preventDefault()
        ;(event.shiftKey ? all.at(-1) : all[0]).focus()
      }
    }
    const node = box.current
    openBoxes.push(node)
    // A phone slides the page behind up to show a field its keyboard would
    // cover. What is open here makes its own room, so a field that is tapped
    // takes the focus without that; and when the keyboard is put away by its
    // own key, the focus stays in here.
    const onBlur = ({ target, relatedTarget: next }) => {
      if (next?.matches(TYPED) && node.contains(next) && performance.now() - touchedAt < 700) next.focus({ preventScroll: true })
      else if (!next && target.matches?.(TYPED)) setTimeout(() => { if (document.activeElement === document.body && openBoxes.at(-1) === node) node.focus({ preventScroll: true }) })
    }
    node.addEventListener('blur', onBlur, true)
    // What had the focus may have gone since, or the field may have it already
    // with no keyboard under it, and then there is nothing to take it from.
    const onTouch = ({ target }) => {
      const now = document.activeElement
      const isBare = now === target && now.matches(TYPED) && innerHeight - (window.visualViewport?.height ?? 0) < 20
      if ((now === document.body || isBare) && openBoxes.at(-1) === node) node.focus({ preventScroll: true })
    }
    node.addEventListener('touchstart', onTouch, { passive: true })
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      node.removeEventListener('blur', onBlur, true)
      node.removeEventListener('touchstart', onTouch)
      openBoxes.splice(openBoxes.indexOf(node), 1)
      document.body.style.overflow = overflow
      if (before?.isConnected) before.focus?.({ preventScroll: true })
    }
  }, [])
  return box
}
const openBoxes = []

/// A bottom sheet; on a computer, a panel in the middle. `tone` picks the
/// surface: the event's sheets are presented from a screen pinned to dark, and
/// `auto` follows the system as the profile's do. `tall` takes the whole height
/// it may and scrolls under its own header.
///
/// Its bar is the app's: the way out first, then the title, then what the sheet
/// is for. The way out is a ✕, or `leave` in words for a sheet that takes an
/// answer («إلغاء»), or nothing (`false`) where the answers are its own
/// buttons. `action` is { title, run, ready, isDanger }, and turns while
/// `busy`, when nothing closes the sheet: the answer is on its way here.
///
/// It plays its own exit before the caller unmounts it, and a flow that
/// finishes on its own terms (a confirmed decline) passes `closing` in so the
/// same exit runs for that too. With `onBack`, leaving steps back inside the
/// sheet first. `label` names one that has no title of its own.
export const Sheet = (props) => html`<${Over}><${SheetBox} ...${props} /><//>`

const openSheets = []
function SheetBox({ title, label = title, subtitle, tone = 'dark', tall = false, leave, action, leading, trailing, busy = false, onClose, onBack, closing: closingProp, class: extra = '', children }) {
  const { closing: closingSelf, dismiss: close } = useDismissible(onClose)
  const dismiss = () => { if (!busy) (onBack ?? close)() }
  const closing = closingProp || closingSelf
  const box = useModal(() => dismiss())
  useSpoken(label)
  useLayer(() => { dismiss(); return !onBack && !busy })

  // One that comes up over another of about its size takes its place, and they
  // leave together. Over a taller one it stands in front of it.
  const under = useRef(null)
  const [darkens, setDarkens] = useState(false)
  const [surface, setSurface] = useState(false)
  const isDark = useDark()
  useLayoutEffect(() => setSurface(getComputedStyle(box.current).backgroundColor), [isDark])
  useLayoutEffect(() => {
    const last = openSheets.at(-1), node = box.current
    openSheets.push(node)
    if (last && last.offsetHeight < node.offsetHeight + 96) {
      under.current = last
      last.dataset.under = node.previousElementSibling.dataset.clear = ''
    } else setDarkens(true)
    return () => { openSheets.splice(openSheets.indexOf(node), 1); uncover() }
  }, [])
  const uncover = () => { if (under.current) { delete under.current.dataset.under; under.current = null } }
  useLayoutEffect(() => { if (closing) box.current.style.animation = '' }, [closing])
  useEffect(() => {
    if (!closing || !under.current) return
    const timer = setTimeout(() => under.current?.classList.contains('is-closing') || uncover())
    return () => clearTimeout(timer)
  }, [closing])

  // The phone's keyboard lifts it, and what is being typed stays in view.
  useLayoutEffect(() => {
    const view = window.visualViewport, node = box.current
    const show = () => reveal(node)
    node.addEventListener('focusin', show)
    if (!view) return () => node.removeEventListener('focusin', show)
    let taken = 0, above = 0, timer
    const read = () => {
      const [foot, head] = keyboardOver(node.previousElementSibling)
      if (foot === taken && head === above) return
      taken = foot
      above = head
      node.style.setProperty('--keyboard', `${taken}px`)
      node.style.setProperty('--above', `${above}px`)
      node.style.setProperty('--under', `${taken + above}px`)
      node.toggleAttribute('data-tight', taken > 0 && view.height < 200)
      clearTimeout(timer)
      if (taken) timer = setTimeout(show, 300)
    }
    read()
    view.addEventListener('resize', read)
    view.addEventListener('scroll', read)
    return () => {
      clearTimeout(timer)
      node.removeEventListener('focusin', show)
      view.removeEventListener('resize', read)
      view.removeEventListener('scroll', read)
    }
  }, [])

  // Holding more or less than it did, it grows or shrinks to it; and when what
  // had the keyboard's attention is gone with the last step, the sheet has it.
  const height = useRef(0), growth = useRef(null)
  useLayoutEffect(() => {
    const node = box.current
    const from = growth.current ? node.offsetHeight : height.current
    growth.current?.cancel()
    growth.current = null
    const to = height.current = node.offsetHeight
    if (from && Math.abs(from - to) > 1 && !closing && !reduceMotion()) {
      const now = growth.current = node.animate([from, to].map((px) => ({ height: `${px}px`, overflow: 'hidden' })), { duration: 340, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' })
      now.onfinish = () => { if (growth.current === now) growth.current = null }
    }
    if (document.activeElement === document.body && openSheets.at(-1) === node) node.focus({ preventScroll: true })
  })

  // Pulled down by its top, as on the phone.
  const pull = useRef(null)
  const pulled = (by) => Object.assign(box.current.style, { transform: by && `translateY(${by}px)`, transition: by && 'none', animation: 'none' })
  const onPointerDown = (event) => {
    if (event.pointerType === 'mouse' || event.target.closest('button, input, a')) return
    pull.current = { from: event.clientY, by: 0, at: performance.now(), speed: 0 }
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch {}
  }
  const onPointerMove = (event) => {
    const now = pull.current
    if (!now) return
    const by = Math.max(0, event.clientY - now.from), time = performance.now()
    now.speed = (by - now.by) / Math.max(1, time - now.at)
    now.by = by
    now.at = time
    pulled(by)
  }
  const onPointerUp = () => {
    const now = pull.current
    pull.current = null
    if (!now) return
    const leaves = !busy && (now.by > 110 || (now.by > 24 && now.speed > 0.5))
    if (!leaves || onBack) pulled('')
    if (leaves) dismiss()
  }

  const way = leave === false ? html`<span></span>`
    : leave ? html`<button type="button" disabled=${busy} onClick=${() => dismiss()}>${leave}</button>`
    : html`<button type="button" class="is-round" disabled=${busy} onClick=${() => dismiss()} aria-label="إغلاق" title="إغلاق"><${Icon.close} /></button>`
  const act = action && html`
    <button type="button" class="is-strong ${action.isDanger ? 'is-danger' : ''}" disabled=${busy || action.ready === false} aria-busy=${busy} onClick=${action.run}>
      ${busy ? html`<span class="card-spin" aria-label="لحظة…"></span>` : action.title}</button>`

  return html`
    <${Fragment}>
      <div class="sheet-scrim ${closing ? 'is-closing' : ''}" onClick=${() => dismiss()}></div>
      <${BarVeil} share=${darkens ? 0.6 : 1} after=${120} foot=${surface} gone=${closing} />
      <div class="sheet sheet-${tone} ${tall ? 'sheet-tall' : ''} ${closing ? 'is-closing' : ''} ${extra}"
           ref=${box} tabindex="-1" role="dialog" aria-modal="true" aria-label=${label}>
        <div class="sheet-top" onPointerDown=${onPointerDown} onPointerMove=${onPointerMove}
             onPointerUp=${onPointerUp} onPointerCancel=${onPointerUp}>
          <div class="sheet-grabber"></div>
          <div class="sheet-bar">
            ${leading ?? way}
            <h2>
              ${title}
              ${subtitle && html`<span class="sub">${subtitle}</span>`}
            </h2>
            ${trailing ?? act ?? html`<span></span>`}
          </div>
        </div>
        ${children}
      </div>
    <//>
  `
}

/// What a picture gives the card that wears it: its own average colour, held
/// dark enough for white type, and whether its top is pale, so a tag up there
/// takes dark type instead of dissolving into a bright sky (ArtworkPalette).
const toneCache = new Map()
export function useArtTone(src) {
  const [tone, setTone] = useState(() => toneCache.get(src) ?? { tint: '20, 20, 22', pale: false })
  useEffect(() => {
    if (!src) return
    if (toneCache.has(src)) { setTone(toneCache.get(src)); return }
    let live = true
    readArt(src).then(({ average, top }) => {
      const scale = Math.min(1, 0.44 / (Math.max(...average) / 255))
      const value = { tint: average.map((channel) => Math.round(channel * scale)).join(', '), pale: top > 0.58 }
      toneCache.set(src, value)
      if (live) setTone(value)
    }).catch(() => {})
    return () => { live = false }
  }, [src])
  return tone
}

/// A picture's mean colour as [r, g, b], the light of its top third, and the
/// colours along its top and its foot where it fills a phone; read once per
/// picture, from its small copy. Drawing straight into one pixel only
/// samples a few source pixels near the middle, so it is shrunk to 32×32 and
/// those are averaged.
const artCache = new Map()
export function readArt(src) {
  if (!artCache.has(src)) {
    const image = new Image()
    image.src = src.replace(/(-small)?\.webp$/, '-small.webp')
    artCache.set(src, drawable(image).then(() => {
      const size = 32
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, 0, size, size)
      const mean = (x, y, width, height) => {
        const { data } = context.getImageData(x, y, width, height)
        const sum = [0, 0, 0]
        for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += data[i + c]
        return sum.map((channel) => channel / (width * height))
      }
      const [r, g, b] = mean(0, 0, size, 10)
      return {
        average: mean(0, 0, size, size), top: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255,
        head: mean(8, 1, 16, 4), foot: mean(8, size - 5, 16, 4)
      }
    }).catch((failure) => { artCache.delete(src); throw failure }))
  }
  return artCache.get(src)
}

/// The other language, by its own name, where someone who cannot read this one
/// may land first.
export function OtherLanguage() {
  const other = LANGUAGES.find(({ key }) => key !== language)
  return html`<button type="button" class="other-language" lang=${other.key} onClick=${() => speak(other.key)}>${other.name}</button>`
}

// ── Menus ─────────────────────────────────────────────────────────────────

/// A short list that opens from the control it belongs to. `items` are
/// { title, icon, danger, onSelect }, or with an `href` instead for one that
/// opens another page, and a null among them is skipped.
export function Menu({ items, label, class: extra = '', children }) {
  const [open, setOpen] = useState(false)
  const host = useRef(null), list = useRef(null)
  const choices = items.filter(Boolean)

  useLayoutEffect(() => {
    if (!open) return
    const panel = list.current
    // Over everything else on the page, so no neighbour is drawn on it or cuts
    // it, and what is under it is blurred wherever it opens. A browser without
    // popovers hangs it from its button instead.
    const isLoose = Boolean(panel.showPopover)
    if (isLoose) panel.showPopover()
    const place = () => {
      const button = host.current.getBoundingClientRect(), width = document.documentElement.clientWidth
      // Up instead of down when the page ends first, and from the button's
      // other end when the window does.
      const isUp = window.innerHeight - button.bottom < panel.offsetHeight + 24
      const isLeft = getComputedStyle(host.current).direction === 'rtl'
        ? button.right - panel.offsetWidth < 12
        : button.left + panel.offsetWidth <= width - 12
      panel.classList.toggle('opens-up', isUp)
      panel.classList.toggle('opens-left', isLeft)
      if (!isLoose) return
      const at = { top: isUp ? 'auto' : `${button.bottom + 8}px`, bottom: isUp ? `${window.innerHeight - button.top + 8}px` : 'auto', left: isLeft ? `${button.left}px` : 'auto', right: isLeft ? 'auto' : `${width - button.right}px` }
      Object.assign(panel.style, at)
    }
    place()
    const first = panel.querySelector('[aria-checked=true]') ?? panel.querySelector('[role^=menuitem]')
    first?.focus({ preventScroll: true })
    // The press that puts a menu away does nothing else, as on the phone.
    const eat = (event) => { event.preventDefault(); event.stopPropagation() }
    const away = (event) => {
      if (host.current?.contains(event.target)) return
      setOpen(false)
      window.addEventListener('click', eat, { capture: true, once: true })
      const over = () => setTimeout(() => window.removeEventListener('click', eat, true), 400)
      for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, over, { once: true })
    }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('scroll', place, { capture: true, passive: true })
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('scroll', place, { capture: true })
      window.removeEventListener('resize', place)
    }
  }, [open])

  const close = () => { setOpen(false); host.current?.querySelector('button')?.focus({ preventScroll: true }) }
  const key = (event) => {
    if (!open) return
    if (event.key === 'Escape') { event.stopPropagation(); close(); return }
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    const all = [...list.current.querySelectorAll('[role^=menuitem]')]
    all[(all.indexOf(document.activeElement) + by + all.length) % all.length].focus()
  }

  return html`
    <div class="menu-host" ref=${host} onKeyDown=${key}>
      <button type="button" class=${extra} aria-haspopup="menu" aria-expanded=${open} aria-label=${label}
              onClick=${() => setOpen(!open)}>${children}</button>
      ${open && html`
        <div class="menu" role="menu" popover="manual" ref=${list}>
          ${choices.map(({ title, icon, danger, href, isOn, lang, onSelect }) => {
            const Tag = href ? 'a' : 'button', isChoice = isOn != null
            return html`
              <${Tag} role=${isChoice ? 'menuitemradio' : 'menuitem'} aria-checked=${isChoice ? String(isOn) : undefined} lang=${lang} key=${title} class=${danger ? 'is-danger' : ''}
                      ...${href ? { href, target: '_blank', rel: 'noopener' } : { type: 'button' }}
                      onClick=${() => { close(); onSelect?.() }}>
                ${icon && html`<${icon} />`}<span>${title}</span>${isOn && html`<i class="menu-on"><${Icon.check} /></i>`}
              <//>`
          })}
        </div>`}
    </div>
  `
}

/// A phone on its side, as styles.css has it: no height to stack anything in.
export const ON_ITS_SIDE = '(min-width: 560px) and (max-height: 520px)'

/// A window wide enough, and lying down, to lay a page out sideways: posters
/// next to each other, a date's picture beside its list. A phone on its side is
/// one, however narrow.
export const useWide = () => useMedia(`(min-width: 760px) and (min-aspect-ratio: 1/1), ${ON_ITS_SIDE}`)

/// Whether the system is in its dark appearance, for the pages and sheets that
/// follow it. The ones over a picture are dark always.
export const useDark = () => useMedia('(prefers-color-scheme: dark)')

/// The time, drawn again each second. Read from the clock and not counted, so
/// a page that slept while it was away comes back to the right one.
export function useClock() {
  const [, setTicks] = useState(0)
  useEffect(() => {
    const tick = () => setTicks((n) => n + 1), timer = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [])
  return Date.now()
}

/// Whether a media query holds, kept current.
export function useMedia(query) {
  const [holds, setHolds] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const media = matchMedia(query)
    const read = () => setHolds(media.matches)
    read()
    media.addEventListener('change', read)
    return () => media.removeEventListener('change', read)
  }, [query])
  return holds
}
