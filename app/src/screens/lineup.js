import { useLayoutEffect, useRef, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { FitLine, Icon, Over, PositionTag, RowCard, Toast, useModal, useWide } from '../ui.js'
import { reduceMotion, SETTLE } from '../motion.js'
import { useLayer } from '../router.js'
import { counted, NOUNS } from '../format.js'
import { POSITION_TINTS } from '../sports.js'
import { click } from '../haptics.js'
import { topReaction } from '../talk.js'
import { useTitle } from '../title.js'
import { TalkSection, Thought, ThoughtComposer, ThoughtSheet } from './lineup-talk.js'
import { ArtEdges, barsLeave } from '../chrome.js'

// The published split, as a player sees it (Lineup.swift, LineupPitchView.swift,
// LineupTeamPage.swift). Read-only: building, trading and publishing are the
// organizer's, in the app.

const SIDES = [
  { key: 'first', name: t('الفريق الأول'), tint: 'rgb(232, 92, 61)' },
  { key: 'second', name: t('الفريق الثاني'), tint: 'rgb(245, 199, 64)' }
]
const otherOf = (key) => SIDES.find((side) => side.key !== key)

/// The server stores positions in English; the profile stores them in Arabic.
const POSITION_KEYS = { goalkeeper: 'حارس', defender: 'دفاع', midfielder: 'وسط', forward: 'هجوم' }
const ARABIC_POSITIONS = ['حارس', 'دفاع', 'وسط', 'هجوم']

/// Bands top to bottom, as the pitch draws them.
const BANDS = ['هجوم', 'وسط', 'دفاع', 'حارس']
/// The list below the pitch reads from the goal out.
const LIST_ORDER = ['حارس', 'دفاع', 'وسط', 'هجوم']

/// LineupSportStyle: football gets the pitch and positions, volleyball its
/// court, and everything else a neutral pitch with no positions.
const styleOf = (sport) => (sport === 'soccer' ? 'football' : sport === 'volleyball' ? 'volleyball' : 'generic')

/// Resolve the record's participant ids against today's roster, so names and
/// avatars are fresh and anyone who has since left simply drops out.
export function resolveLineup(record, roster) {
  if (!record) return null
  const byId = Object.fromEntries((roster ?? []).filter((row) => !row.is_waitlisted).map((row) => [row.participant_id, row]))
  const person = (id) => {
    const row = byId[id]
    if (!row) return null
    const override = POSITION_KEYS[record.positions?.[id]] ?? (ARABIC_POSITIONS.includes(record.positions?.[id]) ? record.positions[id] : null)
    const profile = ARABIC_POSITIONS.includes(row.player_position) ? row.player_position : null
    return {
      id,
      userId: row.user_id,
      name: row.display_name ?? row.guest_name ?? t('لاعب'),
      avatarUrl: row.avatar_url,
      position: override ?? profile ?? 'وسط'
    }
  }
  return {
    isPublished: record.status === 'published',
    first: (record.first ?? []).map(person).filter(Boolean),
    second: (record.second ?? []).map(person).filter(Boolean)
  }
}

/// The section on the exercise page: two cards, the viewer's own side open. A
/// wide page has room for both pitches, so neither rests folded.
export function LineupSection({ lineup, sport, me, isOwner, canWrite, art, talk, face, onPlayer }) {
  const wide = useWide()
  const mySide = lineup.second.some((each) => each.userId === me.id) ? 'second' : 'first'
  const [open, setOpen] = useState(null)
  const cards = useRef({})
  const thoughts = thoughtsOf(talk.talk)

  return html`
    <div class="section-label enter" style="--i:4">
      التشكيلة
      ${isOwner && html`
        <span class="lineup-state"><${lineup.isPublished ? Icon.eye : Icon.eyeSlash} />${lineup.isPublished ? t('منشورة') : t('مسودة، ما يشوفها غيرك')}</span>`}
    </div>
    <div class="lineup-stack ${wide ? 'is-wide' : ''}">
      ${SIDES.map((side) => html`
        <${TeamCard} key=${side.key} side=${side} players=${lineup[side.key]} sport=${sport} thoughts=${thoughts} compact=${wide}
                     expanded=${wide || side.key === mySide} onOpen=${() => { click(0.4); setOpen(side.key) }}
                     box=${(node) => { cards.current[side.key] = node }} />
      `)}
    </div>
    ${open && html`
      <${Over}><${LineupPage} lineup=${lineup} sport=${sport} art=${art} initial=${open} wide=${wide} from=${cards.current} me=${me} isOwner=${isOwner}
        canWrite=${canWrite} talk=${talk} face=${face} onPlayer=${onPlayer} onClose=${() => setOpen(null)} /><//>`}
  `
}

/// The pitch knows a player by his seat and a thought by its writer's account.
const thoughtsOf = (talk) => new Map(talk?.is_open ? talk.thoughts.map((each) => [each.user_id, each]) : [])

function TeamCard({ side, players, sport, expanded, compact, thoughts, onOpen, onSwitch, onThought, box }) {
  const Card = onOpen ? 'button' : 'div', Head = onSwitch ? 'button' : 'span'
  return html`
    <${Card} class="team-card ${compact ? 'is-compact' : ''}" data-side=${side.key} ref=${box} onClick=${onOpen}
             aria-label=${onOpen ? t`${side.name}، ${counted(players.length, NOUNS.player)}، يفتح التشكيلة` : undefined}>
      <${Head} class="team-card-head" onClick=${onSwitch} aria-label=${onSwitch ? t`${side.name}، يبدّل إلى ${otherOf(side.key).name}` : undefined}>
        <span class="team-dot" style=${`background:${side.tint}`}></span>
        <span class="team-name truncate">${side.name}</span>
        <span class="side-count">${compact ? players.length : counted(players.length, NOUNS.player)}</span>
        ${(onOpen || onSwitch) && html`<span class="team-chev"><${Icon.chevronStart} /></span>`}
      <//>
      ${expanded && html`<${Pitch} players=${players} sport=${sport} tint=${side.tint} thoughts=${thoughts} onThought=${onThought} />`}
    <//>
  `
}

function Pitch({ players, sport, tint, thoughts, onThought }) {
  const style = styleOf(sport)
  if (!players.length) return html`<div class="pitch-empty">لا أحد في هذا الفريق بعد.</div>`

  const rows = style === 'football'
    ? BANDS.map((band) => players.filter((each) => each.position === band)).filter((row) => row.length)
    : balancedRows(players)

  const talks = players.some((each) => each.userId && thoughts.has(each.userId))
  return html`
    <div class="pitch pitch-${style} ${talks ? 'has-thoughts' : ''}" data-rows=${rows.length}>
      <span class="pitch-lines"></span>
      <div class="pitch-rows">
        ${rows.map((row, i) => html`
          <div class="pitch-row" key=${i}>
            ${row.map((player) => {
              const words = player.name.trim().split(/\s+/)
              const dot = style === 'football' ? POSITION_TINTS[player.position] : style === 'volleyball' ? tint : 'rgb(158, 158, 158)'
              const thought = player.userId ? thoughts.get(player.userId) : null
              const note = thought && html`<${Thought} small text=${thought.body} reaction=${topReaction(thought)} />`
              return html`
                <span class="pitch-player" key=${player.id}>
                  ${note && (onThought
                    ? html`<button class="pitch-thought" onClick=${() => onThought(thought)} aria-label=${t`خاطرة ${player.name}: ${thought.body}`}>${note}</button>`
                    : html`<span class="pitch-thought" aria-hidden="true">${note}</span>`)}
                  <span class="pitch-dot" style=${`background:${dot}`}></span>
                  ${words.length > 1 && html`<span class="pitch-first">${words[0]}</span>`}
                  <${FitLine} class="pitch-last" least=${0.6}>${words[words.length - 1]}<//>
                </span>
              `
            })}
          </div>
        `)}
      </div>
    </div>
  `
}

/// Rows of at most three, balanced: seven players read 3 + 2 + 2.
function balancedRows(players) {
  const rowCount = Math.ceil(players.length / 3)
  const rows = []
  let start = 0
  for (let i = 0; i < rowCount; i++) {
    const size = Math.ceil((players.length - start) / (rowCount - i))
    rows.push(players.slice(start, start + size))
    start += size
  }
  return rows
}

/// LineupTeamPage: a side opened out of its card, and under it the same
/// players as a list you can read name by name. Its header is the switch
/// between the two sides; a wide window shows both at once.
function LineupPage({ lineup, sport, art, initial, wide, from, me, isOwner, canWrite, talk, face, onPlayer, onClose }) {
  useTitle(t('التشكيلة'), true)
  const [side, setSide] = useState(initial)
  const [writing, setWriting] = useState(false)
  const [opened, setOpened] = useState(null)
  const [toast, setToast] = useState(null)
  const page = useRef(null), leaving = useRef(false)
  const football = sport === 'soccer'
  const shown = wide ? SIDES : SIDES.filter((each) => each.key === side)
  const thoughts = thoughtsOf(talk.talk)
  const openThought = (thought) => { click(0.4); setOpened(thought.user_id) }

  /// The card that was pressed is the only thing here on the first frame, and
  /// the rest waits until it is on its way: Wallet's order.
  const fly = (opening) => {
    const ease = { duration: opening ? 560 : 440, easing: SETTLE, fill: 'both' }
    const play = (node, steps, how = ease) => node.animate(opening ? steps : [...steps].reverse(), how)
    const quiet = reduceMotion()
    const runs = quiet ? [] : [...page.current.querySelectorAll('.team-card')].map((card) => {
      const a = from[card.dataset.side]?.getBoundingClientRect(), b = card.getBoundingClientRect()
      if (!a?.width) return null
      const scale = a.width / b.width
      return play(card, [
        { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${scale})`, clipPath: `inset(0 0 ${Math.max(0, b.height - a.height / scale)}px 0 round ${26 / scale}px)` },
        { transform: 'none', clipPath: 'inset(0 0 0 0 round 26px)' }
      ])
    }).filter(Boolean)
    const calm = { duration: opening ? 420 : 240, easing: 'ease', fill: 'both' }
    for (const each of page.current.querySelectorAll('.lineup-page-art, .bar-tail')) runs.push(play(each, [{ opacity: 0 }, { opacity: 1 }], calm))
    for (const each of page.current.querySelectorAll('[data-rest]')) {
      runs.push(play(each, [{ opacity: 0, filter: 'blur(10px)', transform: quiet ? 'none' : 'translateY(18px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }],
        { ...calm, delay: opening ? 90 : 0 }))
    }
    return Promise.all(runs.map((run) => run.finished)).then(() => { if (opening) runs.forEach((run) => run.cancel()) }, () => {})
  }
  const hide = (yes) => { for (const card of Object.values(from)) if (card) card.style.visibility = yes ? 'hidden' : '' }
  useLayoutEffect(() => {
    hide(true)
    fly(true)
    return () => hide(false)
  }, [])

  const close = () => {
    if (leaving.current) return
    leaving.current = true
    barsLeave()
    fly(false).then(onClose)
  }
  const box = useModal(close)
  useLayer(close)

  const list = (key) => {
    const players = football
      ? [...lineup[key]].sort((a, b) => LIST_ORDER.indexOf(a.position) - LIST_ORDER.indexOf(b.position))
      : lineup[key]
    return html`
      <div class="row-stack change" key=${key}>
        ${players.map((player, i) => html`
          <${RowCard} key=${player.id} index=${i} name=${player.name} avatarUrl=${player.avatarUrl} onClick=${() => onPlayer(player.id)}
                      accessory=${football ? html`<${PositionTag} position=${player.position} />` : null} />
        `)}
      </div>`
  }

  return html`
    <div class="lineup-page ${wide ? 'is-wide' : ''}" ref=${(node) => { page.current = node; box.current = node }} tabindex="-1" role="dialog" aria-modal="true" aria-label="التشكيلة">
      <div class="lineup-page-art"><img src=${art} alt="" /></div>
      <${ArtEdges} art=${art} dim=${[0.54, 0.54]} over />
      <div class="lineup-page-bar" data-rest>
        <button class="glass-circle" onClick=${close} aria-label="إغلاق"><${Icon.close} /></button>
        <h2>التشكيلة</h2>
        <span></span>
      </div>
      <div class="lineup-page-body">
        <div class="lineup-teams">
          ${shown.map((each) => html`
            <div class=${wide ? '' : 'change'} key=${each.key}>
              <${TeamCard} side=${each} players=${lineup[each.key]} sport=${sport} expanded=${true} thoughts=${thoughts} onThought=${openThought}
                           onSwitch=${wide ? null : () => { click(0.5); setSide(otherOf(side).key) }} />
            </div>`)}
        </div>
        ${talk.talk && html`
          <div data-rest>
            <${TalkSection} talk=${talk.talk} me=${me} face=${face} canWrite=${canWrite} isOwner=${isOwner}
                            onCompose=${() => setWriting(true)} onOpen=${openThought}
                            onVerdict=${async (verdict) => setToast(await talk.judge(verdict))} />
          </div>`}
        <div class="lineup-lists" data-rest>
          ${shown.map((each) => html`
            <div key=${wide ? each.key : 'list'}>
              <div class="section-label">${wide ? each.name : t('القائمة')}</div>
              ${list(each.key)}
            </div>`)}
        </div>
      </div>

      ${toast && html`<${Toast} text=${toast} onDone=${() => setToast(null)} />`}
      ${opened && html`
        <${ThoughtSheet} talk=${talk.talk} authorId=${opened} me=${me} face=${face} canWrite=${canWrite} actions=${talk}
                         onEdit=${() => setWriting(true)} onClose=${() => setOpened(null)} />`}
      ${writing && html`
        <${ThoughtComposer} existing=${talk.talk?.thoughts.find((each) => each.user_id === me.id)?.body} onSave=${talk.say} onClose=${() => setWriting(false)} />`}
    </div>
  `
}
