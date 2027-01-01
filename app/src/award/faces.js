import { CARD, CARD_SHAPE, PANEL_SHAPE, letteringPicture, shadePicture, surface } from '../card/art.js'
import { FULL } from '../card/layout.js'

/// The winner's card before and after its light, drawn once each: PlayerCardView
/// in its `award` and `unlit` finishes, and MatchAwardCardGround. It is the very
/// card he made, in another finish: the portrait, the panel and every word stand
/// where he knows them.

const GREEN = '#18b44c'

/// The rising arrow engraved in the card, in the card's own units, and its left
/// side alone, from the foot of the shaft up and out to the tip.
export const ARROW = { x: 49.51, y: 40.37, w: 271.17, h: 270.43 }
export const ARROW_SIDE = [[103.26, 355.019], [103.26, 196.194], [0, 196.194], [178, 0]]
  .map(([x, y]) => [(x * ARROW.w) / 356, (y * ARROW.h) / 355.019])

function arrowPath() {
  const path = new Path2D()
  ARROW_SIDE.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo'](ARROW.x + x, ARROW.y + y))
  for (const [x, y] of ARROW_SIDE.slice(0, -1).reverse()) path.lineTo(ARROW.x + ARROW.w - x, ARROW.y + y)
  path.closePath()
  return path
}

/// A sheet of the card's shape to draw on, in the card's own units, with a
/// little clear room around it: a layer turned in space has a jagged edge where
/// its picture is cut.
export const MARGIN = 2
function sheet(width, scale) {
  const canvas = surface(Math.round((width + 2 * MARGIN) * scale), Math.round(((width * CARD.height) / CARD.width + 2 * MARGIN) * scale))
  const context = canvas.getContext('2d')
  context.scale(scale, scale)
  context.translate(MARGIN, MARGIN)
  context.scale(width / CARD.width, width / CARD.width)
  context.imageSmoothingQuality = 'high'
  return { canvas, context, unit: (scale * width) / CARD.width }
}

const figure = (context, portrait, rect, unit = 0) => {
  if (!portrait) return
  context.save()
  if (unit) { context.shadowColor = 'rgba(0,0,0,.05)'; context.shadowBlur = 69.5 * unit; context.shadowOffsetY = 4.635 * unit }
  context.drawImage(portrait.image, rect.x * CARD.width, rect.y * CARD.height, rect.w * CARD.width, rect.h * CARD.height)
  context.restore()
}

/// A player with no portrait is a shape where one would be.
const NOBODY = new Path2D('M185 118c33 0 58 27 58 62s-25 66-58 66-58-31-58-66 25-62 58-62zM185 262c70 0 126 40 126 92v30H59v-30c0-52 56-92 126-92z')

/// Everything behind the panel: green falling to white, the arrow, and him.
function ground(context, portrait, rect, unit) {
  const fall = context.createLinearGradient(0, 0, 0, CARD.height)
  fall.addColorStop(0, GREEN)
  fall.addColorStop(1, '#fff')
  context.fillStyle = fall
  context.fillRect(-1, -1, CARD.width + 2, CARD.height + 2)

  const arrow = arrowPath()
  context.save()
  context.clip(arrow)
  context.fillStyle = 'rgba(24,180,76,.15)'
  context.fillRect(0, 0, CARD.width, CARD.height)
  // Pressed in: the shadow of everything that is not the arrow falls on it.
  const around = new Path2D()
  around.rect(-400, -400, CARD.width + 800, CARD.height + 800)
  around.addPath(arrow)
  context.shadowColor = 'rgba(0,0,0,.25)'
  context.shadowBlur = 8.66 * unit
  context.shadowOffsetY = 2.166 * unit
  context.fillStyle = '#000'
  context.fill(around, 'evenodd')
  context.restore()

  figure(context, portrait, rect, unit)
}

/// The ground and him in front of it as the panel's glass shows them: out of
/// focus, and solid to the card's very edge, whose colours go on past it.
function glass(portrait, rect) {
  const w = 93, h = 128, sigma = (46.353 * w) / CARD.width
  const canvas = surface(w, h), context = canvas.getContext('2d', { willReadFrequently: true })
  context.scale(w / CARD.width, h / CARD.height)
  ground(context, portrait, rect, w / CARD.width)
  const image = context.getImageData(0, 0, w, h)
  const size = Math.max(3, 2 * Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2) + 1), reach = (size - 1) / 2
  const run = (from, to, count, lines, step, line) => {
    for (let l = 0; l < lines; l++) {
      const at = (i) => from[l * line + Math.min(count - 1, Math.max(0, i)) * step]
      let sum = 0
      for (let i = -reach; i <= reach; i++) sum += at(i)
      for (let i = 0; i < count; i++) {
        to[l * line + i * step] = sum / size
        sum += at(i + reach + 1) - at(i - reach)
      }
    }
  }
  for (let c = 0; c < 3; c++) {
    let plane = Float32Array.from({ length: w * h }, (_, p) => image.data[p * 4 + c]), other = new Float32Array(w * h)
    for (let pass = 0; pass < 3; pass++) { run(plane, other, w, h, 1, w); run(other, plane, h, w, w, 1) }
    for (let p = 0; p < w * h; p++) image.data[p * 4 + c] = plane[p]
  }
  for (let p = 0; p < w * h; p++) image.data[p * 4 + 3] = 255
  context.putImageData(image, 0, 0)
  return canvas
}

