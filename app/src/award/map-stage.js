import { drawMap, mapLook } from './map.js'
import { el, fade, layer } from './layers.js'

/// The country, then the dive onto one place, with its name set large
/// (WalkoutMapStage.swift). It draws itself into `box`, which is `w` by `h`, and
/// runs on `above` and `below` it where there is more of the page to fill. With
/// no `place` there is the country alone.
export function mapStage(box, { w, h, above = 0, below = 0 }, place, line) {
  const ratio = Math.min(2, globalThis.devicePixelRatio || 1), frame = { w, h: h * 0.6 }
  const canvas = el('walkout-map', box, 'canvas'), paint = canvas.getContext('2d'), map = layer(canvas)
  canvas.width = Math.round(w * ratio)
  canvas.height = Math.round((h + above + below) * ratio)
  Object.assign(canvas.style, { top: `${-above}px`, height: `${h + above + below}px`, transformOrigin: `50% ${above + h * 0.43}px` })
  const words = place && el('walkout-place', box), label = words && layer(words)
  if (words) {
    const name = el('walkout-place-name', words)
    name.textContent = place.title
    name.style.fontSize = `${Math.min(56, w * 0.14)}px`
    if (place.subtitle) el('walkout-place-region', words).textContent = place.subtitle
  }

  let zoomed = null
  return {
    draw(t) {
      const on = t < line.mapEnd, { opacity, scale, blur } = mapLook(line.mapAppear(t), line.mapDissolve(t))
      const zoom = place ? line.mapZoom(t) : 0
      if (on && zoomed !== zoom) { drawMap(paint, place, frame, ratio, zoom, above + h * 0.13); zoomed = zoom }
      map({ display: on ? '' : 'none', opacity: fade(opacity), transform: `scale(${scale.toFixed(4)})`, filter: blur > 0.05 ? `blur(${blur.toFixed(1)}px)` : 'none' })
      if (!words) return
      const arrive = line.labelAppear(t), leave = line.mapDissolve(t), away = 1 - arrive
      label({
        display: on && arrive > 0 ? '' : 'none', opacity: fade(arrive * (1 - leave)),
        transform: `translateY(${(14 * away).toFixed(1)}px) scale(${(1 + 0.06 * leave).toFixed(4)})`,
        filter: away + leave > 0.01 ? `blur(${(6 * away + 12 * leave).toFixed(1)}px)` : 'none'
      })
    }
  }
}
