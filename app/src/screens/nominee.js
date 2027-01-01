import { useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { getEventById, getMatchAward, updateProfile } from '../api.js'
import { countdown } from '../award.js'
import { markBegun, stepsBegun, useNominee } from '../nominee.js'
import { mapReady, walkoutPlace } from '../award/map.js'
import { mapStage } from '../award/map-stage.js'
import { timeline } from '../award/reveal.js'
import { PlayerCard } from '../card/art.js'
import { CardAssembly } from '../card/assembly.js'
import { useWornCard } from '../card/worn.js'
import { borderOf, hometownColumns, hometownOf } from '../places.js'
import { useMine } from '../mine.js'
import { barsLeave } from '../chrome.js'
import { FlowDots, FlowGround, FlowLater } from '../flow.js'
import { Icon, Over, useClock, useModal } from '../ui.js'
import { reduceMotion, SETTLE, withTransition } from '../motion.js'
import { navigate, useLayer } from '../router.js'
import { click, success } from '../haptics.js'
import { PlayerCardScreen } from './player-card.js'
import { HometownSheet } from './hometown.js'
import { markCardAnnouncementSeen } from './announcement.js'

/// What a nominee goes through before the vote he is in can go out: his card,
/// then where he is from (MatchAwardNomineeFlow.swift).
///
/// It is one flow and not two errands. Finishing the card does not send him to a
/// profile he never opened: the next step takes its place, on the same ground,
/// and the end of it is the vote he let go. Only what he is missing is asked
/// for.

/// Stands over whichever page he is on. Not over his own card's page, which is
/// the very thing it would ask for, nor over an invitation he is answering.
export function NomineeWatch({ session, profile, route, onProfile }) {
  const nominee = useNominee({
    user: session.user.id,
    held: route.name === 'player-card' || route.name === 'join',
    onCard: (url) => onProfile({ player_card_url: url })
  })
  const openVote = (eventId) => {
    if (document.querySelector('.award')) return
    if (route.name === 'event' && route.eventId === eventId) window.dispatchEvent(new Event('tamrin:award-open'))
    else navigate({ name: 'event', eventId, entry: 'award' })
  }
  return nominee.showing && html`
    <${Over}><${NomineeFlow} nominee=${nominee} session=${session} profile=${profile} onProfile=${onProfile} onVote=${openVote} /><//>`
}

function NomineeFlow({ nominee, session, profile, onProfile, onVote }) {
  const { todo, released, moot } = nominee
  const user = session.user.id
  // As it stood when the flow came up. Finishing the first of two steps must
  // not turn the second into the first of one; steps he finished before the page
  // was closed on him still count.
  const [flow] = useState(() => {
    const steps = [todo.needsCard && 'card', todo.needsPlace && 'place'].filter(Boolean)
    const begun = stepsBegun(todo.eventId)
    return { eventId: todo.eventId, steps, begun, behind: Math.max(0, begun - steps.length) }
  })
  const [page, setPage] = useState(flow.begun ? flow.steps[0] : 'opening')
  const [ending, setEnding] = useState(null)
  const [voting, setVoting] = useState(false)
  const box = useRef(null), leaving = useRef(false)

  const leave = (after) => {
    if (leaving.current) return
    leaving.current = true
    const done = () => { nominee.leave(); after?.() }
    if (reduceMotion()) { done(); return }
    barsLeave()
    box.current.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(26px)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' })
      .finished.catch(() => {}).then(done)
  }
  // While others wait for him the flow offers no way out, but a browser's own
  // back button is his: it puts the flow away, and it is back the next time he
  // is.
  const modal = useModal(() => { if (released || moot) leave() })
  useLayer(() => leave())
  useLayoutEffect(() => {
    if (!reduceMotion()) box.current.animate([{ opacity: 0, transform: 'translateY(34px)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: SETTLE })
  }, [])

  // The sport the match was played in, whichever group is open in Home.
  const mine = useMine(user, profile)
  const [group, setGroup] = useState(null)
  useEffect(() => { getEventById(flow.eventId).then((event) => setGroup(event?.workspace_id ?? null), () => {}) }, [])
  const sport = mine.sportOfGroup(group) ?? mine.first
  const card = mine.card(sport)
  const worn = useWornCard(user, profile)

  const go = (to) => withTransition('stage', () => setPage(to))
  const begin = () => { markBegun(flow.eventId, flow.steps.length); click(0.5); go(flow.steps[0]) }

  const stepOf = (key) => ({
    number: flow.behind + flow.steps.indexOf(key) + 1, count: flow.behind + flow.steps.length,
    isOptional: released || moot, leave: () => leave(),
    async finished() {
      // Having made his card, he is not invited to make it.
      if (key === 'card') markCardAnnouncementSeen()
      const next = flow.steps[flow.steps.indexOf(key) + 1]
      if (next) go(next)
      else await end()
    }
  })

  /// The last thing was saved. What became of the vote is for the server to
  /// say: it may be out, or still waiting for one of the others.
  async function end() {
    const award = await getMatchAward(flow.eventId).catch(() => null)
    const how = award?.status === 'open' ? (award.canVote ? 'vote' : 'voting')
      : award?.status === 'nomination' ? (award.todo ? 'unfinished' : 'waiting') : 'saved'
    if (page === 'done') setEnding(how)
    else { setEnding(how); go('done') }
  }

  // The server opens the vote within a minute of the time it gave, whether he
  // is done or not. From then on he may leave.
  useEffect(() => {
    if (released || moot) return
    let timer
    const ask = () => { nominee.look(); timer = setTimeout(ask, 10_000) }
    timer = setTimeout(ask, Math.max(0, new Date(todo.opensAt).getTime() - Date.now()))
    return () => clearTimeout(timer)
  }, [todo.opensAt, released, moot])
  // In the middle of a step he is left to finish what he started.
  useEffect(() => { if (moot && page === 'opening') leave() }, [moot])

  const vote = async () => {
    setVoting(true)
    onVote(flow.eventId)
    // The ballot comes up over this, and only then is this gone.
    for (let i = 0; i < 60 && !document.querySelector('.award[data-phase="ballot"]'); i++) await new Promise((done) => setTimeout(done, 80))
    leave()
  }

  return html`
    <div class="flow nominee" ref=${(node) => { box.current = node; modal.current = node }} tabindex="-1" role="dialog" aria-modal="true" aria-label="أنت مرشّح لرجل المباراة">
      <${FlowGround} />
      ${page === 'opening' && html`<${Opening} key="opening" todo=${todo} released=${released} card=${card} worn=${worn} onBegin=${begin} onLeave=${() => leave()} />`}
      ${page === 'card' && html`<${PlayerCardScreen} key="card" session=${session} profile=${profile} sport=${sport} onProfile=${onProfile} step=${stepOf('card')} />`}
      ${page === 'place' && html`<${PlacePage} key="place" user=${user} profile=${profile} onProfile=${onProfile} step=${stepOf('place')} />`}
      ${page === 'done' && html`<${Done} key="done" ending=${ending} card=${card} worn=${worn} place=${hometownOf(profile)?.name} voting=${voting} onCheck=${end} onVote=${vote} onClose=${() => leave()} />`}
    </div>
  `
}

/// Words over a picture over a button: the page every part of the flow that is
/// not the card's own is built on, with the button where the card page has its
/// own, so «سوّ بطاقتك» becomes «اختر صورة» without moving.
const Page = ({ later, words, art, action, busy, onAction, under }) => html`
  <div class="card-page flow-page">
    <header class="card-bar is-step"><span></span><span></span>${later ? html`<${FlowLater} onClick=${later} />` : html`<span></span>`}</header>
    <main class="flow-main">
      <div class="flow-words">${words}</div>
      <div class="flow-art">${art}</div>
    </main>
    <footer class="card-foot">
      <button class="card-action" onClick=${onAction} disabled=${busy} aria-busy=${busy}>${busy ? html`<span class="card-spin"></span>` : action}</button>
      <div class="flow-under">${under}</div>
    </footer>
  </div>
`

// ── Opening ───────────────────────────────────────────────────────────────

const WAITING_FOR = {
  both: t('خطوتين وينزل التصويت للفريق: بطاقتك، ثم المنطقة اللي أنت منها.'),
  card: t('باقي بطاقتك، وبعدها ينزل التصويت للفريق.'),
  place: t('باقي المنطقة اللي أنت منها، وبعدها ينزل التصويت للفريق.')
}
const ALREADY_OUT = {
  both: t('التصويت بدأ. كمّل بطاقتك ومنطقتك وتظهر للفريق على طول.'),
  card: t('التصويت بدأ. كمّل بطاقتك وتظهر للفريق على طول.'),
  place: t('التصويت بدأ. حدّد منطقتك عشان يبدأ منها إعلانك لو فزت.')
}

/// Why he is here, what is left, and how long he has. The card under it is his
/// own, writing itself, with only the photo missing: the thing the first step
/// asks for.
function Opening({ todo, released, card, worn, onBegin, onLeave }) {
  const now = useClock()
  const [drawn, setDrawn] = useState(false)
  useEffect(() => {
    success()
    const timer = setTimeout(() => setDrawn(true), 1300)
    return () => clearTimeout(timer)
  }, [])
  const left = todo.needsCard && todo.needsPlace ? 'both' : todo.needsCard ? 'card' : 'place'
  const time = released ? null
    : now < new Date(todo.deadline).getTime() ? html`باقي لك <bdi>${countdown(todo.deadline, now)}</bdi>`
      : now < new Date(todo.opensAt).getTime() ? html`ينزل التصويت بعد <bdi>${countdown(todo.opensAt, now)}</bdi> حتى لو ما كمّلت`
        : t('ينزل التصويت خلال لحظات')
  return html`
    <${Page} later=${released ? onLeave : null} action=${todo.needsCard ? t('سوّ بطاقتك') : t('حدّد منطقتك')} onAction=${onBegin}
      words=${html`<small class="truncate">${todo.title}</small><h1>أنت مرشّح لرجل المباراة 🏆</h1><p>${(released ? ALREADY_OUT : WAITING_FOR)[left]}</p>`}
      art=${drawn && html`<${CardAssembly} card=${card} portrait=${worn.portrait} rect=${worn.rect} />`}
      under=${time && html`<p role="timer">${time}</p>`} />
  `
}

// ── Where he is from ──────────────────────────────────────────────────────

/// The reveal's own timing, played faster: there it builds up to a winner, here
/// it answers a tap. It starts with the country in view and his place already
/// lit on it, and holds before the shot dissolves.
const LINE = timeline({ hasMap: true, hasPosition: false, hasRating: false })
const FROM = 1, PACE = 2, HOLD = 7.39

/// What he picks is what his announcement would open on, so the page plays that
/// opening: the country, then the dive onto his own place.
function PlacePage({ step, user, profile, onProfile }) {
  const [place, setPlace] = useState(null)
  const [onMap, setOnMap] = useState(null)
  const [finding, setFinding] = useState(false)
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [hadTrouble, setHadTrouble] = useState(false)
  const turn = useRef(0)

  async function choose(next) {
    const mine = ++turn.current
    setError(null)
    setPlace(next)
    setFinding(true)
    // His village's own border when it comes in time, else the region it is in.
    const border = next.border ?? await Promise.race([borderOf(next).catch(() => null), new Promise((done) => setTimeout(() => done(null), 3000))])
    const found = { ...next, border }
    const shot = await walkoutPlace({ hometown: { name: next.name, latitude: next.lat, longitude: next.lon, boundary: border } }).catch(() => null)
    if (mine !== turn.current) return
    setPlace(found)
    setOnMap(shot)
    setFinding(false)
  }
  // A place already on his profile that this vote does not have.
  useEffect(() => { const kept = hometownOf(profile); if (kept) choose(kept) }, [])

  async function save() {
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      const columns = hometownColumns(place)
      await updateProfile(user, columns)
      onProfile(columns)
    } catch {
      setHadTrouble(true)
      setError(t('تعذّر حفظ مكانك. تأكد من الاتصال وحاول مرة ثانية.'))
      setSaving(false)
      return
    }
    success()
    await step.finished()
    setSaving(false)
  }

  const busy = finding || saving
  return html`
    <div class="card-page flow-page">
      <header class="card-bar is-step">
        <span></span>
        <div><h1>من وين طال عمرك؟</h1><${FlowDots} step=${step} /></div>
        ${step.isOptional || hadTrouble ? html`<${FlowLater} onClick=${step.leave} />` : html`<span></span>`}
      </header>
      <main class="flow-map">
        <${Dive} place=${onMap} />
        ${!onMap && html`<p class=${finding ? 'is-away' : ''}>لو صرت رجل المباراة، يبدأ إعلانك من المكان اللي أنت منه.</p>`}
      </main>
      <footer class="card-foot">
        ${error && html`<p class="card-message" role="alert">${error}</p>`}
        <button class="card-action" disabled=${busy} aria-busy=${busy} onClick=${() => (place ? save() : setPicking(true))}>
          ${busy ? html`<span class="card-spin" aria-label=${saving ? t('نحفظ…') : t('نجهّز الخريطة…')}></span>` : place ? t('حفظ') : t('اختر مكانك')}
        </button>
        <div class="flow-under">${place && !busy && html`<button onClick=${() => setPicking(true)}>تغيير المكان</button>`}</div>
      </footer>
      ${picking && html`<${HometownSheet} place=${null} onPick=${(next) => { setPicking(false); choose(next) }} onClose=${() => setPicking(false)} />`}
    </div>
  `
}

/// Each place is a shot of its own, and takes the last one's place softly.
function Dive({ place }) {
  const host = useRef(null)
  const [size, setSize] = useState(null)
  const shown = useRef(null)
  useLayoutEffect(() => {
    // The land runs on under the bar and the button: cut at either, it would
    // show a straight edge no country has.
    const read = () => {
      const at = host.current.getBoundingClientRect(), page = host.current.closest('.flow-page').getBoundingClientRect()
      const next = { w: at.width, h: at.height, above: at.top - page.top, below: page.bottom - at.bottom }
      setSize((last) => (last && Object.keys(next).every((key) => Math.abs(last[key] - next[key]) < 0.5) ? last : next))
    }
    read()
    const watch = new ResizeObserver(read)
    watch.observe(host.current)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    if (!size?.w) return
    let live = true, frame = 0, thud = 0
    mapReady().then(() => {
      if (!live) return
      const sheet = document.createElement('div'), before = [...host.current.children]
      const scene = mapStage(sheet, size, place, LINE)
      const again = shown.current === place
      shown.current = place
      host.current.append(sheet)
      if (again || reduceMotion()) before.forEach((node) => node.remove())
      else {
        sheet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, easing: 'ease' })
        before.forEach((node) => { node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, easing: 'ease', fill: 'forwards' }).finished.then(() => node.remove(), () => {}) })
      }
      if (!place) { scene.draw(FROM); return }
      if (again || reduceMotion()) { scene.draw(HOLD); return }
      const start = performance.now()
      // Felt as the camera arrives, as in the reveal.
      thud = setTimeout(() => click(0.5), ((LINE.arrival - FROM) / PACE) * 1000)
      const draw = (at) => {
        const t = Math.min(HOLD, FROM + (Math.max(0, at - start) / 1000) * PACE)
        scene.draw(t)
        if (t < HOLD) frame = requestAnimationFrame(draw)
      }
      draw(start)
    }, () => {})
    return () => { live = false; cancelAnimationFrame(frame); clearTimeout(thud) }
  }, [size, place])
  return html`<div class="flow-dive" ref=${host} dir="ltr" role="img" aria-label=${place ? t`خريطة ${place.title}` : t('خريطة السعودية')}></div>`
}

