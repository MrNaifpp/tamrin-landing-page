import { useEffect, useRef } from '../vendor/preact.js'
import { html } from './words.js'
import { reduceMotion } from './motion.js'

/// NotificationBell, drawn by the same numbers as on the phone. Its opening is
/// a projected circle: tilting the bell changes how deep that looks, and how
/// much of the swinging clapper the front lip covers.
export function Bell() {
  const canvas = useRef(null)
  useEffect(() => {
    const node = canvas.current
    const context = node.getContext('2d')
    const isStill = reduceMotion()
    const start = performance.now()
    let frame = 0, width = 0, height = 0

    const paint = (now) => {
      const phase = isStill ? 0 : ((now - start) / 1000) * 2 * Math.PI / 4.6
      const swing = 0.32 * Math.sin(phase * 2 + 0.45) * (0.65 + 0.35 * Math.cos(phase))
      const tilt = 0.13 + 0.25 * Math.cos(phase * 2 - 0.7)
      const scale = Math.min(1.08, width / 310, height / 265)
      const dots = node.width / width
      context.setTransform(dots, 0, 0, dots, 0, 0)
      context.clearRect(0, 0, width, height)
      context.translate(width / 2, height / 2 + 8 * scale * Math.sin(phase))
      context.scale(scale, scale)
      context.translate(0, -72)
      context.rotate(swing)
      context.translate(0, 72)
      draw(context, tilt, swing, phase)
      if (!isStill) frame = requestAnimationFrame(paint)
    }
    const measure = new ResizeObserver(() => {
      width = node.clientWidth
      height = node.clientHeight
      const dots = Math.min(devicePixelRatio || 1, 3)
      node.width = Math.round(width * dots)
      node.height = Math.round(height * dots)
      cancelAnimationFrame(frame)
      if (width && height) paint(performance.now())
    })
    measure.observe(node)
    return () => { measure.disconnect(); cancelAnimationFrame(frame) }
  }, [])
  return html`<canvas class="bell" ref=${canvas} aria-hidden="true"></canvas>`
}

const gray = (white, alpha = 1) => `rgba(${Math.round(white * 255)},${Math.round(white * 255)},${Math.round(white * 255)},${alpha})`

function draw(context, tilt, swing, phase) {
  const lip = 61 * Math.cos(tilt)
  const depth = 92 * Math.sin(tilt)
  const top = -76 * Math.cos(tilt)
  const light = -18 + 52 * swing
  const radial = (x, y, from, to, colors) => shade(context.createRadialGradient(x, y, from, x, y, to), colors)
  const linear = (x0, y0, x1, y1, colors) => shade(context.createLinearGradient(x0, y0, x1, y1), colors)
  const oval = (x, y, across, down, fill) => {
    context.beginPath()
    context.ellipse(x, y, across, Math.abs(down), 0, 0, 2 * Math.PI)
    context.fillStyle = fill
    context.fill()
  }

  oval(0, top - 2.5, 14, 12.5, radial(-4, top - 12, 1, 20, [gray(1), gray(0.46)]))
  if (depth > 0) oval(0, lip, 92, depth, linear(-4, lip - depth, 6, lip + depth, [gray(0.2), gray(0.36), gray(0.52)]))

  // The clapper lags behind the shell and hangs from a pivot inside it.
  const lag = -swing + 0.19 * Math.sin(2 * phase - 0.9)
  const ball = [85 * Math.sin(lag), lip - 77 + 85 * Math.cos(lag) - 23 * Math.sin(tilt)]
  context.beginPath()
  context.moveTo(0, lip - 77)
  context.lineTo(...ball)
  context.strokeStyle = gray(0.54)
  context.lineWidth = 10
  context.stroke()
  oval(ball[0], ball[1], 25, 25, radial(ball[0] - 5, ball[1] + 14, 1, 42, [gray(0.81), gray(0.61), gray(0.32)]))

  const shell = new Path2D()
  shell.moveTo(-92, lip)
  shell.bezierCurveTo(-90, lip - 24, -70, lip - 24, -65, 5)
  shell.bezierCurveTo(-58, top + 30, -38, top, 0, top)
  shell.bezierCurveTo(38, top, 58, top + 30, 65, 5)
  shell.bezierCurveTo(70, lip - 24, 90, lip - 24, 92, lip)
  shell.bezierCurveTo(92, lip - 0.5523 * depth, 50.81, lip - depth, 0, lip - depth)
  shell.bezierCurveTo(-50.81, lip - depth, -92, lip - 0.5523 * depth, -92, lip)
  shell.closePath()
  for (const fill of [
    radial(light, top + 25, 2, 147, [gray(1), gray(0.85), gray(0.64), gray(0.48)]),
    linear(-77, 0, 75, 0, [gray(1, 0.38), gray(1, 0), gray(0, 0.06), gray(1, 0.34)]),
    linear(0, lip - depth - 27, 0, lip - depth, [gray(1, 0), gray(1, 0.29), gray(1, 0.08)])
  ]) {
    context.fillStyle = fill
    context.fill(shell)
  }
}

const shade = (gradient, colors) => {
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color))
  return gradient
}
