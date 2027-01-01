import { DEMO } from './fixture.js'
import { isEnglish, language, t, word } from './words.js'

/// Where he is from, as small as he wants to say it: a village, a town, a
/// neighbourhood. Hometown.swift and HometownBoundaryLookup.swift.
///
/// The app asks Apple's maps as he types. Here the kingdom's towns and villages
/// come with the page (assets/map/places.json), so an answer is there at the
/// first letter and nothing he types leaves his device. What that list does not
/// have is asked of OpenStreetMap, and only when he presses search: its public
/// service does not allow asking at every letter.

const FILES = new URL('../assets/map/', import.meta.url)
const fetched = {}
const file = (name) => (fetched[name] ??= fetch(new URL(name, FILES)).then((answer) => {
  if (!answer.ok) throw new Error(`map file ${answer.status}`)
  return answer.json()
}).catch((failure) => { delete fetched[name]; throw failure }))

// ── Regions ───────────────────────────────────────────────────────────────

/// { country, regions: [{ id, label, rings }] }, each ring a list of [lon, lat].
export const loadRegions = () => file('regions.json')

const LABELS = {
  'sa-01': 'الرياض', 'sa-02': 'مكة المكرمة', 'sa-03': 'المدينة المنورة', 'sa-04': 'المنطقة الشرقية', 'sa-05': 'القصيم',
  'sa-06': 'حائل', 'sa-07': 'تبوك', 'sa-08': 'الحدود الشمالية', 'sa-09': 'جازان', 'sa-10': 'نجران', 'sa-11': 'الباحة',
  'sa-12': 'الجوف', 'sa-14': 'عسير'
}
export const regionLabel = (id) => (LABELS[id] ? word(LABELS[id]) : null)

/// Even-odd across every ring, so islands count and holes do not.
export function inRings(rings, lon, lat) {
  let inside = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j]
      if ((a[1] > lat) !== (b[1] > lat) && lon < ((b[0] - a[0]) * (lat - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside
    }
  }
  return inside
}

/// The region a point is in, or null outside the kingdom.
export async function regionAt(lat, lon) {
  const { regions } = await loadRegions()
  return regions.find((region) => inRings(region.rings, lon, lat))?.id ?? null
}

// ── The list that comes with the page ─────────────────────────────────────

const clean = (name) => name.replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/\s+/g, ' ').trim()

/// «ذي عين» and «ذو عين», «العُلا» and «العلا», «حي السويدي» and «السويدي» are
/// each one name.
const normal = (name) => clean(name)
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '')
  .replace(/^(ذي|ذا) /, 'ذو ')
  .replace(/^(حي|قريه|محافظه|مدينه|هجره|مركز|منطقه) (?=\S)/, '')
/// Two names for one place, where the other is the one on the list.
const SAME = { 'جيزان': 'جازان', 'الحسا': 'الاحسا' }
/// And without its «ال», as it is often typed.
const bare = (name) => name.replace(/(^| )ال(?=\S\S)/g, '$1')