// ── Done ──────────────────────────────────────────────────────────────────

const ENDINGS = {
  vote: [t('جاهز، والتصويت بدأ 🎉'), t('بطاقتك قدّام الفريق الحين. بالتوفيق!')],
  voting: [t('جاهز، والتصويت بدأ 🎉'), t('بطاقتك قدّام الفريق الحين. بالتوفيق!')],
  waiting: [t('كذا أنت جاهز ✨'), t('ينزل التصويت أول ما يكمّل بقية المرشحين.')],
  saved: [t('كذا أنت جاهز ✨'), t('بياناتك محفوظة.')],
  unfinished: [t('باقي شيء واحد'), t('ما قدرنا نكمّل بياناتك كلها. ينزل التصويت بعد شوي حتى لو بقي منها شيء.')]
}

/// What came of it: his finished card with his place under it, and the vote.
function Done({ ending, card, worn, place, voting, onCheck, onVote, onClose }) {
  // The last of the others may finish while he is still looking.
  useEffect(() => {
    if (ending !== 'waiting') return
    const timer = setInterval(() => { if (!document.hidden) onCheck() }, 10_000)
    return () => clearInterval(timer)
  }, [ending])
  const [title, detail] = ENDINGS[ending], votes = ending === 'vote'
  return html`
    <${Page} action=${votes ? t('صوّت الحين') : t('تم')} busy=${voting} onAction=${votes ? onVote : onClose}
      words=${html`<h1 class="change" key=${title}>${title}</h1><p class="change" key=${detail}>${detail}</p>`}
      art=${html`
        <div class="flow-card"><${PlayerCard} card=${card} portrait=${worn.portrait} rect=${worn.rect} /></div>
        ${place && html`<span class="flow-place"><${Icon.pin} />${place}</span>`}`}
      under=${votes && html`<button onClick=${onClose}>تم</button>`} />
  `
}
