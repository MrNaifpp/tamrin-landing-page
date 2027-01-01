import { html, render, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact.js'
import { useDismissible, EXIT_MS } from './motion.js'
import { POSITION_TINTS } from './sports.js'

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

/// The three pieces of artwork the app ships with, picked by the same
/// stable hash HomeStore uses. Only the fallback now: an exercise wears a
/// photo from its sport when that sport has any.
export function artFor(id) {
  const sum = String(id).toUpperCase().split('').reduce((total, char) => total + char.codePointAt(0), 0)
  return `${ASSETS}art/art${(sum % 3) + 1}.jpg`
}

/// The sports a group can be, in the order SportPicker lists them. The server
/// stores the key (`workspaces.sport`) and derives the SF Symbol from it; the
/// web has no SF Symbols, so each carries the nearest glyph.
export const SPORTS = [
  { key: 'soccer', name: 'كرة القدم', symbol: 'figure.soccer', glyph: '⚽️' },
  { key: 'basketball', name: 'كرة السلة', symbol: 'figure.basketball', glyph: '🏀' },
  { key: 'volleyball', name: 'الكرة الطائرة', symbol: 'figure.volleyball', glyph: '🏐' },
  { key: 'padel', name: 'البادل', symbol: 'figure.pickleball', glyph: '🎾' },
  { key: 'tennis', name: 'التنس', symbol: 'figure.tennis', glyph: '🎾' },
  { key: 'cricket', name: 'الكريكيت', symbol: 'figure.cricket', glyph: '🏏' },
  { key: 'running', name: 'الجري', symbol: 'figure.run', glyph: '🏃' },
  { key: 'cycling', name: 'الدراجات', symbol: 'figure.outdoor.cycle', glyph: '🚴' }
]

/// A group's sport key, from the column when the server sent it and from the
/// symbol otherwise — `ws.sport ?? Sport.named(ws.symbol)?.key ?? "soccer"`.
export function sportOf(workspace) {
  if (workspace?.sport) return workspace.sport
  return SPORTS.find((sport) => sport.symbol === workspace?.symbol)?.key ?? 'soccer'
}

/// Football is the only sport with positions, ratings and a pitch.
export const usesFootballFeatures = (sportKey) => sportKey === 'soccer'

/// `Sirr/SportArt/<sport>/`, copied into `assets/sport/` in the order the app
/// reads the folder (its file names, sorted), so index N is the same photo on
/// both. Sports nobody has shot for yet are absent and fall back to artFor.
const SPORT_PHOTOS = { basketball: 2, padel: 2, soccer: 5, volleyball: 4 }

/// SportArtLibrary.stableIndex: walk the uuid's sixteen bytes, not its text.
function uuidIndex(id, count) {
  const hex = String(id).replace(/-/g, '')
  if (hex.length !== 32) return 0
  let mixed = 0
  for (let i = 0; i < 32; i += 2) mixed = (mixed * 31 + parseInt(hex.slice(i, i + 2), 16)) & 0x00ffffff
  return mixed % count
}

/// The photo an exercise wears: one from its sport's folder, and otherwise the
/// artwork the app ships with. Fixed for any one exercise and the same on
/// every device, because both halves come from the server.
export function eventArt(eventId, sportKey) {
  const count = SPORT_PHOTOS[sportKey]
  if (!count) return artFor(eventId)
  const index = uuidIndex(eventId, count) + 1
  return `${ASSETS}sport/${sportKey}/${String(index).padStart(2, '0')}.jpg`
}

/// The four positions the app offers.
export const POSITIONS = ['حارس', 'دفاع', 'وسط', 'هجوم']

/// Payment destinations, mirroring PaymentProvider in ManualPaymentModels.swift.
/// PaymentProviderLogo draws each wordmark on a square tile: white, except
/// STC Bank which sits on its own purple, and cash which is a glyph on green.
export const PROVIDERS = {
  cash: { name: 'الدفع كاش في الملعب', mark: '💵', surface: '#1f3b2c', logo: null, onDark: true },
  stc_bank: { name: 'STC Bank', mark: 'stc', surface: '#4f008c', logo: `${ASSETS}payment/STCBank.svg` },
  barq: { name: 'برق', mark: 'برق', surface: '#ffffff', logo: `${ASSETS}payment/Barq.svg` },
  al_rajhi: { name: 'مصرف الراجحي', mark: 'الراجحي', surface: '#ffffff', logo: `${ASSETS}payment/AlRajhi.svg` },
  snb: { name: 'البنك الأهلي السعودي', mark: 'SNB', surface: '#ffffff', logo: `${ASSETS}payment/SNB.svg` },
  alinma: { name: 'مصرف الإنماء', mark: 'الإنماء', surface: '#ffffff', logo: `${ASSETS}payment/Alinma.svg` },
  riyad: { name: 'بنك الرياض', mark: 'الرياض', surface: '#ffffff', logo: `${ASSETS}payment/Riyad.svg` }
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
  return html`<span class="position-tag" style=${`--tag:${tint}`} aria-label=${`مركزه: ${position}`}>${position}</span>`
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
  back: () => html`<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
      stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>`,
  chevronStart: () => html`<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
      stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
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
  upDown: () => html`<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
      stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9l5-5 5 5M7 15l5 5 5-5"/></svg>`,
  chevronDown: () => html`<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor"
      stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10l7 4 7-4"/></svg>`,
  crown: () => html`<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M3 7.5l4.6 3.6L12 5l4.4 6.1L21 7.5l-1.8 10.2H4.8zM5 19.2h14v1.8H5z"/></svg>`,
  link: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="2.1" stroke-linecap="round"><path d="M10 14a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1 1"/><path d="M14 10a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1-1"/></svg>`,
  retry: () => html`<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7.5v5M12 16v.2"/><path d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3L19.5 9M19.5 4.5V9H15"/><path d="M19.5 12a7.5 7.5 0 0 1-12.8 5.3L4.5 15M4.5 19.5V15H9"/></svg>`,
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
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 21V4.2M5.5 4.6c3-1.5 5.4-.9 7.4.1s4 1.300 5.900.3v8.700c-1.900 1-3.900.7-5.900-.3s-4.400-1.600-7.400-.1"/></svg>`,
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
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 6.6h15.2M9.4 6.4V4.6c0-.7.5-1.2 1.2-1.2h2.8c.7 0 1.2.5 1.2 1.2v1.8M6.4 6.8l.8 11.6c.1 1.2 1 2.2 2.3 2.2h5c1.3 0 2.200-1 2.300-2.200l.8-11.600M10.200 10.600v6M13.800 10.600v6"/></svg>`,
  pin: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linejoin="round"><path d="M12 21.200c4.200-4.300 6.600-7.700 6.600-11.100a6.600 6.600 0 1 0-13.200 0c0 3.400 2.400 6.800 6.600 11.100z"/><circle cx="12" cy="10" r="2.400"/></svg>`,
  search: () => html`<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round"><circle cx="10.800" cy="10.800" r="6.300"/><path d="M15.600 15.600 20.400 20.400"/></svg>`,
  bell: () => html`<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10.400a6 6 0 0 1 12 0c0 4.600 1.700 5.600 1.700 6.800H4.300c0-1.200 1.700-2.200 1.700-6.800zM9.800 20.400c.5.700 1.300 1.100 2.200 1.100s1.700-.4 2.200-1.100"/></svg>`,
  hand: () => html`<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 12.600V6.100a1.500 1.500 0 0 1 3 0v5l4.300.9c1.200.3 2 1.400 1.800 2.600l-.7 4c-.2 1.100-1.100 1.900-2.300 1.900h-3.800c-.8 0-1.500-.3-2-.9l-3.700-4.500c-.5-.6-.4-1.500.2-2 .6-.4 1.300-.4 1.800.1z"/><path d="M7.400 8.400a4.300 4.300 0 1 1 8.300-.8"/></svg>`,
  phone: () => html`<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
      stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"><rect x="6.400" y="2.600" width="11.200" height="18.800" rx="3"/><path d="M10.600 18.400h2.800"/></svg>`,
  exit: () => html`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"><path d="M10.400 4.200H7.600a3 3 0 0 0-3 3v9.600a3 3 0 0 0 3 3h2.800M15.200 8.200 19 12l-3.800 3.800M18.600 12H9.800"/></svg>`,
  globe: () => html`<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
      stroke-width="1.700"><circle cx="12" cy="12" r="8.800"/><path d="M3.400 12h17.200M12 3.200c2.400 2.400 3.600 5.300 3.600 8.800s-1.200 6.400-3.600 8.800c-2.400-2.400-3.600-5.300-3.600-8.800s1.200-6.400 3.600-8.800z"/></svg>`,
  soccer: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="1.700" stroke-linejoin="round" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8.300l3.600 2.600-1.400 4.200H9.800l-1.400-4.200zM12 8.300V4.200M15.600 10.900l4.200-1.300M14.200 15.100l2.600 3.600M9.800 15.100l-2.600 3.600M8.400 10.900 4.200 9.600"/></svg>`,
  volleyball: () => html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      stroke-width="1.700" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 12c0-3.800 1.600-6.700 4.300-8M12 12c3.300 1.900 5 4.700 4.700 7.600M12 12c-3.300 1.900-6.600 2-9 .5M8.600 3.700c-1.200 2.600-1.100 5.600.3 9.100M20.900 11c-2.800-.300-5.500.9-7.800 3.700M6.900 19.400c1.700 2.200 4.700-.100 6.600-3.700"/></svg>`,
  eyeSlash: () => html`<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round"><path d="M3 3l18 18M10.6 5.2A9.6 9.6 0 0 1 12 5c5 0 9 4.6 9.8 7-.3.9-1.1 2.2-2.3 3.5M6.4 6.6C4.3 8 2.8 10.1 2.2 12c.8 2.4 4.8 7 9.8 7 1.6 0 3-.4 4.3-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`
}

/// The app's floating confirmation capsule. It owns its own life: it shows,
/// waits, then leaves the way it came in and tells the caller it is gone.
export const Toast = (props) => html`<${Over}><${ToastPill} ...${props} /><//>`

function ToastPill({ text, onDone, duration = 2400 }) {
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    setClosing(false)
    const leave = setTimeout(() => setClosing(true), duration)
    const gone = setTimeout(() => onDone?.(), duration + EXIT_MS)
    return () => { clearTimeout(leave); clearTimeout(gone) }
  }, [text])

  return html`<div class="toast"><span class=${closing ? 'is-closing' : ''}>${text}</span></div>`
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
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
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
/// It plays its own exit before the caller unmounts it, and a flow that
/// finishes on its own terms («تم», a confirmed decline) passes `closing` in so
/// the same exit runs for that too. With `onBack`, leaving steps back inside
/// the sheet first.
export const Sheet = (props) => html`<${Over}><${SheetBox} ...${props} /><//>`

