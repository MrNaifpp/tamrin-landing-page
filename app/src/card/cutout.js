/// Lifts the player off the studio ground behind him, the way
/// PlayerPortraitCutout does on the phone. Apple hands the phone a model for
/// it; a browser has none, and a portrait never leaves the person's own device
/// to be cut, so this does it with arithmetic. It can, because the picture is
/// always the same kind: player-portrait asks for one person in the middle of
/// a clean bright studio, and that ground is smooth all the way round him.
///
///   1. Flood in from the picture's edges for as long as the ground stays
///      smooth. Whatever the flood cannot enter is him.
///   2. Carry the ground's colour on behind him from what was flooded.
///   3. Near his outline, work out how much of each pixel is him and how much
///      is ground, and take the ground's share of the colour back out, so hair
///      keeps its strands and no light rim comes along.
///
/// A picture with no smooth ground answers `ok: false` and stays as it came,
/// exactly as the app keeps a portrait Vision could not cut.
///
/// Pure arithmetic on typed arrays: it runs in cutout.worker.js, off the page.

const WORK = 384 // the long side the flood runs at

/// Colour far apart reads far apart. Skin and a light ground can be equally
/// bright, and then only the hue tells them apart, so hue counts double.
function apart(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2, dg = g1 - g2, db = b1 - b2
  const light = (dr * 0.299 + dg * 0.587 + db * 0.114)
  const u = db - light, v = dr - light
  return Math.sqrt(light * light + 1.6 * (u * u + v * v))
}

export function cutOut(source, width, height) {
  const step = Math.max(1, Math.round(Math.max(width, height) / WORK))
  const w = Math.floor(width / step), h = Math.floor(height / step)
  const small = shrink(source, width, height, step, w, h)

  const ground = flood(small, w, h)
  if (!ground) return { ok: false }

  const behind = carryOn(small, erode(ground, w, h, 2), w, h)
  addGaps(small, behind, ground, w, h)
  const him = keepHim(ground, w, h)
  if (!him) return { ok: false }

  const pixels = matte(source, width, height, step, w, h, behind, ground)
  return { ok: true, pixels, outline: him, outlineWidth: w, outlineHeight: h, step }
}

// ── The small copy ────────────────────────────────────────────────────────

function shrink(source, width, height, step, w, h) {
  const out = new Float32Array(w * h * 3)
  const share = 1 / (step * step)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0
      for (let j = 0; j < step; j++) {
        let i = ((y * step + j) * width + x * step) * 4
        for (let k = 0; k < step; k++, i += 4) { r += source[i]; g += source[i + 1]; b += source[i + 2] }
      }
      const o = (y * w + x) * 3
      out[o] = r * share; out[o + 1] = g * share; out[o + 2] = b * share
    }
  }
  return out
}

// ── 1. The flood ──────────────────────────────────────────────────────────

/// 1 where the ground is, 0 where it is not. Null when the edges of the
/// picture are not one smooth ground.
function flood(small, w, h) {
  // Shoulders reach the sides near the bottom, so the sides only count down to
  // a little past the middle.
  const edge = []
  const side = Math.round(h * 0.55)
  for (let x = 0; x < w; x++) edge.push(x, w + x)
  for (let y = 2; y < side; y++) edge.push(y * w, y * w + 1, y * w + w - 1, y * w + w - 2)

  const middle = [0, 1, 2].map((c) => median(edge.map((p) => small[p * 3 + c])))
  const far = edge.map((p) => apart(small[p * 3], small[p * 3 + 1], small[p * 3 + 2], ...middle)).sort((a, b) => a - b)
  // Nine tenths of the edge within one gentle gradient of each other.
  if (far[Math.floor(far.length * 0.9)] > 62) return null

  const ground = new Uint8Array(w * h)
  // What the ground has looked like on the way to each pixel: it may drift a
  // long way across the picture, but never jump.
  const r = new Float32Array(w * h), g = new Float32Array(w * h), b = new Float32Array(w * h)
  const queue = new Int32Array(w * h)
  let head = 0, tail = 0
  const enter = (p, pr, pg, pb) => {
    const i = p * 3
    ground[p] = 1
    r[p] = pr * 0.82 + small[i] * 0.18
    g[p] = pg * 0.82 + small[i + 1] * 0.18
    b[p] = pb * 0.82 + small[i + 2] * 0.18
    queue[tail++] = p
  }
  for (const p of edge) {
    const i = p * 3
    if (!ground[p] && apart(small[i], small[i + 1], small[i + 2], ...middle) < 62) enter(p, small[i], small[i + 1], small[i + 2])
  }
  while (head < tail) {
    const p = queue[head++]
    const x = p % w, y = (p / w) | 0
    for (let n = 0; n < 4; n++) {
      const q = n === 0 ? (x > 0 ? p - 1 : -1) : n === 1 ? (x < w - 1 ? p + 1 : -1) : n === 2 ? (y > 0 ? p - w : -1) : (y < h - 1 ? p + w : -1)
      if (q < 0 || ground[q]) continue
      const i = q * 3
      if (apart(small[i], small[i + 1], small[i + 2], r[p], g[p], b[p]) < 15 &&
          apart(small[i], small[i + 1], small[i + 2], small[p * 3], small[p * 3 + 1], small[p * 3 + 2]) < 11) enter(q, r[p], g[p], b[p])
    }
  }
  // Nothing left of him, or nothing but him: not a portrait on a studio.
  const share = tail / (w * h)
  return share > 0.08 && share < 0.9 ? ground : null
}

