import { useEffect, useState } from '../../vendor/preact.js'
import { DEMO } from '../fixture.js'
import { openPortrait, headshot, placed } from './picture.js'
import { HOME, placedRect, sameFraming } from './layout.js'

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

export class CardAlbum {
  shots = []
  selectedId = null
  savedId = null
  #user = null
  #kept = []
  #remembered = []
  #unsent = false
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
    this.#unsent = index?.unsent ?? false
    this.selectedId = this.has(this.savedId) ? this.savedId : this.shots.at(-1)?.id ?? null
    this.#changed()
  }

  async #prepare(shot, { cut, photo }) {
    const portrait = await openPortrait(cut)
    this.#ready.set(shot.id, { portrait, photo, headshot: headshot(portrait, shot.base) })
  }

  /// Keeps a portrait. `wearing` marks it as the one already on his card.
  async add({ cut, photo, base, step }, { id, madeAt, select = false, wearing = false }) {
    if (!this.#user || this.has(id)) return
    // A portrait he had before he signed out comes back where he had put it.
    const before = this.#remembered.find((shot) => shot.id === id)
    const shot = before ? { ...before } : { id, madeAt, base, step, framing: HOME }
    await this.#prepare(shot, { cut, photo })
    await write('pictures', `${this.#user}/${id}`, await pack({ cut, photo }))
    const byAge = (a, b) => a.madeAt - b.madeAt
    this.#remembered = this.#remembered.filter((each) => each.id !== id)
    this.shots = [...this.shots, shot].sort(byAge)
    this.#kept = [...this.#kept, { ...shot }].sort(byAge)
    if (wearing) this.savedId = id
    if (select || !this.selectedId) this.selectedId = id
    await this.#write()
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

  /// Makes the portrait on screen the one his card wears.
  async commit() {
    const before = [this.#kept, this.savedId, this.#unsent]
    this.#kept = this.shots.map((shot) => ({ ...shot }))
    this.savedId = this.selectedId
    this.#unsent = true
    try { await this.#write() } catch (failure) {
      [this.#kept, this.savedId, this.#unsent] = before
      throw failure
    }
    this.#changed()
  }
  /// His teammates have it now.
  async sent() {
    this.#unsent = false
    await this.#write().catch(() => {})
  }

  #write() {
    return write('albums', this.#user, { shots: [...this.#kept, ...this.#remembered], savedId: this.savedId, unsent: this.#unsent })
  }
}

/// Re-renders whoever is showing the album when it changes.
export function useAlbum(album) {
  const [, again] = useState(0)
  useEffect(() => album.subscribe(() => again((n) => n + 1)), [album])
  return album
}

/// The profile picture that goes with the card he wears, from before it was
/// cut out: { id, photo } or null.
export async function wornPhoto(user) {
  const id = (await read('albums', user))?.savedId
  const picture = id && await read('pictures', `${user}/${id}`)
  return picture?.photo ? { id, photo: unpack(picture).photo } : null
}

/// The portrait his card wears and where he put it, and whether his teammates
/// are still to get it. Null when it is not on this device.
export async function wornShot(user) {
  const index = await read('albums', user)
  const shot = index?.shots?.find((each) => each.id === index.savedId)
  const picture = shot && await read('pictures', `${user}/${shot.id}`)
  return picture ? { ...shot, cut: unpack(picture).cut, unsent: Boolean(index.unsent) } : null
}

/// A card that was waiting has got through.
export async function markSent(user) {
  const index = await read('albums', user)
  if (index?.unsent) await write('albums', user, { ...index, unsent: false })
}

/// His face leaves this device with him. The places he gave it stay.
export async function forgetPictures(user) {
  for (const shot of (await read('albums', user))?.shots ?? []) {
    await write('pictures', `${user}/${shot.id}`, undefined).catch(() => {})
  }
}

/// Everything kept here for an account that was deleted.
export async function forgetAlbum(user) {
  await forgetPictures(user)
  await write('albums', user, undefined).catch(() => {})
}
