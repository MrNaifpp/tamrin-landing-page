import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from '../../vendor/preact.js'
import { html, isEnglish, t } from '../words.js'
import { navigate } from '../router.js'
import { done, Spinner, Trouble, TroubleNote, Icon, Sheet, Toast, MemberAvatar, fadeInImage, TwoLines, useArtTone, useWide } from '../ui.js'
import { useDismissible, zoomFrom, isZoomed, reduceMotion } from '../motion.js'
import { artOf, smallArt } from '../session-art.js'
import {
  useFeed, refreshFeed, hasFeed, upcomingOf, sportOfEvent, loadPast, loadMorePast, hasMorePast, place
} from '../feed.js'
import {
  parseDate, arabicDay, arabicTime, posterWhen, archiveWhen, monthName, yearAfter, countedWorkouts,
  counted, firstName, NOUNS
} from '../format.js'
import { inviteCode, useInvite } from '../invite.js'
import { GroupBadge } from './join.js'
import { APP_STORE_URL } from '../config.js'
import { RatingOnboarding, shouldShowRatingOnboarding } from './rating.js'
import { ArtEdges, BarEdges, useBarColor } from '../chrome.js'
import { click } from '../haptics.js'
import { voteWaits } from '../nominee.js'
import { AwardCall } from './award-call.js'
import { CardAnnouncement, hasSeenCardAnnouncement } from './announcement.js'
import { warmMine } from '../mine.js'
import { useTitle } from '../title.js'

const UPCOMING = t('القادمة'), PAST = t('الماضية')

