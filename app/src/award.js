import { useCallback, useEffect, useRef, useState } from '../vendor/preact.js'
import { language, t } from './words.js'
import { cheerMatchAward, getMatchAward, nominateMatchAward, voteMatchAward } from './api.js'
import { regionLabel } from './places.js'
import { firstName } from './format.js'
import { click, success } from './haptics.js'
import { DEMO } from './fixture.js'

/// Man of the match (MatchAwardModel.swift, MatchAwardService.swift). The
/// organizer names three when the match ends, those who played in it vote for
/// an hour, and the one they chose is announced, then cheered.
///
/// The server decides everything here. This asks it again at every moment its
/// answer can have changed.

export const NOTE_MAX = 60
/// The ready ones, and what the picker opens on beside them.
export const CHEERS = ['👏', '🔥', '🐐', '💪', '😂', '❤️']
export const OFFERED = [...CHEERS, '👑', '🏆', '🥇', '⭐', '💯', '🎯', '🚀', '🫡', '🤩', '😎', '🙌', '🎉']

const FAILED = {
  load: t('تعذّر تحميل رجل المباراة. حاول مجددًا.'),
  name: t('تعذّر نشر الترشيحات. حدّث القائمة وحاول مجددًا.'),
  vote: t('تعذّر حفظ صوتك. قد يكون التصويت انتهى؛ حدّث الصفحة وحاول مجددًا.'),
  cheer: t('تعذّر إرسال التهنئة. حاول مجددًا.')
}

// ── What an award says ────────────────────────────────────────────────────

/// Most votes, a tie to whoever got there first: the server's own decision.
export const winnerOf = (award) =>
  (award?.status === 'closed' && award.winnerId && award.players.find(({ id }) => id === award.winnerId)) || null

/// Where he is from, in one word: his own name for the place, else the region.
export const placeOf = (player) => player?.hometown?.name ?? regionLabel(player?.regionId) ?? null

const isShort = (player) => Boolean(player.needsCard || player.needsPlace)

/// «باقي بطاقته»: what a nominee has not finished, or null when he is ready.
export function missingText(player, isMe) {
  if (!isShort(player)) return null
  if (isMe) return player.needsCard && player.needsPlace ? t('باقي بطاقتك ومنطقتك') : player.needsCard ? t('باقي بطاقتك') : t('باقي منطقتك')
  return player.needsCard && player.needsPlace ? t('باقي بطاقته ومنطقته') : player.needsCard ? t('باقي بطاقته') : t('باقي منطقته')
}

/// Whose details the vote waits for: «بيانات فهد وخالد», and «بياناتك» for my
/// own. Null when everyone is ready.
export function missingDetails(players, meId) {
  const short = players.filter(isShort)
  if (!short.length) return null
  const others = short.filter((player) => player.userId !== meId).map((player) => firstName(player.name))
  const theirs = others.length ? t`بيانات ${new Intl.ListFormat(language, { type: 'conjunction' }).format(others)}` : null
  return [others.length < short.length && t('بياناتك'), theirs].filter(Boolean).join(t(' و'))
}

/// The next change is the server's to make, and it may not say so: a vote that
/// closed and is not announced yet, or one that waits for a nominee.
const awaitsServer = (award) => award?.status === 'announcing' || Boolean(award?.waiting) || award?.isNominated === true

/// «14:32» until a moment, never below zero.
export function countdown(until, now = Date.now()) {
  const left = Math.max(0, Math.ceil((new Date(until).getTime() - now) / 1000))
  return `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`
}

/// The server's window: from the end of the match for 48 hours.
export const inWindow = (endedAt, now = Date.now()) => Boolean(endedAt) && endedAt <= now && now < endedAt.getTime() + 48 * 3_600_000

/// What this browser remembers about a match. The demo forgets it with the page,
/// so the next visit can be tried from the start.
const notes = new Map()
const KEPT = 'matchAward.'
export const noted = (what, id) => { const key = KEPT + what + id; if (notes.has(key)) return notes.get(key); try { return (!DEMO && localStorage.getItem(key)) || null } catch { return null } }
export function note(what, id, value) {
  const key = KEPT + what + id
  value == null ? notes.delete(key) : notes.set(key, String(value))
  if (!DEMO) try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value) } catch {}
}

