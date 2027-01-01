import { useEffect, useState } from '../../vendor/preact.js'
import { DEMO } from '../fixture.js'
import { openPortrait, headshot, placed } from './picture.js'
import { HOME, placedRect, sameFraming } from './layout.js'
import { wornAs } from './match.js'

/// Every portrait the player has made, and which one his card wears.
/// PlayerCardAlbum.swift: nothing here is thrown away. Making another never
/// costs him the ones before it, and a saved card can be opened again and only
/// moved.
///
/// Changes stay in memory until `commit`. A new portrait is the exception and
/// is written the moment it arrives, because it cost him a try.
///
/// Two stores on this device, per account: `albums` holds which portraits
/// there are and where each was put, `pictures` the portraits themselves. They
/// part when he signs out (`forgetPictures`): a browser may be shared, so his
/// face leaves with him, and the places he gave it, which are only numbers,
/// are there when he is back and the server sends the portraits again.
///
/// An album goes with one card: the one at `card` on the server, or the one
/// that is still to take its place there (`unsent`). He may have saved another
/// on his phone since, and this device is then behind (`isBehind`).

const NAME = 'tamrin.player-card'
const memory = { albums: new Map(), pictures: new Map() }

let opened = null
function database() {
  // The walkthrough starts clean every time, and some private windows have no
  // database at all: both live in memory.
  if (DEMO || typeof indexedDB === 'undefined') return Promise.resolve(null)
  opened ??= new Promise((resolve) => {
    let request
    try { request = indexedDB.open(NAME, 1) } catch { resolve(null); return }
    request.onupgradeneeded = () => {
      request.result.createObjectStore('albums')
      request.result.createObjectStore('pictures')
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); opened = null }
      resolve(request.result)
    }
    request.onerror = request.onblocked = () => resolve(null)
  })
  return opened
}

async function read(store, key) {
  const db = await database()
  if (!db) return memory[store].get(key)
  return new Promise((resolve) => {
    const request = db.transaction(store).objectStore(store).get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(undefined)
  })
}

async function write(store, key, value) {
  const db = await database()
  if (!db) { value === undefined ? memory[store].delete(key) : memory[store].set(key, value); return }
  await new Promise((resolve, reject) => {
    const work = db.transaction(store, 'readwrite')
    value === undefined ? work.objectStore(store).delete(key) : work.objectStore(store).put(value, key)
    work.oncomplete = resolve
    work.onerror = work.onabort = () => reject(work.error ?? new Error('storage'))
  })
}

// Bytes and not blobs: Safari has refused to keep a blob in a private window.
const pack = async ({ cut, photo }) => ({ cut: await cut.arrayBuffer(), photo: photo ? await photo.arrayBuffer() : null })
const unpack = ({ cut, photo }) => ({
  cut: new Blob([cut], { type: 'image/png' }),
  photo: photo ? new Blob([photo], { type: 'image/jpeg' }) : null
})

/// He saved another card somewhere else since this one was saved here. One that
/// never got through waits for its turn, unless the other came after it.
const isPast = ({ card = null, savedAt = 0, unsent }, profile) => (profile?.player_card_url ?? null) !== card
  && (!unsent || Date.parse(profile?.player_card_generated_at ?? '') > savedAt)

export class CardAlbum {
  shots = []
  selectedId = null
  savedId = null
  #user = null
  #kept = []
  #remembered = []
  #goesWith = { card: null, savedAt: 0, unsent: false }
  #ready = new Map()
  #listeners = new Set()

