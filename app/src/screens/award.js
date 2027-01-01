import { useEffect, useLayoutEffect, useMemo, useRef, useState } from '../../vendor/preact.js'
import { DIRECTION, html, t, word } from '../words.js'
import { getRating } from '../api.js'
import { Icon, MemberAvatar, Menu, Spinner, TwoLines, useClock, useModal, useWide } from '../ui.js'
import { reduceMotion, SETTLE } from '../motion.js'
import { useLayer } from '../router.js'
import { counted, firstName, parseDate } from '../format.js'
import { exactPosition, isRated } from '../sports.js'
import { PlayerCard, readPortrait, usePortrait } from '../card/art.js'
import { click } from '../haptics.js'
import { demoAwardOptions } from '../fixture.js'
import { countdown, hasSeenWalkout, inWindow, markWalkoutSeen, missingDetails, missingText, placeOf, winnerOf } from '../award.js'
import { WinnerStage } from '../award/stage.js'
import { walkoutPlace, warmMap } from '../award/map.js'
import { Cheers } from './award-cheers.js'
import { ConfirmSheet } from './confirm.js'
import { useSpoken, useTitle } from '../title.js'
import { ArtEdges, BarEdges, barsLeave } from '../chrome.js'

/// Man of the match on the date's page, and the page it opens
/// (MatchAwardEntryView.swift, MatchAwardFlowView.swift).

const VOTES = { singular: 'صوت', dual: 'صوتين', plural: 'أصوات', english: ['vote', 'votes'] }

// ── On the date's page ────────────────────────────────────────────────────

/// What it says, in one line and another, and what there is to do now. `hears`
/// is whether this browser will be told.
function entryCopy(award, me, hears) {
  // The vote waits for him, organizer or not: that comes before all.
  if (award.todo) return [t('أنت مرشّح لرجل المباراة'), t('كمّل بياناتك عشان ينزل التصويت.'), t('كمّلها الحين')]
  if (award.waiting) {
    const left = missingDetails(award.players, me.id)
    return [t('ننتظر المرشحين'), left ? t`باقي ${left}، وبعدها ينزل التصويت.` : t('ينزل التصويت خلال لحظات')]
  }
  // He has done his part, and the other two have not.
  if (award.isNominated) return [t('أنت مرشّح لرجل المباراة'), t('ينزل التصويت أول ما يكمّل بقية المرشحين.')]
  switch (award.status) {
    case 'nomination':
      return award.canNominate
        ? [t('رشّح ثلاثة لاعبين'), t('والفريق يصوّت على واحد منهم.'), t('رشّح الحين')]
        : [t('الترشيحات عند المشرف'), hears ? t('يوصلك تنبيه أول ما يبدأ التصويت.') : t('ينزل التصويت هنا أول ما يرشّح.')]
    case 'open':
      return award.myVoteId
        ? [t('وصل صوتك'), t('النتيجة تطلع أول ما يخلص التصويت.')]
        : [t('مين صنع الفارق اليوم؟'), t('صوّت لرجل المباراة. التصويت سرّي.'), t('صوّت الحين')]
    case 'announcing': return [t('نعلن النتيجة…'), t('رجل المباراة بعد لحظات.'), t('شوف')]
    default: return [t('طلع رجل المباراة'), t('شوف من اختاره الفريق.'), t('شوف النتيجة')]
  }
}

/// The biggest thing on the page while the award is running, made of the page's
/// own pieces. What sets it apart is size and a stated next step, never a
/// colour of its own.
export function AwardEntry({ award, endedAt, me, hears, onOpen }) {
  if (award ? award.status === 'unavailable' : !inWindow(endedAt)) return null
  const [title, detail, action] = award ? entryCopy(award, me, hears) : [t('رجل المباراة'), t('جارٍ التحميل…')]
  return html`
    <button class="award-entry enter" style="--i:1" onClick=${onOpen}>
      <span class="award-entry-head">
        <span class="award-entry-mark"><${Icon.trophy} /></span>
        <span class="award-entry-text">
          <small>رجل المباراة</small>
          <strong>${title}</strong>
          <span>${detail}</span>
        </span>
        ${!action && html`<span class="chev"><${Icon.chevronStart} /></span>`}
      </span>
      ${action && html`<span class="award-entry-action">${action}</span>`}
    </button>
  `
}

// ── The page ──────────────────────────────────────────────────────────────

