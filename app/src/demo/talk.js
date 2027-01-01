/// The lineup's thoughts with no server behind them: a conversation already
/// under way, and every call answered with the whole of it, as the RPCs do.

import { t } from '../words.js'

const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString()
const EMOJI = ['🔥', '😂', '💪', '👍']
const talks = {}
let made = 0

function talkOf(world, eventId) {
  if (talks[eventId]) return talks[eventId]
  const others = world.seats(eventId).filter((row) => row.user_id && row.user_id !== world.me)
  const person = (row) => ({ user_id: row.user_id, name: row.display_name })
  talks[eventId] = {
    mine: null,
    verdicts: { balanced: 5, fire: 2, unfair: 1 },
    thoughts: ['فريقنا أقوى 😤', 'أبي أكون حارس اليوم 🧤', 'الدفاع عندنا جدار 🧱'].map((body, i) => ({
      ...person(others[i]),
      body,
      updated_at: ago(30 * (i + 1)),
      reactions: others.filter((_, at) => at !== i).slice(0, 3 - i).map((row, at) => ({ ...person(row), emoji: EMOJI[(at + i) % EMOJI.length] })),
      replies: i ? [] : [{ id: `reply-${++made}`, ...person(others[1]), body: 'نشوف في الملعب 😏', created_at: ago(10) }]
    }))
  }
  return talks[eventId]
}

const LOUD = t('تعذر إكمال العملية. حاول مرة أخرى.')

/// Undefined for a call that is not one of these.
export function talkRpc(name, params, world) {
  const at = params.p_event_id
  const me = { user_id: world.me, name: world.name() }
  const answer = (talk) => structuredClone({ is_open: true, thoughts: talk.thoughts, verdicts: talk.verdicts, my_verdict: talk.mine })
  const thoughtOf = (talk) => {
    const found = talk.thoughts.find((each) => each.user_id === params.p_author_id)
    if (!found) throw new Error(LOUD)
    return found
  }
  switch (name) {
    case 'get_lineup_talk':
      return world.hasLineup(at) ? answer(talkOf(world, at)) : null
    case 'set_lineup_thought': {
      const talk = talkOf(world, at), body = params.p_body?.trim()
      const kept = talk.thoughts.find((each) => each.user_id === world.me)
      if (kept?.body === body) return answer(talk)
      talk.thoughts = talk.thoughts.filter((each) => each !== kept)
      if (body) talk.thoughts.unshift({ ...me, body, updated_at: ago(0), reactions: [], replies: [] })
      return answer(talk)
    }
    case 'react_to_lineup_thought': {
      const talk = talkOf(world, at), thought = thoughtOf(talk)
      thought.reactions = thought.reactions.filter((each) => each.user_id !== world.me)
      if (params.p_emoji) thought.reactions.push({ ...me, emoji: params.p_emoji })
      return answer(talk)
    }
    case 'reply_to_lineup_thought': {
      const talk = talkOf(world, at)
      thoughtOf(talk).replies.push({ id: `reply-${++made}`, ...me, body: params.p_body, created_at: ago(0) })
      return answer(talk)
    }
    case 'delete_lineup_thought_reply': {
      const talk = Object.values(talks).find(({ thoughts }) => thoughts.some(({ replies }) => replies.some(({ id }) => id === params.p_reply_id)))
      if (!talk) throw new Error(LOUD)
      for (const thought of talk.thoughts) thought.replies = thought.replies.filter(({ id }) => id !== params.p_reply_id)
      return answer(talk)
    }
    case 'set_lineup_verdict': {
      const talk = talkOf(world, at)
      if (talk.mine) talk.verdicts[talk.mine]--
      if (params.p_verdict) talk.verdicts[params.p_verdict]++
      talk.mine = params.p_verdict ?? null
      return answer(talk)
    }
  }
}
