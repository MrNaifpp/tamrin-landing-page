import { surface } from '../card/art.js'

/// The light of the winner's reveal (AwardLight.swift), worked out once and
/// kept as pictures: the scene only fades and moves them.
///
/// It is one light with one source, so it can only do what light does: open as
/// it falls, stop at the card, and get round it. Everything here follows from
/// two distances, how far a point is from the light's axis and how far from
/// the card's own outline.
///
/// A geometry is { size: {w, h}, source: {x, y}, sourceHalf, card: {x, y, w, h},
/// corner, fadeIn, fadeOut, spread, air }, in the scene's own points. `spread` and
/// `air` are how wide the light and the air around it take the scene to be: a
/// wide window leaves both the shape they have on a phone.

const MINT = [0.71, 0.92, 0.79], PALE = [0.90, 0.98, 0.93]
/// The air it passes through, a little warmer on one side than on the other.
const WARM = [0.27, 0.39, 0.20], COOL = [0.11, 0.38, 0.30]

const { exp, abs, max, min, pow, sqrt } = Math
const smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/// Works out one picture over `frame`, `scale` pixels to the point. `ink`
/// writes premultiplied r, g, b, a into `out`. The light is soft everywhere, so
/// it needs far fewer pixels than the screen has.
function picture(frame, scale, ink) {
  const columns = max(1, Math.round(frame.w * scale)), rows = max(1, Math.round(frame.h * scale))
  const stepX = frame.w / columns, stepY = frame.h / rows
  const canvas = surface(columns, rows), context = canvas.getContext('2d')
  const image = context.createImageData(columns, rows), data = image.data
  const out = [0, 0, 0, 0]
  let at = 0
  for (let row = 0; row < rows; row++) {
    const y = frame.y + (row + 0.5) * stepY
    let noise = (row * 7919 + 17) >>> 0
    for (let column = 0; column < columns; column++, at += 4) {
      ink(frame.x + (column + 0.5) * stepX, y, out)
      const a = out[3]
      if (a <= 0.0005) continue
      // Rounded up or down at random, never to the nearest: a glow this faint
      // has fewer steps than pixels, and they would show as rings.
      noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0
      const dither = (noise >>> 8) / (1 << 24)
      data[at] = (out[0] / a) * 255
      data[at + 1] = (out[1] / a) * 255
      data[at + 2] = (out[2] / a) * 255
      data[at + 3] = min(255, a * 255 + dither)
    }
  }
  context.putImageData(image, 0, 0)
  return { canvas, frame }
}

const inset = ({ x, y, w, h }, by) => ({ x: x - by, y: y - by, w: w + 2 * by, h: h + 2 * by })
const lit = (out, tone, toward, k, amount) => {
  for (let c = 0; c < 3; c++) out[c] = (tone[c] + (toward[c] - tone[c]) * k) * amount
  out[3] = amount
}