function SheetBox({ title, subtitle, tone = 'dark', tall = false, leading, trailing, onClose, onBack, closing: closingProp, class: extra = '', children }) {
  const { closing: closingSelf, dismiss: close } = useDismissible(onClose)
  const dismiss = () => (onBack ? onBack() : close())
  const closing = closingProp || closingSelf
  const box = useModal(() => dismiss())

  // Pulled down by its top, as on the phone.
  const pull = useRef(null)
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
    box.current.style.cssText = `transform:translateY(${by}px);animation:none`
  }
  const onPointerUp = () => {
    const now = pull.current
    pull.current = null
    if (!now) return
    if (now.by > 110 || (now.by > 24 && now.speed > 0.5)) {
      if (onBack) box.current.style.cssText = 'transition:transform 0.32s var(--smooth);animation:none'
      else box.current.style.animation = ''
      dismiss()
    } else {
      box.current.style.cssText = 'transition:transform 0.32s var(--smooth);animation:none'
    }
  }

  return html`
    <${Fragment}>
      <div class="sheet-scrim ${closing ? 'is-closing' : ''}" onClick=${() => dismiss()}></div>
      <div class="sheet sheet-${tone} ${tall ? 'sheet-tall' : ''} ${closing ? 'is-closing' : ''} ${extra}"
           ref=${box} tabindex="-1" role="dialog" aria-modal="true" aria-label=${title ?? ''}>
        <div class="sheet-top" onPointerDown=${onPointerDown} onPointerMove=${onPointerMove}
             onPointerUp=${onPointerUp} onPointerCancel=${onPointerUp}>
          <div class="sheet-grabber"></div>
          <div class="sheet-bar">
            ${leading ?? html`<span style="min-width:44px"></span>`}
            <h2>
              ${title}
              ${subtitle && html`<span class="sub">${subtitle}</span>`}
            </h2>
            ${trailing ?? html`<button class="plain" onClick=${() => dismiss()} aria-label="إغلاق"><${Icon.close} /></button>`}
          </div>
        </div>
        ${children}
      </div>
    <//>
  `
}