/// The ground between an arm and the body touches no edge of the picture. It
/// is his outline's own colourless hole: as large as a gap, as smooth as the
/// ground, and below his chin, where no eye or smile can be mistaken for it.
function addGaps(small, behind, ground, w, h) {
  const seen = new Uint8Array(w * h)
  const stack = []
  const least = w * h * 0.0009
  for (let start = Math.floor(h * 0.45) * w; start < w * h; start++) {
    if (seen[start] || ground[start]) continue
    const found = []
    stack.push(start); seen[start] = 1
    while (stack.length) {
      const p = stack.pop(), i = p * 3
      if (apart(small[i], small[i + 1], small[i + 2], behind[i], behind[i + 1], behind[i + 2]) > 16) continue
      found.push(p)
      const x = p % w
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q >= h * 0.45 * w && q < w * h && !seen[q] && !ground[q]) { seen[q] = 1; stack.push(q) }
      }
    }
    if (found.length >= least) for (const p of found) ground[p] = 1
  }
}

/// One person: the largest piece, and anything of his that came loose from it.
/// The rest are specks, and go back to the ground.
function keepHim(ground, w, h) {
  const label = new Int32Array(w * h)
  const sizes = [0]
  const stack = []
  for (let start = 0; start < w * h; start++) {
    if (ground[start] || label[start]) continue
    const name = sizes.length
    let size = 0
    stack.push(start); label[start] = name
    while (stack.length) {
      const p = stack.pop(), x = p % w
      size++
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q >= 0 && q < w * h && !ground[q] && !label[q]) { label[q] = name; stack.push(q) }
      }
    }
    sizes.push(size)
  }
  const most = Math.max(...sizes)
  if (most < w * h * 0.08) return null
  const him = new Uint8Array(w * h)
  for (let p = 0; p < w * h; p++) {
    if (ground[p]) continue
    if (sizes[label[p]] > most * 0.02) him[p] = 1
    else ground[p] = 1
  }
  return him
}

// ── 2. The ground behind him ──────────────────────────────────────────────

