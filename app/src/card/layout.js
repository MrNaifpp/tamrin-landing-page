/// Where a portrait sits on a card, and how far he may move it.
/// PlayerPortraitLayout.swift and PlayerCardFraming, in the same numbers: a
/// card saved on the web opens in the app placed exactly as it was left.
///
/// A rect is a share of the card: { x, y, w, h }, top down.

export const CANVAS = { width: 1600, height: 2200 }
export const FACE = { x: 0.5, y: 0.39 }

/// The face 22% of the card high, its middle on the card's axis and its chin
/// at the half.
export function alignedRect(width, height, face) {
  const scale = (CANVAS.height * 0.22) / (face.h * height)
  const w = (width * scale) / CANVAS.width, h = (height * scale) / CANVAS.height
  return { x: 0.5 - (face.x + face.w / 2) * w, y: 0.5 - (face.y + face.h) * h, w, h }
}

/// No face to go by: fill the card and let him place himself.
export function centeredRect(width, height) {
  const scale = Math.max(CANVAS.width / width, CANVAS.height / height)
  const w = (width * scale) / CANVAS.width, h = (height * scale) / CANVAS.height
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h }
}

/// He moves himself in whole clicks. What the hand felt is exactly what is
/// kept, and «back to where it was» is a place, not a guess.
export const HOME = { column: 0, row: 0, zoom: 0 }
export const COLUMNS = 6
export const ROWS = 5
export const ZOOMS = 6
export const isHome = (framing) => !framing.column && !framing.row && !framing.zoom
export const sameFraming = (a, b) => a.column === b.column && a.row === b.row && a.zoom === b.zoom

/// The portrait moved by `framing`, holding the face still while its size
/// changes, so growing never pushes his head off the card. `column` and `row`
/// may be fractions while a finger is between two clicks.
export function placedRect({ base, step }, { column, row, zoom }) {
  const scale = 1.07 ** zoom
  return {
    x: FACE.x + (base.x - FACE.x) * scale + column * step,
    y: FACE.y + (base.y - FACE.y) * scale + row * step,
    w: base.w * scale,
    h: base.h * scale
  }
}

export const FULL = { x: 0, y: 0, w: 1, h: 1 }

/// The square around his face, for a button too small to hold a whole card.
/// Returns where the full picture goes in a square of `side`.
export function headshotRect(rect, side) {
  const scale = side / (CANVAS.height * 0.44)
  const left = FACE.x * CANVAS.width - side / scale / 2, top = FACE.y * CANVAS.height - side / scale / 2
  return {
    x: (rect.x * CANVAS.width - left) * scale, y: (rect.y * CANVAS.height - top) * scale,
    w: rect.w * CANVAS.width * scale, h: rect.h * CANVAS.height * scale
  }
}

/// The square his profile picture is cut from: his face in the middle, hair
/// and collar in, and never past the edge of the picture, where there is no
/// studio left to show.
export function profileRect(rect, side) {
  const picture = { x: rect.x * CANVAS.width, y: rect.y * CANVAS.height, w: rect.w * CANVAS.width, h: rect.h * CANVAS.height }
  const reach = Math.min(CANVAS.height * 0.22 * 2.3, picture.w, picture.h)
  const clamp = (v, low, high) => Math.min(Math.max(v, low), high)
  const left = clamp(FACE.x * CANVAS.width - reach / 2, picture.x, picture.x + picture.w - reach)
  const top = clamp(FACE.y * CANVAS.height - reach / 2, picture.y, picture.y + picture.h - reach)
  const scale = side / reach
  return { x: (picture.x - left) * scale, y: (picture.y - top) * scale, w: picture.w * scale, h: picture.h * scale }
}