/// An English name, as it is compared: «Al-Khobar», «Khobar».
const latin = (name) => name.normalize('NFD').replace(/[\u0300-\u036f'‘’ʿʾ`]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim()
  .replace(/(^| )(al|ad|adh|an|ar|as|ash|at|ath|az) (?=\S)/g, '$1')
/// And what is left of it however it is spelt: «Buraydah» and «Buraidah»,
/// «Unaizah» and «Onaizah», «Jeddah» and «Jiddah».
const sounds = (name) => name.replace(/[gqc]/g, 'k').replace(/dh|th/g, (two) => two[0]).replace(/[aeiouyw ]|h$|h(?= )/g, '').replace(/(.)\1+/g, '$1')

const RANK = { city: 0, town: 1, village: 2, district: 3 }
let list = null

/// In English each place goes by its English name, where the map has one.
async function places() {
  if (list) return list
  const [book, english] = await Promise.all([file('places.json'), isEnglish ? file('places-en.json').catch(() => null) : null])
  const all = []
  for (const [kind, rank] of Object.entries(RANK)) {
    for (const [region, rows] of Object.entries(book[kind] ?? {})) {
      const called = english?.[kind]?.[region]?.split(';')
      rows.split(';').forEach((row, i) => {
        const [name, lat, lon] = row.split(',')
        const plain = normal(name), other = called?.[i] ? latin(called[i]) : ''
        all.push({
          name: called?.[i] || name, lat: lat / 1000, lon: lon / 1000, region, kind, rank, plain, bare: bare(plain),
          latin: other, sounds: sounds(other)
        })
      })
    }
  }
  return (list = all)
}

/// Brought in when the page opens, so the first letter already has it.
export const warmPlaces = () => { places().catch(() => {}) }

const near = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 111.2

/// What tells two places of one name apart: the town a village is by, the city
/// a district is in, and the region.
function about(place, all) {
  const label = regionLabel(place.region)
  if (place.rank < 2) return label
  let closest = null, least = Infinity
  for (const town of all) {
    if (town.rank > (place.kind === 'district' ? 0 : 1)) break
    const distance = near(place, town)
    if (distance < least && town.name !== place.name) { least = distance; closest = town }
  }
  if (!closest || least > (place.kind === 'district' ? 45 : 90)) return label
  const where = place.kind === 'district' ? t`حي في ${closest.name}` : t`قرب ${closest.name}`
  return closest.name === label ? where : t`${where}، ${label}`
}

/// How near a name is to what he typed in Latin letters, or null for not at all.
function latinScore(place, asked, heard) {
  if (!place.latin) return null
  if (place.latin === asked) return 0
  if (place.latin.startsWith(asked)) return 2
  if (asked.length > 1 && place.latin.includes(` ${asked}`)) return 3
  if (asked.length > 3 && heard.length > 1 && place.sounds === heard) return 1
  if (asked.length > 3 && heard.length > 2 && place.sounds.startsWith(heard)) return 4
  if (asked.length > 2 && place.rank < 2 && latin(regionLabel(place.region)).startsWith(asked)) return 5
  return null
}

/// The places whose name he may be typing, the likeliest first.
export async function findPlaces(query, limit = 24) {
  const first = normal(query), asked = SAME[first] ?? first, loose = bare(asked)
  const typed = latin(query), heard = sounds(typed)
  if (!asked) return []
  const all = await places()
  const hits = []
  for (const place of all) {
    let score = typed ? latinScore(place, typed, heard) : null
    if (score != null) { /* by its English name */ }
    else if (place.plain === asked) score = 0
    else if (place.bare === loose) score = 1
    else if (place.plain.startsWith(asked) || place.bare.startsWith(loose)) score = 2
    else if (loose.length > 1 && place.bare.includes(` ${loose}`)) score = 3
    else if (loose.length > 2 && place.bare.includes(loose)) score = 4
    // A whole region's name: the towns in it.
    else if (loose.length > 2 && place.rank < 2 && bare(normal(LABELS[place.region] ?? '')).startsWith(loose)) score = 5
    else continue
    // A town he may mean comes before a village with exactly those letters
    // only when it also starts with them.
    hits.push({ place, order: score * 4 + place.rank + (score > 1 ? Math.min(3, place.bare.length / 12) : 0) })
  }
  const by = typed ? 'latin' : 'plain'
  hits.sort((a, b) => a.order - b.order || a.place[by].length - b.place[by].length || a.place[by].localeCompare(b.place[by], language))
  return hits.slice(0, limit).map(({ place }) => ({
    id: `${place.name}${place.lat}${place.lon}`,
    name: place.name, lat: place.lat, lon: place.lon, region: place.region, about: about(place, all)
  }))
}

// ── OpenStreetMap ─────────────────────────────────────────────────────────

const ARABIC = /[\u0600-\u06FF]/
/// At most one question a second, as its usage policy asks. It answers with the
/// names in the language he reads, unless he wrote one in Arabic.
let next = 0
async function ask(path, query) {
  const slot = Math.max(Date.now(), next)
  next = slot + 1100
  if (slot > Date.now()) await new Promise((resolve) => setTimeout(resolve, slot - Date.now()))
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), 8000)
  try {
    const answer = await fetch(`https://nominatim.openstreetmap.org${path}?${new URLSearchParams({ ...query, format: 'jsonv2', 'accept-language': isEnglish && !ARABIC.test(query.q ?? '') ? 'en' : 'ar' })}`, { signal: stop.signal })
    if (!answer.ok) throw new Error(`map ${answer.status}`)
    return await answer.json()
  } finally { clearTimeout(timer) }
}