  subscribe(listener) {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
  #changed() { for (const listener of this.#listeners) listener() }

  get selected() { return this.shots.find((shot) => shot.id === this.selectedId) ?? null }
  get portrait() { return this.#ready.get(this.selectedId)?.portrait ?? null }
  get framing() { return this.selected?.framing ?? HOME }
  get rect() { return this.selected ? placedRect(this.selected, this.selected.framing) : null }
  headshot(id) { return this.#ready.get(id)?.headshot ?? null }
  /// The profile picture that goes with a portrait.
  photo(id) { return this.#ready.get(id)?.photo ?? null }
  has(id) { return this.shots.some((shot) => shot.id === id) }

  /// True when closing now would lose something he did.
  get hasChanges() {
    if (!this.selected) return false
    const kept = this.#kept.find((shot) => shot.id === this.selectedId)
    return this.selectedId !== this.savedId || !kept || !sameFraming(kept.framing, this.selected.framing)
  }

  /// Reads what is on this device. Opens on the portrait his card wears.
  async open(user) {
    if (this.#user === user) return
    this.#user = user
    const index = await read('albums', user)
    for (const shot of index?.shots ?? []) {
      const picture = await read('pictures', `${user}/${shot.id}`)
      if (!picture) { this.#remembered.push(shot); continue }
      try { await this.#prepare(shot, unpack(picture)) } catch { continue }
      this.shots.push({ ...shot })
    }
    this.#kept = this.shots.map((shot) => ({ ...shot }))
    this.savedId = index?.savedId ?? null
    this.#goesWith = { card: index?.card ?? null, savedAt: index?.savedAt ?? 0, unsent: index?.unsent ?? false }
    this.selectedId = this.has(this.savedId) ? this.savedId : this.shots.at(-1)?.id ?? null
    this.#changed()
  }

  async #prepare(shot, { cut, photo }) {
    const portrait = await openPortrait(cut)
    this.#ready.set(shot.id, { portrait, photo, headshot: headshot(portrait, shot.base) })
  }

  /// True when his card on the server is not the one this album goes with.
  isBehind(profile) {
    return Boolean(profile?.player_card_url) && (!this.savedId || isPast(this.#goesWith, profile))
  }

  /// Keeps a portrait. One of no age is a card with nothing else left of it,
  /// and takes the place of the last such card.
  async add({ cut, photo, base, step }, { id, madeAt, select = false }) {
    if (!this.#user || this.has(id)) return
    // A portrait he had before he signed out comes back where he had put it.
    const before = this.#remembered.find((shot) => shot.id === id)
    const shot = before ? { ...before } : { id, madeAt, base, step, framing: HOME }
    await this.#prepare(shot, { cut, photo })
    await write('pictures', `${this.#user}/${id}`, await pack({ cut, photo }))
    const gone = madeAt ? null : this.shots.find((each) => !each.madeAt && !(each.id === this.selectedId && this.hasChanges))
    if (gone) {
      await write('pictures', `${this.#user}/${gone.id}`, undefined).catch(() => {})
      if (this.selectedId === gone.id) this.selectedId = null
    }
    const put = (shots, one) => [...shots.filter((each) => each.id !== gone?.id), one].sort((a, b) => a.madeAt - b.madeAt)
    this.#remembered = this.#remembered.filter((each) => each.id !== id)
    this.shots = put(this.shots, shot)
    this.#kept = put(this.#kept, { ...shot })
    if (select || !this.selectedId) this.selectedId = id
    await this.#write()
    this.#changed()
  }

  /// Where a card that was saved somewhere else has this portrait, or null when
  /// it is not the one it wears.
  placeOn(card, id) {
    const found = wornAs(card, this.#ready.get(id).portrait.image, this.shots.find((shot) => shot.id === id))
    return found.framing ? found : null
  }

  /// What he put on his card on another device: this portrait, and where it
  /// stands. What he is in the middle of here stays on screen.
  async wear(id, profile, { base, framing } = {}, select = true) {
    const put = (shot) => (shot.id === id && base ? { ...shot, base, framing: { ...framing } } : shot)
    this.#kept = this.#kept.map(put)
    if (select || this.selectedId !== id) this.shots = this.shots.map(put)
    if (select) this.selectedId = id
    this.savedId = id
    this.#goesWith = { card: profile.player_card_url, savedAt: Date.now(), unsent: false }
    await this.#write().catch(() => {})
    this.#changed()
  }

  select(id) {
    if (!this.has(id) || id === this.selectedId) return
    this.selectedId = id
    this.#changed()
  }

  frame(framing) {
    const shot = this.selected
    if (!shot || sameFraming(shot.framing, framing)) return
    shot.framing = { ...framing }
    this.#changed()
  }

  /// The portrait on screen, placed, as the picture his card is published as.
  render(width) {
    return placed(this.portrait, this.rect, width)
  }

  /// Makes the portrait on screen the one his card wears. `card` is the address
  /// of the one it is to take the place of.
  async commit(card = null) {
    const before = [this.#kept, this.savedId, this.#goesWith]
    this.#kept = this.shots.map((shot) => ({ ...shot }))
    this.savedId = this.selectedId
    this.#goesWith = { card, savedAt: Date.now(), unsent: true }
    try { await this.#write() } catch (failure) {
      [this.#kept, this.savedId, this.#goesWith] = before
      throw failure
    }
    this.#changed()
  }
  /// His teammates have it now, at `card`.
  async sent(card) {
    this.#goesWith = { ...this.#goesWith, card, unsent: false }
    await this.#write().catch(() => {})
  }

  #write() {
    return write('albums', this.#user, { shots: [...this.#kept, ...this.#remembered], savedId: this.savedId, ...this.#goesWith })
  }
}

/// Re-renders whoever is showing the album when it changes.
export function useAlbum(album) {
  const [, again] = useState(0)
  useEffect(() => album.subscribe(() => again((n) => n + 1)), [album])
  return album
}

/// The profile picture that goes with the card he wears, from before it was cut
/// out, or null when it is not on this device.
export async function wornPhoto(user, profile) {
  const index = await read('albums', user)
  const picture = index?.savedId && !isPast(index, profile) && await read('pictures', `${user}/${index.savedId}`)
  if (picture?.photo) return unpack(picture).photo
  const lent = await read('pictures', `${user}/lent`)
  return lent && lent.card === profile?.player_card_url ? new Blob([lent.photo], { type: 'image/jpeg' }) : null
}
/// The one read off a card that was made on another device.
export async function keepLent(user, card, photo) {
  await write('pictures', `${user}/lent`, { card, photo: await photo.arrayBuffer() }).catch(() => {})
}

/// A card he saved here that his teammates are still to get, and where he put
/// himself on it. Null when nothing waits.
export async function waitingShot(user, profile) {
  const index = await read('albums', user)
  if (!index?.unsent || isPast(index, profile)) return null
  const shot = index.shots?.find((each) => each.id === index.savedId)
  const picture = shot && await read('pictures', `${user}/${shot.id}`)
  return picture ? { ...shot, cut: unpack(picture).cut } : null
}

/// A card that was waiting has got through, to this address.
export async function markSent(user, card) {
  const index = await read('albums', user)
  if (index?.unsent) await write('albums', user, { ...index, card, unsent: false })
}

/// His face leaves this device with him. The places he gave it stay.
export async function forgetPictures(user) {
  for (const { id } of [...((await read('albums', user))?.shots ?? []), { id: 'lent' }]) {
    await write('pictures', `${user}/${id}`, undefined).catch(() => {})
  }
}

/// Everything kept here for an account that was deleted.
export async function forgetAlbum(user) {
  await forgetPictures(user)
  await write('albums', user, undefined).catch(() => {})
}
