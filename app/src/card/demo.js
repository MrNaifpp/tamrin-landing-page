import { demoAuth } from '../fixture.js'

/// The portrait service with no server behind it, for `?demo=1`: three tries,
/// a few seconds each, and a drawn player in place of a generated one. The
/// drawing comes back the way a real portrait does, whole on a studio ground,
/// so the walkthrough lifts it, finds its face and places it for itself.

const SECONDS = 9
const TRIES = 3
const made = new Map()

/// Someone who made his card before this visit took two tries at it, and the
/// server still holds both. He wears the later one.
const HOUR = 3_600_000
const nameOf = (number) => `de300000-0000-4000-8000-00000000000${number}`
const jobs = demoAuth.profile()?.player_card_url
  ? [1, 0].map((take, i) => ({ id: nameOf(i + 1), path: `demo/${nameOf(i + 1)}.png`, status: 'done', seen: true, take, startedAt: 0, finishedAt: Date.now() - (2 - i) * HOUR }))
  : []

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
/// `tamrin.demo.portrait` in this tab's storage sets another wait, or `fail`
/// for a portrait that comes to nothing, or `lost` for one that is made and
/// cannot be fetched, or `spent` for no tries left.
const setting = () => { try { return sessionStorage.getItem('tamrin.demo.portrait') } catch { return null } }

function settle(job) {
  const seconds = ['fail', 'lost'].includes(setting()) ? 2 : Number(setting() ?? SECONDS) || (setting() === '0' ? 0 : SECONDS)
  if (job.status === 'running' && Date.now() - job.startedAt > seconds * 1000) {
    job.status = setting() === 'fail' ? 'failed' : 'done'
    job.finishedAt = Date.now()
    job.path = `demo/${job.id}.png`
  }
  return { ...job }
}

const left = () => setting() === 'spent' ? 0 : TRIES - jobs.filter((job) => settle(job).status !== 'failed').length

export const demoPortraits = {
  async expireStaleJobs() {},
  async attemptsLeft() { await wait(120); return left() },
  async start() {
    await wait(500)
    if (left() <= 0) return { none: true }
    const job = { id: nameOf(jobs.length + 1), status: 'running', startedAt: Date.now(), take: jobs.length % 3 }
    jobs.push(job)
    return { jobId: job.id, attemptsLeft: left() }
  },
  async job(id) { return settle(jobs.find((job) => job.id === id)) },
  async latestUnsavedJob() {
    const job = jobs.at(-1) && settle(jobs.at(-1))
    return job && job.status !== 'failed' && !job.seen ? job : null
  },
  async keptResults() { return jobs.map(settle).filter((job) => job.status === 'done') },
  async result({ id }) {
    if (setting() === 'lost') { await wait(600); throw new Error('offline') }
    const job = jobs.find((each) => each.id === id)
    job.seen = true
    if (!made.has(id)) made.set(id, await drawPlayer(job.take))
    await wait(250)
    return made.get(id)
  },
  async discardResults() { jobs.length = 0; made.clear() },
  async worn() { return demoAuth.profile() },
  async card(address) { return (await fetch(address)).blob() },
  async publish(png) {
    await wait(700)
    const url = URL.createObjectURL(png)
    demoAuth.update({ player_card_url: url, player_card_generated_at: new Date().toISOString() })
    return url
  }
}

// ── The drawn player ──────────────────────────────────────────────────────

/// The same man three times, as three tries at one photo would be: how he
/// stands, which way he leans, how much he smiles.
const TAKES = [
  { lean: 0, x: 0, y: 0, size: 1, smile: 0.35 },
  { lean: -0.055, x: -26, y: 34, size: 1.06, smile: 1 },
  { lean: 0.06, x: 30, y: -22, size: 0.94, smile: 0.1 }
]

