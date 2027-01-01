import { ASSETS } from './ui.js'

/// SessionArt.swift: the picture each date wears, drawn from its sport's
/// library. A date draws once and keeps it, here and in the archive. Next
/// week's date of the same exercise is a date of its own, so it draws again.
///
/// The draw comes from the date's id, so teammates see the same picture. It
/// gives way in two cases, as long as the library has another to offer: the
/// exercise's last date wore that picture, or another date on Home wears it.

/// The app's own file names, in the app's order: the draw reads them, so a
/// renamed file here would be another picture there. Cut for the web by
/// tools/build-sport-art.py.
const LIBRARIES = {
  basketball: ['EC5D4C70-260F-405A-B9A2-BD949C1049D4.PNG', 'IMG_7841.JPG'],
  padel: ['IMG_7846.JPG', 'IMG_7847.JPG'],
  soccer: [
    '185F90B2-FAB4-4F67-9D71-3F49E4B040B8.PNG', 'IMG_7839.JPG', 'soccer-01.jpg', 'soccer-02.jpg',
    'soccer-03.jpg', 'soccer-dirt-pitch.jpg', 'soccer-sand-goal.jpg'
  ],
  volleyball: [
    '55CD672F-9B0B-4813-9693-BB799F31B24D.PNG', '7C9D2A0E-0FD3-42E0-ABC1-83C59C7785A4.PNG',
    '929BC7C5-5454-47CA-822A-3731A676A17E.PNG', 'A064D45A-965B-48E9-94E4-03C0B96AC2F3.PNG'
  ]
}
/// What a sport nobody has shot for wears.
const FALLBACK = ['ExerciseArt1', 'ExerciseArt2', 'ExerciseArt3']

const picturesOf = (sport) => LIBRARIES[sport]?.map((file) => `SportArt/${sport}/${file}`) ?? FALLBACK

/// A picture's address. `small` is enough for the archive and for anything
/// blurred.
function addressOf(picture, small) {
  const size = small ? '-small' : ''
  const [, sport, file] = picture.split('/')
  return file
    ? `${ASSETS}sport/${sport}/${file.replace(/\.[^.]+$/, '')}${size}.webp`
    : `${ASSETS}art/art${picture.slice(-1)}${size}.webp`
}

const bytesOf = (id) => String(id).replace(/-/g, '').match(/../g)?.map((pair) => parseInt(pair, 16)) ?? []
const wrap = (value) => BigInt.asUintN(64, value)

/// FNV-1a over the id and the name, then stirred, because ids and names that
/// differ in one character must land far apart.
function ticket(picture, id) {
  let value = 0xcbf29ce484222325n
  for (const byte of [...bytesOf(id), ...new TextEncoder().encode(picture)]) {
    value = wrap((value ^ BigInt(byte)) * 0x100000001b3n)
  }
  value = wrap((value ^ (value >> 30n)) * 0xbf58476d1ce4e5b9n)
  value = wrap((value ^ (value >> 27n)) * 0x94d049bb133111ebn)
  return value ^ (value >> 31n)
}

/// The library in the order one id would take it: a shuffle of its own, the
/// same on every device and at every visit.
const orders = new Map()
export function orderOf(pictures, id) {
  const key = `${id}|${pictures[0]}`
  if (!orders.has(key)) {
    orders.set(key, pictures
      .map((picture) => ({ picture, ticket: ticket(picture, id) }))
      .sort((a, b) => (a.ticket < b.ticket ? -1 : a.ticket > b.ticket ? 1 : a.picture < b.picture ? -1 : 1))
      .map(({ picture }) => picture))
  }
  return orders.get(key)
}

/// Over a year of a busy week. An older date goes back to its first draw.
const LIMIT = 300
const KEY = 'tamrin.session.art'

let draws = null
function saved() {
  if (!draws) {
    try { draws = new Map((JSON.parse(localStorage.getItem(KEY)) ?? []).map((draw) => [draw.id, draw])) } catch { draws = new Map() }
  }
  return draws
}
function save() {
  const kept = [...saved().values()].sort((a, b) => b.start - a.start).slice(0, LIMIT)
  try { localStorage.setItem(KEY, JSON.stringify(kept)) } catch { /* private mode: drawn again next visit */ }
}

/// The picture a date already has, if its library still holds it.
function worn(id, pictures) {
  const picture = saved().get(id)?.picture
  return pictures.includes(picture) ? picture : null
}

/// Draws for every date that has no picture yet. `shelf` is one sport's dates
/// on Home, nearest first, as `{ id, exercise, start }`.
export function deal(shelf, pictures) {
  const wearing = shelf.map(({ id }) => worn(id, pictures))
  if (!wearing.includes(null)) return
  shelf.forEach((seat, place) => {
    if (wearing[place]) return
    const last = [...saved().values()]
      .filter((draw) => draw.exercise === seat.exercise && draw.start < seat.start)
      .sort((a, b) => b.start - a.start)[0]?.picture
    const order = orderOf(pictures, seat.id)
    const fresh = order.filter((picture) => picture !== last)
    // How many cards away each picture is already worn. One that no date wears
    // is the farthest of all.
    const choices = (fresh.length ? fresh : order).map((picture) => ({
      picture,
      distance: Math.min(Infinity, ...wearing.map((other, at) => (other === picture ? Math.abs(at - place) : Infinity)))
    }))
    const farthest = Math.max(...choices.map(({ distance }) => distance))
    const { picture } = choices.find(({ distance }) => distance === farthest)
    wearing[place] = picture
    saved().set(seat.id, { id: seat.id, exercise: seat.exercise, start: seat.start, picture })
  })
  save()
}

const seatOf = (event) => ({
  id: event.id,
  exercise: event.template_id ?? event.workspace_id ?? event.id,
  start: new Date(event.start_date).getTime() || 0
})

/// Deals a whole shelf at once: `dates` nearest first, each with its sport.
/// Dates of one sport share a library, whichever group runs them.
export function dealShelf(dates) {
  for (const sport of new Set(dates.map((date) => date.sport))) {
    deal(dates.filter((date) => date.sport === sport).map(({ event }) => seatOf(event)), picturesOf(sport))
  }
}

/// The picture a date wears wherever it shows: Home, its page, the lineup and
/// the archive. One opened from a link before Home ever dealt draws on its
/// own; one that is over keeps what it wore, or its first draw.
export function artOf(event, sport, { over = false, small = false } = {}) {
  const pictures = picturesOf(sport)
  if (!over && !worn(event.id, pictures)) deal([seatOf(event)], pictures)
  return addressOf(worn(event.id, pictures) ?? orderOf(pictures, event.id)[0], small)
}

/// The same picture, small.
export const smallArt = (address) => address.replace(/(-small)?\.webp$/, '-small.webp')
