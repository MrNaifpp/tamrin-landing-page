/// Waits until a picture can be drawn on a canvas, and hands it back. Safari
/// calls one loaded, and even decoded, a moment before that, and draws nothing
/// until then: about one visit in two. Nothing drawn is a card without its
/// light, bars without their colour, and a blank photo sent to be made a card.
export async function drawable(image) {
  await image.decode().catch((failure) => { if (!image.naturalWidth) throw failure })
  for (let tries = 1; tries <= 20; tries++) {
    if (draws(image)) return image
    await new Promise((done) => setTimeout(done, 20 * tries))
  }
  throw new Error('nothing was drawn')
}

let paper = null
function draws(image) {
  paper ??= Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d', { willReadFrequently: true })
  paper.clearRect(0, 0, 8, 8)
  paper.drawImage(image, 0, 0, 8, 8)
  try {
    return paper.getImageData(0, 0, 8, 8).data.some((value, i) => i % 4 === 3 && value)
  } catch {
    // From somewhere that does not let it be read: taken at its word.
    paper = null
    return true
  }
}
