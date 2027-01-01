import { cutOut } from './cutout.js'
import { findFace } from './face.js'

/// One portrait, lifted off its studio and measured: { pixels, face }.
/// `pixels` is null when his outline could not be told from what is behind
/// him, and the portrait is then used as it came.
export function lift(source, width, height) {
  if (isCut(source, width, height)) {
    const { outline, w, h, step } = outlineOf(source, width, height)
    return { pixels: null, face: findFace(onWhite(source), width, height, outline, w, h, step) }
  }
  const cut = cutOut(source, width, height)
  if (!cut.ok) return { pixels: null, face: null }
  return {
    pixels: cut.pixels,
    face: findFace(source, width, height, cut.outline, cut.outlineWidth, cut.outlineHeight, cut.step)
  }
}

/// A card that was already published comes back with nothing behind him.
function isCut(source, width, height) {
  const corners = [0, width - 1, Math.floor(height / 4) * width, Math.floor(height / 4) * width + width - 1]
  return corners.filter((i) => source[i * 4 + 3] < 16).length >= 3
}

function outlineOf(source, width, height) {
  const step = Math.max(width, height) / 384
  const w = Math.round(width / step), h = Math.round(height / step)
  const outline = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = Math.min(height - 1, Math.floor((y + 0.5) * step)) * width + Math.min(width - 1, Math.floor((x + 0.5) * step))
      outline[y * w + x] = source[at * 4 + 3] > 127 ? 1 : 0
    }
  }
  return { outline, w, h, step }
}

/// The face finder reads light, and a clear pixel has none of its own.
function onWhite(source) {
  const out = new Uint8ClampedArray(source.length)
  for (let i = 0; i < source.length; i += 4) {
    const a = source[i + 3] / 255
    for (let c = 0; c < 3; c++) out[i + c] = source[i + c] * a + 245 * (1 - a)
    out[i + 3] = 255
  }
  return out
}
