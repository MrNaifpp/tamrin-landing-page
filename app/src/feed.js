import { useEffect, useState } from '../vendor/preact.js'
import { t } from './words.js'
import { getMyFeed, getWorkspacePastEvents } from './api.js'
import { sportOf } from './ui.js'
import { dealShelf } from './session-art.js'
import { isPast, parseDate } from './format.js'
import { keep, recall } from './kept.js'

/// What Home last read, kept for as long as the page is open, and until the
/// next visit (kept.js). Coming back to Home finds the shelf where it was left,
/// and a date opens on what the shelf already knows of it while its own page
/// asks for the rest.

let owner = null
let feed = null
let past = null // { events, pages: { [group]: { before, offset, done } }, error, moreError, loading }
const watchers = new Set()
const tell = () => watchers.forEach((watch) => watch({}))

/// Redraws the component whenever anything here changes.
export function useFeed() {
  const [, draw] = useState(null)
  useEffect(() => { watchers.add(draw); return () => watchers.delete(draw) }, [])
  return { feed, past }
}

/// Whether there is anything of his to show, old or new.
export const hasFeed = () => Boolean(feed)

/// A seat still owed keeps its date on the shelf after it ends; being the
/// earliest, it is the first card the person sees.
const onShelf = (event) => !isPast(event) || event.requires_payment_action

const unique = (events) => [...new Map(events.map((event) => [event.id, event])).values()]
const startOf = (event) => parseDate(event.start_date)?.getTime() ?? 0

/// Every date still ahead, whichever group runs it, nearest first.
export const upcomingOf = (answer) => unique(answer?.events ?? []).filter(onShelf).sort((a, b) => startOf(a) - startOf(b))

const groupOf = (id) => feed?.workspaces?.find((group) => group.id === id) ?? null
export const sportOfEvent = (event) => sportOf(groupOf(event?.workspace_id))

let reading = null
export function refreshFeed() {
  reading ??= getMyFeed()
    .then((answer) => {
      feed = answer
      keep(owner, { feed })
      dealShelf(upcomingOf(answer).map((event) => ({ event, sport: sportOfEvent(event) })))
      tell()
      return answer
    })
    .finally(() => { reading = null })
  return reading
}

/// Something about a group that this visit has just changed or read, on the
/// shelf too.
export function noteGroup(id, columns) {
  if (!groupOf(id)) return
  feed = { ...feed, workspaces: feed.workspaces.map((group) => (group.id === id ? { ...group, ...columns } : group)) }
  tell()
}

/// What is already known of one date: enough to draw its page at once.
export function knownEvent(id) {
  const event = feed?.events?.find((each) => each.id === id) ?? past?.events?.find((each) => each.id === id)
  if (!event) return null
  const roster = feed.participants?.filter((row) => row.event_id === id)
  return { event, roster: roster?.length ? roster : null, workspaces: feed.workspaces ?? [] }
}

// ── The archive ───────────────────────────────────────────────────────────

const PAGE = 60

/// History is asked for only when «الماضية» is opened: the first page of every
/// group, all up to the same moment, so a date that ends meanwhile cannot
/// shift the pages after it.
export async function loadPast() {
  if (past?.loading) return
  const before = new Date().toISOString()
  const kept = past
  past = { events: kept?.events ?? null, pages: kept?.pages ?? {}, loading: true }
  tell()
  const groups = feed?.workspaces ?? []
  const pages = await Promise.allSettled(groups.map(({ id }) => getWorkspacePastEvents(id, { before, limit: PAGE })))
  const failed = pages.filter(({ status }) => status === 'rejected').length
  const events = pages.flatMap(({ value }, i) => value ?? (kept?.events ?? []).filter((event) => event.workspace_id === groups[i].id))
  past = {
    events: unique(events).sort((a, b) => startOf(b) - startOf(a)),
    pages: Object.fromEntries(pages.map(({ value }, i) => [groups[i].id, value
      ? { before, offset: value.length, done: value.length < PAGE }
      : kept?.pages[groups[i].id]])),
    error: !failed ? null : failed === groups.length
      ? t('تعذر تحميل التمارين الماضية الآن. حاول مرة أخرى.')
      : t('تعذر تحديث بعض التمارين الماضية.')
  }
  tell()
}

export const hasMorePast = () => Object.values(past?.pages ?? {}).some((page) => page && !page.done)

/// The next page of every group that has one.
export async function loadMorePast() {
  if (!past || past.loading || past.loadingMore) return
  const targets = Object.entries(past.pages).filter(([, page]) => page && !page.done)
  if (!targets.length) return
  past = { ...past, loadingMore: true, moreError: null }
  tell()
  const answers = await Promise.allSettled(targets.map(([id, { before, offset }]) =>
    getWorkspacePastEvents(id, { before, offset, limit: PAGE })))
  const failed = answers.filter(({ status }) => status === 'rejected').length
  const pages = { ...past.pages }
  targets.forEach(([id, page], i) => {
    const rows = answers[i].value
    if (rows) pages[id] = { ...page, offset: page.offset + rows.length, done: rows.length < PAGE }
  })
  past = {
    events: unique([...past.events, ...answers.flatMap(({ value }) => value ?? [])]).sort((a, b) => startOf(b) - startOf(a)),
    pages,
    error: past.error,
    moreError: !failed ? null : failed === targets.length
      ? t('تعذر تحميل المزيد من التمارين الماضية الآن. حاول مرة أخرى.')
      : t('تعذر تحميل المزيد لبعض التمارين الماضية.')
  }
  tell()
}

/// Where Home was left: which half, which card, how far down. `toast` is what
/// another page leaves for Home to say.
export const place = { showsPast: false, front: null, pastTop: 0, toast: null }

/// He is here: what his last visit read is there from the start.
export function openFeed(user) {
  clear()
  owner = user
  feed = recall(user).feed ?? null
}

/// He left a group, and everything of it that was read goes.
export function forgetFeed() {
  clear()
  keep(owner, { feed: null })
}

function clear() {
  feed = past = null
  Object.assign(place, { showsPast: false, front: null, pastTop: 0, toast: null })
}
