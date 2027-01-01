import { useCallback, useEffect, useRef, useState } from '../vendor/preact.js'
import { t } from './words.js'
import {
  getLineupTalk, setLineupThought, reactToLineupThought, replyToLineupThought, deleteLineupReply, setLineupVerdict, GENERAL_ERROR
} from './api.js'

/// «خواطر التشكيلة» (HomeStore+LineupTalk.swift): what each player says about
/// a published split, what the others make of it, and the verdict on it.

export const MAX = 60
export const REACTIONS = ['👍', '😂', '🔥', '💪', '😤', '❤️']
export const VERDICTS = [
  { key: 'balanced', title: t('متوازنة'), emoji: '⚖️' },
  { key: 'fire', title: t('نار'), emoji: '🔥' },
  { key: 'unfair', title: t('ظالمة'), emoji: '😬' }
]

/// The emoji most of them answered with, the earliest first when two tie.
export function topReaction(thought) {
  const counts = new Map()
  for (const { emoji } of thought.reactions) counts.set(emoji, (counts.get(emoji) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/// Every change lands under the finger at once, then takes the server's whole
/// answer. A refusal puts back what was there. Each call answers null, or what
/// to tell the person.
export function useLineupTalk(eventId, me, wanted) {
  const [talk, setTalk] = useState(null)
  const now = useRef(null), turn = useRef(0)
  const show = (next) => { now.current = next; setTalk(next) }

  // An answer that was asked for before a newer change says less than what is
  // already on screen.
  const load = useCallback(() => {
    const asked = turn.current
    return getLineupTalk(eventId).then((fresh) => { if (asked === turn.current) show(fresh) }).catch(() => {})
  }, [eventId])
  useEffect(() => {
    if (!wanted) return
    load()
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [wanted, load])

  async function change(local, remote) {
    const before = now.current
    if (!before) return GENERAL_ERROR
    if (!before.is_open) return t('انتهت خواطر هذا التمرين.')
    const next = structuredClone(before), asked = ++turn.current
    local(next)
    show(next)
    try {
      const fresh = await remote()
      if (fresh && asked === turn.current) show(fresh)
      return null
    } catch (failure) {
      if (asked === turn.current) show(before)
      else load()
      return failure.message
    }
  }
  const mine = { user_id: me.id, name: me.name || t('أنت') }
  const by = (draft, author) => draft.thoughts.find((each) => each.user_id === author)

  return {
    talk,
    load,
    say: (body) => change((draft) => {
      const kept = by(draft, me.id)
      if (body && kept?.body === body) return
      // A new text is a new thought; what answered the old one goes.
      draft.thoughts = draft.thoughts.filter((each) => each !== kept)
      if (body) draft.thoughts.unshift({ ...mine, body, updated_at: new Date().toISOString(), reactions: [], replies: [] })
    }, () => setLineupThought(eventId, body || null)),
    react: (author, emoji) => change((draft) => {
      const thought = by(draft, author)
      if (!thought) return
      thought.reactions = thought.reactions.filter((each) => each.user_id !== me.id)
      if (emoji) thought.reactions.push({ ...mine, emoji })
    }, () => reactToLineupThought(eventId, author, emoji)),
    reply: (author, body) => change((draft) => {
      by(draft, author)?.replies.push({ id: `sending-${Date.now()}`, ...mine, body, created_at: new Date().toISOString() })
    }, () => replyToLineupThought(eventId, author, body)),
    unreply: (id) => change((draft) => {
      for (const thought of draft.thoughts) thought.replies = thought.replies.filter((each) => each.id !== id)
    }, () => deleteLineupReply(id)),
    judge: (verdict) => change((draft) => {
      if (draft.my_verdict) draft.verdicts[draft.my_verdict] = Math.max((draft.verdicts[draft.my_verdict] ?? 0) - 1, 0)
      if (verdict) draft.verdicts[verdict] = (draft.verdicts[verdict] ?? 0) + 1
      draft.my_verdict = verdict
    }, () => setLineupVerdict(eventId, verdict))
  }
}
