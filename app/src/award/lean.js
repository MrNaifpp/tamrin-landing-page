/// How far the winner's card leans with the hand (PhoneTilt.swift): a few
/// degrees, and right behind it. A phone that can be asked how it turns leans it
/// by turning. Anywhere else the finger or the pointer does, and the side under
/// it goes away.

const SHARE = 0.55, LIMIT = 5.5, QUIET = 1, FURTHEST = 30, MEMORY = 4, PACE = 16
const DEGREES = 180 / Math.PI
const bound = (x) => Math.min(FURTHEST, Math.max(-FURTHEST, x))

/// `onLean` is given { yaw, pitch } in degrees: positive turns the right edge
/// away, positive tips the top away.
export function createLean(onLean) {
  let turned = { yaw: 0, pitch: 0 }, last = null, frame = 0
  const leaning = { yaw: 0, pitch: 0 }, speed = { yaw: 0, pitch: 0 }
  /// A turn of the phone is slowly forgotten. Where a pointer is, is not.
  let fades = true, sensing = false, stopped = false

  const settle = (side, aim, time) => {
    const off = leaning[side] - aim, push = (speed[side] + PACE * off) * time, kept = Math.exp(-PACE * time)
    leaning[side] = aim + (off + push) * kept
    speed[side] = (speed[side] - PACE * push) * kept
  }
  const step = (now) => {
    frame = 0
    if (stopped) return
    const time = last == null ? 1 / 60 : Math.min(Math.max((now - last) / 1000, 0), 0.05)
    last = now
    if (fades) { const kept = Math.exp(-time / MEMORY); turned.yaw *= kept; turned.pitch *= kept }
    const hand = Math.hypot(turned.yaw, turned.pitch)
    const part = hand > 0 ? (LIMIT * Math.tanh(((Math.hypot(hand, QUIET) - QUIET) * SHARE) / LIMIT)) / hand : 0
    settle('yaw', turned.yaw * part, time)
    settle('pitch', turned.pitch * part, time)
    onLean(leaning)
    // Lying still it is not drawn for nothing.
    const moving = Math.abs(speed.yaw) + Math.abs(speed.pitch) + Math.abs(leaning.yaw - turned.yaw * part) + Math.abs(leaning.pitch - turned.pitch * part) > 0.02
    if (moving || (fades && hand > 0.05)) frame = requestAnimationFrame(step)
    else last = null
  }
  const wake = () => { if (!frame && !stopped) frame = requestAnimationFrame(step) }

  /// The phone has turned this many degrees.
  const turn = (right, back) => {
    fades = true
    turned = { yaw: bound(turned.yaw + right), pitch: bound(turned.pitch + back) }
    wake()
  }

  // ── The phone ───────────────────────────────────────────────────────────

  let was = null
  const felt = ({ alpha, beta, gamma }) => {
    if (beta == null) return
    const now = axes(alpha ?? 0, beta, gamma)
    if (was) {
      // Between two readings, around the phone's own sides: there is no way of
      // holding it where this runs out.
      const part = (r, c) => was[0][r] * now[0][c] + was[1][r] * now[1][c] + was[2][r] * now[2][c]
      const x = ((part(2, 1) - part(1, 2)) / 2) * DEGREES, y = ((part(0, 2) - part(2, 0)) / 2) * DEGREES
      const [across, up] = { 90: [-y, x], 270: [y, -x], 180: [-x, -y] }[screen.orientation?.angle ?? 0] ?? [x, y]
      if (Math.abs(x) + Math.abs(y) > 0.02) turn(up, -across)
    }
    was = now
    sensing = true
  }
  const listen = () => window.addEventListener('deviceorientation', felt)
  const Sensor = globalThis.DeviceOrientationEvent
  const mustAsk = typeof Sensor?.requestPermission === 'function'
  if (Sensor && !mustAsk) listen()

  return {
    /// An iPhone answers only once its owner has agreed, and only from a tap.
    async ask() {
      if (!mustAsk || sensing) return
      try { if (await Sensor.requestPermission() === 'granted') listen() } catch {}
    },
    /// Whether the phone itself is turning it.
    get senses() { return sensing },
    /// A finger has moved this many points across it.
    drag: (right, down) => turn(right * 0.2, -down * 0.2),
    /// A pointer stands here over it, -1…1 from its middle each way.
    point(x, y) { fades = false; turned = { yaw: x * 15, pitch: -y * 15 }; wake() },
    leave() { if (!fades) { turned = { yaw: 0, pitch: 0 }; wake() } },
    hold(held) { stopped = held; if (held) { cancelAnimationFrame(frame); frame = 0; last = null; was = null } else wake() },
    face() { turned = { yaw: 0, pitch: 0 }; leaning.yaw = leaning.pitch = speed.yaw = speed.pitch = 0; onLean(leaning) },
    stop() { stopped = true; cancelAnimationFrame(frame); window.removeEventListener('deviceorientation', felt) }
  }
}

/// The phone's own right, top and face, each as a column, from the three angles
/// the browser gives.
function axes(alpha, beta, gamma) {
  const [a, b, g] = [alpha, beta, gamma].map((each) => each / DEGREES)
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)]
  return [
    [ca * cg - sa * sb * sg, -cb * sa, ca * sg + cg * sa * sb],
    [cg * sa + ca * sb * sg, ca * cb, sa * sg - ca * cg * sb],
    [-cb * sg, sb, cb * cg]
  ]
}