/// The reveal plays once for each match.
const SEEN = 'walkoutSeen.'
export const hasSeenWalkout = (id) => noted(SEEN, id) === '1'
export const markWalkoutSeen = (id) => note(SEEN, id, 1)
export const forgetWalkout = (id) => note(SEEN, id, null)

// ── The model ─────────────────────────────────────────────────────────────

/// Another part of the page changed what an award says: a nominee finished.
const CHANGED = 'tamrin:award'
export const awardChanged = () => window.dispatchEvent(new Event(CHANGED))

export function useAward(eventId, me, wanted) {
  const [award, setAward] = useState(null)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const now = useRef(null), turn = useRef(0), busy = useRef(false)
  const show = (next) => { now.current = next; setAward(next) }

  // An answer asked for before a newer change says less than what is already
  // on screen.
  const load = useCallback(async () => {
    if (busy.current) return
    const asked = turn.current
    setLoading(true)
    try {
      const fresh = await getMatchAward(eventId)
      if (asked !== turn.current) return
      show(fresh)
      setError(null)
    } catch {
      // What is on screen stays. Only a page with nothing on it says so.
      if (!now.current) setError(FAILED.load)
    } finally { setLoading(false) }
  }, [eventId])

  useEffect(() => {
    if (!wanted) return
    load()
    const back = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', back)
    window.addEventListener(CHANGED, load)
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener(CHANGED, load) }
  }, [wanted, load])

  // The moment the vote closes, and then every ten seconds until the server
  // has announced it. The same while it waits for a nominee: whoever finishes
  // last lets the vote out.
  const closesAt = award?.status === 'open' ? award.closesAt : null
  useEffect(() => {
    const left = closesAt ? new Date(closesAt).getTime() - Date.now() : -1
    if (left < 0 || left > 2 ** 31 - 1) return
    const timer = setTimeout(load, left + 200)
    return () => clearTimeout(timer)
  }, [closesAt, load])
  const waits = awaitsServer(award)
  useEffect(() => {
    if (!waits) return
    const timer = setInterval(() => { if (!document.hidden) load() }, 10_000)
    return () => clearInterval(timer)
  }, [waits, load])

  async function change(remote, { local, failed }) {
    if (busy.current) return failed
    const before = now.current
    busy.current = true
    turn.current++
    setSaving(true)
    setError(null)
    if (local) { const next = structuredClone(before); local(next); show(next) }
    try {
      const fresh = await remote()
      if (fresh) show(fresh)
      return null
    } catch {
      show(before)
      busy.current = false
      await load()
      setError(failed)
      return failed
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  return {
    award, error, loading, saving, load,
    forget: () => setError(null),

    async nominate(ids) {
      if (new Set(ids).size !== 3 || !now.current?.canNominate) return FAILED.name
      const failure = await change(() => nominateMatchAward(eventId, ids), { failed: FAILED.name })
      if (!failure) success()
      return failure
    },

    async vote(id) {
      const current = now.current
      if (!current?.canVote || !current.players.some((player) => player.id === id)) return FAILED.vote
      if (current.closesAt && new Date(current.closesAt).getTime() <= Date.now()) { await load(); return null }
      const failure = await change(() => voteMatchAward(eventId, id), { failed: FAILED.vote })
      if (!failure) success()
      return failure
    },

    /// On the page at once; the server's answer brings the rest. One for each
    /// person: writing again changes what was written.
    async cheer(emoji, note) {
      if (!now.current?.canCheer) return FAILED.cheer
      const words = note?.trim().slice(0, NOTE_MAX) || null
      const failure = await change(() => cheerMatchAward(eventId, emoji, words), {
        failed: FAILED.cheer,
        local: (draft) => {
          const mine = (draft.cheers ?? []).find((each) => each.userId === me.id)
          draft.cheers = (draft.cheers ?? []).filter((each) => each !== mine)
          draft.myCheer = emoji || words ? { emoji: emoji ?? null, note: words } : null
          if (draft.myCheer) {
            draft.cheers.unshift({ userId: me.id, name: mine?.name ?? me.name ?? t('أنت'), avatarURL: mine?.avatarURL ?? me.avatar ?? null, ...draft.myCheer, updatedAt: new Date().toISOString() })
          }
        }
      })
      if (!failure) click(0.6)
      return failure
    }
  }
}
