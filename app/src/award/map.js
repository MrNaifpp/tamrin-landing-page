import { inRings, loadRegions, regionAt, regionLabel } from '../places.js'
import { clamp } from './reveal.js'

/// The reveal's first stage: SaudiRegionMap.swift and WalkoutMapStage.swift.
/// Everything is filled, nothing is outlined: the country a faint shape on the
/// dark, his area a brighter one inside it, and the camera closing in until that
/// area fills the shot. His place's own border is lit when it was found, the
/// village's outline or the governorate it is in, else the region it falls in.
///
/// Borders © OpenStreetMap contributors, ODbL.

/// The one projection everything here goes through (Web Mercator, 0…1), so a
/// place's border sits exactly where the country's outline says it is.
function project([lon, lat]) {
  const turn = (Math.min(85.05, Math.max(-85.05, lat)) * Math.PI) / 180
  return [(lon + 180) / 360, (1 - Math.log(Math.tan(turn) + 1 / Math.cos(turn)) / Math.PI) / 2]
}

function shape(rings) {
  const drawn = rings.map((ring) => ring.map(project)).filter((ring) => ring.length > 2)
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const ring of drawn) for (const [x, y] of ring) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y) }
  return right > left && bottom > top ? { rings: drawn, x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top } : null
}

let country = null
const loadCountry = async () => (country ??= shape((await loadRegions()).country))

/// Where the map lands for a player, or null when there is nowhere to land and
/// the reveal goes without one.
export async function walkoutPlace(player) {
  const from = player.hometown
  const region = (from && (from.regionId ?? await regionAt(from.latitude, from.longitude))) || player.regionId
  const area = (await loadRegions()).regions.find((each) => each.id === region)
  if (!area || !await loadCountry()) return null
  const label = regionLabel(region)
  if (!from) return { title: label, subtitle: null, area: shape(area.rings), isBorder: false }
  const border = from.boundary?.polygons?.length && belongs(from.boundary, from) ? shape(from.boundary.polygons.flat()) : null
  return {
    title: from.name,
    // «الرياض» under «الرياض», or «مكة المكرمة» under «مكة», says one name twice.
    subtitle: !from.name.includes(label) && !label.includes(from.name) ? label : null,
    area: border ?? shape(area.rings),
    isBorder: Boolean(border)
  }
}

/// A border that was looked up for another place is no border of his: it holds
/// the place, or passes within five kilometres of it.
function belongs({ polygons }, { latitude, longitude }) {
  if (inRings(polygons.flat(), longitude, latitude)) return true
  const km = 111.2, across = km * Math.cos((latitude * Math.PI) / 180)
  return polygons.some(([outline]) => outline?.some(([lon, lat]) => Math.hypot((lon - longitude) * across, (lat - latitude) * km) <= 5))
}

// ── The camera ────────────────────────────────────────────────────────────

const fit = (area, size, fill) => ({ x: area.x, y: area.y, scale: Math.min((size.w * fill) / Math.max(area.w, 1e-6), (size.h * fill) / Math.max(area.h, 1e-6)) })

/// From the whole country to the place. A border is fitted whatever its size,
/// to about two thirds of the shot. A region is fitted up to six times the
/// country's shot, so a small one is not blown up past what its outline holds.
function shot(place, size, zoom) {
  const wide = fit(country, size, 0.88)
  if (!place) return wide
  if (place.isBorder) {
    // A village can be a thousand times the country's shot. The scale grows by
    // the same factor every step, so the dive reads evenly, and the place
    // travels to the middle in a straight line at an even pace.
    const close = fit(place.area, size, 0.66)
    const scale = wide.scale * (close.scale / wide.scale) ** zoom
    const left = (wide.scale * (1 - zoom)) / scale
    return { x: close.x - (close.x - wide.x) * left, y: close.y - (close.y - wide.y) * left, scale }
  }
  const scale = Math.min(wide.scale * 6, fit(place.area, size, 0.78).scale)
  const now = wide.scale + (scale - wide.scale) * zoom
  const mix = (a, b) => (a * wide.scale + (b * scale - a * wide.scale) * zoom) / now
  return { x: mix(wide.x, place.area.x), y: mix(wide.y, place.area.y), scale: now }
}

/// How loud it is, all of it white on the ground. Low on purpose: the map is
/// where he is from, not what the scene is about. With nothing lit on it the
/// country is all there is to see.
const LAND = 0.06, LAND_ALONE = 0.14, AREA = 0.28

/// Draws the map at one moment of its dive, 0…1. `size` is the frame it is
/// fitted to, `down` points from the canvas's top, at `ratio` pixels to the
/// point; what runs past the frame is drawn as far as the canvas goes. A map is
/// geography, not reading order.
export function drawMap(context, place, size, ratio, zoom, down = 0) {
  const camera = shot(place, size, zoom)
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, context.canvas.width, context.canvas.height)
  context.setTransform(ratio, 0, 0, ratio, 0, down * ratio)
  const trace = (rings) => {
    context.beginPath()
    for (const ring of rings) {
      ring.forEach(([x, y], i) => context[i ? 'lineTo' : 'moveTo'](size.w / 2 + (x - camera.x) * camera.scale, size.h / 2 + (y - camera.y) * camera.scale))
      context.closePath()
    }
  }
  // Close in, the country's coarse outline would show its corners next to a
  // fine border, so it fades out on the way.
  const near = camera.scale / fit(country, size, 0.88).scale
  const land = near <= 6 ? 1 : clamp(1 - Math.log(near / 6) / Math.log(4))
  if (land > 0) {
    trace(country.rings)
    context.fillStyle = `rgba(255,255,255,${(place ? LAND : LAND_ALONE) * land})`
    context.fill()
  }
  if (!place) return
  trace(place.area.rings)
  context.fillStyle = `rgba(255,255,255,${AREA})`
  context.fill('evenodd')
}

/// The map is there as it is from its first frame, and leaves the way a lens
/// loses focus: a little larger, soft, then gone. Its words arrive as the camera
/// does.
export const mapLook = (appear, dissolve) => ({ opacity: appear * (1 - dissolve), scale: 1 + 0.06 * dissolve, blur: 12 * dissolve })
/// The country's own outline, without which there is no map to draw.
export const mapReady = () => loadCountry()
export const warmMap = () => { loadCountry().catch(() => {}) }