/// A name the list does not have. Only when he asks for it.
export async function searchMap(query) {
  const name = clean(query)
  if (!name) return []
  if (DEMO) {
    await new Promise((resolve) => setTimeout(resolve, 700))
    return [{ id: `demo-${name}`, name, lat: 26.2, lon: 43.79, region: 'sa-05', about: t`${t`قرب ${word('الرس')}`}، ${regionLabel('sa-05')}` }]
  }
  const rows = await ask('/search', { q: name, countrycodes: 'sa', featureType: 'settlement', limit: '12' })
  const all = await places().catch(() => [])
  const found = []
  for (const row of rows) {
    const lat = Number(row.lat), lon = Number(row.lon)
    const region = await regionAt(lat, lon)
    if (!region || !row.name) continue
    const place = { name: clean(row.name).replace(/^(محافظة|مركز|قرية|هجرة) (?=\S)/, '').replace(/ (Governorate|Province|Region|Municipality)$/i, ''), lat, lon, region, kind: 'village', rank: 2 }
    if (found.some((each) => each.name === place.name && near(each, place) < 5)) continue
    found.push({ id: `map-${row.osm_type}${row.osm_id}`, ...place, about: about(place, all) })
  }
  return found
}

// ── Its border ────────────────────────────────────────────────────────────

/// The place's real border, looked up once when he picks it; the man of the
/// match's map lights it up. HometownBoundaryLookup's rule, nothing guessed:
///
/// 1. His place by name, first close to where it is and then anywhere in the
///    kingdom. Only one that holds his point or lies within 5 km of it counts:
///    the closest name, then the nearest, then the smallest. If it has an
///    outline of its own, that is the border.
/// 2. Otherwise the governorate his point is in.
/// 3. Otherwise none, and the map lights his region.
export async function borderOf({ name, lat, lon }) {
  if (DEMO) return null
  const asked = clean(name)
  const short = asked.replace(/^(حي|قرية) /, '')
  const box = [lon - 0.3, lat + 0.3, lon + 0.3, lat - 0.3].join(',')
  const look = (query) => ask('/search', { ...query, countrycodes: 'sa', limit: '8', polygon_geojson: '1' }).catch(() => [])
  const spot = { name: asked, lat, lon }
  let rows = await look({ q: short, viewbox: box, bounded: '1' })
  if (!closest(rows, spot)) rows = [...rows, ...(await look({ q: asked }))]
  const chosen = closest(rows, spot)
  const own = chosen && polygonsOf(chosen)
  if (own?.length) {
    const word = chosen.addresstype ?? chosen.type ?? 'place'
    const border = made(['province', 'county', 'state_district'].includes(word) ? 'governorate' : word, chosen.name ?? asked, own)
    if (border) return border
  }
  const around = await ask('/reverse', { lat: String(lat), lon: String(lon), zoom: '8', polygon_geojson: '1' }).catch(() => null)
  if (around?.category !== 'boundary') return null
  const polygons = polygonsOf(around)
  return polygons.length && inRings(polygons.flat(), lon, lat) ? made('governorate', around.name ?? '', polygons) : null
}

const polygonsOf = ({ geojson }) =>
  geojson?.type === 'Polygon' ? [geojson.coordinates] : geojson?.type === 'MultiPolygon' ? geojson.coordinates : []

function closest(rows, { name, lat, lon }) {
  const wanted = normal(name)
  let best = null
  for (const row of rows) {
    if (row.category !== 'place' && row.category !== 'boundary') continue
    const polygons = polygonsOf(row)
    const distance = polygons.length ? kmFrom(polygons, lat, lon) : haversine(lat, lon, Number(row.lat), Number(row.lon))
    if (!(distance <= 5)) continue
    const has = normal(row.name ?? '')
    const score = [
      has === wanted ? 0 : has && (has.includes(wanted) || wanted.includes(has)) ? 1 : 2,
      Math.round(distance * 10) / 10,
      polygons.reduce((sum, polygon) => sum + areaOf(polygon[0] ?? []), 0)
    ]
    const sooner = best && score.map((value, i) => value - best.score[i]).find((difference) => difference !== 0)
    if (!best || sooner < 0) best = { row, score }
  }
  return best?.row ?? null
}

