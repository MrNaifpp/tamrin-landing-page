import { reduceMotion } from './motion.js'

/// SwiftUI's `.spring(duration:bounce:)` as the two numbers a spring runs on.
export const springOf = (duration, bounce = 0) => ({
  pull: (2 * Math.PI / duration) ** 2,
  drag: (4 * Math.PI * (1 - bounce)) / duration
})

/// One value on a spring. `step` takes it on by `dt` seconds and says whether
/// it is still moving.
export class Spring {
  constructor(value, { pull, drag }) {
    this.value = value
    this.goal = value
    this.speed = 0
    this.pull = pull
    this.drag = drag
  }
  step(dt) {
    // Short steps: a stiff spring flies apart on a slow frame.
    const steps = Math.max(1, Math.ceil(dt * 240)), slice = dt / steps
    for (let i = 0; i < steps; i++) {
      this.speed += ((this.goal - this.value) * this.pull - this.speed * this.drag) * slice
      this.value += this.speed * slice
    }
    if (Math.abs(this.goal - this.value) < 0.001 && Math.abs(this.speed) < 0.01) {
      this.value = this.goal
      this.speed = 0
      return false
    }
    return true
  }
  jump(value) { this.value = this.goal = value; this.speed = 0 }
}

/// Runs `draw(dt)` once a frame for as long as it answers true. `wake` starts
/// it again, so nothing is drawn while nothing moves.
export function runner(draw) {
  let frame = 0, last = 0
  const tick = (now) => {
    // A pause between frames is a pause in the motion, not a leap.
    const dt = Math.min(Math.max((now - last) / 1000, 0), 1 / 30)
    last = now
    frame = draw(dt, now) ? requestAnimationFrame(tick) : 0
  }
  return {
    wake() {
      if (frame) return
      last = performance.now()
      frame = requestAnimationFrame(tick)
    },
    stop() { cancelAnimationFrame(frame); frame = 0 },
    get still() { return reduceMotion() }
  }
}
