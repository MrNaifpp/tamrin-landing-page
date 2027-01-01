import { supabase } from '../supabase.js'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js'
import { DEMO } from '../fixture.js'
import { demoPortraits } from './demo.js'

/// The player's side of `supabase/functions/player-portrait`, as
/// PlayerPortraitService.swift has it: sends his photo, follows the job,
/// fetches the private result and publishes the finished card. The model's key
/// and the limit on tries live on the server; nothing here can spend a try the
/// server did not grant.

const PRIVATE = 'player-portraits-private'
const PUBLIC = 'player-cards'
const COLUMNS = 'id, status, result_path, error, finished_at'

const or = ({ data, error }) => { if (error) throw error; return data }
const jobOf = (row) => ({
  id: String(row.id).toLowerCase(),
  status: row.status,
  path: row.result_path,
  finishedAt: row.finished_at ? Date.parse(row.finished_at) : null
})

const serverPortraits = {
  /// Closes a job that never finished (the server's rule: five minutes) and
  /// gives its try back.
  async expireStaleJobs() {
    await supabase.rpc('expire_my_stale_player_card_jobs')
  },

  async attemptsLeft() {
    return or(await supabase.rpc('player_card_attempts_left'))
  },

  /// { jobId, attemptsLeft }, or { none: true } when all three are spent.
  async start(jpeg) {
    const { data } = await supabase.auth.getSession()
    if (!data.session) throw new Error('signed out')
    const response = await fetch(`${SUPABASE_URL}/functions/v1/player-portrait`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'image/jpeg'
      },
      body: jpeg
    })
    if (response.status === 409) return { none: true }
    if (!response.ok) throw new Error(`player-portrait ${response.status}`)
    const reply = await response.json()
    return reply.job_id ? { jobId: String(reply.job_id).toLowerCase(), attemptsLeft: reply.attempts_left } : { none: true }
  },

  async job(id) {
    return jobOf(or(await supabase.from('player_portrait_jobs').select(COLUMNS).eq('id', id).single()))
  },

  /// The job he has not saved yet, if any: one still running, or one that
  /// finished after his card was last published. Lets the page pick up a
  /// portrait that finished while it was closed.
  async latestUnsavedJob(user) {
    const [row] = or(await supabase.from('player_portrait_jobs').select(COLUMNS)
      .eq('kind', 'card').order('created_at', { ascending: false }).limit(1))
    if (!row || row.status === 'failed') return null
    const job = jobOf(row)
    if (job.status === 'running') return job
    const [mine] = or(await supabase.from('users').select('player_card_generated_at').eq('user_id', user).limit(1))
    const published = mine?.player_card_generated_at
    return !published || (job.finishedAt ?? 0) > Date.parse(published) ? job : null
  },

  /// The portraits made for him that the server still holds, oldest first.
  /// They stay after he saves, so another device has all of them too.
  async keptResults(user) {
    const files = or(await supabase.storage.from(PRIVATE).list(user.toLowerCase()))
    const kept = new Set(files.map((file) => file.name.toLowerCase()))
    if (!kept.size) return []
    const rows = or(await supabase.from('player_portrait_jobs').select(COLUMNS)
      .eq('kind', 'card').eq('status', 'done').order('created_at', { ascending: true }))
    return rows.map(jobOf).filter((job) => kept.has(String(job.path ?? '').split('/').pop().toLowerCase()))
  },

  async result(job) {
    if (!job.path) throw new Error('no result')
    return or(await supabase.storage.from(PRIVATE).download(job.path))
  },

  /// Every portrait held for him. Only for an account being deleted.
  async discardResults(user) {
    const folder = user.toLowerCase()
    const files = or(await supabase.storage.from(PRIVATE).list(folder))
    if (files.length) or(await supabase.storage.from(PRIVATE).remove(files.map((file) => `${folder}/${file.name}`)))
  },

  /// Where the card his teammates see is, and when he saved it, in his
  /// profile's own columns: as they are now, which may be newer than the page.
  async worn(user) {
    const [row] = or(await supabase.from('users').select('player_card_url, player_card_generated_at').eq('user_id', user).limit(1))
    return row ?? {}
  },

  /// That card itself.
  async card(address) {
    const response = await fetch(address)
    if (!response.ok) throw new Error(`card ${response.status}`)
    return response.blob()
  },

  /// Uploads the finished card for his teammates and points his profile at it.
  /// The server stamps the time. The url carries a version, so a new card is a
  /// new address rather than a year-old copy of the last one.
  async publish(png, user) {
    const path = `${user.toLowerCase()}/card.png`
    or(await supabase.storage.from(PUBLIC).upload(path, png, {
      cacheControl: '31536000', contentType: 'image/png', upsert: true
    }))
    const url = `${supabase.storage.from(PUBLIC).getPublicUrl(path).data.publicUrl}?v=${Math.floor(Date.now() / 1000)}`
    or(await supabase.from('users').update({ player_card_url: url }).eq('user_id', user))
    return url
  }
}

export const portraits = DEMO ? demoPortraits : serverPortraits