async function drawPlayer(take) {
  const { lean, x, y, size, smile } = TAKES[take]
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1536
  const c = canvas.getContext('2d')
  const shade = (colors, x0, y0, x1, y1) => {
    const g = c.createLinearGradient(x0, y0, x1, y1)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  const fill = (path, style) => { c.fillStyle = style; c.fill(new Path2D(path)) }
  const line = (path, style, width) => {
    c.strokeStyle = style; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round'
    c.stroke(new Path2D(path))
  }

  // The studio.
  const studio = c.createRadialGradient(512, 600, 60, 512, 720, 1150)
  studio.addColorStop(0, '#fcfcfc')
  studio.addColorStop(1, '#dedede')
  c.fillStyle = studio
  c.fillRect(0, 0, 1024, 1536)

  c.translate(512 + x, 1536)
  c.scale(size, size)
  c.translate(0, -1536 + y)

  // Shoulders, and the light that catches them from behind.
  c.save()
  c.translate(0, -142)
  const body = 'M-462 1740C-460 1320 -410 1172 -280 1112C-196 1076 -128 1060 -104 1000L104 1000C128 1060 196 1076 280 1112C410 1172 460 1320 462 1740Z'
  fill(body, shade(['#5b5f66', '#3b3e44', '#2c2e33'], -260, 1040, 220, 1600))
  c.save()
  c.clip(new Path2D(body))
  c.filter = 'blur(7px)'
  line('M-444 1420C-432 1236 -392 1172 -272 1118C-206 1090 -150 1078 -118 1040', 'rgba(255,255,255,.34)', 11)
  line('M444 1420C432 1236 392 1172 272 1118C206 1090 150 1078 118 1040', 'rgba(255,255,255,.2)', 9)
  c.filter = 'none'
  line('M-236 1740C-250 1500 -262 1390 -300 1300', 'rgba(0,0,0,.16)', 12)
  line('M236 1740C250 1500 262 1390 300 1300', 'rgba(0,0,0,.2)', 12)
  c.restore()

  // Neck, in the chin's shadow.
  fill('M-98 820L-102 1000C-84 1064 84 1064 102 1000L98 820Z', shade(['#8d5a3e', '#b57c59', '#a56d4c'], 0, 900, 20, 1060))
  line('M-118 1008C-88 1082 88 1082 118 1008', '#24262a', 20)
  c.restore()

  c.translate(0, 880)
  c.rotate(lean)
  c.translate(0, -880)

  const skin = shade(['#dba57f', '#cf9670', '#b87d59'], -170, 420, 190, 820)
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1)
    fill('M160 520C196 496 214 524 206 568C200 606 186 628 164 620Z', side < 0 ? '#cf9670' : '#b57a56')
    fill('M170 540C190 530 196 548 190 576C186 594 180 602 170 598Z', 'rgba(110,60,36,.28)')
    c.restore()
  }
  const head = 'M-166 500C-170 352 -96 292 0 292C96 292 170 352 166 500C166 622 138 716 88 768C56 800 26 812 0 812C-26 812 -56 800 -88 768C-138 716 -166 622 -166 500Z'
  fill(head, skin)

  // Beard: full at the jaw, thin up to the ears.
  c.save()
  c.clip(new Path2D(head))
  fill('M-180 548C-170 620 -150 664 -112 682C-96 660 -76 642 -50 636C-26 631 -12 640 0 646C12 640 26 631 50 636C76 642 96 660 112 682C150 664 170 620 180 548L190 840L-190 840Z', shade(['#3a2a22', '#2a1e19'], 0, 600, 40, 820))
  fill('M-58 690C-30 676 30 676 58 690C44 724 -44 724 -58 690Z', '#b9785a')
  c.restore()

  // Mouth.
  if (smile > 0.6) {
    fill('M-54 684C-28 690 28 690 54 684C42 724 -42 724 -54 684Z', '#5f2f28')
    fill('M-46 688C-24 693 24 693 46 688C38 706 -38 706 -46 688Z', '#f7f3ee')
  } else {
    fill(`M-50 ${694 - smile * 8}C-26 684 -10 688 0 691C10 688 26 684 50 ${694 - smile * 8}C34 718 -34 718 -50 ${694 - smile * 8}Z`, '#b06a54')
    line(`M-50 ${694 - smile * 8}C-24 ${700 + smile * 6} 24 ${700 + smile * 6} 50 ${694 - smile * 8}`, '#6d3a2c', 4)
  }

  // Nose, by its shadow and its light.
  line('M12 520C18 566 34 592 26 612C18 622 6 620 0 620C-8 620 -20 622 -26 611', 'rgba(128,74,46,.55)', 6)
  fill('M-8 500C-12 548 -12 580 -6 596C2 602 8 596 6 580C2 548 4 520 4 500Z', 'rgba(255,232,210,.34)')

  // Eyes and brows.
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1)
    const open = smile > 0.6 ? 11 : 14
    fill(`M38 532C52 ${532 - open} 88 ${530 - open} 104 530C90 ${534 + open * 0.8} 54 ${536 + open * 0.8} 38 532Z`, '#fbf7f3')
    c.fillStyle = '#3a2318'
    c.beginPath(); c.arc(71, 529, 12.5, 0, 7); c.fill()
    c.fillStyle = '#0f0a08'
    c.beginPath(); c.arc(71, 529, 6.5, 0, 7); c.fill()
    line(`M36 532C52 ${529 - open} 90 ${527 - open} 107 529`, '#2a1a14', 6.5)
    line(`M46 ${540 + open * 0.5}C62 ${546 + open * 0.5} 84 ${545 + open * 0.5} 97 ${538 + open * 0.5}`, 'rgba(120,70,46,.35)', 4)
    fill('M28 486C52 464 92 460 122 480C94 476 58 480 32 496Z', '#2b1d16')
    c.fillStyle = 'rgba(255,255,255,.9)'
    c.beginPath(); c.arc(side * -4 + 72, 525, 2.8, 0, 7); c.fill()
    c.restore()
  }

  // Hair, short, with the light on top of it.
  const hair = 'M-178 512C-204 348 -128 232 14 226C150 222 206 340 178 512C172 458 160 424 142 400C96 366 40 372 -20 366C-84 360 -124 380 -144 404C-162 430 -172 462 -178 512Z'
  fill(hair, shade(['#4a382e', '#2c201a', '#1f1612'], -60, 230, 80, 480))
  c.save()
  c.clip(new Path2D(hair))
  c.filter = 'blur(10px)'
  line('M-120 320C-70 262 40 250 104 292', 'rgba(255,255,255,.17)', 26)
  c.restore()

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}