function haversine(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)))
}

/// Zero inside; else to the nearest corner of an outline.
function kmFrom(polygons, lat, lon) {
  if (inRings(polygons.flat(), lon, lat)) return 0
  let least = Infinity
  for (const polygon of polygons) for (const point of polygon[0] ?? []) least = Math.min(least, haversine(lat, lon, point[1], point[0]))
  return least
}

/// The map's own Web Mercator position (0…1).
export function project([lon, lat]) {
  const angle = (Math.min(Math.max(lat, -85.05), 85.05) * Math.PI) / 180
  return [(lon + 180) / 360, (1 - Math.log(Math.tan(angle) + 1 / Math.cos(angle)) / Math.PI) / 2]
}

function areaOf(ring) {
  let sum = 0
  const points = ring.map(project)
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) sum += points[j][0] * points[i][1] - points[i][0] * points[j][1]
  return Math.abs(sum) / 2
}

/// What a border may weigh, all parts together.
const MOST_POINTS = 400

function made(kind, name, polygons) {
  const simple = simplify(polygons)
  return simple.length ? { kind, name, polygons: simple } : null
}

/// Douglas–Peucker, as coarse as it has to be to come in under MOST_POINTS and
/// no coarser. Parts under 1% of the largest (a governorate's rocks) go; the
/// islands that matter stay.
export function simplify(polygons, most = MOST_POINTS) {
  const areas = polygons.map((polygon) => areaOf(polygon[0] ?? []))
  const largest = Math.max(0, ...areas)
  if (!largest) return []
  const kept = polygons.filter((_, i) => areas[i] >= largest * 0.01)
  const round = (value) => Math.round(value * 1e5) / 1e5
  const run = (epsilon) => {
    const out = []
    for (const polygon of kept) {
      const rings = []
      let lost = false
      for (const [index, ring] of polygon.entries()) {
        const simple = thinned(ring, epsilon)
        if (simple.length < 4) { if (index === 0) { lost = true; break } continue }
        rings.push(simple.map(([lon, lat]) => [round(lon), round(lat)]))
      }
      if (!lost && rings.length) out.push(rings)
    }
    return out
  }
  const count = (shape) => shape.reduce((sum, polygon) => sum + polygon.reduce((n, ring) => n + ring.length, 0), 0)
  const whole = run(0)
  if (count(whole) <= most) return whole
  let low = 0, high = 1e-3, best = []
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2
    const attempt = run(middle)
    if (!attempt.length) high = middle
    else if (count(attempt) <= most) { best = attempt; high = middle }
    else low = middle
  }
  return best
}

function thinned(ring, epsilon) {
  if (ring.length < 3) return ring
  const points = ring.map(project)
  const keep = new Uint8Array(ring.length)
  keep[0] = keep[ring.length - 1] = 1
  const stack = [[0, ring.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, ay] = points[a], dx = points[b][0] - ax, dy = points[b][1] - ay
    const length = Math.hypot(dx, dy)
    let farthest = -1, index = -1
    for (let i = a + 1; i < b; i++) {
      const px = points[i][0] - ax, py = points[i][1] - ay
      const distance = length > 0 ? Math.abs(dy * px - dx * py) / length : Math.hypot(px, py)
      if (distance > farthest) { farthest = distance; index = i }
    }
    if (index > 0 && farthest > epsilon) { keep[index] = 1; stack.push([a, index], [index, b]) }
  }
  return ring.filter((_, i) => keep[i])
}

// ── What is kept on his profile ───────────────────────────────────────────

/// His place as the profile holds it, or null.
export function hometownOf(profile) {
  if (!profile?.hometown_name) return null
  return { name: profile.hometown_name, lat: profile.hometown_lat, lon: profile.hometown_lng,
           region: profile.hometown_region_id, border: profile.hometown_boundary ?? null }
}

export const hometownColumns = (place) => ({
  hometown_name: place?.name.slice(0, 80) ?? null,
  hometown_lat: place?.lat ?? null,
  hometown_lng: place?.lon ?? null,
  hometown_region_id: place?.region ?? null,
  hometown_boundary: place?.border ?? null
})
