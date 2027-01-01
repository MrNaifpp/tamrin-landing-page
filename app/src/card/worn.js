import { useEffect, useState } from '../../vendor/preact.js'
import { usePortrait } from './art.js'
import { waitingShot, markSent } from './album.js'
import { openPortrait, placed } from './picture.js'
import { placedRect } from './layout.js'
import { portraits } from './service.js'

/// His own card, everywhere but the page that makes it.
///
/// What his teammates see is the one on the server, so that is the one he is
/// shown too. The exception is a card that was saved here and never got
/// through: until it does, it is drawn from this device.

async function waitingCard(user, profile) {
  const shot = await waitingShot(user, profile).catch(() => null)
  return shot && { portrait: await openPortrait(shot.cut), rect: placedRect(shot, shot.framing) }
}

/// { has, portrait, rect }, with a null portrait while he has none or it is on
/// its way in. An address with no picture behind it is no card. A teammate's
/// is asked for with no `user`: only his own can be waiting on this device.
export function useWornCard(user, profile) {
  const [lost, setLost] = useState(null)
  const url = profile?.player_card_url && profile.player_card_url !== lost ? profile.player_card_url : null
  const portrait = usePortrait(url, setLost)
  const [waiting, setWaiting] = useState(null)
  useEffect(() => {
    if (!user) return
    let live = true
    waitingCard(user, profile).then((card) => { if (live) setWaiting(card) }, () => {})
    return () => { live = false }
  }, [user, url])
  return { has: Boolean(url || waiting), portrait: waiting?.portrait ?? portrait, rect: waiting?.rect }
}

/// Sends a card that did not get through when it was saved. Answers its
/// address, or null when nothing was waiting: one he has saved on his phone
/// since is never covered by it.
export async function sendUnsent(user, profile) {
  const card = await waitingCard(user, profile)
  if (!card) return null
  const url = await portraits.publish(await placed(card.portrait, card.rect, 800), user)
  await markSent(user, url)
  return url
}