/// DesignerHomeView. One stack of every exercise from every group the person
/// is in, nearest first: there is no group drawer. The title flips the stack
/// between what is coming and the archive.
///
/// On a wide window the stack lies on its side, posters next to each other at
/// a poster's own shape, as the app does on an unfolded phone.
export function HomeScreen({ session, profile }) {
  const userId = session.user.id
  const { feed, past } = useFeed()
  const [error, setError] = useState(null)
  const [showsPast, setShowsPast] = useState(place.showsPast)
  const [front, setFront] = useState(place.front)
  const [month, setMonth] = useState(null) // the newest date of the month being read
  const [pointed, setPointed] = useState(null)
  const [adding, setAdding] = useState(false)
  const [joining, setJoining] = useState(false)
  const [toast, setToast] = useState(() => { const left = place.toast; place.toast = null; return left })
  const [onboarding, setOnboarding] = useState(null)
  const [minute, setMinute] = useState(0)
  // What was already here when he left is simply there when he is back.
  const [arrives, setArrives] = useState(!feed)
  const wide = useWide()
  useTitle(showsPast ? t('التمارين الماضية') : t('التمارين القادمة'))

  const load = useCallback(async () => {
    try {
      const answer = await refreshFeed()
      setError(null)
      return answer
    } catch (failure) {
      // What is on the shelf stays, and he is told it may be old.
      hasFeed() ? setToast(failure.message) : setError(failure.message)
    }
  }, [])

  useEffect(() => {
    load().then((answer) => {
      if (!answer?.workspaces?.length) return
      // One thing at a time: two announcements in a row read as a site that will
      // not let him in, and a vote that waits for him comes before either.
      const intro = shouldShowRatingOnboarding() ? 'rating' : hasSeenCardAnnouncement() ? null : 'card'
      if (intro) voteWaits().then((waits) => { if (!waits) setOnboarding(intro) })
      warmMine(userId)
    })
    // A tab coming back into view is the web's return to the foreground.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      setMinute((n) => n + 1)
      load()
      if (place.showsPast) loadPast()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', load)
    // A workout that has just ended leaves the shelf by itself.
    const clock = setInterval(() => setMinute((n) => n + 1), 30_000)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', load)
      clearInterval(clock)
    }
  }, [])

  const workspaces = feed?.workspaces ?? []
  const groups = useMemo(() => Object.fromEntries(workspaces.map((group) => [group.id, group])), [feed])
  const rosters = useMemo(() => {
    const byEvent = {}
    for (const row of feed?.participants ?? []) (byEvent[row.event_id] ??= []).push(row)
    return byEvent
  }, [feed])
  const upcoming = useMemo(() => upcomingOf(feed), [feed, minute])
  const over = useMemo(() => (past?.events ?? []).filter((event) => !event.requires_payment_action), [past?.events])

  // History loads only when it is first asked for, and again when a group is
  // joined while it is open.
  useEffect(() => {
    if (showsPast && feed && !past?.loading && (!past?.events || workspaces.some(({ id }) => !past.pages[id]))) loadPast()
  }, [showsPast, workspaces.length])

  const artFor = useCallback((event, small) => artOf(event, sportOfEvent(event), { over: showsPast, small }), [feed, showsPast])

  const lead = showsPast
    ? over.find(({ id }) => id === month) ?? over[0]
    : upcoming.find(({ id }) => id === (wide && pointed ? pointed : front)) ?? upcoming[0]
  const art = lead ? artFor(lead, true) : null
  // The backdrop is the picture under a 0.42 black veil, edge to edge.
  useBarColor(art ? { art, dim: 0.58 } : '.app')

  const toggle = () => {
    click()
    place.showsPast = !showsPast
    place.pastTop = 0
    setMonth(null)
    setArrives(true)
    setShowsPast(!showsPast)
  }

  const moveFront = useCallback((id) => { place.front = id; setFront(id) }, [])

  // Back from a date, the focus is on the card it was opened from.
  useLayoutEffect(() => { if (feed) document.querySelector('.home .is-zoomed')?.focus({ preventScroll: true }) }, [])

  const openEvent = (clicked, event) => {
    zoomFrom(clicked.currentTarget, event.id)
    click()
    navigate({ name: 'event', eventId: event.id })
  }

  if (!feed) {
    return error
      ? html`<${Trouble} text=${error} onAction=${() => { setError(null); load() }} />`
      : html`<div class="app is-wide"><${Spinner} /></div>`
  }

  const joinSheet = joining && html`<${JoinByCodeSheet}
    onClose=${() => setJoining(false)}
    onJoined=${async (name) => { setJoining(false); setToast(done(name ? t`انضممت إلى ${name}` : t('انضممت للتمرين'))); await load() }}
  />`

  if (!workspaces.length) {
    return html`
      <div class="app is-wide">
        <${Welcome} profile=${profile} onJoin=${() => setJoining(true)} />
        ${toast && html`<${Toast} text=${toast} onDone=${() => setToast(null)} />`}
        ${joinSheet}
      </div>
    `
  }

  const Posters = wide ? WideShelf : Shelf
  const poster = (event, index, dimmed) => html`
    <${PosterCard}
      key=${event.id}
      index=${index}
      event=${event}
      art=${artFor(event)}
      roster=${rosters[event.id] ?? []}
      me=${{ id: userId, avatarUrl: profile?.avatar_url }}
      isOwner=${groups[event.workspace_id]?.owner_id === userId}
      asking=${groups[event.workspace_id]?.pending_join_requests}
      dimmed=${dimmed}
      onOpen=${(clicked) => openEvent(clicked, event)}
    />
  `

  return html`
    <div class="app is-wide is-home">
      <div class="home ${wide ? 'is-side' : ''}">
        <${Backdrop} art=${art} />

        <header class="home-header">
          <div class="home-topbar">
            <h1><button class="shelf-title" onClick=${toggle}
                    title=${showsPast ? t('يعرض التمارين القادمة') : t('يعرض التمارين الماضية')}>
              <span class=${arrives ? 'blur-in' : ''} key=${showsPast}>${showsPast ? PAST : UPCOMING}</span>
              <span class="shelf-chev"><${Icon.upDown} /></span>
            </button></h1>
            <span class="grow"></span>
            <button class="glass-circle home-control" onClick=${() => setAdding(true)} aria-label="إضافة تمرين" title="إضافة تمرين">
              <${Icon.plus} />
            </button>
            <button class="avatar-button home-control" onClick=${() => navigate({ name: 'settings' })}
                    aria-label="الملف الشخصي والإعدادات" title="حسابي">
              <${MemberAvatar} name=${profile?.name} url=${profile?.avatar_url} />
            </button>
          </div>
        </header>

        <div role="main" class="shelf-body ${showsPast ? (over.length ? 'shelf-mask' : '') : upcoming.length ? 'shelf-mask' : ''} ${arrives ? 'enter-fade' : 'is-back'}" key=${showsPast}>
          ${showsPast
            ? html`<${PastArchive} past=${past} events=${over} artFor=${artFor} onOpen=${openEvent} onMonth=${setMonth} />`
            : upcoming.length === 0
              ? html`<${EmptySchedule} profile=${profile} wide=${wide} />`
              : html`<${Posters} events=${upcoming} front=${front} poster=${poster} onFront=${moveFront} onPoint=${setPointed} onRefresh=${load} />`}
        </div>
        ${!showsPast && upcoming.length > 0 && html`<div class="shelf-bottom-scrim"></div>`}
        <${AwardCall} me=${userId} hidden=${showsPast} />
      </div>

      ${toast && html`<${Toast} text=${toast} onDone=${() => setToast(null)} />`}

      ${adding && html`<${QuickAddSheet}
        onClose=${() => setAdding(false)}
        onJoin=${() => { setAdding(false); setJoining(true) }}
      />`}

      ${joinSheet}

      ${onboarding === 'rating' && html`<${RatingOnboarding} onClose=${() => setOnboarding(null)} />`}
      ${onboarding === 'card' && html`<${CardAnnouncement} session=${session} profile=${profile} onDone=${() => setOnboarding(null)} />`}
    </div>
  `
}

