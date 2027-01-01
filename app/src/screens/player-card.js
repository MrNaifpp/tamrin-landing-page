import { useEffect, useRef, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { PlayerCard } from '../card/art.js'
import { CardAlbum, useAlbum } from '../card/album.js'
import { CardAssembly } from '../card/assembly.js'
import { CardStudio } from '../card/studio.js'
import { portraits } from '../card/service.js'
import { cardToMatch } from '../card/match.js'
import { photoToSend, shotFrom, shotFromCard } from '../card/picture.js'
import { DESTINATIONS, GLYPHS, cardPictures, canShareFiles, send } from '../card/share.js'
import { putUpFromCard } from '../avatar.js'
import { useMine } from '../mine.js'
import { RATING_SPORTS } from '../sports.js'
import { goBack, useLeaveGuard } from '../router.js'
import { BarEdges, useBarColor } from '../chrome.js'
import { Icon, Toast, ASSETS } from '../ui.js'
import { reduceMotion, withTransition } from '../motion.js'
import { success } from '../haptics.js'
import { useTitle } from '../title.js'
import { ConfirmSheet } from './confirm.js'
import { FlowDots, FlowLater } from '../flow.js'

/// The player card flow: PlayerCardPage.swift. His photo goes to the
/// player-portrait function, which spends one of his three tries and has a
/// studio portrait made of it. The page follows the job, lifts him off the
/// studio, lets him place himself, and publishes the card for his teammates. A
/// portrait that finished while the page was closed is picked up the next time
/// it opens.
///
/// Every portrait made for him is kept (`CardAlbum`). With one or more of them
/// the page opens on the studio, where he picks between them and places them,
/// before the first save and at any time after it. It opens on the card he
/// wears as he wears it, whichever device he made it on.

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, ms)
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('', 'AbortError')) }, { once: true })
})
/// The next question to the server comes sooner when he comes back to the tab:
/// a browser all but stops the clocks of one he has left.
const untilAsked = (ms, signal) => new Promise((resolve, reject) => {
  const back = () => { if (!document.hidden) finish() }
  const finish = () => { clearTimeout(timer); document.removeEventListener('visibilitychange', back); resolve() }
  const timer = setTimeout(finish, ms)
  document.addEventListener('visibilitychange', back)
  signal.addEventListener('abort', () => { clearTimeout(timer); document.removeEventListener('visibilitychange', back); reject(new DOMException('', 'AbortError')) }, { once: true })
})
const gaveUp = (failure) => failure?.name === 'AbortError'

const FAILED = {
  open: t('تعذّر فتح الصورة. جرّب صورة أخرى أصغر من 25 ميجابايت.'),
  send: t('تعذّر إرسال الصورة. تأكد من الاتصال وحاول مرة ثانية.'),
  fetch: t('تعذّر تحميل صورتك. تأكد من الاتصال وحاول مرة ثانية.'),
  make: t('ما قدرنا نجهّز صورتك، والمحاولة ما انحسبت. جرّب مرة ثانية.'),
  keep: t('تعذّر حفظ البطاقة على جهازك. حاول مرة ثانية.'),
  publish: t('حُفظت البطاقة على جهازك، وباقي توصل لفريقك. تأكد من الاتصال وحاول مرة ثانية.'),
  handOver: t('تعذّر حفظ بطاقتك. تأكد من الاتصال وحاول مرة ثانية.'),
  share: t('تعذّر تجهيز الصورة. حاول مرة أخرى.')
}

