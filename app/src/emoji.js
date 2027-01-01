import { useEffect, useRef, useState } from '../vendor/preact.js'
import { html, t } from './words.js'
import { Icon, Sheet, Spinner } from './ui.js'
import { useDismissible } from './motion.js'
import { click } from './haptics.js'

/// Giving an emoji (EmojiPicker.swift): one round button, and the sheet of all
/// of them behind it.

// ── The ones he picks most, kept in this browser ──────────────────────────

const KEY = 'emoji.picked'
/// How many picks back it looks, so a favourite of last season gives way.
const MEMORY = 80, LIMIT = 18
const past = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? [] } catch { return [] } }
const remember = (emoji) => { try { localStorage.setItem(KEY, JSON.stringify([emoji, ...past()].slice(0, MEMORY))) } catch {} }

/// His own, the most picked first and the latest of equals; then the offered
/// ones in the places left.
function favorites(offered) {
  const counts = new Map()
  past().forEach((emoji, at) => { const was = counts.get(emoji); counts.set(emoji, was ? { ...was, times: was.times + 1 } : { times: 1, at }) })
  const mine = [...counts].sort(([, a], [, b]) => b.times - a.times || a.at - b.at).map(([emoji]) => emoji)
  return [...mine, ...offered.filter((emoji) => !counts.has(emoji))].slice(0, LIMIT)
}

// ── The button ────────────────────────────────────────────────────────────

/// Tapped, it opens all of them. Held, the ready ones rise out of it: slide
/// onto one and let go, or let go and tap it. A mouse has no holding in it, so
/// its click brings the ready ones, and the plus at their end opens the rest.
export function ReactionButton({ mine, ready, open, onOpen, onPick, onBrowse, disabled }) {
  const button = useRef(null), bar = useRef(null)
  const press = useRef(null), settled = useRef(-Infinity), byFinger = useRef(false)
  const [aimed, setAimed] = useState(null)
  // One of his own that is not among the ready ones takes the last place, so
  // what he gave is always there to take back.
  const choices = mine && !ready.includes(mine) ? [...ready.slice(0, -1), mine] : ready

  const pick = (emoji) => { remember(emoji); onOpen(false); onPick(emoji === mine ? null : emoji) }
  const browse = () => { onOpen(false); onBrowse() }

  const aim = (event) => {
    const box = bar.current?.getBoundingClientRect()
    // The finger covers what it is on, so the row answers to one held well
    // above it or below it too, short of the button itself.
    const on = box && event.clientX > box.left - 8 && event.clientX < box.right + 8 && event.clientY > box.top - 70 && event.clientY < box.bottom + 8
    const next = on ? [...bar.current.children].findIndex((each) => { const { left, right } = each.getBoundingClientRect(); return event.clientX >= left && event.clientX <= right }) : -1
    if (next === press.current.aimed) return
    press.current.aimed = next
    setAimed(next)
    if (next >= 0) click(0.3)
  }
  const down = (event) => {
    byFinger.current = event.pointerType !== 'mouse'
    if (!byFinger.current || disabled) return
    const now = press.current = { x: event.clientX, y: event.clientY, held: false, aimed: -1 }
    button.current.setPointerCapture?.(event.pointerId)
    if (!open) now.timer = setTimeout(() => { now.held = true; click(0.7); onOpen(true) }, 280)
  }
  const move = (event) => {
    const now = press.current
    if (!now) return
    if (now.held) aim(event)
    else if (Math.hypot(event.clientX - now.x, event.clientY - now.y) > 16) clearTimeout(now.timer)
  }
  const up = (event) => {
    const now = press.current
    press.current = null
    if (!now) return
    clearTimeout(now.timer)
    setAimed(null)
    if (!now.held) return
    settled.current = performance.now()
    // Let go on nothing, they stay up to be tapped.
    if (event.type !== 'pointercancel' && now.aimed >= 0) now.aimed < choices.length ? pick(choices[now.aimed]) : browse()
  }
  // A tap is answered by its click and not by the finger leaving: what opens
  // under the finger would take the click for itself, and close.
  const onClick = () => {
    if (performance.now() - settled.current < 600) return
    if (open || !byFinger.current) onOpen(!open)
    else browse()
  }

  useEffect(() => {
    if (!open) return
    const key = (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onOpen(false); button.current.focus() } }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [open])

  return html`
    <span class="reaction">
      <button ref=${button} class="reaction-button ${mine ? 'has-mine' : ''}" disabled=${disabled} aria-label=${mine ? t`تفاعلك ${mine}` : t('تفاعل بإيموجي')} aria-expanded=${open}
              onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up} onClick=${onClick} onKeyDown=${() => { byFinger.current = false }} onContextMenu=${(event) => event.preventDefault()}>
        <span class="change" key=${mine ?? 'none'}>${mine ?? html`<${Icon.smile} />`}</span>
      </button>
      ${open && html`
        <span class="reaction-bar" role="group" aria-label="تفاعلات جاهزة" ref=${bar}>
          ${choices.map((emoji, i) => html`
            <button key=${emoji} class=${aimed === i ? 'is-aimed' : ''} style=${`--i:${choices.length - i}`} aria-pressed=${emoji === mine} onClick=${() => pick(emoji)}>${emoji}</button>`)}
          <button class="reaction-more ${aimed === choices.length ? 'is-aimed' : ''}" style="--i:0" aria-label="كل الإيموجي" onClick=${browse}><i><${Icon.plus} /></i></button>
        </span>`}
    </span>
  `
}