/// The finished card without its writing.
function lit(portrait, rect, width, scale) {
  const { canvas, context, unit } = sheet(width, scale)
  context.clip(new Path2D(CARD_SHAPE))
  ground(context, portrait, rect, unit)
  if (!portrait) { context.fillStyle = 'rgba(255,255,255,.2)'; context.fill(NOBODY) }
  // The panel stands a little off the card. Its own fill is half as solid as
  // the grey card's, so its shadow is half as dark.
  context.globalAlpha = 0.5
  context.drawImage(shadePicture(), 0, 0, CARD.width, CARD.height)
  context.globalAlpha = 1
  context.clip(new Path2D(PANEL_SHAPE))
  context.drawImage(glass(portrait, rect), 0, 0, CARD.width, CARD.height)
  context.fillStyle = 'rgba(16,145,59,.4)'
  context.fillRect(0, 0, CARD.width, CARD.height)
  return canvas
}

/// Him and the panel in front of him, both nearly dark, with no ground of their
/// own so the light behind him shows.
function unlit(portrait, rect, width, scale) {
  const { canvas, context } = sheet(width, scale)
  context.clip(new Path2D(CARD_SHAPE))
  if (portrait) {
    figure(context, portrait, rect)
    context.globalCompositeOperation = 'multiply'
    context.fillStyle = 'rgb(26,40,31)'
    context.fillRect(0, 0, CARD.width, CARD.height)
    // Multiplying also filled what was clear. His own outline takes that back.
    context.globalCompositeOperation = 'destination-in'
    figure(context, portrait, rect)
    context.globalCompositeOperation = 'source-over'
  } else {
    context.fillStyle = 'rgba(26,40,31,.8)'
    context.fill(NOBODY)
  }
  context.fillStyle = 'rgb(16,31,21)'
  context.fill(new Path2D(PANEL_SHAPE))
  return canvas
}

/// His own outline in one pale tone, a hair higher than he is: what the light
/// above and behind him catches of his hair, his shoulders and the panel's top.
function outline(dark, scale) {
  const tone = surface(dark.width, dark.height), ink = tone.getContext('2d')
  ink.drawImage(dark, 0, 0)
  ink.globalCompositeOperation = 'source-in'
  ink.fillStyle = 'rgb(204,247,222)'
  ink.fillRect(0, 0, tone.width, tone.height)
  const canvas = surface(dark.width, dark.height), context = canvas.getContext('2d')
  for (const [up, amount] of [[2.4, 0.22], [1, 0.62]]) { context.globalAlpha = amount; context.drawImage(tone, 0, -up * scale) }
  return canvas
}

/// The card's own shape in one paint, top to bottom.
function plain(width, scale, ...stops) {
  const { canvas, context } = sheet(width, scale)
  const fall = context.createLinearGradient(0, 0, 0, CARD.height)
  stops.forEach((each, i) => fall.addColorStop(i / Math.max(1, stops.length - 1), each))
  context.fillStyle = fall
  context.fill(new Path2D(CARD_SHAPE))
  return canvas
}

/// What the reveal moves of the card, `width` points across at `scale` pixels to
/// the point, each with MARGIN around it: the finished card and its writing, him
/// unlit and his outline, the dark he stands in, and the light falling on it all.
export async function awardFaces(card, portrait, width, scale, rect = FULL) {
  const words = await letteringPicture({ ...card, award: true, change: null }, width * scale)
  const letters = sheet(width, scale)
  letters.context.drawImage(words, 0, 0, CARD.width, CARD.height)
  const dark = unlit(portrait, rect, width, scale)
  return {
    lit: lit(portrait, rect, width, scale), letters: letters.canvas,
    unlit: dark, outline: outline(dark, scale),
    // The award's green with the light gone.
    dark: plain(width, scale, 'rgb(20,40,29)', 'rgb(13,25,18)'),
    glare: plain(width, 1, 'rgb(235,255,242)')
  }
}