/// `step` is set where the card is one step of a longer flow (flow.js). The page
/// then has no way out of its own, and its end is the next step and not the
/// preview: somebody is waiting for this card.
export function PlayerCardScreen({ session, profile, sport: asked, onProfile, step = null }) {
  const user = session.user.id
  const mine = useMine(user, profile)
  const sport = RATING_SPORTS[asked] ? asked : mine.first
  const card = mine.card(sport)

  const [album] = useState(() => new CardAlbum())
  useAlbum(album)
  const [stage, setStage] = useState('opening')
  const [attemptsLeft, setAttemptsLeft] = useState(null)
  const [message, setMessage] = useState(null)
  const [fetching, setFetching] = useState(false)
  const [startedAt, setStartedAt] = useState(null)
  const [firstEver, setFirstEver] = useState(true)
  const [arrived, setArrived] = useState(null)
  const [publishing, setPublishing] = useState(false)
  const [unsent, setUnsent] = useState(false)
  const [asksExit, setAsksExit] = useState(false)
  const [toast, setToast] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [hadTrouble, setHadTrouble] = useState(false)
  useEffect(() => { if (message) setHadTrouble(true) }, [message])
  const picker = useRef(null)
  const whole = useRef(null)
  const visit = useRef(null)
  /// The job whose portrait he is waiting for, or waited for last.
  const awaited = useRef(null)
  const stageNow = useRef(stage)

  useBarColor('.card-page')

  /// From one step to the next the card stays and what is around it changes.
  const move = (to, why = null) => {
    const from = stageNow.current
    stageNow.current = to
    const change = () => {
      setMessage(why)
      if (to === 'processing') { setFirstEver(!album.shots.length); setStartedAt(Date.now()); setArrived(null) }
      setStage(to)
    }
    from === 'opening' || from === to ? change() : withTransition('stage', change)
  }
  /// Where a try that came to nothing leaves him: with the portraits he has,
  /// or at the first step if he has none.
  const moveBack = (why) => move(album.shots.length ? 'result' : 'photo', why)

  // ── Opening ─────────────────────────────────────────────────────────────

  useEffect(() => {
    const leaving = new AbortController()
    visit.current = leaving.signal
    open(leaving.signal).catch((failure) => { if (!gaveUp(failure)) moveBack(FAILED.fetch) })
    return () => leaving.abort()
  }, [user])

  async function open(signal) {
    await album.open(user)
    signal.throwIfAborted()
    // At once, when the card he wears is the one he saved here.
    if (album.shots.length && !album.isBehind(profile)) move('result')
    await portraits.expireStaleJobs().catch(() => {})
    // What he has that this device does not: a job still running or never
    // seen, the portraits the server kept, and the card itself. With none here
    // the page waits for that answer, so a card made on his phone never opens
    // on «أنشئ».
    const [left, pending, kept, worn] = await Promise.all([
      portraits.attemptsLeft().catch(() => null),
      portraits.latestUnsavedJob(user).catch(() => null),
      portraits.keptResults(user).catch(() => []),
      portraits.worn(user).catch(() => profile)
    ])
    signal.throwIfAborted()
    setAttemptsLeft(left)
    const missing = kept.filter((job) => !album.has(job.id) && job.id !== pending?.id)
    if (pending && !album.has(pending.id)) await pickUp(pending, signal)
    else if (!album.shots.length && !missing.length && !worn.player_card_url) move('photo')
    await restore(missing, worn, signal)
    if (stageNow.current === 'opening') move(album.shots.length ? 'result' : 'photo')
  }

  /// Picks up a job that is still running, or finished but never seen, so a
  /// closed tab or a dropped connection never wastes a try.
  async function pickUp(job, signal) {
    awaited.current = job.id
    try {
      if (job.status === 'running') { move('processing'); await follow(job.id, signal) }
      else await show(job, signal)
    } catch (failure) {
      if (gaveUp(failure)) throw failure
      moveBack(FAILED.fetch)
    }
  }

  /// The portraits the server still holds and this device never had, and the
  /// card he wears, when he saved it on another device. The page opens on that
  /// card without waiting for the rest: on the portrait it was made of, placed
  /// as it is on it, or on the card itself when no portrait of his is the one.
  async function restore(missing, worn, signal) {
    let card = album.isBehind(worn) ? await portraits.card(worn.player_card_url).then(cardToMatch).catch(() => null) : null
    signal.throwIfAborted()
    const wear = async (id, place) => {
      card = null
      await album.wear(id, worn, place, stageNow.current === 'opening' || !album.hasChanges)
    }
    // The newest first, after the one he is known to wear. One made after his
    // card was saved is not the one on it.
    const saved = Date.parse(worn.player_card_generated_at ?? '') + 1000
    const order = [...album.shots, ...missing.map((job) => ({ id: job.id, madeAt: job.finishedAt ?? Date.now(), job }))]
      .sort((a, b) => (b.id === album.savedId) - (a.id === album.savedId) || (a.madeAt > saved) - (b.madeAt > saved) || b.madeAt - a.madeAt)
    for (const { id, madeAt, job } of order) {
      if (job) {
        try {
          const shot = await shotFrom(await portraits.result(job))
          signal.throwIfAborted()
          await album.add(shot, { id, madeAt })
        } catch (failure) { if (gaveUp(failure)) throw failure; continue }
      }
      const place = card && album.placeOn(card, id)
      if (place) await wear(id, place)
      if (!card && stageNow.current === 'opening') move('result')
    }
    if (!card) return
    const id = crypto.randomUUID(), shot = await shotFromCard(card.blob)
    signal.throwIfAborted()
    await album.add(shot, { id, madeAt: 0 })
    await wear(id)
  }

  // ── Making one ──────────────────────────────────────────────────────────

  async function begin(file) {
    if (!file || stage === 'processing' || attemptsLeft === 0) return
    const signal = visit.current
    move('processing')
    let jpeg
    try { jpeg = await photoToSend(file) } catch { moveBack(FAILED.open); return }
    try {
      const reply = await portraits.start(jpeg)
      signal.throwIfAborted()
      if (reply.none) { setAttemptsLeft(0); moveBack(); return }
      setAttemptsLeft(reply.attemptsLeft)
      await follow(reply.jobId, signal)
    } catch (failure) {
      if (!gaveUp(failure)) moveBack(FAILED.send)
    }
  }

  /// Asks every few seconds until the portrait is made or given up on. A
  /// question that gets no answer just waits and is asked again. After five
  /// minutes the server treats a job that is still running as lost and gives
  /// the try back, and so does the page; but it asks first, since he may be
  /// back after longer than that to a portrait that has long been ready.
  async function follow(id, signal) {
    awaited.current = id
    const deadline = Date.now() + (5 * 60 + 10) * 1000
    for (let unanswered = 0; ;) {
      const job = await portraits.job(id).catch(() => null)
      signal.throwIfAborted()
      unanswered = job ? 0 : unanswered + 1
      if (job?.status === 'done') {
        try { await show(job, signal) } catch (failure) { if (gaveUp(failure)) throw failure; moveBack(FAILED.fetch) }
        return
      }
      const isLate = Date.now() > deadline
      if (job?.status === 'failed' || (job && isLate)) {
        if (isLate) await portraits.expireStaleJobs().catch(() => {})
        setAttemptsLeft(await portraits.attemptsLeft().catch(() => null))
        moveBack(FAILED.make)
        return
      }
      // No connection says nothing of the portrait: it is here when he is.
      if (isLate && unanswered > 4) { moveBack(FAILED.fetch); return }
      await untilAsked(4000, signal)
    }
  }

  /// The portrait is on the server and only has to be fetched, so this spends
  /// no try. One that came to nothing meanwhile gives its own back.
  async function fetchAgain() {
    const signal = visit.current
    setFetching(true)
    try {
      await portraits.expireStaleJobs()
      const job = await portraits.job(awaited.current)
      signal.throwIfAborted()
      if (job.status === 'running') move('processing')
      await follow(job.id, signal)
    } catch (failure) {
      if (gaveUp(failure)) return
      moveBack(FAILED.fetch)
    }
    setFetching(false)
  }

  /// Downloads the portrait, lifts him off its studio, and opens the studio on
  /// it. The card on screen first finishes writing itself and its points close
  /// into the new portrait; one picked up as the page opens has no card on
  /// screen to wait for.
  async function show(job, signal) {
    const shot = await shotFrom(await portraits.result(job))
    signal.throwIfAborted()
    await album.add(shot, { id: job.id, madeAt: job.finishedAt ?? Date.now(), select: true })
    if (stageNow.current === 'processing' && !reduceMotion()) {
      const finished = new Promise((done) => { whole.current = done })
      setArrived({ portrait: album.portrait, rect: album.rect })
      // A hidden tab draws nothing, so its card would never finish.
      await Promise.race([finished, sleep(16_000, signal)])
      signal.throwIfAborted()
    }
    move('result')
    success()
  }

  // ── Saving ──────────────────────────────────────────────────────────────

  async function save() {
    try {
      await album.commit(profile.player_card_url)
    } catch { setMessage(FAILED.keep); return }
    if (step) { handOver(); return }
    success()
    move('saved')
    publish()
  }

  async function sendCard() {
    const url = await portraits.publish(await album.render(800), user)
    await album.sent(url)
    onProfile({ player_card_url: url, player_card_generated_at: new Date().toISOString() })
    // The picture on his profile, when it is the card's to give.
    putUpFromCard(session, album.photo(album.savedId)).then((avatar) => { if (avatar) onProfile({ avatar_url: avatar }) }, () => {})
  }

  /// The next step waits until the server has the card. It is safe on the
  /// device meanwhile, and pressing save again sends it again.
  async function handOver() {
    setPublishing(true)
    setMessage(null)
    try { await sendCard() } catch { setMessage(FAILED.handOver); setPublishing(false); return }
    success()
    await step.finished()
    setPublishing(false)
  }

  async function publish() {
    setPublishing(true)
    setUnsent(false)
    setMessage(null)
    try {
      await sendCard()
    } catch {
      setUnsent(true)
      setMessage(FAILED.publish)
    } finally { setPublishing(false) }
  }

  // ── Leaving ─────────────────────────────────────────────────────────────

  const unsaved = stage === 'result' && album.hasChanges
  const leave = () => goBack({ name: 'settings' })
  const close = () => (unsaved ? setAsksExit(true) : leave())
  useLeaveGuard(unsaved && !asksExit && !step, () => setAsksExit(true))
  /// Nothing made and nothing left to make one with.
  const isSpent = stage === 'photo' && attemptsLeft === 0
  const canFetch = fetching || (message === FAILED.fetch && awaited.current !== null)
  /// A flow keeps him until the card is done, unless nobody waits for it any
  /// more or it cannot be done now.
  const mayLeave = !step || step.isOptional || hadTrouble || isSpent

  const canGoBack = album.shots.length > 0 && (stage === 'saved' || stage === 'photo')
  const title = {
    opening: album.shots.length || profile.player_card_url ? t('بطاقتك') : t('أنشئ بطاقتك'),
    photo: album.shots.length ? t('صورة جديدة') : t('أنشئ بطاقتك'),
    processing: firstEver ? t('أنشئ بطاقتك') : t('صورة جديدة'),
    result: album.savedId && !step ? t('تعديل البطاقة') : t('بطاقتك جاهزة'),
    saved: t('معاينة بطاقتك')
  }[stage]
  useTitle(title, Boolean(step))

  const drop = {
    onDragOver: (event) => { if (stage === 'photo' && attemptsLeft) { event.preventDefault(); setDragging(true) } },
    onDragLeave: (event) => { if (event.currentTarget === event.target) setDragging(false) },
    onDrop: (event) => {
      if (stage !== 'photo') return
      event.preventDefault()
      setDragging(false)
      begin([...event.dataTransfer.files].find((file) => file.type.startsWith('image/')))
    }
  }

  return html`
    <div class="card-page ${dragging ? 'is-dragging' : ''}" data-stage=${stage} ...${drop}>
      ${!step && html`<${BarEdges} top="rgb(91, 91, 94)" foot="rgb(79, 79, 82)" />`}
      <header class="card-bar ${step ? 'is-step' : ''}">
        ${canGoBack
          ? html`<button class="card-round" onClick=${() => move('result')} aria-label="العودة لتعديل البطاقة"><${Icon.back} /></button>`
          : html`<span></span>`}
        <div>
          <h1 class="change" key=${title}>${title}</h1>
          ${step && html`<${FlowDots} step=${step} />`}
        </div>
        ${!step ? html`<button class="card-round" onClick=${close} aria-label="إغلاق"><${Icon.close} /></button>`
          : mayLeave ? html`<${FlowLater} onClick=${step.leave} />` : html`<span></span>`}
      </header>

      <main class="card-main" key=${stage}>
        ${stage === 'opening' && html`<div class="card-opening"><div class="spinner"></div></div>`}
        ${stage === 'photo' && html`<${PhotoStep} attemptsLeft=${attemptsLeft} />`}
        ${stage === 'processing' && html`
          <div class="card-wait">
            <${CardAssembly} card=${card} portrait=${arrived?.portrait ?? null} rect=${arrived?.rect}
                             onFinished=${() => whole.current?.()} />
            <h2>نجهّز بطاقتك</h2>
            <${Waiting} since=${startedAt} inFlow=${Boolean(step)} />
          </div>`}
        ${stage === 'result' && html`
          <${CardStudio} album=${album} card=${card} attemptsLeft=${attemptsLeft ?? 0} message=${message} onAnother=${() => move('photo')}
                         onFetch=${canFetch ? fetchAgain : null} fetching=${fetching} />`}
        ${stage === 'saved' && html`
          <${SavedStep} card=${card} album=${album} isGuess=${!mine.hasRating(sport)} onToast=${setToast} />`}
      </main>

      <footer class="card-foot">
        ${message && stage !== 'result' && html`<p class="card-message" role="alert">${fetching ? t('نحمّل صورتك…') : message}</p>`}
        ${stage === 'photo' && canFetch && html`
          <button class="card-action" onClick=${fetchAgain} disabled=${fetching} aria-busy=${fetching}>${fetching ? html`<span class="card-spin" aria-label="نحمّل صورتك…"></span>` : t('حاول مرة ثانية')}</button>`}
        ${stage === 'photo' && attemptsLeft !== 0 && html`
          <input ref=${picker} type="file" accept="image/*" hidden
                 onChange=${(event) => { const [file] = event.target.files; event.target.value = ''; begin(file) }} />
          <button class=${canFetch ? 'card-other' : 'card-action'} onClick=${() => picker.current.click()} disabled=${fetching}>${canFetch ? t('اختر صورة ثانية') : t('اختر صورة')}</button>
          ${!canFetch && html`<p class="card-tries">${attemptsLeft ? t`المحاولات المتبقية: ${attemptsLeft}` : ' '}</p>`}`}
        ${isSpent && step && !canFetch && html`<button class="card-action" onClick=${step.finished}>متابعة</button>`}
        ${stage === 'result' && html`<button class="card-action" onClick=${save} disabled=${publishing} aria-busy=${publishing}>${publishing ? html`<span class="card-spin" aria-label="نحفظ…"></span>` : t('حفظ')}</button>`}
        ${stage === 'saved' && (unsent
          ? html`<button class="card-action" onClick=${publish}>أرسلها لفريقك</button>`
          : html`<button class="card-action" onClick=${leave} aria-busy=${publishing}>${publishing ? html`<span class="card-spin" aria-label="نحفظ…"></span>` : t('تم')}</button>`)}
      </footer>

      ${asksExit && html`
        <${ConfirmSheet}
          title="إغلاق دون حفظ؟"
          message="صورك محفوظة وتلقاها هنا متى ما رجعت. بطاقتك ما تتغير إلا إذا حفظت."
          confirm="إغلاق دون حفظ" cancel="متابعة"
          onConfirm=${leave} onClose=${() => setAsksExit(false)} />`}
      ${toast && html`<${Toast} text=${toast} onDone=${() => setToast(null)} />`}
    </div>
  `
}

