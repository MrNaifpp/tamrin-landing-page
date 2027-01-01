/// Where his face is, as fractions of the picture: { x, y, w, h }, top down.
///
/// The phone asks Vision for this. A portrait from player-portrait is always
/// one person facing the camera under even light, so his outline and his eyes
/// say the same thing: the head's width comes from the outline, its height
/// from the eyes. Measured against Vision's own boxes on the same portraits,
/// the two agree to within a few hundredths of the face
/// (tests/player-card.test.html). The card only needs it to open well placed;
/// he moves himself from there.
///
/// `source` is the full picture, `outline` its small silhouette (1 is him),
/// both from cutOut().
export function findFace(source, width, height, outline, w, h, step) {
  const head = findHead(outline, w, h)
  if (!head) return null
  const wide = head.width * step
  const eyes = findEyes(source, width, height, {
    top: head.top * step, middle: head.middle * step, wide
  })
  const side = eyes ? wide * 0.93 * 0.7 + eyes.apart * 2.55 * 0.3 : wide * 0.93
  const level = eyes ? eyes.y : head.top * step + wide * 0.74
  const middle = eyes ? eyes.x * 0.85 + head.middle * step * 0.15 : head.middle * step
  return {
    x: (middle - side / 2) / width, y: (level - side * 0.27) / height,
    w: side / width, h: side / height, sure: !!eyes
  }
}

/// The top of his head, how wide it is and where its middle stands, from the
/// outline alone: it widens to the ears, narrows to the neck, and then the
/// shoulders open out.
function findHead(outline, w, h) {
  const left = new Int32Array(h).fill(-1), right = new Int32Array(h).fill(-1)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!outline[y * w + x]) continue
      if (left[y] < 0) left[y] = x
      right[y] = x + 1
    }
  }
  const span = (y) => (left[y] < 0 ? 0 : right[y] - left[y])
  let top = 0
  while (top < h && span(top) < w * 0.04) top++
  if (top > h * 0.6) return null
  let most = 0
  for (let y = top; y < h; y++) most = Math.max(most, span(y))

  let shoulders = top
  while (shoulders < h && span(shoulders) < most * 0.74) shoulders++
  // The neck is the narrowest row in the lower half of what is above them.
  let neck = shoulders
  for (let y = Math.round(top + (shoulders - top) * 0.5); y < shoulders; y++) if (span(y) < span(neck)) neck = y
  let wide = 0
  for (let y = top; y < neck; y++) wide = Math.max(wide, span(y))
  if (wide < w * 0.08) return null

  let sum = 0, rows = 0
  for (let y = top; y < neck; y++) {
    if (span(y) < wide * 0.85) continue
    sum += (left[y] + right[y]) / 2; rows++
  }
  return { top, width: wide, middle: sum / rows }
}

/// Two dark spots level with each other, with light skin beside and below
/// each. Brows, beard and moustache are dark too, but dark to their sides.
function findEyes(source, width, height, { top, middle, wide }) {
  const unit = wide / 100 // everything below is in hundredths of the head
  const cell = Math.max(1, unit)
  const x0 = Math.max(0, middle - wide * 0.52), y0 = Math.max(0, top + wide * 0.3)
  const cols = Math.min(104, Math.floor((width - x0) / cell)), rows = Math.min(96, Math.floor((height - y0) / cell))
  if (cols < 60 || rows < 50) return null

  // Light per cell, then a running total, so any box is four reads.
  const total = new Float64Array((cols + 1) * (rows + 1))
  for (let r = 0; r < rows; r++) {
    let line = 0
    for (let c = 0; c < cols; c++) {
      let sum = 0, n = 0
      const ya = Math.floor(y0 + r * cell), yb = Math.max(ya + 1, Math.floor(y0 + (r + 1) * cell))
      const xa = Math.floor(x0 + c * cell), xb = Math.max(xa + 1, Math.floor(x0 + (c + 1) * cell))
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
        const i = (y * width + x) * 4
        sum += source[i] * 0.3 + source[i + 1] * 0.59 + source[i + 2] * 0.11; n++
      }
      line += sum / n
      total[(r + 1) * (cols + 1) + c + 1] = total[r * (cols + 1) + c + 1] + line
    }
  }
  const box = (cx, cy, rx, ry) => {
    const a = Math.max(0, Math.round(cx - rx)), b = Math.min(cols, Math.round(cx + rx) + 1)
    const c = Math.max(0, Math.round(cy - ry)), d = Math.min(rows, Math.round(cy + ry) + 1)
    if (b <= a || d <= c) return 255
    const k = cols + 1
    return (total[d * k + b] - total[c * k + b] - total[d * k + a] + total[c * k + a]) / ((b - a) * (d - c))
  }

  const spots = []
  const depth = new Float32Array(cols * rows)
  for (let r = 6; r < rows - 16; r++) {
    for (let c = 8; c < cols - 8; c++) {
      const dark = box(c, r, 2, 1.5)
      depth[r * cols + c] = Math.min(box(c - 9, r, 2, 1.5), box(c + 9, r, 2, 1.5), box(c, r + 11, 5, 2)) - dark
    }
  }
  for (let r = 7; r < rows - 17; r++) {
    for (let c = 9; c < cols - 9; c++) {
      const d = depth[r * cols + c]
      if (d < 14) continue
      let peak = true
      for (let j = -3; j <= 3 && peak; j++) for (let i = -3; i <= 3; i++) if (depth[(r + j) * cols + c + i] > d) { peak = false; break }
      if (peak) spots.push({ c, r, d })
    }
  }

  let best = null
  const axis = (middle - x0) / cell
  for (const a of spots) for (const b of spots) {
    const gap = b.c - a.c
    if (gap < 24 || gap > 48 || Math.abs(a.r - b.r) > gap * 0.24) continue
    const mid = (a.c + b.c) / 2, level = (a.r + b.r) / 2 + 30
    if (Math.abs(mid - axis) > 22) continue
    // Between two eyes is the bridge of a nose, and under them two cheeks: all
    // light. Between the ends of a moustache is a mouth.
    const row = level - 30
    const lit = Math.min(box(mid, row, 4, 2), box(mid, row + 9, 4, 2), box(a.c, a.r + 17, 4, 2), box(b.c, b.r + 17, 4, 2))
    const clear = lit - Math.max(box(a.c, a.r, 2, 1.5), box(b.c, b.r, 2, 1.5))
    if (clear < 12) continue
    // Level with the middle of the head, give or take the hair above it.
    const score = Math.min(a.d, b.d) * 1.1 + Math.max(a.d, b.d) * 0.4 + Math.min(clear, 90) * 0.5
      - Math.abs(level - 72) * 0.9 - Math.abs(gap - 35) * 0.7 - Math.abs(a.r - b.r) * 0.8 - Math.abs(mid - axis) * 0.5
    if (!best || score > best.score) best = { score, x: x0 + (mid + 0.5) * cell, y: y0 + (level - 30 + 0.5) * cell, apart: gap * cell }
  }
  return best && best.score > 18 ? best : null
}
