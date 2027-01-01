import { useEffect, useRef, useState } from '../vendor/preact.js'
import { getMatchAwardTodo } from './api.js'
import { awardChanged, note, noted } from './award.js'
import { sendUnsent } from './card/worn.js'

/// Whether a man-of-the-match vote is waiting for me (MatchAwardNominee.swift).
///
/// The organizer names three and the vote does not go out until each of them
/// has a card and has said where he is from: the ballot is their cards, and the
/// winner's announcement starts from his place. So a nominee who is missing one
/// of them is met by the flow the moment he is here, whether he came from the
/// notification or just opened the site.
///
/// The server decides all of it. This only asks it, at every moment the answer
/// can have changed, and brings the flow up.

const CALL = 'tamrin:nominee'
/// He asked for it himself: it comes up even for a vote he already put off.
export const callNominee = () => window.dispatchEvent(new Event(CALL))

/// The first answer of this visit, for a prompt of Home's own that has to wait
/// for it: true when a vote is waiting for him.
let answered
const first = new Promise((done) => { answered = done })
export const voteWaits = () => Promise.race([first, new Promise((done) => setTimeout(() => done(false), 4000))])

// How many steps the flow had when he started it. Having read what this is
// about, he is not told again: coming back takes him to the step he was on, and
// it is still the second of two.
export const stepsBegun = (id) => Number(noted('nominee.begun.', id) ?? 0)
export const markBegun = (id, steps) => note('nominee.begun.', id, steps)
const PUT_OFF = 'nominee.putOff.'

const needsSomething = (todo) => (todo && (todo.needsCard || todo.needsPlace) ? todo : null)

/// { todo, released, moot, showing, look, leave }. `released` is a vote that went
/// out without him: what he has left still reaches the ballot, but nobody waits
/// for it and he may leave it for later. `moot` is when nothing is asked of him
/// any more, though the flow came up for something. Nothing comes up while
/// `held`. `onCard` hears the address of a card sent on the way.
export function useNominee({ user, held, onCard }) {
  const [state, setState] = useState({ todo: null, released: false, moot: false, showing: false })
  const now = useRef(state), asking = useRef(null), misses = useRef(0), later = useRef(0), isHeld = useRef(held)
  isHeld.current = held
  const put = (part) => { now.current = { ...now.current, ...part }; setState(now.current) }
  /// Undefined is no answer at all, which must not be taken for good news.
  const ask = () => getMatchAwardTodo().then(needsSomething, () => undefined)

  async function take(found, invited) {
    if (found === undefined) {
      // He opened the page with no signal, and somebody may be waiting for him:
      // asked again a few times, each later than the last.
      if (now.current.showing || misses.current >= 4) return
      misses.current++
      clearTimeout(later.current)
      later.current = setTimeout(look, misses.current * 5000)
      return
    }
    misses.current = 0
    answered(Boolean(found))
    if (now.current.showing) { put(found ? { todo: found, released: found.isOpen, moot: false } : { moot: true }); return }
    if (!found) { put({ todo: null }); return }
    if (!invited && found.isOpen && noted(PUT_OFF, found.eventId)) return
    // A card he saved that never got through. He did his part, so it is sent
    // again before he is asked for it.
    if (found.needsCard) {
      const url = await sendUnsent(user, null).catch(() => null)
      if (url) {
        onCard(url)
        const left = await ask()
        if (left !== undefined) found = left
        if (!found) { put({ todo: null }); awardChanged(); return }
      }
    }
    put({ todo: found, released: found.isOpen, moot: false, showing: !isHeld.current })
  }

  /// One question at a time: coming back to the page from a notification asks it
  /// twice over.
  async function look(invited = false) {
    while (asking.current) await asking.current
    if (now.current.showing && invited) return
    asking.current = ask().then((found) => take(found, invited)).finally(() => { asking.current = null })
    await asking.current
  }

  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible' && !isHeld.current) look() }
    const called = () => look(true)
    document.addEventListener('visibilitychange', back)
    window.addEventListener(CALL, called)
    return () => { clearTimeout(later.current); document.removeEventListener('visibilitychange', back); window.removeEventListener(CALL, called) }
  }, [user])
  // At the start, and when what held it back is gone: his own card's page, where
  // he may just have finished what would be asked of him.
  useEffect(() => { if (!held) look() }, [user, held])

  return {
    ...state,
    look,
    /// The flow is gone. One he left with the vote already out does not come back
    /// by itself for that match.
    leave() {
      if (now.current.released && now.current.todo) note(PUT_OFF, now.current.todo.eventId, 1)
      put({ todo: null, released: false, moot: false, showing: false })
      awardChanged()
    }
  }
}
