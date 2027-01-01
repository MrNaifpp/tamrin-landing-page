/// Man of the match with no server behind it: the same calls, answered by the
/// same rules (20261231130000_match_award_waits_for_nominees.sql). One vote is
/// already out in a group I am only a member of, one match of my own waits for
/// its three, and an old one has its winner.

import { t } from '../words.js'

const MINUTE = 60_000
const NOMINEE_TIME = 15 * MINUTE, LAST_CALL = 5 * MINUTE, VOTE = 60 * MINUTE
/// The minute job, sped up: long enough to see «نعلن النتيجة…».
const ANNOUNCING = 4_000

/// Who has not finished his profile. Everyone else has a card and a place.
const MISSING = { p4: { card: true }, p5: { place: true }, p7: { card: true, place: true } }
/// Where the three of each vote are from, by who they are.
const FROM = { p0: 0, p1: 1, p2: 2, p3: 3, p6: 4, p8: 5, p9: 0 }
const CHEERS = [
  ['p4', '🐐', 'استاهلها والله'], ['p5', '🔥', null], ['p2', '👏', 'الهدف الثاني ما ينسى'],
  ['p7', '💪', null], ['p8', '😂', 'خلّ الحارس ينام الليلة']
]

let hometowns = null
const towns = async () => (hometowns ??= await (await fetch(new URL('../../assets/demo/hometowns.json', import.meta.url))).json())

const polls = {}
const finished = new Set()
const bonuses = {}
/// What every award put on a player's card, as the rating calls add it.
export const awardBonus = (userId) => bonuses[userId] ?? 0

const stop = (message) => { throw Object.assign(new Error(t('تعذر إكمال العملية. حاول مرة أخرى.')), { cause: { message } }) }
const iso = (time) => (time == null ? null : new Date(time).toISOString())

function needs(userId, world) {
  if (!userId) return { card: false, place: false }
  if (userId === world.me) {
    const mine = world.profile()
    return { card: !mine?.player_card_url, place: !mine?.hometown_name }
  }
  const missing = finished.has(userId) ? null : MISSING[userId]
  return { card: Boolean(missing?.card), place: Boolean(missing?.place) }
}

/// Moves a poll to where the clock says it is.
function advance(poll, world) {
  const now = Date.now()
  if (!poll.closesAt) {
    const short = poll.three.some((row) => { const n = needs(row.user_id, world); return n.card || n.place })
    if (!poll.alertedAt && now >= poll.namedAt + NOMINEE_TIME) poll.alertedAt = poll.namedAt + NOMINEE_TIME
    if (!short || (poll.alertedAt && now >= poll.alertedAt + LAST_CALL)) poll.closesAt = now + VOTE
  }
  if (poll.closesAt && !poll.winner && now >= poll.closesAt + (poll.quick ? 0 : ANNOUNCING)) announce(poll, world)
}

function announce(poll, world) {
  const count = (row) => poll.votes.filter((id) => id === row.participant_id).length + (poll.mine === row.participant_id ? 1 : 0)
  poll.counts = Object.fromEntries(poll.three.map((row) => [row.participant_id, count(row)]))
  poll.winner = [...poll.three].sort((a, b) => count(b) - count(a))[0]
  const before = world.overall(poll.winner.user_id)
  if (before != null) {
    const bonus = before <= 78 ? 4 : before <= 88 ? 2 : 1
    bonuses[poll.winner.user_id] = awardBonus(poll.winner.user_id) + bonus
    poll.boost = { bonus, overallBefore: before, overallAfter: Math.max(before, Math.min(99, before + bonus)) }
  }
  poll.cheers = CHEERS.filter(([id]) => id !== poll.winner.user_id).map(([id, emoji, note], i) => ({
    userId: id, name: world.nameOf(id), avatarURL: world.faces(id).avatar_url, emoji, note, updatedAt: iso(Date.now() - (i + 1) * MINUTE)
  }))
}

async function place(userId, world, withBorder) {
  if (userId === world.me) {
    const mine = world.profile()
    return mine.hometown_name ? { name: mine.hometown_name, latitude: mine.hometown_lat, longitude: mine.hometown_lng, boundary: withBorder ? mine.hometown_boundary : null } : null
  }
  if (needs(userId, world).place || FROM[userId] == null && !finished.has(userId)) return null
  const { boundary, ...town } = (await towns())[FROM[userId] ?? 2]
  return { ...town, boundary: withBorder ? boundary : null }
}

