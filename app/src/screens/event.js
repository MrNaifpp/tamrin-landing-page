import { useState, useEffect, useCallback } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import {
  getEventById, getEventParticipants, getEventPaymentDestination, getMyWorkspaces,
  getEventLineup, createCardPayment, cardPaymentsEnabled, removeMyGuest,
  getMyRegistrationRequest, withdrawRegistrationRequest
} from '../api.js'
import { pendingOpening, needsApproval, addsGuestsLater, requestStatus } from '../registration-rules.js'
import { RegistrationCountdownPanel } from './countdown.js'
import { goBack, navigate, settleAddress } from '../router.js'
import { done, Spinner, Trouble, Icon, Over, Toast, RowCard, sportOf, fadeInImage, useWide } from '../ui.js'
import { parseDate, arabicDay, arabicTime, counted, isPast, NOUNS } from '../format.js'
import { MemberCTA, OverduePanel, PastPanel, CancellationPanel, OwnerNote } from './event-status.js'
import { DirectionsMenu, hasDirections } from '../directions.js'
import { DeclineSheet } from './decline.js'
import { RegisterSheet, CompanionSheet } from './register.js'
import { PaymentSheet } from './payment.js'
import { CardPaymentSheet, resumeCardPayment, verifyMessage } from './card.js'
import { LineupSection, resolveLineup } from './lineup.js'
import { PlayerSheet } from './player.js'
import { ConfirmSheet } from './confirm.js'
import { NotifySheet } from './notify.js'
import { shouldOfferNow } from '../push.js'
import { ArtEdges, useBarColor } from '../chrome.js'
import { artOf, smallArt } from '../session-art.js'
import { knownEvent, place } from '../feed.js'
import { useLineupTalk } from '../talk.js'
import { rememberGroup } from '../mine.js'
import { useAward } from '../award.js'
import { callNominee } from '../nominee.js'
import { AwardEntry, AwardPage } from './award.js'
import { pushState } from '../push.js'
import { Spoken, useTitle } from '../title.js'