// ── All of them ───────────────────────────────────────────────────────────

const GroupIcon = ({ d }) => html`<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8"
  stroke-linecap="round" stroke-linejoin="round" ref=${(node) => { if (node) node.innerHTML = d }}></svg>`

/// Every emoji, large, for picking one. `selected` is the one he has given:
/// picking it again takes it back. `offered` fills the first group until he has
/// favourites of his own.
export function EmojiSheet({ title, offered, selected, onPick, onClose }) {
  const { closing, dismiss } = useDismissible(onClose)
  const [groups, setGroups] = useState(null)
  const [current, setCurrent] = useState('favorites')
  const list = useRef(null)
  const jumping = useRef(false)
  useEffect(() => {
    import('./emoji-list.js').then(({ GROUPS, FAVORITES }) => setGroups([{ ...FAVORITES, emoji: favorites(offered) }, ...GROUPS]))
  }, [])

  // The group being looked at is the last whose name has come up to the top.
  const look = () => {
    if (jumping.current || !list.current) return
    const top = list.current.getBoundingClientRect().top + 30
    const on = [...list.current.querySelectorAll('section')].filter((each) => each.getBoundingClientRect().top <= top).at(-1)
    if (on && on.dataset.key !== current) setCurrent(on.dataset.key)
  }
  const jump = (key) => {
    click(0.3)
    setCurrent(key)
    jumping.current = true
    list.current.querySelector(`[data-key=${key}]`).scrollIntoView({ block: 'start' })
    setTimeout(() => { jumping.current = false }, 120)
  }
  const pick = (event) => {
    const emoji = event.target.closest('[data-emoji]')?.dataset.emoji
    if (!emoji) return
    remember(emoji)
    click(0.5)
    dismiss(() => onPick(emoji === selected ? null : emoji))
  }

  return html`
    <${Sheet} title=${title} subtitle=${selected ? t`لحذف تفاعلك اضغط ${selected} مرة ثانية` : null} closing=${closing} onClose=${onClose} class="emoji-sheet" tall>
      <div class="emoji-list" ref=${list} onScroll=${look} onClick=${pick}>
        ${!groups ? html`<${Spinner} />` : groups.map((group) => html`
          <section key=${group.key} data-key=${group.key} style=${`--count:${group.emoji.length}`}>
            <h3>${group.title}</h3>
            <div class="emoji-grid">
              ${group.emoji.map((emoji) => html`<button key=${emoji} data-emoji=${emoji} aria-pressed=${emoji === selected ? true : undefined}>${emoji}</button>`)}
            </div>
          </section>`)}
      </div>
      ${groups && html`
        <nav class="emoji-groups" aria-label="أنواع الإيموجي">
          ${groups.map((group) => html`
            <button key=${group.key} aria-label=${group.title} title=${group.title} aria-pressed=${group.key === current} onClick=${() => jump(group.key)}><${GroupIcon} d=${group.icon} /></button>`)}
        </nav>`}
    <//>
  `
}
