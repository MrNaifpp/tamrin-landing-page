import { portraitOf, surface } from './art.js'
import { drawable } from '../drawable.js'
import { CANVAS, FULL, alignedRect, centeredRect, headshotRect, profileRect } from './layout.js'

/// Opening photos, and getting a portrait ready to stand on a card.

/// What the app keeps a profile picture at (AvatarImage.swift).
export const AVATAR = { side: 512, quality: 0.8 }
const LARGEST_FILE = 25 * 1024 * 1024

/// A file as an image, the right way up: browsers apply the photo's own
/// rotation themselves when it goes through an <img>.
export async function openImage(blob) {
  const url = URL.createObjectURL(blob)
  const image = new Image()
  image.decoding = 'async'
  image.src = url
  try {
    await drawable(image)
  } catch {
    URL.revokeObjectURL(url)
    throw new Error('unreadable picture')
  }
  return { image, url, close: () => URL.revokeObjectURL(url) }
}

export const encode = (canvas, type, quality) => new Promise((resolve, reject) =>
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('unencodable picture'))), type, quality))

function paper(width, height, color = '#fff') {
  const canvas = surface(width, height)
  const context = canvas.getContext('2d')
  context.fillStyle = color
  context.fillRect(0, 0, width, height)
  context.imageSmoothingQuality = 'high'
  return { canvas, context }
}

/// His photo as it is sent: 1600 points at most, a JPEG, and without where and
/// when it was taken, which the camera writes into the file and a canvas
/// leaves behind.
export async function photoToSend(file) {
  if (!file || file.size > LARGEST_FILE) throw new Error('oversized picture')
  const { image, close } = await openImage(file)
  try {
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight))
    const { canvas, context } = paper(Math.round(image.naturalWidth * scale), Math.round(image.naturalHeight * scale))
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await encode(canvas, 'image/jpeg', 0.85)
  } finally { close() }
}

/// A photo he picked for his profile, cut to the square he framed.
/// `crop` is that square in the photo's own points; without one it is the
/// middle of the photo.
export async function avatarFrom(image, crop) {
  const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height
  const side = Math.min(width, height)
  const from = crop ?? { x: (width - side) / 2, y: (height - side) / 2, side }
  const out = Math.min(AVATAR.side, Math.round(from.side))
  const { canvas, context } = paper(out, out)
  context.drawImage(image, from.x, from.y, from.side, from.side, 0, 0, out, out)
  return encode(canvas, 'image/jpeg', AVATAR.quality)
}

// ── Off the page's thread ─────────────────────────────────────────────────

let worker = null, without = false, asked = 0
const waiting = new Map()

function lifter() {
  if (worker || without) return worker
  try {
    worker = new Worker(new URL('./lift.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id) }
    // A browser that will not start it (modules in workers came late to some)
    // does the same sums on the page.
    worker.onerror = () => {
      without = true
      worker = null
      for (const answer of waiting.values()) answer({ failed: 'worker' })
      waiting.clear()
    }
  } catch { without = true }
  return worker
}

async function lift(source, width, height) {
  const helper = lifter()
  if (helper) {
    const answer = await new Promise((resolve) => {
      const id = ++asked
      waiting.set(id, resolve)
      helper.postMessage({ id, source, width, height })
    })
    if (!answer.failed) return answer
  }
  return (await import('./lift.js')).lift(source, width, height)
}

// ── Portraits ─────────────────────────────────────────────────────────────

/// A generated portrait made ready: lifted off its studio, placed by the face,
/// and his profile picture cut from it while the studio is still behind him.
export async function shotFrom(blob) {
  const { image, close } = await openImage(blob)
  try {
    const width = image.naturalWidth, height = image.naturalHeight
    const canvas = surface(width, height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(image, 0, 0)
    const { pixels, face } = await lift(context.getImageData(0, 0, width, height).data, width, height)
    const base = face ? alignedRect(width, height, face) : centeredRect(width, height)
    const photo = await profilePhoto(image, base)
    if (pixels) context.putImageData(new ImageData(pixels, width, height), 0, 0)
    // With no face to go by it may start well off, so a click covers more.
    return { cut: await encode(canvas, 'image/png'), photo, base, step: face ? 0.03 : 0.05 }
  } finally { close() }
}

/// A finished card portrait, already placed on the whole canvas: all there is
/// of a card when the portraits themselves are gone.
export async function shotFromCard(blob) {
  const { image, close } = await openImage(blob)
  try {
    const width = image.naturalWidth, height = image.naturalHeight
    const context = surface(width, height).getContext('2d', { willReadFrequently: true })
    context.drawImage(image, 0, 0)
    const { face } = await lift(context.getImageData(0, 0, width, height).data, width, height)
    const photo = await profilePhoto(image, face ? alignedRect(width, height, face) : centeredRect(width, height))
    return { cut: blob, photo, base: FULL, step: 0.03 }
  } finally { close() }
}

/// His portrait as a profile picture: a square with his face in the middle.
/// One already cut out gets a ground like the studio it came from.
async function profilePhoto(image, rect) {
  const { side, quality } = AVATAR
  const { canvas, context } = paper(side, side)
  const light = context.createRadialGradient(side / 2, side * 0.42, 0, side / 2, side * 0.42, side * 0.75)
  light.addColorStop(0, '#f7f7f7')
  light.addColorStop(1, '#d6d6d6')
  context.fillStyle = light
  context.fillRect(0, 0, side, side)
  const at = profileRect(rect, side)
  context.drawImage(image, at.x, at.y, at.w, at.h)
  return encode(canvas, 'image/jpeg', quality)
}

/// The portrait at the size of a button, where a whole card would be too small
/// to tell apart. On the card's own ground.
export function headshot(portrait, rect, side = 168) {
  const { canvas, context } = paper(side, side, '#f5f5f5')
  const at = headshotRect(rect, side)
  context.drawImage(portrait.image, at.x, at.y, at.w, at.h)
  return canvas.toDataURL('image/jpeg', 0.86)
}

/// The portrait where he placed it, on the card's whole canvas with nothing
/// behind it: what his teammates' phones draw.
export function placed(portrait, rect, width) {
  const height = Math.round((width * CANVAS.height) / CANVAS.width)
  const canvas = surface(width, height)
  const context = canvas.getContext('2d')
  context.imageSmoothingQuality = 'high'
  context.drawImage(portrait.image, rect.x * width, rect.y * height, rect.w * width, rect.h * height)
  return encode(canvas, 'image/png')
}

/// A kept picture ready to draw. The url lives as long as the page does.
export async function openPortrait(blob) {
  const { image, url } = await openImage(blob)
  return portraitOf(image, url)
}