/// The picture of the card in front, soft and dark, across the whole page. The
/// incoming one fades in over the one it replaces.
function Backdrop({ art }) {
  const [layers, setLayers] = useState(art ? [art] : [])
  useEffect(() => {
    if (!art) return
    setLayers((now) => (now[now.length - 1] === art ? now : [...now.slice(-1), art]))
  }, [art])
  return html`
    <div class="home-backdrop ${layers.length ? '' : 'is-bare'}">
      ${layers.map((src, i) => html`<img key=${src} src=${src} alt="" class=${i === layers.length - 1 && i > 0 ? 'is-front' : ''} />`)}
      ${layers.length
        ? html`<${ArtEdges} art=${layers.at(-1)} dim=${[0.48, 0.43]} />`
        : html`<${BarEdges} top="rgb(46, 46, 48)" foot="rgb(69, 59, 38)" />`}
    </div>
  `
}

/// Pulled past its top, a list reads again. The list's own bounce is the
/// gesture; only the spinner is added.
function usePull(list, refresh) {
  const [pull, setPull] = useState(0) // 0…1, and 2 while it reads
  useEffect(() => {
    const node = list.current
    if (!node) return
    let from = null
    const start = (event) => { from = node.scrollTop <= 0 && event.touches.length === 1 ? event.touches[0].clientY : null }
    const move = (event) => {
      if (from == null) return
      const far = (event.touches[0].clientY - from) / 110
      setPull((now) => (now === 2 ? 2 : node.scrollTop > 0 || far <= 0 ? 0 : Math.min(far, 1)))
    }
    const end = () => {
      if (from == null) return
      from = null
      setPull((now) => {
        if (now !== 1) return now === 2 ? 2 : 0
        click()
        Promise.resolve(refresh()).finally(() => setPull(0))
        return 2
      })
    }
    node.addEventListener('touchstart', start, { passive: true })
    node.addEventListener('touchmove', move, { passive: true })
    node.addEventListener('touchend', end)
    node.addEventListener('touchcancel', end)
    return () => {
      node.removeEventListener('touchstart', start)
      node.removeEventListener('touchmove', move)
      node.removeEventListener('touchend', end)
      node.removeEventListener('touchcancel', end)
    }
  }, [])
  return pull > 0.12 && html`
    <div class="pull ${pull === 2 ? 'is-reading' : ''}" style=${`opacity:${Math.min(pull, 1)};--turn:${Math.min(pull, 1)}`} aria-hidden=${pull !== 2}>
      <div class="spinner spinner-small"></div>
    </div>
  `
}