/// Fills the unknown part of a picture from the known part around it: average
/// it down until nothing is unknown, then hand each level what it is missing
/// on the way back up. `known` is 1 where the colour counts.
function carryOn(colour, known, w, h) {
  const levels = [{ w, h, c: new Float32Array(w * h * 3), k: new Float32Array(w * h) }]
  for (let p = 0; p < w * h; p++) {
    if (!known[p]) continue
    levels[0].k[p] = 1
    for (let c = 0; c < 3; c++) levels[0].c[p * 3 + c] = colour[p * 3 + c]
  }
  while (levels.at(-1).w > 1 || levels.at(-1).h > 1) {
    const from = levels.at(-1)
    const tw = Math.max(1, from.w >> 1), th = Math.max(1, from.h >> 1)
    const to = { w: tw, h: th, c: new Float32Array(tw * th * 3), k: new Float32Array(tw * th) }
    for (let y = 0; y < from.h; y++) {
      const ty = Math.min(th - 1, y >> 1)
      for (let x = 0; x < from.w; x++) {
        const p = y * from.w + x, k = from.k[p]
        if (!k) continue
        const t = ty * tw + Math.min(tw - 1, x >> 1)
        to.k[t] += k
        for (let c = 0; c < 3; c++) to.c[t * 3 + c] += from.c[p * 3 + c] * k
      }
    }
    for (let t = 0; t < tw * th; t++) {
      if (!to.k[t]) continue
      for (let c = 0; c < 3; c++) to.c[t * 3 + c] /= to.k[t]
      to.k[t] = Math.min(1, to.k[t])
    }
    levels.push(to)
  }
  for (let n = levels.length - 2; n >= 0; n--) {
    const coarse = levels[n + 1], fine = levels[n]
    for (let y = 0; y < fine.h; y++) {
      for (let x = 0; x < fine.w; x++) {
        const p = y * fine.w + x, k = fine.k[p]
        if (k >= 1) continue
        const [a, b2, c2] = sample(coarse.c, coarse.w, coarse.h, (x + 0.5) * coarse.w / fine.w - 0.5, (y + 0.5) * coarse.h / fine.h - 0.5)
        const i = p * 3
        fine.c[i] = fine.c[i] * k + a * (1 - k)
        fine.c[i + 1] = fine.c[i + 1] * k + b2 * (1 - k)
        fine.c[i + 2] = fine.c[i + 2] * k + c2 * (1 - k)
        fine.k[p] = 1
      }
    }
  }
  return levels[0].c
}

const at = [0, 0, 0]
function sample(c, w, h, fx, fy) {
  const x = Math.min(Math.max(fx, 0), w - 1), y = Math.min(Math.max(fy, 0), h - 1)
  const x0 = x | 0, y0 = y | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1)
  const tx = x - x0, ty = y - y0
  const a = (y0 * w + x0) * 3, b = (y0 * w + x1) * 3, d = (y1 * w + x0) * 3, e = (y1 * w + x1) * 3
  const p = (1 - tx) * (1 - ty), q = tx * (1 - ty), r = (1 - tx) * ty, s = tx * ty
  for (let i = 0; i < 3; i++) at[i] = c[a + i] * p + c[b + i] * q + c[d + i] * r + c[e + i] * s
  return at
}

function erode(mask, w, h, by) {
  let now = mask
  for (let n = 0; n < by; n++) {
    const next = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x
        next[p] = now[p] && (x === 0 || now[p - 1]) && (x === w - 1 || now[p + 1]) && (y === 0 || now[p - w]) && (y === h - 1 || now[p + w]) ? 1 : 0
      }
    }
    now = next
  }
  return now
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1]
}

// ── 3. His outline ────────────────────────────────────────────────────────

