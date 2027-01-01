import { surface } from './art.js'
import { openImage } from './picture.js'
import { FACE, COLUMNS, ROWS, ZOOMS, HOME, placedRect } from './layout.js'

/// Which of his portraits a published card wears, and where he had put it.
///
/// The server keeps his card as a finished picture and his portraits as they
/// were made; which of them it is, and how far he moved it, stays on the device
/// that made the card. Another device reads it off the pictures themselves: a
/// portrait laid on the card where it came from is the same picture, point for
/// point, and laid anywhere else, or any other portrait, it is not.

/// The card is looked at small: first as a few hundred points, to find the
/// place among all he could have moved it to, then whole, to settle it.
const COARSE = 80, FINE = 200
const RATIO = 11 / 8
const ZOOM = 1.07
/// The most two drawings of one portrait differ by, out of 255: they measure 2
/// to 4. The same portrait leaned by a degree or two measures 8, and another
/// try at one photo far more.
const SAME = 6
/// How far a colour is from nothing at all.
const NOTHING = 110

const pixelsOf = (width, height, draw) => {
  const context = surface(width, height).getContext('2d', { willReadFrequently: true })
  context.imageSmoothingQuality = 'high'
  draw(context)
  return context.getImageData(0, 0, width, height).data
}

/// How far two small pictures are from each other: by how much the colours
/// differ where both have him, and the whole way where only one does. His
/// outline is cut a little differently on each device, so the rim counts for
/// what it covers and no more. A portrait that could not be cut out is asked
/// about inside the card's outline only.
function distance(card, drawn, isCut) {
  let sum = 0, area = 0
  for (let i = 0; i < card.length; i += 4) {
    const p = card[i + 3] / 255, q = drawn[i + 3] / 255
    const most = isCut ? Math.max(p, q) : p
    if (most < 0.02) continue
    const both = Math.min(p, q)
    const colour = (Math.abs(card[i] - drawn[i]) + Math.abs(card[i + 1] - drawn[i + 1]) + Math.abs(card[i + 2] - drawn[i + 2])) / 3
    sum += both * colour + (most - both) * NOTHING
    area += most
  }
  return area ? sum / area : 255
}

/// The few hundred points of the card that are asked about at every place.
function pointsOf(card, width, height) {
  const inside = [], outside = []
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1 + (y >> 1) % 2; x < width - 1; x += 2) {
      const i = (y * width + x) * 4, at = [(x + 0.5) / width, (y + 0.5) / height]
      if (card[i + 3] > 240) inside.push([...at, card[i], card[i + 1], card[i + 2]])
      else if (card[i + 3] < 8) outside.push(at)
    }
  }
  return { inside, outside }
}

/// The best of every place he could have moved this portrait to.
function roughly({ inside, outside }, { data, width, height, isCut }, shot) {
  let least = Infinity, best = null
  const clear = isCut ? outside : []
  // One further on every side: the device that made the card found his face
  // for itself, and may have started a little off from here.
  for (let zoom = -ZOOMS - 1; zoom <= ZOOMS + 1; zoom++) {
    for (let row = -ROWS - 1; row <= ROWS + 1; row++) {
      for (let column = -COLUMNS - 1; column <= COLUMNS + 1; column++) {
        const rect = placedRect(shot, { column, row, zoom })
        const across = width / rect.w, down = height / rect.h
        const at = (x, y) => {
          const px = Math.floor((x - rect.x) * across), py = Math.floor((y - rect.y) * down)
          return px < 0 || py < 0 || px >= width || py >= height ? -1 : (py * width + px) * 4
        }
        let off = 0
        for (let n = 0; n < inside.length && off < least; n++) {
          const [x, y, r, g, b] = inside[n], i = at(x, y)
          off += i < 0 || data[i + 3] < 128 ? NOTHING : (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b)) / 3
        }
        for (let n = 0; n < clear.length && off < least; n++) {
          const i = at(clear[n][0], clear[n][1])
          if (i >= 0 && data[i + 3] > 127) off += NOTHING
        }
        if (off < least) { least = off; best = rect }
      }
    }
  }
  return { rect: best, off: least / inside.length }
}

