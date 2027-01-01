import { html, useEffect, useRef, useState } from '../vendor/preact.js'
import { Icon, MemberAvatar, Menu, Sheet } from './ui.js'
import { useDismissible } from './motion.js'
import { openImage, avatarFrom } from './card/picture.js'
import { PortraitSize } from './card/pad.js'
import { click } from './haptics.js'

/// The picture on his profile, with what can be done to it behind it: another,
/// the one his card was made from, or none. ProfileSettingsView's avatarPicker.
///
/// What he does here is a draft. `photo` is the picture as it will be once he
/// saves: { kind: 'kept' | 'mine' | 'card' | 'none', url, jpeg }.

/// A file he picked that is waiting to be framed: { image, close }.
export function AvatarPicker({ name, photo, cardPhoto, turnedDown, onPhoto, onUnreadable, size = 56 }) {
  const input = useRef(null)
  const [framing, setFraming] = useState(null)
  const choose = () => input.current.click()

  async function read(file) {
    if (!file) return
    try {
      if (file.size > 40 * 1024 * 1024) throw new Error('oversized picture')
      setFraming(await openImage(file))
    } catch { onUnreadable() }
  }

  /// What removing the one on screen leaves. Behind one of his own is the
  /// card's, unless he has turned that down; behind the card's, nothing.
  const remove = () => {
    if (photo.kind !== 'card' && cardPhoto && !turnedDown) onPhoto({ kind: 'card', jpeg: cardPhoto.jpeg, url: cardPhoto.url })
    else onPhoto({ kind: 'none', url: null, cardToo: photo.kind === 'card' || Boolean(cardPhoto) })
  }

  const face = html`
    <${MemberAvatar} name=${name} url=${photo.url} size=${size} />
    <span class="avatar-badge"><${Icon.camera} /></span>`

  return html`
    <div class="avatar-picker">
      <input ref=${input} type="file" accept="image/*" hidden
             onChange=${(event) => { const [file] = event.target.files; event.target.value = ''; read(file) }} />
      ${photo.url || cardPhoto
        ? html`
          <${Menu} class="avatar-face" label=${photo.url ? 'صورة الحساب، خيارات' : 'إضافة صورة الحساب'} items=${[
            { title: 'اختر صورة', icon: Icon.photo, onSelect: choose },
            cardPhoto && photo.kind !== 'card' && { title: 'استخدم صورة البطاقة', icon: Icon.cardPerson, onSelect: () => onPhoto({ kind: 'card', jpeg: cardPhoto.jpeg, url: cardPhoto.url }) },
            photo.url && { title: 'حذف الصورة', icon: Icon.trash, danger: true, onSelect: remove }
          ]}>${face}<//>`
        : html`<button type="button" class="avatar-face" onClick=${choose} aria-label="إضافة صورة الحساب">${face}</button>`}
      ${framing && html`<${AvatarFraming} ...${framing}
        onDone=${(jpeg) => { framing.close(); setFraming(null); onPhoto({ kind: 'mine', jpeg, url: URL.createObjectURL(jpeg) }) }}
        onClose=${() => { framing.close(); setFraming(null) }} />`}
    </div>
  `
}

const ZOOMS = 6
/// From the whole picture to four times as close, in even steps to the eye.
const scaleAt = (zoom) => 4 ** ((zoom + ZOOMS) / (ZOOMS * 2))
const clamp = (value, least, most) => Math.min(Math.max(value, least), most)

/// The square of his photo the circle shows. It opens where a face usually is:
/// the middle, and in a tall photo a little above it.
function AvatarFraming({ image, url, onDone, onClose }) {
  const { closing, dismiss } = useDismissible(null)
  const width = image.naturalWidth, height = image.naturalHeight, whole = Math.min(width, height)
  const [zoom, setZoom] = useState(-ZOOMS)
  const [center, setCenter] = useState({ x: 0.5, y: height > width * 1.1 ? 0.5 - Math.min(0.16, (1 - width / height) / 2) : 0.5 })
  const [busy, setBusy] = useState(false)
  const field = useRef(null), fingers = useRef(new Map()), spread = useRef(null), now = useRef({})

  const side = whole / scaleAt(zoom)
  // However he moves it, the circle stays full.
  const within = (to, length) => ({
    x: clamp(to.x, length / 2 / width, 1 - length / 2 / width),
    y: clamp(to.y, length / 2 / height, 1 - length / 2 / height)
  })
  const at = within(center, side)
  now.current = { at, side, zoom }

  const zoomTo = (to) => {
    const next = clamp(Math.round(to), -ZOOMS, ZOOMS)
    if (next !== now.current.zoom) { click(0.4); setZoom(next) }
  }
  const down = (event) => {
    if (event.button > 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    spread.current = null
  }
  const move = (event) => {
    const before = fingers.current.get(event.pointerId)
    if (!before) return
    const box = field.current.clientWidth
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const all = [...fingers.current.values()]
    const perPoint = now.current.side / box / all.length
    setCenter(within({
      x: now.current.at.x - ((event.clientX - before.x) * perPoint) / width,
      y: now.current.at.y - ((event.clientY - before.y) * perPoint) / height
    }, now.current.side))
    if (all.length !== 2) return
    const apart = Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y)
    spread.current ??= { apart, zoom: now.current.zoom }
    zoomTo(spread.current.zoom + (Math.log(apart / spread.current.apart) / Math.log(4)) * ZOOMS * 2)
  }
  const up = (event) => { fingers.current.delete(event.pointerId); spread.current = null }
  useEffect(() => {
    // The browser would scroll or zoom the page with it otherwise.
    let turned = 0
    const wheel = (event) => {
      event.preventDefault()
      turned -= event.deltaY
      if (Math.abs(turned) > 40) { zoomTo(now.current.zoom + Math.sign(turned)); turned = 0 }
    }
    const node = field.current
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [])
  const key = (event) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!by) return
    event.preventDefault()
    // The arrow moves the photo, so the circle goes the other way.
    setCenter(within({ x: at.x - (by[0] * side * 0.04) / width, y: at.y - (by[1] * side * 0.04) / height }, side))
  }

  async function done() {
    setBusy(true)
    const jpeg = await avatarFrom(image, { x: at.x * width - side / 2, y: at.y * height - side / 2, side })
    dismiss(() => onDone(jpeg))
  }

  return html`
    <${Sheet} title="صورتك" tone="auto" closing=${closing} onClose=${onClose}
      leading=${html`<button onClick=${() => dismiss(onClose)}>إلغاء</button>`}
      trailing=${html`<button class="is-strong" disabled=${busy} onClick=${done}>تم</button>`}>
      <div class="framing">
        <div class="framing-field" ref=${field} tabindex="0" role="application" aria-label="حرّك الصورة داخل الدائرة بالأسهم"
             onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up} onKeyDown=${key}>
          <img src=${url} alt="" draggable="false"
               style=${`width:${(width / side) * 100}%;height:${(height / side) * 100}%;left:${50 - (at.x * width / side) * 100}%;top:${50 - (at.y * height / side) * 100}%`} />
          <span class="framing-ring"></span>
        </div>
        <p>حرّك الصورة إلى أن يتوسّط وجهك الدائرة.</p>
        <${PortraitSize} zoom=${zoom} width=${240} onZoom=${zoomTo} label="حجم الصورة" percent=${(each) => scaleAt(each) * 100} />
      </div>
    <//>
  `
}