/// ArtworkPalette.averageColor: the photo's mean colour with its brightness
/// capped at 0.44, which the poster's bottom gradient is tinted with so the
/// text sits on the picture's own colour rather than on grey. Same-origin
/// images, so a 1×1 canvas can read them.
const tintCache = new Map()
export function useArtTint(src) {
  const [tint, setTint] = useState(() => tintCache.get(src) ?? '20, 20, 22')
  useEffect(() => {
    if (!src) return
    if (tintCache.has(src)) { setTint(tintCache.get(src)); return }
    let live = true
    averageArtColor(src).then((rgb) => {
      let [r, g, b] = rgb
      const brightness = Math.max(r, g, b) / 255
      if (brightness > 0.44) {
        const scale = 0.44 / brightness
        r *= scale; g *= scale; b *= scale
      }
      const value = `${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}`
      tintCache.set(src, value)
      if (live) setTint(value)
    }).catch(() => {})
    return () => { live = false }
  }, [src])
  return tint
}

/// A picture's mean colour as [r, g, b], read once per picture. Drawing
/// straight into one pixel only samples a few source pixels near the middle,
/// so the picture is shrunk to 32×32 and those pixels are averaged.
const averageCache = new Map()
export function averageArtColor(src) {
  if (!averageCache.has(src)) {
    averageCache.set(src, new Promise((resolve, reject) => {
      const image = new Image()
      image.decoding = 'async'
      image.onload = () => {
        try {
          const size = 32
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = size
          const context = canvas.getContext('2d', { willReadFrequently: true })
          context.imageSmoothingQuality = 'high'
          context.drawImage(image, 0, 0, size, size)
          const { data } = context.getImageData(0, 0, size, size)
          const sum = [0, 0, 0]
          for (let i = 0; i < data.length; i += 4) {
            sum[0] += data[i]
            sum[1] += data[i + 1]
            sum[2] += data[i + 2]
          }
          resolve(sum.map((channel) => channel / (size * size)))
        } catch (failure) {
          reject(failure)
        }
      }
      image.onerror = reject
      image.src = src
    }))
  }
  return averageCache.get(src)
}

