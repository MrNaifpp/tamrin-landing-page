import { useEffect, useState } from '../vendor/preact.js'
import { t } from './words.js'
import { getMyWorkspaces, getMySports, getRating, setMySport, removeMySport } from './api.js'
import { RATED_SPORTS, exactPosition, isRated, neutralScores, overallFor } from './sports.js'
import { sportOf } from './ui.js'

/// What his profile and his card say beyond his name and his face: the sports
/// he plays, his position in each, and his numbers in it. HomeStore+Sports.
///
/// Football is always there: its position has lived on the profile from the
/// start. Another sport appears once he is in a group that plays it, or once
/// he adds it himself.

/// Kept for the life of the page, so going from the profile to the card and
/// back never waits for what is already known.
let kept = null
const LAST_GROUP = 'tamrin.group'

/// The group he was last looking at speaks for him where two of his groups
/// play the same sport.
export const rememberGroup = (id) => { try { sessionStorage.setItem(LAST_GROUP, id) } catch {} }
const lastGroup = () => { try { return sessionStorage.getItem(LAST_GROUP) } catch { return null } }

function groupFor(groups, sport) {
  const playing = groups.filter((group) => sportOf(group) === sport)
  return playing.find((group) => group.id === lastGroup()) ?? playing[0] ?? null
}

const sportsIn = ({ groups, added }) => RATED_SPORTS.filter((sport) =>
  sport === 'soccer' || groups.some((group) => sportOf(group) === sport) || added.some((row) => row.sport === sport))

const blank = (user) => ({ user, groups: [], added: [], summaries: {}, ready: false })

async function load(user, show) {
  const keep = (next) => { kept = { ...(kept?.user === user ? kept : blank(user)), ...next }; show(kept) }
  // A project without volleyball's tables still has football.
  const [groups, added] = await Promise.all([getMyWorkspaces(), getMySports().catch(() => [])])
  keep({ groups: groups ?? [], added: added ?? [], ready: true })
  await Promise.all(sportsIn(kept).map(async (sport) => {
    const group = groupFor(kept.groups, sport)
    const summary = group ? await getRating(sport, group.id, user).catch(() => null) : null
    keep({ summaries: { ...kept.summaries, [sport]: summary } })
  }))
}

/// Brought in from Home once it has settled, so «حسابي» opens with his numbers
/// already on the card.
export const warmMine = (user) => { if (kept?.user !== user) load(user, () => {}).catch(() => {}) }

export function useMine(user, profile) {
  const [mine, setMine] = useState(() => (kept?.user === user ? kept : blank(user)))
  useEffect(() => {
    let live = true
    load(user, (next) => { if (live) setMine(next) }).catch(() => { if (live) setMine((now) => ({ ...now, ready: true })) })
    return () => { live = false }
  }, [user])

  const change = (added) => { kept = { ...mine, added }; setMine(kept) }
  const positionIn = (sport) =>
    (sport === 'soccer' ? profile?.postion : mine.added.find((row) => row.sport === sport)?.position) || null
  const sports = sportsIn(mine)
  const last = mine.groups.find((group) => group.id === lastGroup()) ?? mine.groups[0]

  return {
    ready: mine.ready,
    sports,
    /// The one the profile opens on: what the group he was looking at plays.
    first: last && isRated(sportOf(last)) ? sportOf(last) : 'soccer',
    addable: RATED_SPORTS.filter((sport) => !sports.includes(sport)),
    /// A sport he plays through a group stays while he is in it.
    /// What one of his groups plays, where it is a sport with ratings.
    sportOfGroup(id) {
      const group = mine.groups.find((each) => each.id === id)
      return group && isRated(sportOf(group)) ? sportOf(group) : null
    },
    fromGroup: (sport) => sport === 'soccer' || mine.groups.some((group) => sportOf(group) === sport),
    positionIn,
    summary: (sport) => mine.summaries[sport] ?? null,
    hasRating: (sport) => Boolean(mine.summaries[sport]?.average),

    /// What a card of his says in one sport. The server weighs the Overall for
    /// the position he saved; while another is being tried, the same six
    /// numbers are weighed for that one here.
    card(sport, { name, position = positionIn(sport) } = {}) {
      const summary = mine.summaries[sport]
      const average = summary?.average
      const tried = average && position !== summary.position && exactPosition(position, sport)
      return {
        name: String(name ?? profile?.name ?? '').trim() || t('لاعب'),
        sport,
        position: position ?? '',
        scores: average ?? neutralScores(sport),
        overall: average ? (tried ? overallFor(average, position, sport) : average.overall) : 50,
        change: summary?.trend ?? null
      }
    },

    /// Shown at once, and then whatever the server made of it.
    async savePosition(sport, position) {
      if (sport === 'soccer') return
      const before = mine.added
      change(before.some((row) => row.sport === sport)
        ? before.map((row) => (row.sport === sport ? { ...row, position: position ?? row.position } : row))
        : [...before, { sport, position }])
      try { change((await setMySport(sport, position)) ?? kept.added) } catch (failure) { change(before); throw failure }
    },
    async remove(sport) {
      const before = mine.added
      change(before.filter((row) => row.sport !== sport))
      try { change((await removeMySport(sport)) ?? kept.added) } catch (failure) { change(before); throw failure }
    }
  }
}
