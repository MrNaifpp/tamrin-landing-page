import { useEffect, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { getMyMatchAwards } from '../api.js'
import { countdown, hasSeenWalkout } from '../award.js'
import { Icon, useClock } from '../ui.js'
import { navigate } from '../router.js'
import { click } from '../haptics.js'

/// What a man-of-the-match vote wants of me now, at the foot of Home.
///
/// On the phone this comes as a notification. A browser often has none, and a
/// match that is over has already left Home, so a vote that lasts an hour would
/// pass by without a word. It says one thing at a time and goes once it is done:
/// the three to name, the vote to cast, then the result to see.
function callOf(award, me) {
  if (award.status === 'nomination' && award.canNominate) return [t('رشّح ثلاثة لرجل المباراة')]
  if (award.status === 'open' && award.canVote && !award.myVoteId && new Date(award.closesAt).getTime() > Date.now()) {
    return [t('صوّت لرجل المباراة'), (now) => html`<i>·</i> ينتهي بعد <bdi>${countdown(award.closesAt, now)}</bdi>`]
  }
  if (award.status === 'closed' && award.winnerId && !hasSeenWalkout(award.eventId)) {
    const isMe = award.players.find(({ id }) => id === award.winnerId)?.userId === me
    return [isMe ? t('أنت رجل المباراة') : t('رجل المباراة انكشف')]
  }
  return null
}
/// A vote runs out, a result waits.
const ORDER = { open: 0, nomination: 1, closed: 2 }

/// What was last answered, and to whom: Home comes back with it in place, and
/// asks again. A vote cast since has made it old.
let known = null
window.addEventListener('tamrin:award', () => { known = null })

export function AwardCall({ me, hidden }) {
  const [isBack] = useState(known?.me === me)
  const [awards, setAwards] = useState(isBack ? known.list : [])
  useEffect(() => {
    let live = true
    const read = () => getMyMatchAwards().then((list) => { known = { me, list: list ?? [] }; if (live) setAwards(known.list) }, () => {})
    const back = () => { if (document.visibilityState === 'visible') read() }
    read()
    document.addEventListener('visibilitychange', back)
    window.addEventListener('tamrin:award', read)
    return () => { live = false; document.removeEventListener('visibilitychange', back); window.removeEventListener('tamrin:award', read) }
  }, [])
  const [award, call] = awards.map((each) => [each, callOf(each, me)]).filter(([, found]) => found)
    .sort(([a], [b]) => ORDER[a.status] - ORDER[b.status])[0] ?? []
  return call && !hidden && html`<${Call} key=${award.eventId + award.status} award=${award} call=${call} isBack=${isBack} />`
}

function Call({ award, call: [title, detail], isBack }) {
  const now = useClock()
  if (award.status === 'open' && new Date(award.closesAt).getTime() <= now) return null
  return html`
    <div class="call ${isBack ? 'is-back' : ''}">
      <button onClick=${() => { click(); navigate({ name: 'event', eventId: award.eventId, entry: 'award' }) }}>
        <${Icon.trophy} />
        <span><strong>${title}</strong><small><span>${award.title}</span>${detail && html`<span>${detail(now)}</span>`}</small></span>
        <i class="chev"><${Icon.chevronStart} /></i>
      </button>
    </div>
  `
}