function PhotoStep({ attemptsLeft }) {
  return html`
    <div class="card-photo">
      <div class="card-tips">
        ${attemptsLeft === 0 && html`<p class="card-spent">استخدمت كل محاولاتك.</p>`}
        <section>
          <h2>تعليمات الصورة</h2>
          <ul>
            <li>اختر صورة ملامح وجهك باينه فيها.</li>
            <li>عادي صورة وأنت بثوب، أهم شيء تكون فيها ادرم/احسر/مفرع (منت لابس شماغ).</li>
          </ul>
        </section>
        ${attemptsLeft !== 0 && html`<p class="card-drop">تقدر تسحب الصورة من جهازك وتفلتها هنا.</p>`}
      </div>
      <figure>
        <figcaption>مثال للصورة المناسبة</figcaption>
        <img src=${`${ASSETS}card/photo-example.jpg`} width="765" height="1020" alt="رجل يبتسم للكاميرا، وجهه واضح ورأسه مكشوف." />
      </figure>
    </div>
  `
}

function Waiting({ since, inFlow }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  const elapsed = Math.max(0, Math.floor((Date.now() - since) / 1000))
  return html`
    <div class="card-wait-words">
      <p class="change" role="status" key=${elapsed < 45}>${elapsed < 45 ? t('نصمّم صورتك بإضاءة الاستوديو…') : t('اللمسات الأخيرة…')}</p>
      <p class="small">${t`${elapsed} ثانية · عادةً أقل من 10 ثواني`}</p>
      <p class="small">${inFlow ? t('تقدر تطلع من الموقع، وبتلقى صورتك هنا لما ترجع.') : t('تقدر تقفل الصفحة، وبتلقى صورتك هنا لما تفتحها.')}</p>
    </div>
  `
}