/// The upcoming stack: one card per swipe, the cards beneath the front one
/// dimmed to half, and a chevron nudging at the first card when there is more.
function Shelf({ events, front, poster, onFront, onRefresh }) {
  const list = useRef(null)
  const index = Math.max(0, events.findIndex(({ id }) => id === front))
  const pulling = usePull(list, onRefresh)

  useLayoutEffect(() => {
    const card = list.current.children[index]
    if (index > 0 && card) list.current.scrollTop = card.offsetTop - list.current.children[0].offsetTop
  }, [])

  const onScroll = () => {
    // A list let go of mid-flight is still told that it moved.
    if (!list.current) return
    const cards = [...list.current.children]
    // Measured from the first card, since the stack starts under the header.
    const top = list.current.scrollTop + (cards[0]?.offsetTop ?? 0) + 80
    const nearest = cards.findLastIndex((card) => card.offsetTop <= top)
    const id = events[Math.max(nearest, 0)]?.id
    if (id && id !== front) onFront(id)
  }

  return html`
    ${pulling}
    <div class="poster-scroll" ref=${list} onScroll=${onScroll}>
      ${events.map((event, position) => poster(event, position, position > index))}
    </div>
    ${events.length > 1 && index === 0 && html`<div class="scroll-hint"><${Icon.chevronDown} /></div>`}
  `
}

/// The gap between two posters lying side by side, and the least a poster is
/// wide.
const GAP = 20, POSTER = 360

/// As many posters as keep a poster's shape in this window.
function useColumns() {
  const count = () => {
    const width = Math.max(POSTER, (innerHeight - 150) * 0.56)
    return Math.max(2, Math.floor((innerWidth - 80 + GAP) / (width + GAP)))
  }
  const [columns, setColumns] = useState(count)
  useEffect(() => {
    const read = () => setColumns(count())
    window.addEventListener('resize', read)
    return () => window.removeEventListener('resize', read)
  }, [])
  return columns
}