const person = (row, world) => ({
  id: row.participant_id, userId: row.user_id, name: row.guest_name ?? (row.user_id === world.me ? world.name() : row.display_name),
  position: row.player_position ?? '', portraitURL: world.faces(row.user_id).player_card_url, avatarURL: world.faces(row.user_id).avatar_url
})

async function answer(event, world) {
  const head = { eventId: event.id, title: event.name }
  const none = { ...head, status: 'unavailable', canNominate: false, canVote: false, players: [] }
  const isOwner = world.isOwner(event.workspace_id)
  const seats = world.seats(event.id)
  const poll = polls[event.id]
  const ended = new Date(event.end_date ?? event.start_date).getTime()
  if (event.cancelled_at) return none
  if (!poll) {
    if (ended > Date.now() || ended < Date.now() - 48 * 60 * MINUTE) return none
    const players = seats.map((row) => { const n = needs(row.user_id, world); return { ...person(row, world), needsCard: n.card, needsPlace: n.place } })
    return { ...head, status: 'nomination', canNominate: isOwner && players.length >= 3, canVote: false, players: isOwner ? players : [] }
  }
  advance(poll, world)
  if (!poll.closesAt) {
    const mine = poll.three.some((row) => row.user_id === world.me)
    const own = needs(world.me, world)
    return {
      ...head, status: 'nomination', canNominate: false, canVote: false,
      players: isOwner ? poll.three.map((row) => { const n = needs(row.user_id, world); return { ...person(row, world), needsCard: n.card, needsPlace: n.place } }) : [],
      waiting: isOwner ? { deadline: iso(poll.namedAt + NOMINEE_TIME), opensAt: iso((poll.alertedAt ?? poll.namedAt + NOMINEE_TIME) + LAST_CALL) } : null,
      isNominated: mine,
      todo: mine && (own.card || own.place) ? { needsCard: own.card, needsPlace: own.place } : null
    }
  }
  const closed = Date.now() >= poll.closesAt, revealed = Boolean(poll.winner)
  const voters = new Set(seats.map((row) => row.user_id).filter(Boolean))
  return structuredClone({
    ...head,
    status: revealed ? 'closed' : closed ? 'announcing' : 'open',
    canNominate: false, canVote: voters.has(world.me) && !closed,
    players: await Promise.all(poll.three.map(async (row) => ({
      ...person(row, world), regionId: null,
      hometown: await place(row.user_id, world, revealed && row === poll.winner),
      votes: revealed ? poll.counts[row.participant_id] : null
    }))),
    closesAt: iso(poll.closesAt),
    totalVotes: revealed ? Object.values(poll.counts).reduce((sum, n) => sum + n, 0) : null,
    votedCount: poll.votes.length + (poll.mine ? 1 : 0), voterCount: voters.size,
    myVoteId: poll.mine ?? null, winnerId: poll.winner?.participant_id ?? null, winnerBoost: poll.boost ?? null,
    canCheer: revealed && poll.closesAt > Date.now() - 72 * 60 * MINUTE,
    cheers: revealed ? poll.cheers : [],
    myCheer: poll.cheers?.find((each) => each.userId === world.me) ?? null
  })
}

