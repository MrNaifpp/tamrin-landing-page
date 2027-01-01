import { useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { PlayerCard, CARD_RATIO } from './art.js'
import { useAlbum } from './album.js'
import { PortraitPad, PortraitSize, PAD_ASPECT } from './pad.js'
import { COLUMNS, HOME, ROWS, ZOOMS, isHome, placedRect } from './layout.js'
import { Spring, runner, springOf } from '../spring.js'
import { reduceMotion } from '../motion.js'
import { click } from '../haptics.js'

/// The last step of the card, and where a saved card opens again:
/// PlayerCardStudio.swift. The card with every portrait made for him beside
/// it, and under it the field that places the chosen one.
///
/// It is one screen and not two steps. Which portrait suits him depends on how
/// it sits, so he can go back and forth between them, and each keeps the place
/// he gave it. The whole of it fits without scrolling: the card has to stay in
/// view while the finger is on the field.

const SLOT = 56, SLOT_GAP = 10, SLOT_MARGIN = 8, NEW_LABEL = 20
const SIZE_ROW = 44, SIZE_GAP = 8, GUIDE_GAP = 10

/// Room for the card and what moves it next to each other, which a phone on
/// its side needs at any width.
const isLying = ({ width, height }) => width > height * 1.05 && width > (height > 400 ? 700 : 540)

const clamp = (v, low, high) => Math.min(Math.max(v, low), high)

/// `onFetch` is given when a portrait of his is on the server and would not
/// come: the message then offers to fetch it again.
export function CardStudio({ album, card, attemptsLeft, message, onAnother, onFetch = null, fetching = false }) {
  useAlbum(album)
  const host = useRef(null)
  const [room, setRoom] = useState(null)
  const [tracking, setTracking] = useState(false)

  useLayoutEffect(() => {
    const measure = () => setRoom({ width: host.current.clientWidth, height: host.current.clientHeight })
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(host.current)
    return () => watch.disconnect()
  }, [])

  const body = () => {
    const { width, height } = room
    const shots = album.shots
    const showsPortraits = shots.length > 1 || attemptsLeft > 0
    // Two lines for a message, and one for the short one with a button in it.
    const guide = message && !onFetch ? 40 : 22
    // As large as the height left for it, with the portraits' column clear on
    // one side and the same on the other, so the card stays in the middle.
    const cardHeight = (wide, tall) => Math.max(180, Math.min(tall, (wide - 2 * (SLOT + 2 * SLOT_MARGIN)) / CARD_RATIO))
    const sideBySide = isLying(room)
    const half = (width - 40) / 2
    const pad = sideBySide ? Math.min(250, half - 80, (height - guide - GUIDE_GAP - SIZE_GAP - SIZE_ROW - 10) / PAD_ASPECT) : Math.min(height * 0.287, width - 120)
    const tools = guide + GUIDE_GAP + pad * PAD_ASPECT + SIZE_GAP + SIZE_ROW
    const tall = sideBySide ? cardHeight(half, Math.min(height - 20, 620)) : cardHeight(width, height - tools - 14)
    // Smaller where the card is short and the portraits are many, so the
    // column never outgrows the card.
    const count = shots.length + (attemptsLeft > 0 ? 1 : 0)
    const slot = clamp((tall - SLOT_GAP * (count - 1) - (attemptsLeft > 0 ? NEW_LABEL : 0)) / Math.max(count, 1), 40, SLOT)
    const grown = (pad * PAD_ASPECT + SIZE_GAP + SIZE_ROW) / PAD_ASPECT

    return html`
      <div class="studio-stage" style=${`height:${tall}px`}>
        <div class="studio-side">
          ${showsPortraits && html`
            <div class="portraits" role="radiogroup" aria-label="صورك">
              ${shots.map((shot, i) => html`
                <button type="button" key=${shot.id} class="portrait" role="radio" aria-checked=${shot.id === album.selectedId}
                        aria-label=${t`الصورة ${i + 1} من ${shots.length}`} style=${`width:${slot}px;height:${slot}px`}
                        onClick=${() => { if (shot.id !== album.selectedId) { click(0.5); album.select(shot.id) } }}>
                  <img src=${album.headshot(shot.id)} alt="" draggable="false" />
                </button>`)}
              ${attemptsLeft > 0 && html`
                <button type="button" class="portrait-new" onClick=${onAnother}
                        aria-description=${t`المحاولات المتبقية: ${attemptsLeft}`}>
                  <span style=${`width:${slot - 10}px;height:${slot - 10}px`}><svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 5v14M5 12h14" /></svg></span>
                  صورة جديدة
                </button>`}
            </div>`}
        </div>
        <${StudioCard} album=${album} card=${card} width=${tall * CARD_RATIO} />
        <div class="studio-side"></div>
      </div>
      <div class="studio-tools">
        <div class="studio-guide" style=${`height:${guide}px`} aria-live="polite">
          ${message
            ? html`<p class="studio-message" key="message">${fetching ? t('نحمّل صورتك…')
                : onFetch ? html`تعذّر تحميل صورتك. <button type="button" onClick=${onFetch}>حاول مرة ثانية</button>` : message}</p>`
            : isHome(album.framing)
              ? html`<p class="change" key="hint"><span class="by-hand">مرّر إصبعك على النقاط والصورة تتحرك معك</span><span class="by-mouse">اسحب الصورة على البطاقة، أو حرّك النقطة</span></p>`
              : html`<button type="button" class="change" key="reset" onClick=${() => { click(1); album.frame(HOME) }}>إرجاع للموضع الأصلي</button>`}
        </div>
        <${PortraitPad} framing=${album.framing} rest=${pad} grown=${grown} onFrame=${(to) => album.frame(to)} onTracking=${setTracking} />
        <${PortraitSize} zoom=${album.framing.zoom} width=${pad + 40} onZoom=${(zoom) => album.frame({ ...album.framing, zoom })} />
      </div>
    `
  }

  return html`<div class="studio ${room && isLying(room) ? 'is-wide' : ''} ${tracking ? 'is-tracking' : ''}" ref=${host}>${room && body()}</div>`
}

/// The card with the portrait still free on it. It glides from one click to
/// the next, and a mouse can take hold of the portrait itself: on a computer
/// nothing is hidden under the hand, and the card is where one reaches first.
function StudioCard({ album, card, width }) {
  const live = useRef(null)
  const motion = useRef(null)
  const now = useRef({})
  now.current = { album, width }

  useEffect(() => {
    const springs = ['column', 'row', 'zoom'].map((key) => [key, new Spring(now.current.album.framing[key], springOf(0.2, 0.15))])
    const rest = runner((dt) => {
      const { album } = now.current
      let moving = false
      const at = {}
      for (const [key, spring] of springs) { moving = spring.step(dt) || moving; at[key] = spring.value }
      if (album.selected) live.current?.place(placedRect(album.selected, at))
      return moving
    })
    motion.current = {
      go(framing) {
        for (const [key, spring] of springs) reduceMotion() ? spring.jump(framing[key]) : (spring.goal = framing[key])
        rest.wake()
      },
      jump(framing) { for (const [key, spring] of springs) spring.jump(framing[key]) }
    }
    return () => rest.stop()
  }, [])

  // Another portrait comes in where it was left; the same one glides there. So
  // the card is handed the place a portrait was opened at and nothing after:
  // a render must not put him where he has not glided to yet.
  const entry = useRef({})
  if (entry.current.id !== album.selectedId) entry.current = { id: album.selectedId, rect: album.rect, fresh: true }
  useLayoutEffect(() => {
    if (!entry.current.fresh) return
    entry.current.fresh = false
    motion.current?.jump(album.framing)
  })
  useEffect(() => { motion.current?.go(album.framing) }, [album.framing.column, album.framing.row, album.framing.zoom, album.selectedId])

  const grip = useRef(null), turned = useRef(0)
  const mouse = {
    onPointerDown(event) {
      if (event.pointerType === 'touch' || event.button > 0) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      grip.current = { x: event.clientX, y: event.clientY, from: album.framing }
      event.currentTarget.classList.add('is-held')
    },
    onPointerMove(event) {
      const from = grip.current
      if (!from) return
      const step = now.current.album.selected.step * width
      const column = clamp(Math.round(from.from.column + (event.clientX - from.x) / step), -COLUMNS, COLUMNS)
      const row = clamp(Math.round(from.from.row + (event.clientY - from.y) / (step / CARD_RATIO)), -ROWS, ROWS)
      album.frame({ ...album.framing, column, row })
    },
    onPointerUp(event) { grip.current = null; event.currentTarget.classList.remove('is-held') },
    onPointerCancel(event) { grip.current = null; event.currentTarget.classList.remove('is-held') }
  }
  const host = useRef(null)
  useEffect(() => {
    // Not passive, or the page would scroll as the player grows.
    const wheel = (event) => {
      event.preventDefault()
      turned.current += event.deltaY * (event.deltaMode === 1 ? 20 : 1)
      if (Math.abs(turned.current) < 40) return
      const by = turned.current < 0 ? 1 : -1
      turned.current = 0
      album.frame({ ...album.framing, zoom: clamp(album.framing.zoom + by, -ZOOMS, ZOOMS) })
    }
    const element = host.current
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [album])

  return html`
    <div class="studio-card" ref=${host} style=${`width:${width}px`} ...${mouse}>
      <${PlayerCard} card=${card} portrait=${album.portrait} rect=${entry.current.rect ?? undefined} handle=${live} />
    </div>
  `
}
