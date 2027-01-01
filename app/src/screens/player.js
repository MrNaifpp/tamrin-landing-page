import { useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact.js'
import { html, isEnglish, t } from '../words.js'
import { getRating, submitRating } from '../api.js'
import { ON_ITS_SIDE, Icon, MemberAvatar, PositionTag, Sheet, useDark, useMedia } from '../ui.js'
import { reduceMotion, useDismissible } from '../motion.js'
import { arabicDate, arabicTime, parseDate } from '../format.js'
import { RATING_SPORTS, bandColor, bandInk, bandLabel, exactPosition, isRated, neutralScores, outlierOf, overallFor } from '../sports.js'
import { CARD, PlayerCard, centerOf } from '../card/art.js'
import { useWornCard } from '../card/worn.js'
import { BandWord, RatingRuler } from '../ruler.js'
import { RatingOnboarding, shouldShowRatingOnboarding } from './rating.js'
import { click, success } from '../haptics.js'
import { useSpoken } from '../title.js'

/// PlayerDetailsSheet, the member's side. It opens on the player himself, his
/// card when he has one, and what anyone may act on follows underneath.
///
/// Rating is a trade: whoever may rate sees the group's number only once he
/// has given his. On a phone the card stays over the ruler and comes in close
/// on the attribute in hand; on a computer the two stand side by side.
///
/// `player` is { userId, name, avatarUrl, cardUrl, position, seatNumber,
/// registeredBy, joinedAt }, and `sport` the group's.

const REFUSALS = {
  is_self: t('ما تقدر تقيّم نفسك.'),
  not_a_member: t('هذا اللاعب ما عاد عضوًا في المجموعة.'),
  position_required: t('لازم يحدد اللاعب مركزه قبل التقييم.'),
  out_of_range: t('قيم التقييم لازم تكون بين 0 و 100.')
}

export function PlayerSheet({ player, workspaceId, sport, meId, onRemove, onClose }) {
  const { closing, dismiss } = useDismissible(null)
  const isMe = player.userId === meId
  const canView = Boolean(player.userId && workspaceId) && isRated(sport)
  const canRate = canView && !isMe
  const wide = useMedia(`(min-width: 900px) and (min-height: 540px), ${ON_ITS_SIDE}`)

  const [rating, setRating] = useState(null)
  const [loading, setLoading] = useState(canView)
  const [failed, setFailed] = useState(false)
  const [draft, setDraft] = useState(null)
  /// The locked look kept for a beat after my first rating of him lands, so
  /// the numbers are seen arriving rather than found there.
  const [held, setHeld] = useState(false)
  const [onboarding, setOnboarding] = useState(false)

  useEffect(() => {
    if (!canView) return
    let live = true
    getRating(sport, workspaceId, player.userId)
      .then((answer) => { if (live) setRating(answer) }, () => { if (live) setFailed(true) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [player.userId, workspaceId, sport])
  useEffect(() => {
    if (!held) return
    const open = setTimeout(() => { setHeld(false); click(0.4) }, 760)
    return () => clearTimeout(open)
  }, [held])

  const worn = useWornCard(isMe ? meId : null, { player_card_url: player.cardUrl })
  // The position just fetched wins over the list's, which may be a page old.
  const positionText = String(rating?.position || player.position || '').trim()
  const position = exactPosition(positionText, sport)
  const attributes = isRated(sport) ? RATING_SPORTS[sport].attributes : []

  const average = rating?.average
  const hasAverage = Boolean(rating?.ratings_count && average?.overall != null)
  const shows = (!canRate || rating?.has_rated) && !held
  const locked = hasAverage && !shows
  const status = statusOf({ rating, hasAverage, shows, loading: loading && !rating, failed, canRate, position })
  const mayRate = canRate && Boolean(position) && !loading

  const begin = () => {
    setOnboarding(false)
    setDraft({ scores: { ...neutralScores(sport), ...pick(rating?.mine, attributes) }, step: 0, reached: rating?.mine ? attributes.length : 0 })
  }
  const rate = () => { click(0.4); shouldShowRatingOnboarding() ? setOnboarding(true) : begin() }
  const finish = (summary) => {
    if (rating?.ratings_count && !rating.has_rated && !reduceMotion()) setHeld(true)
    setRating(summary)
    setDraft(null)
    success()
  }

  const key = draft && attributes[draft.step]?.key
  useSpoken(draft ? attributes[draft.step]?.title ?? t('تقييمك') : held ? null : status.title)
  const shown = draft ? attributes.slice(0, draft.reached + 1).map((each) => each.key) : null
  const card = {
    name: player.name, position: positionText, sport,
    scores: draft?.scores ?? average,
    overall: draft ? (key ? null : overallFor(draft.scores, position, sport)) : hasAverage ? average.overall : null,
    unknown: !draft && !hasAverage,
    locked: !draft && locked,
    change: !draft && hasAverage && !locked ? rating.trend : null,
    focus: key, shown,
    tones: shown && Object.fromEntries(shown.map((each) => [each, bandColor(draft.scores[each], 'light')]))
  }

  const body = useRef(null), slot = useRef(null), panel = useRef(null)
  const [place, setPlace] = useState(null)
  /// Where the card goes over the ruler: in close on the attribute in hand, or
  /// whole in the room that is left when all six are done.
  const aim = () => {
    if (!draft || wide || !worn.has) { setPlace(null); return }
    const view = body.current, at = slot.current
    const width = view.clientWidth, room = view.clientHeight - panel.current.offsetHeight
    const fit = at.offsetWidth / CARD.width, close = Math.min(2.35, width / 185, room / 120)
    const near = key && !reduceMotion()
    const scale = near ? close : Math.min(fit, (room - 44) / CARD.height)
    const target = near ? centerOf(sport, key) : { x: CARD.width / 2, y: CARD.height / 2 }
    const x = width / 2 - (target.x - CARD.width / 2) * scale - (at.offsetLeft + at.offsetWidth / 2)
    const y = room / 2 + 8 - (target.y - CARD.height / 2) * scale - (at.offsetTop - view.scrollTop + at.offsetHeight / 2)
    setPlace(`translate(${x}px, ${y}px) scale(${scale / fit})`)
  }
  useLayoutEffect(aim, [draft?.step, Boolean(draft), wide, worn.has])
  useEffect(() => {
    if (!draft) return
    window.addEventListener('resize', aim)
    return () => window.removeEventListener('resize', aim)
  })

  const facts = html`
    ${(player.seatNumber || player.joinedAt || (worn.has && player.registeredBy)) && html`
      <div class="facts">
        ${player.seatNumber && html`<${Fact} icon=${Icon.flag} caption=${isMe ? t('ترتيبك في التسجيل') : t('ترتيبه في التسجيل')} value=${ordinal(player.seatNumber)} />`}
        ${worn.has && player.registeredBy && html`<${Fact} icon=${Icon.person} caption=${isMe ? t('سجّلك') : t('سجّله')} value=${player.registeredBy} />`}
        ${player.joinedAt && html`<${Fact} icon=${Icon.clock} caption=${isMe ? t('سجّلت يوم') : t('سجّل يوم')}
            value=${`${arabicDate(parseDate(player.joinedAt))} · ${arabicTime(parseDate(player.joinedAt))}`} />`}
      </div>`}
    ${onRemove && html`<button class="way-out is-danger" onClick=${() => dismiss(onRemove)}>إزالة اللاعب من التمرين</button>`}`

  return html`
    <${Sheet} title="" label=${player.name} tone="auto" class=${`player ${worn.has ? 'has-card' : ''} ${draft ? 'is-rating' : ''} ${canRate ? '' : 'is-brief'}`}
              closing=${closing} onClose=${onClose} onBack=${draft ? () => setDraft(null) : undefined} leave=${false}
              trailing=${html`<button class="is-strong" onClick=${() => dismiss(onClose)}>تم</button>`}>
      <div class="player-body" ref=${body}>
        ${worn.has
          ? html`
            <div class="player-slot" ref=${slot} style=${place ? `transform:${place}` : ''}
                 onClick=${locked && !held && mayRate && !draft ? rate : undefined}>
              <${PlayerCard} card=${card} portrait=${worn.portrait} rect=${worn.rect} stir=${draft ? 'rating' : locked ? 'locked' : hasAverage ? 'open' : 'new'} />
            </div>`
          : html`
            <div class="player-who">
              <${MemberAvatar} name=${player.name} url=${player.avatarUrl} size=${104} />
              <div><h2>${player.name}</h2>${player.registeredBy && html`<p>سجّله ${player.registeredBy}</p>`}</div>
              ${positionText && html`<${PositionTag} position=${positionText} />`}
            </div>`}

        <div class="player-rest" inert=${Boolean(draft)}>
          ${canView && (worn.has
            ? html`
              <div class="vstack" style="gap:12px">
                <div class="rated-row">
                  <span class="rated-well">${status.raters ?? html`<${status.icon} />`}</span>
                  <${StatusText} status=${status} />
                </div>
                ${mayRate && html`<button class="blue-button" onClick=${rate}><${status.actionIcon} /> ${status.action}</button>`}
              </div>`
            : html`
              <div class="rating-panel" key=${shows && hasAverage ? 'open' : 'closed'}>
                <div class="hstack" style="gap:14px">
                  <${Crest} value=${shows && hasAverage ? average.overall : null} />
                  <${StatusText} status=${status} counted />
                </div>
                ${shows && hasAverage && html`<${AttributeGrid} attributes=${attributes} scores=${average} />`}
                ${mayRate && html`<button class=${shows && hasAverage ? 'quiet-action' : 'blue-button'} onClick=${rate}><${status.actionIcon} /> ${status.action}</button>`}
              </div>`)}
          ${facts}
        </div>

        ${draft && html`<${RatingPanel} key="rating" box=${panel} player=${player} sport=${sport} position=${position}
          draft=${draft} onDraft=${setDraft} rating=${rating} overCard=${worn.has} near=${worn.has && !wide && !reduceMotion()}
          submit=${(scores) => submitRating(sport, workspaceId, player.userId, scores)}
          onFinish=${finish} onCancel=${() => setDraft(null)} />`}
      </div>
    <//>
    ${onboarding && html`<${RatingOnboarding} onClose=${begin} />`}
  `
}

const pick = (from, attributes) => (from ? Object.fromEntries(attributes.map(({ key }) => [key, from[key]])) : {})

/// What his page says about his rating before any number: who rated him, and
/// what is left for me to do about it. PlayerRatingStatus, word for word.
function statusOf({ rating, hasAverage, shows, loading, failed, canRate, position }) {
  const people = (ofMe) => {
    const n = rating.ratings_count
    if (n === 1) return ofMe ? t('لاعب قيّمك') : t('لاعب قيّمه')
    if (n <= 10) return ofMe ? t('لاعبين قيّموك') : t('لاعبين قيّموه')
    return ofMe ? t('لاعب قيّموك') : t('لاعب قيّموه')
  }
  const action = rating?.has_rated
    ? { action: t('عدّل تقييمك'), actionIcon: Icon.sliders }
    : { action: t('قيّم اللاعب'), actionIcon: Icon.star }
  if (hasAverage && shows) {
    const words = [bandLabel(rating.average.overall), canRate && rating.mine && t`تقييمك: ${rating.mine.overall}`]
    return { raters: rating.ratings_count, title: people(!canRate), detail: words.filter(Boolean).join(' · '), ...action }
  }
  if (loading) return { icon: Icon.people, title: t('التقييم'), detail: t('نجيب تقييمه…'), ...action }
  if (!rating && failed) return { icon: Icon.exclamation, title: t('تعذّر جلب التقييم'), detail: t('تحقق من اتصالك وحاول مرة ثانية.'), ...action }
  if (canRate && !position) return { icon: Icon.exclamation, title: t('المركز مطلوب'), detail: t('لازم يحدد اللاعب مركزه قبل ما يبدأ التقييم.'), ...action }
  if (!hasAverage) {
    return canRate
      ? { icon: Icon.people, title: t('ما قيّمه أحد، كن الأول'), ...action }
      : { icon: Icon.people, title: t('باقي ما قُيم'), detail: t('ما وصلك أي تقييم إلى الآن. تظهر النتيجة هنا بدون أسماء المقيمين.'), ...action }
  }
  return { raters: rating.ratings_count, title: people(false), action: t('قيّمه وتنفتح لك أرقامه'), actionIcon: Icon.lockOpen }
}

const StatusText = ({ status, counted }) => html`
  <div class="rated-words">
    <strong>${counted && status.raters ? `${status.raters} ` : ''}${status.title}</strong>
    ${status.detail && html`<span>${status.detail}</span>`}
  </div>`

const Fact = ({ icon, caption, value }) => html`
  <div class="fact"><span class="fact-icon"><${icon} /></span><span>${caption}</span><strong>${value}</strong></div>`

/// The Overall as a crest: one number on the colour that says where it sits.
function Crest({ value, size = 74 }) {
  const tone = useDark() ? 'dark' : 'light'
  if (value == null) return html`<span class="crest is-locked" style=${`--side:${size}px`} role="img" aria-label="التقييم مقفل"><${Icon.lock} /></span>`
  const tint = bandColor(value, tone)
  return html`
    <span class="crest" role="img" aria-label=${t`التقييم الإجمالي ${value}`}
          style=${`--side:${size}px;color:${bandInk(value, tone)};background:linear-gradient(${tint}, color-mix(in srgb, ${tint} 72%, transparent))`}>
      <b>${value}</b><small>الإجمالي</small>
    </span>
  `
}

function AttributeGrid({ attributes, scores, onPick }) {
  const tone = useDark() ? 'dark' : 'light'
  return html`
    <div class="attributes">
      ${attributes.map(({ key, title }, i) => {
        const value = Math.round(scores[key])
        const inside = html`
          <span>${title}${onPick && html`<${Icon.pencil} />`}<b>${value}</b></span>
          <i><i style=${`width:max(3px, ${value}%);background:${bandColor(value, tone)}`}></i></i>`
        return onPick
          ? html`<button class="attribute-bar is-way" key=${key} onClick=${() => onPick(i)} aria-label=${t`${title}: ${value}، تعديل`}>${inside}</button>`
          : html`<div class="attribute-bar" key=${key} role="img" aria-label=${`${title}: ${value}`}>${inside}</div>`
      })}
    </div>
  `
}

// ── Giving a rating ───────────────────────────────────────────────────────

/// PlayerRatingFlow: one attribute a step, then a last look. `near` is the
/// card close over the panel: it already names the attribute and carries its
/// number, so the panel says only what that number means, over a taller ruler.
function RatingPanel({ box, player, sport, position, draft, onDraft, rating, overCard, near, submit, onFinish, onCancel }) {
  const { attributes } = RATING_SPORTS[sport]
  const { scores, step } = draft
  const attribute = attributes[step]
  const tone = useDark() ? 'dark' : 'light'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [outlier, setOutlier] = useState(null)
  /// Asked once: asking every time would let him nudge his numbers until it
  /// stops, and so find the average the lock is hiding.
  const warned = useRef(false)
  const next = useRef(null)
  const overall = overallFor(scores, position, sport)

  const go = (to) => { setError(null); onDraft({ ...draft, step: to, reached: Math.max(draft.reached, to) }) }
  async function send() {
    setOutlier(null)
    setBusy(true)
    setError(null)
    try {
      const answer = await submit(scores)
      if (answer?.status === 'saved') { onFinish(answer.rating); return }
      setError(REFUSALS[answer?.status] ?? t('تعذر إكمال العملية. حاول مرة أخرى.'))
    } catch (failure) { setError(failure.message) }
    setBusy(false)
  }
  function advance(event) {
    event.preventDefault()
    if (busy) return
    if (attribute) { click(0.4); go(step + 1); return }
    const far = warned.current ? null : outlierOf(overall, rating)
    if (!far) { send(); return }
    warned.current = true
    click(1)
    setOutlier(far)
  }
  // Enter goes on from wherever he is in the step.
  const key = (event) => { if (event.key === 'Enter' && event.target.closest('.ruler')) next.current.click() }
  useEffect(() => { box.current.querySelector(attribute ? '.ruler' : '.blue-button')?.focus({ preventScroll: true }) }, [step])

  return html`
    <form class="rate ${attribute ? '' : 'is-result'}" ref=${box} onSubmit=${advance} onKeyDown=${key} aria-label=${t`تقييم ${player.name}`}>
      <header>
        <div class="hstack" style="gap:8px">
          <strong class="truncate">${player.name}</strong>
          <${PositionTag} position=${position} />
          <span class="grow"></span>
          <button type="button" class="rate-cancel" disabled=${busy} onClick=${onCancel}>إلغاء</button>
        </div>
        <div class="hstack" style="gap:12px">
          <div class="rate-track" aria-hidden="true">${attributes.map((each, i) => html`<i key=${each.key} class=${i <= step ? 'is-on' : ''}></i>`)}</div>
          <span class="rate-count">${attribute ? t`${step + 1} من ${attributes.length}` : t('النتيجة')}</span>
        </div>
      </header>

      ${attribute
        ? html`
          <div class="rate-step" key=${attribute.key}>
            ${near
              ? html`<${BandWord} value=${scores[attribute.key]} />`
              : html`
                <span class="rate-title">${attribute.title}</span>
                <b class="rate-number" style=${`color:${bandColor(scores[attribute.key], tone)}`}>${scores[attribute.key]}</b>
                <${BandWord} value=${scores[attribute.key]} />`}
            <${RatingRuler} value=${scores[attribute.key]} label=${attribute.title} tall=${near}
                            onChange=${(value) => onDraft((now) => now && ({ ...now, scores: { ...now.scores, [attribute.key]: value } }))} />
          </div>`
        : html`
          <div class="rate-step" key="result">
            ${!overCard && html`
              <div class="hstack" style="gap:14px;align-self:stretch"><${Crest} value=${overall} size=${64} /><strong class="rate-verdict">${bandLabel(overall)}</strong></div>
              <${AttributeGrid} attributes=${attributes} scores=${scores} onPick=${go} />`}
            <p class="rate-note"><${Icon.eyeSlash} /> التقييمات مجهولة، واللاعب يشوف متوسط تقييمه فقط.</p>
          </div>`}

      ${error && html`<div class="notice notice-error" role="alert">${error}</div>`}
      <footer>
        ${step > 0 && html`<button type="button" class="rate-back" disabled=${busy} onClick=${() => { click(0.4); go(step - 1) }} aria-label="رجوع"><${Icon.back} /></button>`}
        <button class="blue-button" ref=${next} disabled=${busy} aria-busy=${busy}>
          ${attribute ? (step === attributes.length - 1 ? t('شوف النتيجة') : t('التالي')) : busy ? html`<span class="card-spin"></span> يُحفظ…` : t('قدّم التقييم')}
        </button>
      </footer>
    </form>

    ${outlier && html`<${OutlierSheet} outlier=${outlier} onSend=${send} onClose=${() => setOutlier(null)} />`}
  `
}

/// A warning he can overrule and not a gate: the rating is his to give. Going
/// back is the answer a tap made without reading should land on.
function OutlierSheet({ outlier, onSend, onClose }) {
  const { closing, dismiss } = useDismissible(null)
  return html`
    <${Sheet} title=${outlier.title} tone="auto" class="confirm" leave=${false} closing=${closing} onClose=${onClose}>
      <div class="vstack" style="gap:14px">
        <p class="confirm-message">${outlier.message}</p>
        <button class="blue-button" onClick=${() => dismiss(onClose)}>أعدّل التقييم</button>
        <button class="quiet-action" onClick=${() => dismiss(onSend)}>قدّمه كما هو</button>
      </div>
    <//>
  `
}

function ordinal(n) {
  if (isEnglish) return `${n}${{ one: 'st', two: 'nd', few: 'rd' }[new Intl.PluralRules('en', { type: 'ordinal' }).select(n)] ?? 'th'}`
  const names = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر']
  return names[n - 1] ?? `رقم ${n}`
}
