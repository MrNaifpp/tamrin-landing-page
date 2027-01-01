import { lift } from './lift.js'

/// The arithmetic of a portrait, off the page's own thread: the card is still
/// writing itself on screen while this runs.
self.onmessage = ({ data: { id, source, width, height } }) => {
  try {
    const { pixels, face } = lift(source, width, height)
    self.postMessage({ id, pixels, face }, pixels ? [pixels.buffer] : [])
  } catch (failure) {
    self.postMessage({ id, failed: String(failure) })
  }
}