const known = new Map()
/// His rating as his card shows it. The server's numbers already carry the
/// award, so they are asked for again once there is a winner.
function statsOf(player, { workspaceId, sport, closed }) {
  const key = [workspaceId, sport, player.userId, closed].join('|')
  if (!player.userId || !workspaceId) return Promise.resolve(null)
  if (!known.has(key)) {
    known.set(key, getRating(sport, workspaceId, player.userId)
      .then((answer) => (answer?.ratings_count && answer.average?.overall != null ? answer.average : null))
      .catch(() => { known.delete(key); return null }))
  }
  return known.get(key)
}

const cardOf = (player, sport, stats) => ({
  name: player.name, position: player.position, sport,
  scores: stats, overall: stats?.overall ?? null, unknown: !stats
})

/// `model` is the date's own (award.js), so the page opens on what the entry
/// said. `roster` knows a volleyball player's position in volleyball.
export function AwardPage({ model, event, sport: groupSport, roster, art, me, onTodo, onClose }) {
  const { award } = model
  const wide = useWide()
  const sport = isRated(groupSport) ? groupSport : 'soccer'
  const page = useRef(null)
  const leaving = useRef(false)
  const close = () => {
    if (leaving.current) return
    leaving.current = true
    if (reduceMotion()) { onClose(); return }
    barsLeave()
    page.current.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(26px)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' })
      .finished.catch(() => {}).then(onClose)
  }
  const box = useModal(() => close())
  useLayer(() => close())
  useLayoutEffect(() => {
    if (!reduceMotion()) page.current.animate([{ opacity: 0, transform: 'translateY(34px)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: SETTLE })
  }, [])
  useEffect(() => { warmMap() }, [])

  // The roster knows who he is in this sport; the award only carries football's
  // position.
  const players = useMemo(() => (award?.players ?? []).map((player) => {
    const row = sport === 'soccer' ? null : roster?.find((each) => each.participant_id === player.id)
    return row ? { ...player, position: exactPosition(row.player_position, sport) ?? '' } : player
  }), [award?.players, roster, sport])
  const winner = winnerOf(award) && players.find(({ id }) => id === award.winnerId)

  useTitle(t('رجل المباراة'), true)
  const [moment, setMoment] = useState('playing')
  const [run, setRun] = useState(0)
  const [covered, setCovered] = useState(false)
  const [changing, setChanging] = useState(false)
  useEffect(() => { setChanging(false) }, [award?.status])
  const [round, setRound] = useState(0)

  const options = demoAwardOptions(event.id, award)
  const tryOption = async (act) => {
    act()
    if (!winner) { setMoment('playing'); setRun(0) }
    setChanging(false)
    setRound((n) => n + 1)
    await model.load()
  }

  const ask = { workspaceId: event.workspace_id, sport, closed: award?.status === 'closed' }
  const shared = { award, players, model, ask, me, wide, close, onTodo }
  const phase = !award ? 'loading'
    : award.waiting ? 'waiting'
      : award.status === 'nomination' ? 'naming'
        : award.status === 'announcing' ? 'announcing'
          : winner ? 'winner'
            : award.status === 'open' || award.status === 'closed' ? 'ballot' : 'none'
  const voted = award?.status === 'open' && !changing && players.find(({ id }) => id === award.myVoteId)
  useSpoken({
    waiting: t('ننتظر المرشحين'), naming: t('الترشيح'), announcing: t('النتيجة بعد لحظات'),
    winner: moment === 'playing' ? t('رجل المباراة') : t`رجل المباراة ${winner?.name}`,
    ballot: voted ? t`تصويتك لـ ${voted.name}، بانتظار النتائج` : award?.status === 'open' ? t('التصويت مفتوح') : t('انتهى التصويت')
  }[phase])

  return html`
    <div class="award ${wide ? 'is-wide' : ''}" data-phase=${phase} ref=${(node) => { page.current = node; box.current = node }} tabindex="-1"
         role="dialog" aria-modal="true" aria-label="رجل المباراة">
      ${phase !== 'ballot' && html`
        <div class="award-art"><img src=${art} alt="" /></div>
        <${ArtEdges} art=${art} dim=${phase === 'winner' ? SCENE[moment] : [0.54, 0.54]} over front=${phase === 'winner'} />`}
      <header class="award-bar">
        <button class="glass-circle" onClick=${close} aria-label="إغلاق" title="إغلاق"><${Icon.close} /></button>
        <h2 class="truncate ${winner && moment !== 'playing' ? 'is-away' : ''}">${award?.title ?? t('رجل المباراة')}</h2>
        <span class="award-bar-end">
          ${options.length > 0 && html`
            <${Menu} class="glass-circle" label="خيارات التجربة" items=${options.map(([title, act]) => ({ title, onSelect: () => tryOption(act) }))}><${Icon.more} /><//>`}
          ${winner
            ? moment === 'revealed' && html`<button class="glass-circle award-replay" onClick=${() => { setMoment('playing'); setRun((n) => n + 1) }} aria-label="إعادة العرض" title="إعادة العرض"><${Icon.replay} /></button>`
            : html`<button class="glass-circle ${model.loading ? 'is-turning' : ''}" disabled=${model.loading || model.saving} onClick=${model.load} aria-label="تحديث" title="تحديث"><${Icon.refresh} /></button>`}
        </span>
      </header>

      ${phase === 'loading' && (model.error
        ? html`<${Quiet} title="رجل المباراة" text=${model.error}><button class="action action-glass" onClick=${model.load}>إعادة المحاولة</button><//>`
        : html`<div class="award-body is-middle"><${Spinner} /></div>`)}
      ${phase === 'none' && html`<${Quiet} title="التصويت غير متاح" text="يبدأ الترشيح بعد نهاية التمرين." />`}
      ${phase === 'announcing' && html`
        <div class="award-body is-middle">
          <${Heading} title="نعلن رجل المباراة…" text="انتهى التصويت، وتظهر النتيجة خلال لحظات." />
          <${Spinner} />
        </div>`}
      ${phase === 'waiting' && html`<${WaitingRoom} ...${shared} />`}
      ${phase === 'naming' && html`<${Naming} key=${round} ...${shared} />`}
      ${phase === 'ballot' && html`<${Ballot} key=${`${award.status}${round}`} ...${shared} changing=${changing} onChanging=${setChanging} />`}
      ${phase === 'winner' && html`
        <${Winner} key=${winner.id} ...${shared} winner=${winner} run=${run} held=${covered} onMoment=${(next) => {
          setMoment(next)
          if (next === 'revealed') markWalkoutSeen(award.eventId)
        }} />
        ${moment === 'revealed' && html`<${Cheers} model=${model} me=${me} onCover=${setCovered} />`}`}
    </div>
  `
}

/// How much of the picture's light the winner's scene leaves at its top and its
/// foot: in the words, in the dark before he is lit, and once he is (reveal.dim).
const SCENE = { playing: [0.5, 0.28], light: [0.19, 0.11], revealed: [0.36, 0.2] }

const Heading = ({ title, text }) => html`
  <div class="award-heading"><${Icon.trophy} /><h1>${title}</h1><p>${text}</p></div>
`
const Quiet = ({ title, text, children }) => html`
  <div class="award-body is-middle"><${Heading} title=${title} text=${text} />${children && html`<div class="award-quiet">${children}</div>`}</div>
`
/// `steady` keeps the line under the button whether or not it has one, so the
/// button stays where it is from one state to the next.
const Foot = ({ error, steady, children }) => html`
  <footer class="award-foot ${steady ? 'is-steady' : ''}"><div>${error && html`<p class="award-error" role="alert">${error}</p>`}${children}</div></footer>
`

// ── The organizer names three ─────────────────────────────────────────────

function Naming({ award, players, model, me, onTodo }) {
  const [chosen, setChosen] = useState([])
  const [asking, setAsking] = useState(false)
  const three = chosen.map((id) => players.find((player) => player.id === id)).filter(Boolean)
  const left = missingDetails(three, me.id)
  const pick = (id) => {
    if (chosen.includes(id)) setChosen(chosen.filter((each) => each !== id))
    else if (chosen.length < 3) setChosen([...chosen, id])
    else return
    click(0.4)
  }
  const publish = async () => {
    setAsking(false)
    if (await model.nominate(chosen)) return
    // He named himself and has something to finish.
    if (three.some((player) => player.userId === me.id && (player.needsCard || player.needsPlace))) onTodo()
  }

  if (!award.canNominate) {
    const [title, text] = award.isNominated
      ? [t('أنت مرشّح لرجل المباراة'), award.todo ? t('كمّل بياناتك عشان ينزل التصويت.') : t('ينزل التصويت أول ما يكمّل بقية المرشحين.')]
      : [t('من صنع الفارق؟'), t('بانتظار ترشيحات المشرف. يلزم وجود ثلاثة لاعبين مسجلين على الأقل.')]
    return html`
      <div class="award-body is-middle"><${Heading} title=${title} text=${text} /></div>
      ${award.todo && html`<${Foot}><button class="action action-glass" onClick=${onTodo}>كمّل بياناتك</button><//>`}
    `
  }
  return html`
    <div class="award-body has-list">
      <${Heading} title="من صنع الفارق؟" text="رشّح ثلاثة لاعبين، وخلّ الاختيار للفريق." />
      <div class="award-slots" aria-hidden="true">
        ${[0, 1, 2].map((i) => html`
          <span class="award-slot" key=${i}>
            <span class="award-slot-ring">${three[i] ? html`<span class="change" key=${three[i].id}><${MemberAvatar} name=${three[i].name} url=${three[i].avatarURL} size=${56} /></span>` : i + 1}</span>
            <span class="truncate">${three[i] ? firstName(three[i].name) : t('مرشّح')}</span>
          </span>`)}
      </div>
      <div class="award-tiles" role="group" aria-label="اللاعبون">
        ${players.map((player) => {
          const on = chosen.includes(player.id)
          return html`
            <button class="award-tile" key=${player.id} aria-pressed=${on} disabled=${!on && chosen.length === 3} onClick=${() => pick(player.id)}>
              <span class="award-tile-top"><i>${on && html`<${Icon.check} />`}</i><small>${word(player.position)}</small></span>
              <${MemberAvatar} name=${player.name} url=${player.avatarURL} size=${70} />
              <${TwoLines} as="strong">${player.name}<//>
            </button>`
        })}
      </div>
    </div>
    <${Foot} error=${model.error}>
      <button class="action action-glass" disabled=${three.length !== 3 || model.saving} onClick=${() => setAsking(true)}>
        ${model.saving ? html`<span class="spinner spinner-small"></span>` : html`نشر المرشحين · <span dir="ltr">${three.length}/3</span>`}
      </button>
      <p class="award-note">التصويت سرّي ومدته ساعة، وينتهي قبلها إذا صوّت الجميع.</p>
    <//>
    ${asking && html`<${ConfirmSheet} kind="action-prominent" title="نشر المرشحين الثلاثة؟"
      message=${left
        // Before he commits to them, not after: he may rather name someone who
        // is ready.
        ? t`باقي ${left}. نطلبها الآن، وينزل التصويت أول ما تكتمل أو بعد 20 دقيقة بالكثير. لا يمكن تغيير المرشحين بعد النشر.`
        : t('سيصل تنبيه للاعبين المسجلين. يستمر التصويت ساعة، وينتهي قبلها إذا صوّت الجميع. لا يمكن تغيير المرشحين بعد النشر.')}
      confirm=${left ? t('نشر الترشيح') : t('نشر وفتح التصويت')} onConfirm=${publish} onClose=${() => setAsking(false)} />`}
  `
}

// ── Waiting for a card or a place ─────────────────────────────────────────

/// Who is ready, what each of the others is missing, and how long it can last:
/// whom to call, and until when.
function WaitingRoom({ award, players, me, close, onTodo }) {
  const now = useClock()
  const { deadline, opensAt } = award.waiting
  return html`
    <div class="award-body is-middle">
      <${Heading} title="ننتظر المرشحين" text="ينزل التصويت للفريق أول ما تكتمل بياناتهم." />
      <div class="award-waiting">
        ${players.map((player) => {
          const state = missingText(player, player.userId === me.id)
          return html`
            <span class="award-nominee ${state ? '' : 'is-ready'}" key=${player.id}>
              <span class="award-nominee-ring"><svg viewBox="0 0 86 86" aria-hidden="true"><circle cx="43" cy="43" r="41.75" /></svg><${MemberAvatar} name=${player.name} url=${player.avatarURL} size=${76} /></span>
              <strong class="truncate">${firstName(player.name)}</strong>
              <small>${state ?? t('جاهز')}</small>
            </span>`
        })}
      </div>
      <div class="award-clock" role="timer">
        <b dir="ltr">${countdown(opensAt, now)}</b>
        <p>أقصى انتظار، وبعدها ينزل التصويت حتى لو بقي أحد.</p>
        <small>${now < new Date(deadline).getTime()
          ? html`بعد <bdi>${countdown(deadline, now)}</bdi> ننبّهك باسم اللي ما كمّل عشان تكلّمه.`
          : t('كلّم اللي باقي الآن عشان يلحق.')}</small>
      </div>
    </div>
    <${Foot}>
      ${award.todo
        ? html`<button class="action action-glass" onClick=${onTodo}>كمّل بياناتك</button>`
        : html`<button class="action action-glass" onClick=${close}>تم</button>`}
    <//>
  `
}

// ── The vote ──────────────────────────────────────────────────────────────

/// One card in front, the others a step back on either side. Voting does not
/// leave the page: the card he chose comes forward and the others make room.
function Ballot({ award, players, model, ask, close, changing, onChanging }) {
  const open = award.status === 'open'
  const chosen = open && !changing ? players.find(({ id }) => id === award.myVoteId) : null
  const first = Math.max(0, players.findIndex(({ id }) => id === (award.myVoteId ?? award.winnerId ?? players[1]?.id)))
  const [front, setFront] = useState(first)
  const row = useRef(null), still = reduceMotion()
  const player = players[front] ?? players[0]
  const now = useClock()

  /// Where each card stands from the middle, in cards: what its size, its
  /// light and its turn come from.
  const place = () => {
    const node = row.current
    if (!node) return
    const middle = node.scrollLeft + node.clientWidth / 2
    let nearest = 0, best = Infinity
    ;[...node.children].forEach((card, i) => {
      const off = (card.offsetLeft + card.offsetWidth / 2 - middle) / (card.offsetWidth + 16)
      card.style.setProperty('--off', Math.max(-1, Math.min(1, off)).toFixed(3))
      card.style.setProperty('--away', Math.min(1, Math.abs(off)).toFixed(3))
      if (Math.abs(off) < best) { best = Math.abs(off); nearest = i }
    })
    return nearest
  }
  const go = (to, smoothly = true) => {
    const node = row.current, card = node?.children[to]
    if (card) node.scrollTo({ left: card.offsetLeft + card.offsetWidth / 2 - node.clientWidth / 2, behavior: smoothly && !still ? 'smooth' : 'instant' })
  }
  useLayoutEffect(() => {
    go(first, false)
    place()
    const settle = () => { go(shown.current, false); place() }
    window.addEventListener('resize', settle)
    return () => window.removeEventListener('resize', settle)
  }, [])
  const shown = useRef(first)
  const onScroll = () => {
    const nearest = place()
    if (nearest === undefined || nearest === shown.current) return
    shown.current = nearest
    setFront(nearest)
    model.forget()
    click(0.3)
  }
  useEffect(() => {
    if (chosen) return
    const key = (event) => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
      if (!by || event.defaultPrevented) return
      event.preventDefault()
      go(Math.min(players.length - 1, Math.max(0, shown.current + by)))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [chosen?.id, players.length])

  const vote = async () => { if (!await model.vote(player.id)) onChanging(false) }
  const keep = () => { go(first); onChanging(false) }
  const mine = award.myVoteId === player?.id
  const closesAt = parseDate(award.closesAt)
  const total = award.totalVotes ?? 0

  return html`
    <div class="award-ground" aria-hidden="true">${players.map((each, i) => html`<${Ground} key=${each.id} url=${each.portraitURL} on=${i === front} />`)}</div>
    <${BarEdges} top="rgb(97, 97, 97)" foot="rgb(62, 62, 62)" over />
    <div class="award-body is-ballot ${chosen ? 'is-chosen' : ''}">
      <h1 class="award-title">${open ? html`<span class="change" key=${Boolean(chosen)}>${chosen ? t('تصويتك') : t('صوت')}</span><small>لرجل المباراة</small>` : t('انتهى التصويت')}</h1>
      <div class="ballot" dir="ltr" ref=${row} onScroll=${onScroll}>
        ${players.map((each, i) => html`
          <div class="ballot-card ${i === front ? 'is-front' : ''}" key=${each.id} inert=${Boolean(chosen) && i !== front} onClick=${i !== front && !chosen ? () => go(i) : undefined}>
            <div class="ballot-face"><${NomineeCard} player=${each} ask=${ask} /></div>
            ${!open && each.votes != null && html`<b class="ballot-votes" dir=${DIRECTION}>${counted(each.votes, VOTES)}</b>`}
          </div>`)}
      </div>
      <div class="award-under">
        <div class="award-progress" aria-hidden=${Boolean(chosen)}>
          <span class="award-dots" dir="ltr" aria-hidden="true">${players.map((each, i) => html`<i key=${each.id} class=${i === front ? 'is-on' : ''}></i>`)}</span>
          ${model.error ? html`<p class="award-error change" role="alert">${model.error}</p>` : open && html`
            ${award.voterCount > 0 && html`
              <span class="award-count" role="progressbar" aria-label="المصوتون" aria-valuemin="0" aria-valuemax=${award.voterCount} aria-valuenow=${award.votedCount}>
                <i style=${`width:${Math.min(1, award.votedCount / award.voterCount) * 100}%`}></i>
              </span>
              <span>صوّت ${award.votedCount} من ${award.voterCount}</span>`}
            ${closesAt && html`<small role="timer">${closesAt > now ? html`ينتهي بعد <bdi>${countdown(closesAt, now)}</bdi>` : t('ينتهي الآن')}</small>`}`}
        </div>
        <div class="award-mine" aria-hidden=${!chosen}>
          <strong>${player?.name}</strong>
          <span><${Icon.checkCircle} />تصويتك · بانتظار النتائج</span>
        </div>
      </div>
    </div>
    <${Foot} steady>
      ${!open
        ? html`<p class="award-thanks">${total ? t`${counted(total, VOTES)} · شكرًا لكل من شارك` : t('لم تُسجّل أصوات هذه المرة.')}</p><button class="action action-glass" onClick=${close}>تم</button>`
        : chosen
          ? html`
            <button class="action action-glass" onClick=${close}>تم</button>
            ${award.canVote && html`<button class="award-link" onClick=${() => onChanging(true)}>تغيير اختياري</button>`}`
          : html`
            <button class="action action-glass" disabled=${!award.canVote || mine || model.saving} onClick=${vote}>
              ${model.saving ? html`<span class="spinner spinner-small"></span>` : html`<span class="change" key=${player?.id}>${mine ? t('تصويتك ✓') : t`صوّت لـ ${player?.name ?? t('اللاعب')}`}</span>`}
            </button>
            ${changing && html`<button class="award-link" disabled=${model.saving} onClick=${keep}>الاحتفاظ باختياري السابق</button>`}
            ${!award.canVote && html`<p class="award-note">التصويت للمسجلين في الموعد فقط</p>`}`}
    <//>
  `
}

function NomineeCard({ player, ask }) {
  const portrait = usePortrait(player.portraitURL)
  const [stats, setStats] = useState()
  useEffect(() => {
    let live = true
    statsOf(player, ask).then((answer) => { if (live) setStats(answer) })
    return () => { live = false }
  }, [player.userId, ask.closed, ask.sport])
  return html`<${PlayerCard} card=${cardOf(player, ask.sport, stats)} portrait=${portrait} stir=${stats ? 'rated' : 'new'} />`
}

/// The page takes its light from whoever is in front: his own picture, so far
/// out of focus that only its colours are left.
function Ground({ url, on }) {
  const canvas = useRef(null), portrait = usePortrait(url)
  useLayoutEffect(() => {
    const context = canvas.current.getContext('2d'), { width, height } = canvas.current
    context.fillStyle = '#f5f5f5'
    context.fillRect(0, 0, width, height)
    if (!portrait) return
    const { small } = portrait, scale = Math.max(width / small.width, height / small.height)
    context.drawImage(small, (width - small.width * scale) / 2, (height - small.height * scale) / 2, small.width * scale, small.height * scale)
  }, [portrait])
  return html`<canvas ref=${canvas} width="40" height="60" class=${on ? 'is-on' : ''}></canvas>`
}

// ── The winner ────────────────────────────────────────────────────────────

/// Everything the scene is drawn from is in hand before it starts: a card
/// cannot change halfway down.
function Winner({ award, winner, ask, run, held, onMoment }) {
  const [made, setMade] = useState(null)
  const seen = useRef(hasSeenWalkout(award.eventId))
  useEffect(() => {
    let live = true
    Promise.all([
      statsOf(winner, ask),
      winner.portraitURL ? readPortrait(winner.portraitURL).catch(() => null) : null,
      walkoutPlace(winner).catch(() => null)
    ]).then(([stats, portrait, place]) => { if (live) setMade({ stats, portrait, place }) })
    return () => { live = false }
  }, [])
  if (!made) return html`<div class="award-body is-middle"><${Spinner} /></div>`
  return html`
    <${WinnerStage} name=${winner.name} place=${made.place} placeName=${placeOf(winner)} position=${word(winner.position)}
      overall=${made.stats?.overall ?? null} face=${{ card: cardOf(winner, ask.sport, made.stats), portrait: made.portrait }}
      startsRevealed=${seen.current} held=${held} run=${run} onMoment=${onMoment} />
  `
}