function SavedStep({ card, album, isGuess, onToast }) {
  const [busy, setBusy] = useState(null)
  const pictures = useRef(null)
  const key = JSON.stringify([card, album.savedId, album.framing])
  useEffect(() => {
    pictures.current = cardPictures(card, album.portrait, album.rect)
    // After the card has come in, so its arrival never stutters.
    const soon = setTimeout(() => pictures.current.prepare(), 500)
    return () => clearTimeout(soon)
  }, [key])

  async function share(destination) {
    const work = pictures.current.of(destination)
    try {
      if (!work.ready) { setBusy(destination.key); await work.done }
      const how = await send(work.ready, destination)
      if (how === 'again') onToast(t('الصورة جاهزة، اضغط مرة ثانية.'))
      if (how === 'saved') onToast(t('نزلت الصورة على جهازك.'))
    } catch { onToast(FAILED.share) } finally { setBusy(null) }
  }

  return html`
    <div class="card-saved">
      <div class="card-shown"><${PlayerCard} card=${card} portrait=${album.portrait} rect=${album.rect ?? undefined} /></div>
      <div class="card-send">
        ${isGuess && html`<p class="small">الأرقام مبدئية إلى أن يتوفر تقييم زملائك.</p>`}
        <p>شاركها، وخلّ أصحابك يشوفونها.</p>
        <div class="card-tiles">
          ${DESTINATIONS.map((destination) => html`
            <button key=${destination.key} class="card-tile" onClick=${() => share(destination)} aria-label=${destination.title} aria-busy=${busy === destination.key}>
              ${busy === destination.key
                ? html`<span class="card-spin"></span>`
                : html`<svg viewBox="0 0 24 24" width="22" height="22" dangerouslySetInnerHTML=${{ __html: GLYPHS[destination.key] }}></svg>`}
              ${destination.caption}
            </button>`)}
        </div>
        ${!canShareFiles() && html`<p class="small">تنزل الصورة على جهازك بالمقاس المناسب لكل تطبيق.</p>`}
      </div>
    </div>
  `
}