/// The stack on its side. It moves a card at a time: by swipe, by wheel, by
/// the arrow keys, or by the two buttons that appear when there is more.
function WideShelf({ events, front, poster, onFront, onPoint }) {
  const row = useRef(null)
  const columns = useColumns()
  const [ends, setEnds] = useState({ before: false, after: false })
  const wheel = useRef({ sum: 0, still: 0 })

  const read = () => {
    const node = row.current
    if (!node) return
    const cards = [...node.children]
    // The first one that is whole at the end he reads from.
    const box = node.getBoundingClientRect()
    const first = cards.findIndex((card) => {
      const { left, right } = card.getBoundingClientRect()
      return isEnglish ? left >= box.left + 32 : right <= box.right - 32
    })
    const room = node.scrollWidth - node.clientWidth
    const gone = Math.abs(node.scrollLeft)
    setEnds({ before: gone > 8, after: room - gone > 8 })
    const id = events[Math.max(first, 0)]?.id
    if (id && id !== front) onFront(id)
  }

  useLayoutEffect(() => {
    const at = events.findIndex(({ id }) => id === front)
    if (at > 0) row.current.children[at]?.scrollIntoView({ inline: 'start', block: 'nearest', behavior: 'instant' })
    read()
  }, [columns, events.length])

  // Right to left, onward is towards a smaller scrollLeft.
  const step = (by) => {
    const card = row.current.children[0]
    row.current.scrollBy({ left: (isEnglish ? by : -by) * (card.offsetWidth + GAP), behavior: reduceMotion() ? 'instant' : 'smooth' })
  }

  useEffect(() => {
    const node = row.current
    const onWheel = (event) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      event.preventDefault()
      const state = wheel.current, now = performance.now()
      // One turn of the wheel is one card, however long it coasts after.
      if (now - state.still > 180) { state.sum = 0; state.spent = false }
      state.still = now
      state.sum += event.deltaY
      if (state.spent && now - state.moved < 420) return
      if (Math.abs(state.sum) < 30) return
      step(Math.sign(state.sum))
      Object.assign(state, { sum: 0, spent: true, moved: now })
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [])

  const onKey = (event) => {
    const by = { ArrowLeft: isEnglish ? -1 : 1, ArrowRight: isEnglish ? 1 : -1 }[event.key]
    const at = [...row.current.children].indexOf(document.activeElement)
    if (!by || at < 0) return
    event.preventDefault()
    row.current.children[at + by]?.focus()
  }

  const onHover = (event) => {
    const card = event.target.closest?.('.poster')
    onPoint(card ? events[[...row.current.children].indexOf(card)]?.id ?? null : null)
  }

  return html`
    <div class="poster-row" ref=${row} style=${`--columns:${columns}`} onScroll=${read} onKeyDown=${onKey}
         onPointerOver=${onHover} onPointerLeave=${() => onPoint(null)}>
      ${events.map((event, position) => poster(event, position, false))}
    </div>
    ${ends.before && html`<button class="row-step is-before glass-circle enter-fade" onClick=${() => step(-1)} aria-label="السابق"><${Icon.chevronEnd} /></button>`}
    ${ends.after && html`<button class="row-step is-after glass-circle enter-fade" onClick=${() => step(1)} aria-label="التالي"><${Icon.chevronStart} /></button>`}
  `
}

/// EventPosterCard: artwork, who is coming, the name, when and where. Every
/// decision lives on the exercise page, so the whole card is one button into
/// it.
function PosterCard({ event, art, roster, me, isOwner, asking = 0, index = 0, dimmed, onOpen }) {
  const startAt = parseDate(event.start_date)
  const seated = roster.filter((row) => !row.is_waitlisted)
  const { tint, pale } = useArtTone(art)

  return html`
    <button
      class="poster enter ${dimmed ? 'is-dimmed' : ''} ${isZoomed(event.id) ? 'is-zoomed' : ''}"
      style=${`--i:${index};--tint:${tint}`}
      onClick=${onOpen}
      aria-label=${t`${event.name}، ${arabicDay(startAt)}، الساعة ${arabicTime(startAt)}`}
      aria-description=${t`${seated.length} من ${event.max_participants || seated.length} مسجلين${isOwner && asking > 0 ? t`، ${counted(asking, NOUNS.joinRequest)}` : ''}`}
    >
      <img class="fade-img" ref=${fadeInImage} src=${art} alt="" loading=${index > 2 ? 'lazy' : 'eager'} />
      <img class="poster-blur" src=${smallArt(art)} alt="" aria-hidden="true" loading="lazy" />
      <span class="poster-tint"></span>

      ${isOwner && html`<span class="supervisor-tag ${pale ? 'is-pale' : ''}" aria-label="أنت مشرف هذا التمرين"><${Icon.crown} /> مشرف</span>`}
      ${isOwner && asking > 0 && html`<span class="supervisor-tag is-first ${pale ? 'is-pale' : ''}" aria-hidden="true"><${Icon.personPlus} /> ${counted(asking, NOUNS.joinRequest)}</span>`}

      <span class="poster-foot">
        ${event.cancelled_at && html`<span class="poster-skipped">متخطّى</span>`}
        <${AvatarCluster} eventId=${event.id} seated=${seated} me=${me} />
        <span class="poster-title">${event.name}</span>
        <span class="poster-when">${posterWhen(startAt)}</span>
        ${event.location?.trim() && html`<span class="poster-location truncate">${event.location}</span>`}
      </span>
    </button>
  `
}

/// RosterAvatarCluster: the first nine seated players by join order, sized
/// by tier (50 / 38 / 29), packed into a loose cloud whose shape is fixed per
/// exercise. With nobody seated there is nothing to draw.
function AvatarCluster({ eventId, seated, me }) {
  const people = [...seated]
    .sort((a, b) => (parseDate(a.joined_at) ?? 0) - (parseDate(b.joined_at) ?? 0))
    .slice(0, 9)
  const layout = useMemo(() => packCluster(eventId, people.length), [eventId, people.length])
  if (!people.length) return null

  return html`
    <span class="avatar-cluster" style=${`width:${layout.width}px;height:${layout.height}px`}
          aria-label=${t`المسجلون: ${counted(seated.length, NOUNS.player)}`}>
      ${people.map((person, i) => {
        const spot = layout.spots[i]
        // His own picture as he has it now, not as the shelf last read it.
        const url = person.user_id === me.id && !person.guest_name ? me.avatarUrl : person.avatar_url
        return html`
          <span class="cluster-avatar" key=${person.participant_id}
                style=${`width:${spot.size}px;height:${spot.size}px;left:${spot.x - spot.size / 2}px;top:${spot.y - spot.size / 2}px;--i:${i}`}>
            <${MemberAvatar} name=${person.display_name ?? person.guest_name ?? t('لاعب')} url=${url} size=${spot.size} />
          </span>
        `
      })}
    </span>
  `
}

/// A deterministic loose packing: circles start on a seeded spiral and are
/// relaxed apart, so the same exercise always draws the same cloud.
function packCluster(eventId, count) {
  const sizes = Array.from({ length: count }, (_, i) => (i < 3 ? 50 : i < 6 ? 38 : 29))
  let seed = 0
  for (const char of String(eventId).replace(/-/g, '')) seed = (seed * 31 + parseInt(char, 16)) >>> 0
  seed ||= 0x9e3779b9
  const random = () => {
    seed ^= seed << 13; seed >>>= 0
    seed ^= seed >>> 17
    seed ^= seed << 5; seed >>>= 0
    return seed / 0xffffffff
  }
  const spots = sizes.map((size, i) => {
    const angle = i * 2.4 + random() * 0.8
    const radius = i === 0 ? 0 : 18 + i * 7
    return { size, x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * 0.62 }
  })
  // Pull everyone gently to the middle first, then settle the overlaps with
  // no pull at all, so the last word is always "nobody overlaps".
  for (let pass = 0; pass < 140; pass++) {
    const pull = pass < 60 ? 0.96 : 1
    for (const spot of spots) { spot.x *= pull; spot.y *= pull }
    for (let a = 0; a < spots.length; a++) {
      for (let b = a + 1; b < spots.length; b++) {
        const dx = spots[b].x - spots[a].x
        const dy = spots[b].y - spots[a].y
        const distance = Math.hypot(dx, dy) || 0.01
        const wanted = (spots[a].size + spots[b].size) / 2 + 3
        if (distance < wanted) {
          const push = (wanted - distance) / 2
          spots[a].x -= (dx / distance) * push; spots[a].y -= (dy / distance) * push
          spots[b].x += (dx / distance) * push; spots[b].y += (dy / distance) * push
        }
      }
    }
  }
  const minX = Math.min(...spots.map((s) => s.x - s.size / 2), 0)
  const maxX = Math.max(...spots.map((s) => s.x + s.size / 2), 0)
  const minY = Math.min(...spots.map((s) => s.y - s.size / 2), 0)
  const maxY = Math.max(...spots.map((s) => s.y + s.size / 2), 0)
  return {
    width: Math.ceil(maxX - minX),
    height: Math.ceil(maxY - minY),
    spots: spots.map((s) => ({ ...s, x: s.x - minX, y: s.y - minY }))
  }
}

/// PastEventsArchiveView: every finished exercise, newest first, by month. The
/// month being read owns the backdrop: the picture of its newest exercise.
function PastArchive({ past, events, artFor, onOpen, onMonth }) {
  const list = useRef(null)
  const more = useRef(null)
  const ready = events.length > 0
  const pulling = usePull(list, loadPast)

  useLayoutEffect(() => { if (ready && list.current) list.current.scrollTop = place.pastTop }, [ready])

  const read = () => {
    if (!list.current) return
    place.pastTop = list.current.scrollTop
    // One steady line through the page decides, the same going down or up.
    const line = innerHeight * 0.42
    const sections = [...list.current.querySelectorAll('.archive-month')]
    const at = sections.find((section) => {
      const { top, bottom } = section.getBoundingClientRect()
      return top <= line && bottom > line
    })
    if (at) onMonth(at.dataset.newest)
  }

  useEffect(() => {
    if (!more.current) return
    const watch = new IntersectionObserver(([{ isIntersecting }]) => { if (isIntersecting) loadMorePast() }, { rootMargin: '400px' })
    watch.observe(more.current)
    return () => watch.disconnect()
  }, [events.length, past?.moreError])

  if (!past?.events || (past.loading && !ready)) {
    return html`
      <div class="archive-state">
        <div class="spinner"></div>
        <span>نحمّل تمارينك الماضية…</span>
      </div>
    `
  }
  if (!ready && past.error) {
    return html`<${TroubleNote} text=${past.error} onAction=${loadPast} />`
  }
  if (!ready) {
    return html`
      <div class="archive-state">
        <span class="archive-glyph"><${Icon.history} /></span>
        <strong>ما فيه تمارين ماضية</strong>
        <span class="archive-sub">بعد أول تمرين، بتلقى سجلك هنا</span>
      </div>
    `
  }

  const months = []
  for (const event of events) {
    const date = parseDate(event.start_date)
    if (!date) continue
    const key = `${date.getFullYear()}-${date.getMonth()}`
    if (months.at(-1)?.key !== key) months.push({ key, date, events: [] })
    months.at(-1).events.push(event)
  }

  return html`
    ${pulling}
    <div class="archive" ref=${list} onScroll=${read}>
      ${months.map(({ key, date, events: inMonth }) => html`
        <section class="archive-month" key=${key} data-newest=${inMonth[0].id}>
          <h2>${monthName(date)}${yearAfter(date) && html` <span class="archive-year">${yearAfter(date)}</span>`}</h2>
          <div class="archive-count">${countedWorkouts(inMonth.length)}</div>
          <div class="archive-grid">
            ${inMonth.map((event, i) => html`
              <${ArchiveCard} key=${event.id} event=${event} art=${artFor(event, true)} index=${i}
                              onOpen=${(clicked) => onOpen(clicked, event)} />
            `)}
          </div>
        </section>
      `)}
      ${(past.error || past.moreError) && html`
        <div class="archive-more">
          <span>${past.error ?? past.moreError}</span>
          <button class="glass-pill" onClick=${past.error ? loadPast : loadMorePast}>إعادة المحاولة</button>
        </div>
      `}
      ${hasMorePast() && !past.error && !past.moreError && html`
        <div class="archive-more" ref=${more}><div class="spinner spinner-small" aria-label="نحمّل تمارين أقدم"></div></div>
      `}
    </div>
  `
}

function ArchiveCard({ event, art, index, onOpen }) {
  const startAt = parseDate(event.start_date)
  const { tint } = useArtTone(art)
  return html`
    <button class="archive-card enter ${isZoomed(event.id) ? 'is-zoomed' : ''}" style=${`--i:${Math.min(index, 8)};--tint:${tint}`} onClick=${onOpen}
            aria-label=${t`${event.name}، ${archiveWhen(startAt)}`} title="يفتح تفاصيل التمرين">
      <img class="fade-img" ref=${fadeInImage} src=${art} alt="" loading="lazy" />
      <span class="poster-tint"></span>
      <span class="archive-foot">
        ${event.cancelled_at && html`<span class="archive-skipped">متخطّى</span>`}
        <${TwoLines} class="archive-title">${event.name}<//>
        <span class="archive-when">${archiveWhen(startAt)}</span>
        ${event.location?.trim() && html`<span class="archive-location truncate">${event.location}</span>`}
      </span>
    </button>
  `
}

/// EmptyScheduleCard: the gradient poster that stands in when nothing is coming.
function EmptySchedule({ profile, wide }) {
  const columns = useColumns()
  const card = html`
    <div class="empty-poster enter">
      <${MemberAvatar} name=${profile?.name} url=${profile?.avatar_url} size=${42} />
      <h2>لا توجد مواعيد قادمة</h2>
      <p>أضف موعدًا جديدًا من زر +</p>
    </div>
  `
  return wide ? html`<div class="poster-row" style=${`--columns:${columns}`}>${card}</div>` : card
}

/// WelcomeView — the first screen of someone in no group yet. His profile is
/// one press away, so he can make his card before anybody invites him.
function Welcome({ profile, onJoin }) {
  const name = firstName(profile?.name)
  return html`
    <div class="welcome">
      <header class="welcome-bar">
        <img src="/assets/tamrin-icon.png" alt="" width="44" height="44" /><strong>تمرين</strong>
        <button class="avatar-button" onClick=${() => navigate({ name: 'settings' })} aria-label="الملف الشخصي والإعدادات" title="حسابي">
          <${MemberAvatar} name=${profile?.name} url=${profile?.avatar_url} />
        </button>
      </header>
      <main class="enter">
        <h1>حيّاك${name ? ` ${name}` : ''}</h1>
        <p>اختر كيف تبدأ، والباقي علينا.</p>
        <button class="choice" onClick=${onJoin}>
          <span class="choice-mark"><${Icon.link} /></span>
          <span class="choice-words"><strong>انضم لتمرين</strong><small>ادخل برمز الدعوة ووفر مكانك</small></span>
          <span class="chev"><${Icon.chevronStart} /></span>
        </button>
        <div class="choice is-elsewhere">
          <span class="choice-mark"><${Icon.people} /></span>
          <span class="choice-words"><strong>أنشئ تمرينك</strong><small>رتّب روتين اللعب وادعُ الربع من تطبيق الآيفون</small></span>
          <a class="app-pill" href=${APP_STORE_URL} target="_blank" rel="noopener">حمّل التطبيق</a>
        </div>
      </main>
      <footer>تمارينك خاصة، ما يدخلها إلا بدعوة</footer>
    </div>
  `
}

/// HomeQuickAddSheet — the header's +. Joining works here; creating a group
/// is the organizer's half of the product and lives in the iOS app.
function QuickAddSheet({ onClose, onJoin }) {
  return html`
    <${Sheet} title="إضافة" tone="auto" leave="إلغاء" onClose=${onClose}>
      <div class="choices">
        <button class="choice" onClick=${onJoin}>
          <span class="choice-mark"><${Icon.link} /></span>
          <span class="choice-words"><strong>انضم إلى تمرين</strong><small>أدخل رمز الدعوة الذي وصلك من المشرف</small></span>
          <span class="chev"><${Icon.chevronStart} /></span>
        </button>
        <div class="choice is-elsewhere">
          <span class="choice-mark"><${Icon.people} /></span>
          <span class="choice-words"><strong>تمرين جديد</strong><small>ابدأ تمرينًا مستقلًا وادعُ أعضاءه من تطبيق الآيفون</small></span>
          <a class="app-pill" href=${APP_STORE_URL} target="_blank" rel="noopener">حمّل التطبيق</a>
        </div>
      </div>
    <//>
  `
}

/// JoinTeamView: an invite by its code, or by the whole link it came in. What
/// the code leads to is shown before it is used.
function JoinByCodeSheet({ onClose, onJoined }) {
  const [code, setCode] = useState('')
  const invite = useInvite(code, { wait: 350 })
  const { preview, request, busy } = invite
  const { closing, dismiss } = useDismissible(null)

  async function submit(event) {
    event.preventDefault()
    if (!code || busy) return
    if (request || preview?.is_member) { dismiss(onClose); return }
    const joined = await invite.join()
    if (joined) dismiss(() => onJoined(preview?.name))
  }

  return html`
    <${Sheet} title="انضم إلى تمرين" tone="auto" leave="إلغاء" busy=${busy} onClose=${onClose} closing=${closing}>
      <form class="code-form" onSubmit=${submit}>
        <p>ألصق رابط الدعوة أو رمزها الذي وصلك من مشرف التمرين.</p>
        <input class="code-field" dir="ltr" name="invite" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go"
               placeholder="رمز الدعوة" aria-label="رمز الدعوة" value=${code}
               onInput=${(event) => { event.target.value = inviteCode(event.target.value); setCode(event.target.value) }} />
        ${preview && html`
          <div class="code-group enter">
            <${GroupBadge} id=${preview.id} name=${preview.name} size=${48} />
            <span class="choice-words"><strong class="truncate">${preview.name}</strong><small>${counted(preview.member_count, NOUNS.member)}${preview.owner_name ? ` · ${preview.owner_name}` : ''}</small></span>
          </div>`}
        ${request === 'pending' ? html`
            <div class="code-group change" key="pending">
              <span class="code-wait"><${Icon.hourglass} /></span>
              <span class="choice-words"><strong>طلبك عند المشرف</strong><small>تدخل المجموعة أول ما يقبلك.</small></span>
              <button type="button" class="link-button is-danger" disabled=${Boolean(busy)} onClick=${invite.withdraw}>${busy === 'withdraw' ? t('لحظة…') : t('اسحب الطلب')}</button>
            </div>`
          : request === 'declined' ? html`<p class="code-note change" key="declined"><${Icon.xmarkCircle} /> المشرف ما قبل طلبك.</p>`
          : invite.asks && html`<p class="code-note change" key="asks"><${Icon.clockPerson} /> الانضمام لهذه المجموعة بموافقة المشرف</p>`}
        ${(invite.trouble || invite.error) && html`<p class="code-note is-wrong change" role="alert">${invite.trouble
          ?? (invite.error.cause?.message === 'Invalid invite link' ? t('الرمز غير صحيح. تأكد منه وحاول مرة ثانية.') : invite.error.message)}</p>`}
        <button class="solid-button" disabled=${!code || Boolean(busy) || Boolean(invite.error)} aria-busy=${busy === 'join'}>
          ${busy === 'join' ? html`<span class="card-spin" aria-label="لحظة…"></span>`
            : preview?.is_member ? t('أنت عضو بالفعل') : request ? t('إغلاق') : invite.asks ? t('اطلب الانضمام') : t('الانضمام للتمرين')}
        </button>
      </form>
    <//>
  `
}