/// The full-size picture with him opaque, the ground clear, and his outline
/// shared between the two pixel by pixel.
function matte(source, width, height, step, w, h, behind, ground) {
  const out = new Uint8ClampedArray(source.length)
  const size = width * height

  // How unlike the ground each pixel is, and what the ground itself wavers by:
  // grain and compression must not read as hair.
  const unlike = new Float32Array(size)
  const sure = erode(ground, w, h, 3)
  const waver = []
  for (let y = 0; y < height; y++) {
    const fy = (y + 0.5) / step - 0.5
    for (let x = 0; x < width; x++) {
      const p = y * width + x, i = p * 4
      const [r, g, b] = sample(behind, w, h, (x + 0.5) / step - 0.5, fy)
      unlike[p] = apart(source[i], source[i + 1], source[i + 2], r, g, b)
      if ((p & 31) === 0) {
        const s = Math.min(h - 1, (y / step) | 0) * w + Math.min(w - 1, (x / step) | 0)
        if (sure[s]) waver.push(unlike[p])
      }
    }
  }
  waver.sort((a, b) => a - b)
  const still = Math.min(20, Math.max(5, (waver[Math.floor(waver.length * 0.985)] ?? 5) * 1.35))

  // Steps in from the ground, in full-size pixels. Hair lets the ground show a
  // good way in; past that, a pale pixel is his (an eye, a tooth, a highlight).
  const reach = Math.round(height * 0.02)
  const groundLike = new Uint8Array(size)
  const inward = new Int16Array(size).fill(-1)
  const queue = new Int32Array(size)
  let head = 0, tail = 0
  for (let y = 0; y < height; y++) {
    const sy = Math.min(h - 1, (y / step) | 0) * w
    for (let x = 0; x < width; x++) {
      const p = y * width + x
      if (ground[sy + Math.min(w - 1, (x / step) | 0)]) { inward[p] = 0; queue[tail++] = p }
    }
  }
  while (head < tail) {
    const p = queue[head++]
    if (unlike[p] < still) groundLike[p] = 1
    if (inward[p] >= reach) continue
    const x = p % width, y = (p / width) | 0
    if (x > 0 && inward[p - 1] < 0) { inward[p - 1] = inward[p] + 1; queue[tail++] = p - 1 }
    if (x < width - 1 && inward[p + 1] < 0) { inward[p + 1] = inward[p] + 1; queue[tail++] = p + 1 }
    if (y > 0 && inward[p - width] < 0) { inward[p - width] = inward[p] + 1; queue[tail++] = p - width }
    if (y < height - 1 && inward[p + width] < 0) { inward[p + width] = inward[p] + 1; queue[tail++] = p + width }
  }

  // An outline is a few pixels deep. A pixel that far from any ground showing
  // through is his in full, however light the lamp on his shoulder made it.
  const soft = Math.max(3, Math.round(height / 420))
  const near = spread(groundLike, width, height, soft)
  const his = new Uint8Array(size)
  for (let p = 0; p < size; p++) his[p] = near[p] < 0 ? 1 : 0

  // His own colour carried outward over the outline.
  const hw = Math.ceil(width / 2), hh = Math.ceil(height / 2)
  const half = new Float32Array(hw * hh * 3), halfKnown = new Uint8Array(hw * hh)
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < hw; x++) {
      const p = Math.min(height - 1, y * 2) * width + Math.min(width - 1, x * 2)
      if (!his[p]) continue
      halfKnown[y * hw + x] = 1
      for (let c = 0; c < 3; c++) half[(y * hw + x) * 3 + c] = source[p * 4 + c]
    }
  }
  const own = carryOn(half, halfKnown, hw, hh)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x, i = p * 4
      if (his[p]) {
        out[i] = source[i]; out[i + 1] = source[i + 1]; out[i + 2] = source[i + 2]; out[i + 3] = 255
        continue
      }
      if (unlike[p] < still * 0.8) continue
      const [br, bg, bb] = sample(behind, w, h, (x + 0.5) / step - 0.5, (y + 0.5) / step - 0.5)
      const [fr, fg, fb] = sample(own, hw, hh, x / 2, y / 2)
      const lr = fr - br, lg = fg - bg, lb = fb - bb
      const line = lr * lr + lg * lg + lb * lb
      let a = ((source[i] - br) * lr + (source[i + 1] - bg) * lg + (source[i + 2] - bb) * lb) / Math.max(line, 1)
      // Something as far from the ground as his own colour, only in another
      // direction, is still his: an ear lit red, a watch.
      a = Math.max(a, unlike[p] / Math.max(70, apart(fr, fg, fb, br, bg, bb)))
      a = (a - 0.05) / 0.88
      if (a <= 0) continue
      if (a > 1) a = 1
      const back = 1 - a
      const keep = Math.min(1, a / 0.35)
      for (let c = 0; c < 3; c++) {
        const b = c === 0 ? br : c === 1 ? bg : bb, f = c === 0 ? fr : c === 1 ? fg : fb
        out[i + c] = ((source[i + c] - back * b) / a) * keep + f * (1 - keep)
      }
      out[i + 3] = a * 255
    }
  }
  return out
}

/// Steps to the nearest marked pixel, up to `limit`; -1 beyond it.
function spread(mask, width, height, limit) {
  const size = width * height
  const steps = new Int16Array(size).fill(-1)
  const queue = new Int32Array(size)
  let head = 0, tail = 0
  for (let p = 0; p < size; p++) if (mask[p]) { steps[p] = 0; queue[tail++] = p }
  while (head < tail) {
    const p = queue[head++]
    if (steps[p] >= limit) continue
    const x = p % width
    if (x > 0 && steps[p - 1] < 0) { steps[p - 1] = steps[p] + 1; queue[tail++] = p - 1 }
    if (x < width - 1 && steps[p + 1] < 0) { steps[p + 1] = steps[p] + 1; queue[tail++] = p + 1 }
    if (p >= width && steps[p - width] < 0) { steps[p - width] = steps[p] + 1; queue[tail++] = p - width }
    if (p < size - width && steps[p + width] < 0) { steps[p + width] = steps[p] + 1; queue[tail++] = p + width }
  }
  return steps
}