/// EventDetailView: artwork at the top, then one panel carrying its own
/// frost. Everything the member does with an exercise happens here now —
/// the poster on Home only opens it.
///
/// On a wide window the session stays pinned beside its list, like an album
/// beside its songs: only the people in it scroll.
export function EventScreen({ eventId, entry, session, profile }) {
  const userId = session.user.id
  const wide = useWide()
  // Home already knows this date, so the page opens whole and the card grows
  // straight into it. What follows is only what changed since.
  const [known] = useState(() => knownEvent(eventId))
  const [event, setEvent] = useState(known?.event ?? null)
  useTitle(event?.name)
  const [roster, setRoster] = useState(known?.roster) // undefined until read, null when that failed
  const [groups, setGroups] = useState(known?.workspaces ?? null)
  const [destination, setDestination] = useState(null)
  const [lineupRecord, setLineupRecord] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(null)
  const [tries, setTries] = useState(0)
  const [toast, setToast] = useState(() => { const left = place.toast; place.toast = null; return left })
  const [sheet, setSheet] = useState(null) // register | guests | pay | decline | card
  const [quote, setQuote] = useState(null)
  const [paying, setPaying] = useState(false)
  const [player, setPlayer] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [busy, setBusy] = useState(false)
  const [myRequest, setMyRequest] = useState(null) // pending | declined, on an approved exercise
  const [withdrawing, setWithdrawing] = useState(false)
  // Moves when the countdown runs out, so the page redraws as registration opens.
  const [, setOpenedAt] = useState(0)
  // Once the picture has scrolled away the top bar takes a background, the
  // way the team details bar always has one: content fades under it.
  const [scrolled, setScrolled] = useState(false)

  const me = { id: userId, name: profile?.name ?? '', avatar: profile?.avatar_url ?? null }
  // Thoughts belong to the published split: a draft is the organizer's alone
  // and has nobody to answer him.
  const talk = useLineupTalk(eventId, me, lineupRecord?.status === 'published' && !event?.cancelled_at)

  // Man of the match belongs to a date that is over, and stays with it.
  const award = useAward(eventId, me, Boolean(event) && isPast(event) && !event.cancelled_at)
  const [awardOpen, setAwardOpen] = useState(() => {
    if (entry === 'award') settleAddress({ name: 'event', eventId })
    return entry === 'award'
  })
  useEffect(() => {
    const open = () => setAwardOpen(true)
    window.addEventListener('tamrin:award-open', open)
    return () => window.removeEventListener('tamrin:award-open', open)
  }, [])
  const [hears, setHears] = useState(false)
  useEffect(() => { pushState().then((state) => setHears(state === 'on')).catch(() => {}) }, [])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 232)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const load = useCallback(async () => {
    const record = await getEventById(eventId)
    setEvent(record)
    const paid = Number(record.total_price ?? 0) > 0 || Number(record.price_per_person ?? 0) > 0
    // Only an exercise the organizer approves by hand has requests to read. A
    // failed read keeps the last known answer; the roster still loads.
    const [rows, payment, lineup, request] = await Promise.all([
      getEventParticipants(eventId).catch(() => null),
      paid ? getEventPaymentDestination(eventId).catch(() => null) : Promise.resolve(null),
      getEventLineup(eventId).catch(() => null),
      needsApproval(record)
        ? getMyRegistrationRequest(eventId).then(requestStatus).catch(() => undefined)
        : Promise.resolve(null)
    ])
    setRoster((last) => rows ?? last ?? null)
    setDestination(payment)
    setLineupRecord(lineup)
    if (request !== undefined) setMyRequest(request)
    setLoaded(true)
    return { record, rows, request }
  }, [eventId])

  const refresh = useCallback(async () => {
    try { await load() } catch (failure) { setToast(failure.message) }
  }, [load])

  const flash = useCallback((text) => setToast(text), [])

  /// «دفع القطة»: the payment is created on the tap, not when the page opens.
  /// A group with a verified recipient pays by card; one that takes transfers
  /// by hand gets the transfer sheet, and so does every group while this
  /// project takes no cards.
  const beginPayment = useCallback(async (current) => {
    if (!cardPaymentsEnabled) { setSheet('pay'); return }
    setPaying(true)
    try {
      const answer = await createCardPayment(current.id)
      switch (answer?.status) {
        case 'ready': setQuote(answer); setSheet('card'); break
        case 'recipient_not_onboarded': setSheet('pay'); break
        case 'event_closed': flash(t('أُغلق التسجيل لهذا الموعد.')); break
        default: await refresh()
      }
    } catch (failure) {
      flash(failure.message)
    } finally {
      setPaying(false)
    }
  }, [refresh])

  /// A debt was the only reason a finished date was still on Home's shelf.
  /// Settled, it has nothing left to do here, and Home says where it went.
  const settle = useCallback((message) => {
    if (event && isPast(event)) {
      place.toast = done(t('انتقل التمرين إلى الماضية'))
      goBack()
    } else if (message) flash(done(message))
  }, [event])

  useEffect(() => {
    let live = true
    load()
      .then(async ({ record, rows, request }) => {
        if (!live) return
        // Back from the bank's 3-D Secure page: settle before anything else.
        const returned = await resumeCardPayment(record.id).catch(() => null)
        if (returned) {
          flash(verifyMessage(returned) ?? done(t('دُفعت القطة وتأكد مقعدك')))
          await refresh()
          return
        }
        if (!entry) return
        settleAddress({ name: 'event', eventId })
        const mine = rows?.find((row) => row.user_id === userId && !row.guest_name && !row.is_waitlisted)
        // The entry segment opens the step it names: registration for
        // «سجّل», and the payment for an exercise still owed. Nothing opens
        // before registration does, or over a request already made.
        if (entry === 'register' && !mine && !isPast(record) && !pendingOpening(record) && !request) {
          setSheet('register')
        }
        if (entry === 'pay') beginPayment(record)
      })
      // What is known of it stays, and he is told it may be old.
      .catch((failure) => live && (known ? setToast(failure.message) : setError(failure)))
    // The group decides the sport, and the sport decides the picture, so the
    // page waits for it rather than drawing one picture and swapping it.
    if (!known) {
      getMyWorkspaces()
        .then((list) => live && setGroups(list ?? []))
        .catch(() => live && setGroups([]))
    }
    // A tab coming back into view is the web's return to the foreground.
    const onVisible = () => { if (document.visibilityState === 'visible') load().catch(() => {}) }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
    }
  }, [load, tries])

  useEffect(() => { if (event?.workspace_id) rememberGroup(event.workspace_id) }, [event?.workspace_id])
  const group = groups?.find(({ id }) => id === event?.workspace_id) ?? null
  const sport = sportOf(group)
  const art = event && groups ? artOf(event, sport, { over: isPast(event) }) : null

  // Shaded 0.32 at the top and 0.58 at the foot, so the bars take the middle.
  useBarColor(art ? { art, dim: 0.55 } : '.app')

  if (error && !event) {
    return error.isConnection
      ? html`<${Trouble} text=${error.message} onAction=${() => { setError(null); setTries((n) => n + 1) }} />`
      : html`<${Trouble} text=${error.message} action="رجوع للمواعيد" onAction=${() => navigate({ name: 'home' })} />`
  }
  if (!art) return html`<div class="app is-wide"><${Spinner} /></div>`

  const startAt = parseDate(event.start_date)
  const cancelled = Boolean(event.cancelled_at)
  const past = isPast(event)
  const started = startAt ? startAt.getTime() <= Date.now() : false
  const price = Number(event.price_per_person ?? 0)
  const isPaid = Number(event.total_price ?? 0) > 0 || price > 0
  const seats = roster?.filter((row) => !row.is_waitlisted) ?? []
  const waiting = roster?.filter((row) => row.is_waitlisted) ?? []
  const mine = seats.find((row) => row.user_id === userId && !row.guest_name) ?? null
  const myWait = waiting.find((row) => row.user_id === userId) ?? null
  const myGuests = seats.filter((row) => !row.user_id && row.added_by === userId && !row.added_manually)
  const isOwner = group?.owner_id === userId
  const capacity = event.max_participants ?? 0
  const full = capacity > 0 && seats.length >= capacity
  const opening = pendingOpening(event)
  // Nobody can register yet, so a member has no count or list to read; the
  // time left stands where the list will be.
  const listHidden = Boolean(opening) && !isOwner

  // Owed covers the member's own seat and any guest they added: a guest added
  // after paying brings the pay button back.
  const awaiting = (row) => row.payment_status === 'pending' && !row.payment_declared_at
  const owes = isPaid && Boolean(mine) && [mine, ...myGuests].some(awaiting)
  const declared = isPaid && mine?.payment_status === 'pending' && Boolean(mine?.payment_declared_at)
  const settled = isPaid && Boolean(mine) && !owes && !declared
  const overdue = past && !cancelled && !isOwner && isPaid && [mine, ...myGuests].filter(Boolean).some(awaiting)

  const lineup = !cancelled ? resolveLineup(lineupRecord, roster) : null

  const refundNotice = isPaid
    ? (started ? t('بدأ التمرين، فلن يُسترجع المبلغ.') : t('ما دفعته بالبطاقة يُسترجع إليها. التحويل البنكي يُرتَّب مع المشرف.'))
    : null

  const checking = !loaded && needsApproval(event)
  const ctaKey = [
    cancelled ? 'cancelled' : overdue ? 'overdue' : past ? 'past' : myWait ? 'queue' : mine ? 'seat'
      : opening ? 'opening' : checking ? 'checking' : myRequest ? `request-${myRequest}` : full ? 'full' : 'open',
    owes ? 'owes' : declared ? 'declared' : settled ? 'settled' : '',
    myGuests.length,
    paying ? 'paying' : ''
  ].join('-')

  /// Where he stands, for who hears the page: the piece that shows it is a new
  /// one each time it changes.
  const standing = Array.isArray(roster) && !checking && !past && !isOwner && (myWait ? t('أنت في قائمة الانتظار')
    : mine ? (declared ? t('بانتظار تأكيد الدفع') : settled ? t('مكانك محفوظ، والقطة مدفوعة') : t('مكانك محفوظ'))
      : myRequest === 'pending' ? t('طلبك عند المشرف') : t('لست مسجلًا في هذا الموعد'))

  const nameOf = (row) => row.display_name ?? row.guest_name ?? t('لاعب')

  function openPlayer(row, seatNumber) {
    const adder = row.added_by ? roster.find((each) => each.user_id === row.added_by && !each.guest_name) : null
    setPlayer({
      userId: row.user_id,
      participantId: row.participant_id,
      name: nameOf(row),
      avatarUrl: row.avatar_url,
      cardUrl: row.player_card_url,
      position: row.player_position,
      seatNumber,
      registeredBy: !row.user_id ? (row.added_manually ? t('المشرف') : adder ? nameOf(adder) : null) : null,
      joinedAt: row.joined_at,
      removable: !row.user_id && row.added_by === userId && !row.added_manually && !past
    })
  }

  async function withdrawRequest() {
    if (withdrawing) return
    const previous = myRequest
    setWithdrawing(true)
    try {
      await withdrawRegistrationRequest(event.id)
      setMyRequest(null)
    } catch (failure) {
      setMyRequest(previous)
      flash(failure.message)
    } finally {
      setWithdrawing(false)
    }
  }

  async function removeGuest(row) {
    setBusy(true)
    try {
      await removeMyGuest(row.participant_id)
      flash(done(t`أُزيل ${nameOf(row)} وتحرر مقعده`))
      await refresh()
    } catch (failure) {
      flash(failure.message)
    } finally {
      setBusy(false)
    }
  }

  // ── The page's pieces, which the two layouts arrange ─────────────────────

  // A fresh registration is when notifications earn their ask; bringing someone
  // or paying is not.
  const registered = () => setSheet(shouldOfferNow() ? 'notify' : null)

  const openDetails = () => navigate({ name: 'team', workspaceId: event.workspace_id, eventId: event.id })

  // Waiting to be let into the group this date belongs to: the organizer's to
  // answer, a page further in.
  const asking = isOwner ? Number(group.pending_join_requests ?? 0) : 0
  const requests = asking > 0 && html`
    <button class="link-row enter" style="--i:1" onClick=${openDetails}>
      <${Icon.personPlus} />
      <span>عندك ${counted(asking, NOUNS.joinRequest)}</span>
      <i class="attention"></i>
      <span class="chev"><${Icon.chevronStart} /></span>
    </button>
  `

  const bar = html`
    <div class="event-bar ${scrolled && !wide ? 'is-solid' : ''}">
      <button class="glass-circle" onClick=${() => goBack()} aria-label="إغلاق" title="إغلاق">
        <${Icon.close} />
      </button>
      <h2 class="truncate" aria-hidden=${wide || !scrolled}>${event.name}</h2>
      <button class="glass-circle" disabled=${!event.workspace_id} onClick=${openDetails}
              aria-label="تفاصيل التمرين" title="تفاصيل التمرين" aria-description=${asking ? t('فيه طلبات انضمام تنتظرك') : undefined}>
        <${Icon.details} />
        ${asking > 0 && html`<i class="attention"></i>`}
      </button>
    </div>
  `

  const title = html`
    <div class="hero enter" style="--i:0">
      ${cancelled && html`<span class="skipped">هذا الموعد متخطّى</span>`}
      <h1>${event.name}</h1>
      <div class="when">يوم ${arabicDay(startAt)}، الساعة ${arabicTime(startAt)}</div>
    </div>
  `

  const status = html`
    <div class="change" key=${ctaKey}>
      ${cancelled ? html`<${CancellationPanel} event=${event} />`
        : overdue ? html`<${OverduePanel} paying=${paying} onPay=${() => beginPayment(event)} />`
        : past ? html`<${PastPanel} />`
        : isOwner ? html`<${OwnerNote} />`
        : roster === undefined ? null
        : html`<${MemberCTA}
            mine=${mine}
            myWait=${myWait}
            myGuests=${myGuests}
            isPaid=${isPaid}
            owes=${owes}
            declared=${declared}
            settled=${settled}
            full=${full}
            closedAtCapacity=${full && event.capacity_policy === 'closed'}
            opening=${opening}
            approval=${needsApproval(event)}
            addsGuests=${addsGuestsLater(event)}
            request=${myRequest}
            checking=${checking}
            withdrawing=${withdrawing}
            rosterFailed=${roster === null}
            busy=${busy}
            paying=${paying}
            onRetry=${refresh}
            onWithdraw=${withdrawRequest}
            onRegister=${() => setSheet('register')}
            onPay=${() => beginPayment(event)}
            onReview=${() => setSheet('pay')}
            onGuests=${() => setSheet('guests')}
            onDecline=${() => setSheet('decline')}
            onRemoveGuest=${setRemoving}
          />`}
    </div>
  `

  const trophy = past && !cancelled && html`
    <${AwardEntry} award=${award.award} endedAt=${parseDate(event.end_date) ?? startAt} me=${me} hears=${hears} onOpen=${() => (award.award?.todo && !award.award.waiting ? callNominee() : setAwardOpen(true))} />
  `

  const directions = hasDirections(event) && html`
    <div class="enter" style="--i:2">
      <${DirectionsMenu} event=${event} class="link-row">
        <${Icon.directions} />
        <span class="truncate">${event.location?.trim() || t('الاتجاهات')}</span>
        <span class="chev"><${Icon.chevronStart} /></span>
      <//>
    </div>
  `

  const progress = !listHidden && html`
    <div class="card enter" style="--i:3">
      <div class="progress-head">
        <span class="label">المسجلون في الموعد</span>
        <span class="value change" key=${seats.length}>${roster ? t`${seats.length} من ${capacity || seats.length}` : ''}</span>
      </div>
      <div class="progress-track" role="progressbar" aria-label="المسجلون في الموعد"
           aria-valuemin="0" aria-valuemax=${capacity || seats.length} aria-valuenow=${seats.length}>
        <div class="progress-fill"
             style=${`width:${capacity > 0 ? Math.min(seats.length / capacity, 1) * 100 : 100}%`}></div>
      </div>
      ${waiting.length > 0
        ? html`<div class="progress-note waiting">${waiting.length} في قائمة الانتظار</div>`
        : event.capacity_policy === 'closed'
          ? html`<div class="progress-note closed">يقفل التسجيل عند اكتمال العدد</div>`
          : null}
    </div>
  `

  const split = lineup && html`
    <${LineupSection} lineup=${lineup} sport=${sport} me=${me} isOwner=${isOwner} canWrite=${isOwner || Boolean(mine)} art=${art} talk=${talk}
      face=${(id) => roster.find((each) => each.user_id === id && !each.guest_name)?.avatar_url ?? (id === userId ? profile?.avatar_url : null)}
      onPlayer=${(seat) => { const at = seats.findIndex((each) => each.participant_id === seat); if (at >= 0) openPlayer(seats[at], at + 1) }} />`

  const countdown = opening && html`
    <${RegistrationCountdownPanel}
      key=${opening.getTime()}
      opensAt=${opening}
      onOpened=${() => { setOpenedAt(Date.now()); refresh() }}
    />
  `

  const row = (person, { index, subtitle, accessory, seatNumber }) => html`
    <${RowCard}
      key=${person.participant_id}
      index=${index}
      name=${nameOf(person)}
      subtitle=${subtitle}
      avatarUrl=${person.avatar_url}
      accessory=${accessory}
      onClick=${() => openPlayer(person, seatNumber)}
    />
  `

  const list = !listHidden && html`
    <div class="section-label enter" style="--i:4">القائمة</div>
    ${!roster
      ? html`<${Spinner} />`
      : seats.length
        ? html`
            <div class="row-stack">
              ${seats.map((person, at) => row(person, {
                index: 5 + at,
                subtitle: registeredBy(person, roster),
                accessory: isPaid && awaitsOrganizer(person)
                  ? html`<span class="is-waiting" title="بانتظار تأكيد وصول القطة"><${Icon.hourglass} /></span>`
                  : null,
                seatNumber: at + 1
              }))}
            </div>
          `
        : html`<div class="empty-roster">${past || cancelled ? t('ما سجّل أحد في هذا الموعد.') : t('كن أول المسجلين.')}</div>`}
    ${waiting.length > 0 && html`
      <div class="section-label">قائمة الانتظار</div>
      <div class="section-hint">أول ما يعتذر أحد، ينحجز المكان لأول واحد بالقائمة تلقائيًا.</div>
      <div class="row-stack">
        ${waiting.map((person, at) => row(person, {
          index: at,
          // The first in the queue is told so, and a guest waiting there
          // still says whose guest he is.
          subtitle: [at === 0 && t('التالي على الدور'), registeredBy(person, roster)].filter(Boolean).join(' · ') || null,
          accessory: html`<span class="queue-number">${at + 1}</span>`
        }))}
      </div>
    `}
  `

  const page = wide
    ? html`
        <div class="event-pinned" role="main">
          <div class="event-stage">
            <img class="event-frost" src=${smallArt(art)} alt="" />
            <div class="event-art"><img class="fade-img" ref=${fadeInImage} src=${art} alt="" /></div>
            <div class="event-shade"></div>
          </div>
          <section class="event-hero">
            ${bar}
            <div class="event-hero-foot">${title}${status}</div>
          </section>
          <section class="event-side">
            ${requests}${trophy}${directions}${progress}${split}${countdown}${list}
          </section>
        </div>
      `
    : html`
        <div class="event">
          <div class="event-stage">
            <div class="event-art"><img class="fade-img" ref=${fadeInImage} src=${art} alt="" /></div>
            <div class="event-art-blur"><img class="fade-img" ref=${fadeInImage} src=${smallArt(art)} alt="" /></div>
            <div class="event-shade"></div>
            <${ArtEdges} art=${art} dim=${[0.68]} gone=${scrolled} />
          </div>
          <div class="event-scroll" role="main">
            ${bar}
            <div class="event-window"></div>
            <div class="event-panel">
              ${title}${requests}${trophy}${status}${directions}${progress}${split}${countdown}${list}
            </div>
          </div>
        </div>
      `

  return html`
    <div class="app is-event ${wide ? 'is-wide' : ''}">
      ${page}
      <${Spoken} words=${standing} />

      ${toast && html`<${Toast} text=${toast} onDone=${() => setToast(null)} />`}

      ${awardOpen && past && !cancelled && html`
        <${Over}><${AwardPage} model=${award} event=${event} sport=${sport} roster=${roster} art=${smallArt(art)} me=${me}
          onTodo=${callNominee} onClose=${() => setAwardOpen(false)} /><//>`}

      ${sheet === 'register' && html`
        <${RegisterSheet} event=${event} me=${userId} profile=${profile} destination=${destination} onChanged=${refresh} onClose=${() => setSheet(null)}
          onDone=${registered} />`}

      ${sheet === 'guests' && html`
        <${CompanionSheet} event=${event} me=${userId} destination=${destination} onChanged=${refresh} onClose=${() => setSheet(null)} onDone=${() => setSheet(null)} />`}

      ${sheet === 'pay' && html`
        <${PaymentSheet} event=${event} destination=${destination} mine=${mine} myGuests=${myGuests} onChanged=${refresh} onClose=${() => setSheet(null)}
          onDone=${() => { setSheet(null); settle() }} />`}

      ${sheet === 'card' && quote && html`
        <${CardPaymentSheet} event=${event} quote=${quote} onChanged=${refresh} onClose=${() => { setSheet(null); setQuote(null) }}
          onPaid=${() => { setSheet(null); setQuote(null); settle(t('دُفعت القطة وتأكد مقعدك')) }} />`}

      ${sheet === 'notify' && html`
        <${NotifySheet} onClose=${() => setSheet(null)} onEnabled=${() => flash(done(t('فعّلنا التنبيهات')))} onFailed=${flash} />`}

      ${sheet === 'decline' && html`
        <${DeclineSheet} eventId=${event.id} refundNotice=${refundNotice} onChanged=${refresh} onClose=${() => setSheet(null)}
          onDone=${() => { setSheet(null); flash(done(t('سُجّل اعتذارك عن الموعد'))) }} />`}

      ${player &&
      html`<${PlayerSheet}
        player=${player}
        workspaceId=${event.workspace_id}
        sport=${sport}
        meId=${userId}
        onClose=${() => setPlayer(null)}
        onRemove=${player.removable
          ? () => { const guest = roster.find((each) => each.participant_id === player.participantId); setPlayer(null); if (guest) setRemoving(guest) }
          : null}
      />`}

      ${removing &&
      html`<${ConfirmSheet}
        title="إزالة اللاعب؟"
        message=${t`سيُزال ${nameOf(removing)} من قائمة «${event.name}» ويتحرر مقعده.${isPaid && !started ? t(' وما دفعته عنه بالبطاقة يُسترجع إليها.') : ''}`}
        confirm="إزالة"
        cancel="تراجع"
        onClose=${() => setRemoving(null)}
        onConfirm=${() => { const guest = removing; setRemoving(null); removeGuest(guest) }}
      />`}
    </div>
  `
}

/// Who put a guest on the list, and nothing for anyone who registered himself.
function registeredBy(person, roster) {
  if (person.user_id) return null
  if (person.added_manually) return t('سجّله المشرف')
  const name = roster.find((row) => row.user_id === person.added_by && !row.guest_name)?.display_name
  return name ? t`سجّله ${name}` : null
}

/// A member sees one payment mark on other rows: a transfer waiting on the
/// organizer.
const awaitsOrganizer = (row) => row.payment_status === 'pending' && Boolean(row.payment_declared_at)
