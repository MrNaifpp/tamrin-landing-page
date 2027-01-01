import { supabase } from './supabase.js'
import { DEMO } from './fixture.js'
import { getProfile, updateProfile } from './api.js'
import { portraits } from './card/service.js'
import { shotFrom, shotFromCard } from './card/picture.js'
import { wornPhoto } from './card/album.js'

/// The picture on his profile, and the one his card lends it.
/// AuthService.swift and HomeStore+CardPhoto.swift.
///
/// A profile with no picture of its own wears the one its card was made from:
/// the studio portrait before he was cut out of it, his face in the middle.
/// From then on it is a profile picture like any other. Once he removes it, it
/// does not come back by itself; the menu on the picture offers it again.

const BUCKET = 'tamrin-stg'
/// On the address of a picture that came from the card. The server ignores it;
/// it is how any device of his knows the picture follows the card.
const MARK = 'from=card'
export const isCardPhoto = (url) => Boolean(url?.includes(MARK))

/// Every picture of his is one file, named as the app names it: with capitals,
/// the way Swift writes an id.
const fileOf = (user) => `${user.toUpperCase()}.jpg`

async function upload(user, jpeg, fromCard) {
  const mark = `?v=${Math.floor(Date.now() / 1000)}${fromCard ? `&${MARK}` : ''}`
  if (DEMO) return `${URL.createObjectURL(jpeg)}#${mark}`
  const { error } = await supabase.storage.from(BUCKET)
    .upload(fileOf(user), jpeg, { cacheControl: '31536000', contentType: 'image/jpeg', upsert: true })
  if (error) throw error
  return supabase.storage.from(BUCKET).getPublicUrl(fileOf(user)).data.publicUrl + mark
}

// ── Whether he turned the card's picture down ─────────────────────────────

const offKey = (user) => `tamrin.card-photo.off.${user}`
export function turnedDown(session) {
  if (session.user.user_metadata?.card_photo_off) return true
  try { return localStorage.getItem(offKey(session.user.id)) === '1' } catch { return false }
}
async function rememberTurnedDown(session, value) {
  try { value ? localStorage.setItem(offKey(session.user.id), '1') : localStorage.removeItem(offKey(session.user.id)) } catch {}
  session.user.user_metadata = { ...session.user.user_metadata, card_photo_off: value }
  // Kept with the account too, so the app on his phone knows.
  if (!DEMO) await supabase.auth.updateUser({ data: { card_photo_off: value } }).catch(() => {})
}

// ── Putting one up, and taking it down ────────────────────────────────────

/// One write at a time, in the order they were made: a picture put up by
/// itself must never land on top of one he just chose.
let writing = Promise.resolve()
const inTurn = (work) => (writing = writing.then(work, work))

/// Uploads it, then points his profile at it. Answers the new address.
export const putUp = (session, jpeg, { fromCard = false } = {}) => inTurn(async () => {
  const user = session.user.id
  const url = await upload(user, jpeg, fromCard)
  await updateProfile(user, { avatar_url: url })
  if (fromCard) await rememberTurnedDown(session, false)
  return url
})

/// The address first and then the file, so nobody is ever shown a picture that
/// is no longer there.
export const takeDown = (session, { cardToo = false } = {}) => inTurn(async () => {
  const user = session.user.id
  await updateProfile(user, { avatar_url: null })
  if (cardToo) await rememberTurnedDown(session, true)
  if (!DEMO) await supabase.storage.from(BUCKET).remove([fileOf(user)]).catch(() => {})
})

/// The file itself, for an account being deleted.
export const erasePicture = (user) => inTurn(async () => {
  if (!DEMO) await supabase.storage.from(BUCKET).remove([fileOf(user)])
})

// ── The one his card lends ────────────────────────────────────────────────

/// The picture his card offers, as a JPEG, or null when he has no card.
export async function cardPhotoOf(user, profile) {
  const worn = await wornPhoto(user)
  if (worn) return worn.photo
  if (!profile?.player_card_url) return null
  try {
    // Another device made the card. The server still has the portrait as it
    // came back, with its studio behind him.
    const latest = (await portraits.keptResults(user)).filter((job) => (job.finishedAt ?? 0) <= Date.parse(profile.player_card_generated_at ?? '') + 1000).pop()
    if (latest) return (await shotFrom(await portraits.result(latest))).photo
  } catch {}
  try {
    const card = await portraits.publishedCard(user)
    return card ? (await shotFromCard(card)).photo : null
  } catch { return null }
}

/// A profile with no picture takes the card's, and one that wears the card's
/// follows it to the next. One he chose himself is never touched. Answers the
/// new address, or null when nothing changed.
export async function putUpFromCard(session, jpeg) {
  if (!jpeg) return null
  const row = await getProfile(session.user.id)
  const takes = row?.avatar_url ? isCardPhoto(row.avatar_url) : !turnedDown(session)
  return takes ? putUp(session, jpeg, { fromCard: true }) : null
}

/// Once a visit, quietly: an address whose file was deleted is taken off his
/// profile, and a profile with no picture takes its card's. Answers the new
/// address, null for none, or undefined when nothing changed.
export async function tidyPhoto(session, profile) {
  const user = session.user.id
  let url = profile.avatar_url, cleared = false
  if (url && !DEMO && await isMissing(url)) {
    const { error } = await supabase.from('users').update({ avatar_url: null }).eq('user_id', user).eq('avatar_url', url)
    if (error) return undefined
    url = null
    cleared = true
  }
  if (!url && profile.player_card_url && !turnedDown(session)) {
    const taken = await putUpFromCard(session, await cardPhotoOf(user, profile))
    if (taken) return taken
  }
  return cleared ? null : undefined
}

/// Only when the server itself says so: no connection is not a missing picture.
async function isMissing(url) {
  const loads = await new Promise((done) => {
    const image = new Image()
    image.onload = () => done(true)
    image.onerror = () => done(false)
    image.src = url
  })
  if (loads) return false
  const answer = await fetch(url).catch(() => null)
  if (!answer || answer.ok) return false
  return (await answer.json().catch(() => null))?.message === 'Object not found'
}