/// Undefined for a call that is not one of these.
export function awardRpc(name, params, world) {
  const event = world.event(params.p_event_id)
  switch (name) {
    case 'get_match_award':
      return answer(event, world)
    case 'nominate_match_award': {
      const three = (params.p_participant_ids ?? []).map((id) => world.seats(event.id).find((row) => row.participant_id === id))
      if (!world.isOwner(event.workspace_id) || polls[event.id] || new Set(three).size !== 3 || three.includes(undefined)) stop('Nominations are already published')
      polls[event.id] = { three, namedAt: Date.now(), alertedAt: null, closesAt: params.p_wait ? null : Date.now() + VOTE, votes: [], mine: null }
      return answer(event, world)
    }
    case 'vote_match_award': {
      const poll = polls[event.id]
      if (!poll?.closesAt || Date.now() >= poll.closesAt) stop('Voting is closed')
      poll.mine = params.p_participant_id
      return answer(event, world)
    }
    case 'cheer_match_award': {
      const poll = polls[event.id]
      poll.cheers = poll.cheers.filter((each) => each.userId !== world.me)
      if (params.p_emoji || params.p_note) {
        poll.cheers.unshift({ userId: world.me, name: world.name(), avatarURL: world.faces(world.me).avatar_url, emoji: params.p_emoji, note: params.p_note, updatedAt: iso(Date.now()) })
      }
      return answer(event, world)
    }
    case 'my_match_award_todo': {
      for (const [id, poll] of Object.entries(polls)) {
        advance(poll, world)
        const own = needs(world.me, world)
        if (poll.winner || !(own.card || own.place) || !poll.three.some((row) => row.user_id === world.me)) continue
        if (poll.closesAt && (!poll.alertedAt || poll.closesAt <= Date.now())) continue
        return {
          eventId: id, title: world.event(id).name, needsCard: own.card, needsPlace: own.place,
          deadline: iso(poll.namedAt + NOMINEE_TIME), opensAt: iso((poll.alertedAt ?? poll.namedAt + NOMINEE_TIME) + LAST_CALL), isOpen: Boolean(poll.closesAt)
        }
      }
      return null
    }
    case 'get_my_match_awards':
      return Promise.all([...new Set([...world.toName(), ...Object.keys(polls)])]
        .filter((id) => world.event(id) && (!polls[id]?.closesAt || polls[id].closesAt > Date.now() - 24 * 60 * MINUTE))
        .map((id) => answer(world.event(id), world)))
        .then((list) => list.filter(({ status, canNominate }) => status !== 'unavailable' && (status !== 'nomination' || canNominate)))
  }
}

// ── Where the walk starts, and the ways to hurry it ───────────────────────

const three = (world, id, people) => people.map((person) => world.seats(id).find((row) => row.user_id === person))
const some = (world, id, people, counts) => three(world, id, people).flatMap((row, i) => Array(counts[i]).fill(row.participant_id))

/// A vote that is out, and one long over.
export function seedAwards(world, { open, old, named }) {
  const people = ['p0', 'p1', 'p3']
  polls[open] = { three: three(world, open, people), namedAt: Date.now() - 20 * MINUTE, alertedAt: null, closesAt: Date.now() + 42 * MINUTE, votes: some(world, open, people, [3, 2, 1]), mine: null }
  const oldEnd = new Date(world.event(old).end_date).getTime()
  polls[old] = { three: three(world, old, ['p2', 'p1', 'p0']), namedAt: oldEnd, alertedAt: null, closesAt: oldEnd + 50 * MINUTE, votes: some(world, old, ['p2', 'p1', 'p0'], [2, 5, 1]), mine: null, quick: true }
  // `?demo=nominee`: the organizer named me a moment ago.
  if (named) polls[open] = { three: three(world, open, ['p0', world.me, 'p3']), namedAt: Date.now() - 2 * MINUTE, alertedAt: null, closesAt: null, votes: [], mine: null }
}

/// The app's own «خيارات التجربة», as [words, what it does].
export function awardOptions(world, id, award) {
  const poll = polls[id]
  if (!poll) return []
  const options = []
  if (award?.status === 'open') {
    options.push([t('إنهاء التصويت التجريبي'), () => {
      const chosen = poll.mine ?? poll.three[0].participant_id
      poll.votes = poll.three.flatMap((row) => Array(row.participant_id === chosen ? (poll.mine ? 7 : 8) : 3).fill(row.participant_id))
      poll.closesAt = Date.now() - 1
    }])
  }
  if (!poll.closesAt) {
    options.push(
      [t('المرشحون كمّلوا بياناتهم'), () => poll.three.forEach((row) => finished.add(row.user_id))],
      [t('مرّت 15 دقيقة، ووصلني التنبيه'), () => { poll.namedAt = Date.now() - NOMINEE_TIME }],
      [t('مرّت 20 دقيقة، وينزل التصويت'), () => { poll.namedAt = Date.now() - NOMINEE_TIME - LAST_CALL; poll.alertedAt = poll.namedAt + NOMINEE_TIME }]
    )
  }
  if (world.isOwner(world.event(id).workspace_id)) {
    options.push([t('إعادة التجربة من البداية'), () => {
      if (poll.boost) bonuses[poll.winner.user_id] -= poll.boost.bonus
      delete polls[id]
      finished.clear()
    }])
  }
  return options
}
