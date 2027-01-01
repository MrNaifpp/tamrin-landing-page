import { DIRECTION, t } from '../words.js'
import { CARD_RATIO, drawCard, surface } from './art.js'
import { encode } from './picture.js'

/// His card as a picture to send: PlayerCardSharing.swift. The card alone on a
/// solid dark ground, signed small at the foot, each at the size the place it
/// is going to shows whole.

export const DESTINATIONS = [
  { key: 'instagram', title: t('إنستجرام'), caption: t('إنستجرام'), width: 1080, height: 1350 },
  { key: 'story', title: t('ستوري إنستجرام'), caption: t('ستوري'), width: 1080, height: 1920, story: true },
  { key: 'snapchat', title: t('ستوري سناب'), caption: t('سناب'), width: 1080, height: 1920, story: true },
  { key: 'whatsapp', title: t('واتساب'), caption: t('واتساب'), width: 1080, height: 1080 }
]

async function picture({ width, height, story }, card, portrait, rect) {
  // A story's top and bottom belong to the app showing it.
  const foot = story ? 270 : height * 0.05
  const clear = story ? 380 : foot + 86
  const wide = Math.min(width * 0.78, (height - 2 * clear) * CARD_RATIO)
  const canvas = surface(width, height)
  const context = canvas.getContext('2d')
  context.fillStyle = '#1a1a1a'
  context.fillRect(0, 0, width, height)
  await drawCard(context, (width - wide) / 2, (height - wide / CARD_RATIO) / 2, wide, card, portrait, rect)
  context.font = "500 30px 'Thmanyah Sans'"
  context.fillStyle = 'rgba(255,255,255,.5)'
  context.textAlign = 'center'
  context.direction = DIRECTION
  context.textBaseline = 'alphabetic'
  context.fillText(t('من تطبيق تمرين'), width / 2, height - foot - 12)
  return encode(canvas, 'image/png')
}

/// Every picture, drawn ahead of the press: a browser opens its share sheet
/// only straight from a touch, and would refuse one that waited on a drawing.
export function cardPictures(card, portrait, rect) {
  const drawn = new Map()
  const sizeOf = ({ width, height }) => `${width}x${height}`
  const draw = (destination) => {
    const size = sizeOf(destination)
    if (!drawn.has(size)) {
      const work = { ready: null }
      work.done = picture(destination, card, portrait, rect).then((blob) => (work.ready = blob))
      work.done.catch(() => drawn.delete(size))
      drawn.set(size, work)
    }
    return drawn.get(size)
  }
  return {
    async prepare() { for (const destination of DESTINATIONS) await draw(destination).done.catch(() => {}) },
    of: (destination) => draw(destination)
  }
}

export const canShareFiles = () => {
  try { return Boolean(navigator.canShare?.({ files: [new File([''], 'card.png', { type: 'image/png' })] })) } catch { return false }
}

/// 'shared', 'saved' to the device where there is no share sheet, 'closed' when
/// he changed his mind, or 'again' when the browser wants a fresh touch.
export async function send(blob, destination) {
  const file = new File([blob], `tamrin-card-${destination.key}.png`, { type: 'image/png' })
  if (canShareFiles()) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (failure) {
      if (failure?.name === 'AbortError') return 'closed'
      if (failure?.name === 'NotAllowedError') return 'again'
      throw failure
    }
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 20_000)
  return 'saved'
}

/// The marks, drawn in line so the four read as one set.
export const GLYPHS = {
  instagram: '<rect x="2.6" y="2.6" width="18.8" height="18.8" rx="5.6"/><circle cx="12" cy="12" r="4.4"/><circle cx="16.9" cy="7.1" r="1.45" fill="currentColor" stroke="none"/>',
  story: '<rect x="2.6" y="2.6" width="18.8" height="18.8" rx="5.6"/><circle cx="12" cy="12" r="4.4"/><circle cx="16.9" cy="7.1" r="1.45" fill="currentColor" stroke="none"/>',
  snapchat: '<path d="M12 1.7C15.1 1.7 17 3.8 17 7.2C17 8.2 17 9.1 17 10.1C17 10.8 18.7 10.6 19.2 11.3C19.7 12 18.2 12.5 17.5 13C18.2 15.1 20.6 16.6 22.3 17.3C22.1 18.2 19.9 18.2 19 19C18.5 20.4 17 19.7 15.8 20.2C14.6 20.6 13.9 22.3 12 22.3C10.1 22.3 9.4 20.6 8.2 20.2C7 19.7 5.5 20.4 5 19C4.1 18.2 1.9 18.2 1.7 17.3C3.4 16.6 5.8 15.1 6.5 13C5.8 12.5 4.3 12 4.8 11.3C5.3 10.6 7 10.8 7 10.1C7 9.1 7 8.2 7 7.2C7 3.8 8.9 1.7 12 1.7Z"/>',
  whatsapp: '<path d="M8.9 21.05A10 10 0 1 0 2.95 15.1L1.3 22.7Z"/><path d="M8.3 7.3c.5-.5 1.2-.4 1.5.2l.8 1.5c.2.4.1.9-.2 1.2l-.6.6c.7 1.5 1.9 2.7 3.4 3.4l.6-.6c.3-.3.8-.4 1.2-.2l1.5.8c.6.3.7 1 .2 1.5-.9.9-2.2 1.1-3.4.6a11.6 11.6 0 0 1-5.6-5.6c-.5-1.2-.3-2.5.6-3.4z" fill="currentColor" stroke="none"/>'
}
