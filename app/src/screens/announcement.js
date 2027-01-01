import { useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact.js'
import { DIRECTION, html, isEnglish, t } from '../words.js'
import { CARD, PlayerCard, usePortrait } from '../card/art.js'
import { CardAssembly } from '../card/assembly.js'
import { useWornCard } from '../card/worn.js'
import { AwardLight } from '../award/stage.js'
import { overallFor } from '../sports.js'
import { useMine } from '../mine.js'
import { barsLeave } from '../chrome.js'
import { FlowDots, FlowGround, FlowLater } from '../flow.js'
import { Icon, Over, useModal } from '../ui.js'
import { reduceMotion, SETTLE } from '../motion.js'
import { navigate, useLayer } from '../router.js'
import { click } from '../haptics.js'

/// Man of the match, announced once on a first visit to Home
/// (PlayerCardAnnouncement.swift).
///
/// The feature is three things that only make sense together: every player has a
/// card, after each session the group votes for one of three, and the winner's
/// card turns green. So it is told backwards, from the moment everyone wants to
/// be in to the one step that gets him there: the winner, then the vote, then
/// his own card being made. That last card is his, with his name and his
/// numbers, missing only the photo the button under it asks for.

const KEY = 'player-card.announcement.seen'
export const hasSeenCardAnnouncement = () => { try { return localStorage.getItem(KEY) === '1' } catch { return true } }
export const markCardAnnouncementSeen = () => { try { localStorage.setItem(KEY, '1') } catch {} }

// ── The players in the pictures ───────────────────────────────────────────

/// Three made-up teammates, so the cards have faces on them for someone whose
/// group has not made any yet. The one voted for stands in the middle.
const face = (name, position, scores, picture) => ({
  card: { name, position, sport: 'soccer', scores, overall: overallFor(scores, position, 'soccer') },
  url: new URL(`../../assets/card/award-${picture}.webp`, import.meta.url).href
})
const WINNER = face('لؤي الزهراني', 'هجوم', { pace: 81, passing: 86, shooting: 91, stamina: 77, defending: 62, awareness: 85 }, 'loai')
const NOMINEES = [
  face('أحمد رشوان', 'دفاع', { pace: 71, passing: 61, shooting: 63, stamina: 78, defending: 89, awareness: 63 }, 'ahmed'),
  WINNER,
  face('مراد الجهني', 'وسط', { pace: 90, passing: 82, shooting: 84, stamina: 81, defending: 71, awareness: 83 }, 'morad')
]
/// Where a cut-out stands on a card: whole, in the middle of this.
const SLOT = { x: 0.1, y: 0.045, w: 0.8, h: 0.875 }
function standing({ width, height }) {
  const k = Math.min((SLOT.w * CARD.width) / width, (SLOT.h * CARD.height) / height)
  const w = (width * k) / CARD.width, h = (height * k) / CARD.height
  return { x: SLOT.x + (SLOT.w - w) / 2, y: SLOT.y + (SLOT.h - h) / 2, w, h }
}

// ── The pages ─────────────────────────────────────────────────────────────

const PAGES = ['award', 'vote', 'card']
const WORDS = {
  award: [t('ميزة جديدة، رجل المباراة ✨'), t('بعد كل تمرين يختار الفريق نجمه، وتنقلب بطاقته خضراء.')],
  vote: [t('من صنع الفارق؟'), t('المشرف يرشّح ثلاثة والفريق يصوّت. التصويت سرّي ومدته ساعة.')],
  card: [t('والبداية من بطاقتك'), t('صورة منك تصير صورة استوديو، وأرقامك من تقييم زملائك.')]
}

export const CardAnnouncement = (props) => html`<${Over}><${Pages} ...${props} /><//>`

function Pages({ session, profile, onDone }) {
  const [step, setStep] = useState(0)
  const pages = useRef(null), box = useRef(null), leaving = useRef(false)
  const mine = useMine(session.user.id, profile)
  const worn = useWornCard(session.user.id, profile)
  // A card he made before this was announced: the last page shows it finished
  // and has nothing to ask of him.
  const hasCard = worn.has, isLast = step === PAGES.length - 1

  const finish = () => {
    if (leaving.current) return
    leaving.current = true
    markCardAnnouncementSeen()
    if (reduceMotion()) { onDone(); return }
    barsLeave()
    box.current.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(26px)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' })
      .finished.catch(() => {}).then(onDone)
  }
  const modal = useModal(finish)
  useLayer(finish)
  useLayoutEffect(() => {
    if (!reduceMotion()) box.current.animate([{ opacity: 0, transform: 'translateY(34px)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: SETTLE })
  }, [])

  // A swipe moves both ways, and «التالي» moves the same pages.
  const turn = (to) => {
    const row = pages.current, next = Math.max(0, Math.min(PAGES.length - 1, to))
    if (next !== step) row.scrollTo({ left: row.children[next].offsetLeft - row.children[0].offsetLeft, behavior: reduceMotion() ? 'auto' : 'smooth' })
  }
  const scrolled = () => {
    const row = pages.current
    if (!row) return
    const at = Math.round(Math.abs(row.scrollLeft) / row.clientWidth)
    if (at !== step) setStep(at)
  }
  // Turned on its side or widened, it stays on the page he is on.
  useEffect(() => {
    const keep = () => { const row = pages.current; row.scrollTo({ left: row.children[step].offsetLeft - row.children[0].offsetLeft, behavior: 'auto' }) }
    window.addEventListener('resize', keep)
    return () => window.removeEventListener('resize', keep)
  }, [step])
  useEffect(() => {
    const key = (event) => {
      const ahead = isEnglish ? 1 : -1, by = { ArrowRight: ahead, ArrowLeft: -ahead }[event.key]
      if (by) { event.preventDefault(); turn(step + by) }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [step])

  const forward = () => {
    click(0.5)
    if (!isLast) { turn(step + 1); return }
    if (hasCard) { finish(); return }
    // Seen either way: he has been told, whether or not he goes on.
    markCardAnnouncementSeen()
    navigate({ name: 'player-card' }, { direction: 'stage' })
  }

  const art = {
    award: () => html`<${WinnerArt} />`,
    vote: () => html`<${VoteArt} />`,
    card: () => html`<${OwnCard} card=${mine.card(mine.first)} worn=${worn} />`
  }
  return html`
    <div class="flow" ref=${(node) => { box.current = node; modal.current = node }} tabindex="-1" role="dialog" aria-modal="true" aria-label="ميزة جديدة: رجل المباراة">
      <${FlowGround} />
      <div class="card-page flow-page">
        <header class="card-bar is-step">
          <span></span><span></span>
          ${isLast && hasCard ? html`<span></span>` : html`<${FlowLater} key=${isLast} onClick=${finish}>${isLast ? t('بعدين') : t('تخطٍ')}<//>`}
        </header>
        <div class="flow-pages" ref=${pages} onScroll=${scrolled}>
          ${PAGES.map((page, i) => html`
            <section key=${page} class="flow-main" aria-hidden=${i !== step}>
              <div class="flow-words">
                <h1>${WORDS[page][0]}</h1>
                <p>${page === 'card' && hasCard ? t('بطاقتك جاهزة، وأرقامها من تقييم زملائك.') : WORDS[page][1]}</p>
              </div>
              <div class="flow-art">${i === step && art[page]()}</div>
            </section>`)}
        </div>
        <footer class="card-foot">
          <${FlowDots} step=${{ number: step + 1, count: PAGES.length }} />
          <button class="card-action" onClick=${forward}><span class="change" key=${isLast}>${!isLast ? t('التالي') : hasCard ? t('تم') : t('سوّ بطاقتك')}</span></button>
          <div class="flow-under"></div>
        </footer>
      </div>
    </div>
  `
}

/// Each picture is made only while its page is the one on screen: it tells its
/// story once, from the start, to someone who is looking.
function WinnerArt() {
  const portrait = usePortrait(WINNER.url)
  return portrait && html`
    <${AwardLight} face=${{ card: WINNER.card, portrait, rect: standing(portrait) }} height=${(band) => Math.min(band - 36, 400)} label="بطاقة رجل المباراة" />`
}

/// Three cards dealt side by side, then a vote lands on the middle one: it
/// steps forward and the other two step back.
function VoteArt() {
  const [voted, setVoted] = useState(reduceMotion())
  useEffect(() => {
    if (voted) return
    const timer = setTimeout(() => { click(0.4); setVoted(true) }, 1450)
    return () => clearTimeout(timer)
  }, [])
  return html`
    <div class="vote-art ${voted ? 'is-voted' : ''}" dir="ltr" role="img" aria-label="ثلاث بطاقات لمرشحين، وصوتك على واحدة منها">
      ${NOMINEES.map((player, i) => html`<${Dealt} key=${player.url} player=${player} side=${i - 1} delay=${i * 0.11} isVoted=${voted && i === 1} />`)}
    </div>
  `
}
function Dealt({ player, side, delay, isVoted }) {
  const portrait = usePortrait(player.url)
  return html`
    <div class="vote-card ${side ? '' : 'is-middle'}" style=${`--side:${side};--i:${delay}s`}>
      <div><${PlayerCard} card=${player.card} portrait=${portrait} rect=${portrait ? standing(portrait) : undefined} decorative /></div>
      ${isVoted && html`<span class="vote-mark" dir=${DIRECTION}><${Icon.check} />صوتك</span>`}
    </div>
  `
}

function OwnCard({ card, worn }) {
  const [drawn, setDrawn] = useState(false)
  useEffect(() => { const timer = setTimeout(() => setDrawn(true), 1300); return () => clearTimeout(timer) }, [])
  return drawn && html`<${CardAssembly} card=${card} portrait=${worn.portrait} rect=${worn.rect} />`
}