// ── Menus ─────────────────────────────────────────────────────────────────

/// A short list that opens from the control it belongs to. `items` are
/// { title, icon, danger, onSelect }, and a null among them is skipped.
export function Menu({ items, label, class: extra = '', children }) {
  const [open, setOpen] = useState(false)
  const host = useRef(null), list = useRef(null)
  const choices = items.filter(Boolean)

  useLayoutEffect(() => {
    if (!open) return
    const panel = list.current
    // Up instead of down when the page ends first.
    const below = window.innerHeight - host.current.getBoundingClientRect().bottom
    panel.classList.toggle('opens-up', below < panel.offsetHeight + 24)
    panel.querySelector('button')?.focus({ preventScroll: true })
    const away = (event) => { if (!host.current?.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [open])

  const close = () => { setOpen(false); host.current?.querySelector('button')?.focus({ preventScroll: true }) }
  const key = (event) => {
    if (!open) return
    if (event.key === 'Escape') { event.stopPropagation(); close(); return }
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    const all = [...list.current.querySelectorAll('button')]
    all[(all.indexOf(document.activeElement) + by + all.length) % all.length].focus()
  }

  return html`
    <div class="menu-host" ref=${host} onKeyDown=${key}>
      <button type="button" class=${extra} aria-haspopup="menu" aria-expanded=${open} aria-label=${label}
              onClick=${() => setOpen(!open)}>${children}</button>
      ${open && html`
        <div class="menu" role="menu" ref=${list}>
          ${choices.map(({ title, icon, danger, onSelect }) => html`
            <button type="button" role="menuitem" key=${title} class=${danger ? 'is-danger' : ''}
                    onClick=${() => { close(); onSelect() }}>
              ${icon && html`<${icon} />`}<span>${title}</span>
            </button>`)}
        </div>`}
    </div>
  `
}

/// Whether the system is in its dark appearance, for the pages and sheets that
/// follow it. The ones over a picture are dark always.
export const useDark = () => useMedia('(prefers-color-scheme: dark)')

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