/// From there to the very place, in steps that halve until they are a tenth of
/// a point on the card as he sees it.
function settle(card, height, image, isCut, rect) {
  const aspect = rect.h / rect.w
  // By the middle of the card's face and by size, which are free of each other.
  const u = (FACE.x - rect.x) / rect.w, v = (FACE.y - rect.y) / rect.h
  const place = ({ x, y, w }) => ({ x: x - u * w, y: y - v * w * aspect, w, h: w * aspect })
  const at = (spot) => {
    const { x, y, w, h } = place(spot)
    return distance(card, pixelsOf(FINE, height, (context) => context.drawImage(image, x * FINE, y * height, w * FINE, h * height)), isCut)
  }
  let now = { x: FACE.x, y: FACE.y, w: rect.w }, off = at(now)
  for (let step = 0.012; step > 0.0004; step /= 2) {
    for (let moved = true, turns = 0; moved && turns < 8; turns++) {
      moved = false
      for (const [dx, dy, dw] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const next = { x: now.x + dx * step, y: now.y + dy * step, w: now.w * (1 + dw * step) }
        const far = at(next)
        if (far < off) { now = next; off = far; moved = true }
      }
    }
  }
  return { off, rect: place(now) }
}

/// That place in the clicks he moves himself by, with the portrait's own start
/// shifted by what is left over, so his card opens exactly as it is.
///
/// The app and the site find a face a few hundredths apart. A card he never
/// moved in the app is then a click off from here; it is where he left it all
/// the same, so that place becomes its start.
export function framingOf(rect, { base, step }) {
  const whole = (value, most) => Math.min(Math.max(Math.round(value), -most), most) || 0
  const size = Math.log(rect.w / base.w) / Math.log(ZOOM)
  const zoom = whole(size, ZOOMS), scale = ZOOM ** zoom
  // Where the middle of the card's face stands on the portrait as it starts.
  const u = (FACE.x - base.x) / base.w, v = (FACE.y - base.y) / base.h
  const x = rect.x + u * rect.w - FACE.x, y = rect.y + v * rect.h - FACE.y
  const column = whole(x / step, COLUMNS), row = whole(y / step, ROWS)
  const isExact = Math.abs(size - zoom) < 0.15 && Math.abs(x / step - column) < 0.15 && Math.abs(y / step - row) < 0.15
  if (!isExact && Math.abs(size) < 1.5 && Math.abs(x) < step && Math.abs(y) < step) return { framing: HOME, base: rect }
  const w = rect.w / scale, h = rect.h / scale
  return {
    framing: { column, row, zoom },
    base: { x: FACE.x - u * w + (x - column * step) / scale, y: FACE.y - v * h + (y - row * step) / scale, w, h }
  }
}

/// A published card, made ready to be asked about.
export async function cardToMatch(blob) {
  const { image, close } = await openImage(blob)
  try {
    const coarse = Math.round(COARSE * RATIO), fine = Math.round(FINE * RATIO)
    const drawn = (width, height) => pixelsOf(width, height, (context) => context.drawImage(image, 0, 0, width, height))
    return { blob, points: pointsOf(drawn(COARSE, coarse), COARSE, coarse), card: drawn(FINE, fine), height: fine }
  } finally { close() }
}

/// How the card wears this portrait: { off, framing, base }, and no framing
/// when it does not. `image` is the portrait as it stands on a card, `shot` its
/// { base, step }.
export function wornAs({ points, card, height }, image, shot) {
  if (points.inside.length < 40) return { off: 255 }
  const full = { width: image.naturalWidth || image.width, height: image.naturalHeight || image.height }
  // As fine as the card is when it is asked about a point at a time.
  const width = Math.max(16, Math.round(Math.min(full.width, COARSE * shot.base.w * 1.5)))
  const tall = Math.round((width * full.height) / full.width)
  const data = pixelsOf(width, tall, (context) => context.drawImage(image, 0, 0, width, tall))
  const isCut = data.some((value, i) => i % 4 === 3 && value < 128)
  const near = roughly(points, { data, width, height: tall, isCut }, shot)
  // Nothing like it from any place.
  if (near.off > 40) return { off: near.off }
  const { off, rect } = settle(card, height, image, isCut, near.rect)
  return off <= SAME ? { off, ...framingOf(rect, shot) } : { off }
}