/// The pictures, one at a time, giving the page back between them.
export async function lightPictures(g, rest = () => new Promise((done) => setTimeout(done, 0))) {
  const { w, h } = g.size
  const spread = g.spread ?? w, air = g.air ?? spread
  const card = g.card, middle = card.x + card.w / 2
  const fadeIn = g.fadeIn ?? 0, fadeOut = g.fadeOut ?? 0
  const halfWidth = card.w / 2, halfHeight = card.h / 2
  /// How far a point is from the card's edge, measured from the card's own
  /// corner. Negative inside.
  const distance = (x, y) => {
    const qx = abs(x - halfWidth) - halfWidth + g.corner, qy = abs(y - halfHeight) - halfHeight + g.corner
    const ox = max(qx, 0), oy = max(qy, 0)
    return sqrt(ox * ox + oy * oy) + min(max(qx, qy), 0) - g.corner
  }
  const own = { x: 0, y: 0, w: card.w, h: card.h }
  /// One pixel to the point on a phone's card, and as many over a larger one.
  const fine = min(1, 400 / card.w)
  const made = {}

  // In the scene: two quiet tones in the air, and the light itself.
  const airAt = card.y + card.h * 0.3
  made.air = picture({ x: 0, y: 0, w, h }, 0.25, (x, y, out) => {
    const dy = (y - airAt) / (h * 0.4)
    const pool = (cx) => { const dx = (x - cx) / (air * 0.56); return exp(-(dx * dx + dy * dy) * 1.9) }
    const left = 0.36 * pool(middle - card.w * 0.46), right = 0.38 * pool(middle + card.w * 0.46)
    const ends = (fadeIn > 0 ? smooth(0, fadeIn, y) : 1) * (fadeOut > 0 ? 1 - smooth(h - fadeOut, h, y) : 1)
    for (let c = 0; c < 3; c++) out[c] = (WARM[c] * left + COOL[c] * right) * ends
    out[3] = (left + right) * ends
  })
  await rest()

  // Past the card's top edge it carries on behind the card for a while, so
  // what shows at the card's shoulders has no end to it.
  const endHalf = card.w * 0.46
  made.beam = picture({ x: g.source.x - spread / 2, y: 0, w: spread, h: card.y + card.h * 0.62 }, 0.5, (x, y, out) => {
    const k = max(0, (y - g.source.y) / max(1, card.y - g.source.y))
    const half = g.sourceHalf + (endHalf - g.sourceHalf) * pow(k, 1.12)
    const off = abs(x - g.source.x)
    const across = exp(-1.05 * pow(off / half, 2.3)) * (1 - smooth(spread * 0.3, spread * 0.47, off))
    const past = exp(-pow(max(0, y - card.y) / (card.h * 0.34), 1.5)) * (1 - smooth(card.y + card.h * 0.3, card.y + card.h * 0.58, y))
    const amount = across * past * (0.8 + 0.2 * min(1, k)) * (fadeIn > 0 ? smooth(0, fadeIn, y) : 1)
    lit(out, MINT, PALE, amount, 0.92 * amount)
  })
  await rest()

  // On the card: what gets round it, strongest on the edge it strikes.
  const rimMargin = 120
  made.rim = picture(inset(own, rimMargin), fine, (x, y, out) => {
    const d = max(0, distance(x, y)), down = min(1, max(0, y / card.h))
    const amount = d > rimMargin ? 0 : (0.8 * exp(-pow(down * 1.5, 1.2)) + 0.2) * exp(-pow(d / (20 + 24 * down), 1.12))
      * (1 - smooth(rimMargin * 0.55, rimMargin * 0.98, d))
    lit(out, MINT, PALE, amount * 0.6, 0.86 * amount)
  })
  await rest()

  // The wide, faint glow it rests in once the rim has sunk.
  const haloMargin = 170
  made.halo = picture(inset(own, haloMargin), 0.5, (x, y, out) => {
    const d = max(0, distance(x, y))
    const strength = (1 - 0.62 * min(1, max(0, (y + 60) / (card.h + 60)))) * (1 - smooth(haloMargin * 0.45, haloMargin * 0.98, d))
    const near = 0.2 * exp(-pow(d / 26, 1.2)) * strength, far = 0.2 * exp(-pow(d / 74, 1.3)) * strength
    for (let c = 0; c < 3; c++) out[c] = PALE[c] * near + MINT[c] * far
    out[3] = near + far
  })
  await rest()

  // Standing in front of the card before it is lit, and creeping in over its
  // edges.
  made.haze = picture(own, fine, (x, y, out) => {
    const d = distance(x, y), down = y / card.h
    const fallen = 0.6 * exp(-pow(down * 1.9, 1.35))
    const edge = 0.4 * exp(-max(0, -d) / 9) * (0.85 * exp(-pow(down * 1.5, 1.2)) + 0.15)
    lit(out, MINT, MINT, 0, min(0.9, fallen + edge) * (1 - smooth(-0.7, 0.7, d)))
  })

  // The light comes from above, so the card's shadow is under it.
  const drop = 26, shadowMargin = 90
  made.shadow = picture({ ...inset(own, shadowMargin), y: drop - shadowMargin }, 0.5, (x, y, out) => {
    out[0] = out[1] = out[2] = 0
    out[3] = 0.34 * (1 - smooth(-46, 74, distance(x, y - drop)))
  })
  return made
}
