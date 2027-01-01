/// When everything happens in the winner's reveal, in seconds: WalkoutTimeline
/// and AwardReveal (MatchAwardWalkoutView.swift, MatchAwardCardStage.swift),
/// kept to the number. Every layer is a function of the time and nothing else,
/// so a replay and a still frame are only a different time.

export const clamp = (x) => Math.min(1, Math.max(0, x))
export const between = (t, a, b) => clamp((t - a) / Math.max(b - a, 0.0001))
export const lerp = (a, b, k) => a + (b - a) * k
export const smooth = (x) => { const k = clamp(x); return k * k * (3 - 2 * k) }
const out3 = (x) => 1 - (1 - clamp(x)) ** 3
export const out4 = (x) => 1 - (1 - clamp(x)) ** 4

// ── The whole of it ───────────────────────────────────────────────────────

/// About fourteen seconds with a map: the country with his place lit on it,
/// held long enough to be found, then the dive, slow at first and quicker all
/// the way in; his position; his rating; and the light. A beat with nothing to
/// say is left out.
export function timeline({ hasMap, hasPosition, hasRating }) {
  const base = hasMap ? 7.9 : 0.8
  const positionEnd = hasPosition ? base + 1.5 : base
  const ratingEnd = hasRating ? positionEnd + 1.7 : positionEnd
  const light = ratingEnd + 0.1
  return {
    hasMap, hasPosition, hasRating,
    /// The camera arrives, and the hand feels it.
    arrival: 6.3, mapEnd: 7.9,
    mapAppear: (t) => between(t, 0.4, 0.65),
    mapZoom: (t) => between(t, 1.6, 6.4) ** 2.4,
    mapDissolve: (t) => smooth(between(t, 7.4, 7.9)),
    labelAppear: (t) => out4(between(t, 5.8, 6.3)),
    position: { from: base, in: base + 0.45, out: base + 1.15, to: positionEnd },
    rating: { from: positionEnd, in: positionEnd + 0.6, out: positionEnd + 1.3, to: ratingEnd },
    light,
    /// The cheers come in and replay is offered.
    settled: light + reveal.settled,
    /// The frame a result already watched opens on.
    rest: light + reveal.rest
  }
}

// ── The card's own part, counted from its light ───────────────────────────

/// The light comes from over the page and falls. His card is already standing
/// there, unlit, and is first seen by what it stops. The light climbs with
/// each heartbeat. The card's arrow answers it, two lines rising behind him
/// until they meet over his head, and at that moment the light comes down over
/// the card: his face, then his name and his numbers.
const BEATS = [0.30, 0.74, 1.09, 1.37, 1.59, 1.76]
const LIT = 1.95, LIT_THROUGH = 2.80, LETTERS = 2.45, LETTERS_IN = 2.95, LANDED = 3.05, ARROW = 0.90
/// What the light sinks to once he has been seen.
const CALM = 0.44

export const reveal = {
  beats: BEATS, lit: LIT, litThrough: LIT_THROUGH, landed: LANDED, settled: 3.45, rest: 5.2,

  /// How much light there is, 0…1 and a breath over. `breath` is where in its
  /// slow breathing it is, -1…1, for whoever keeps that going by other means.
  light(t, breath = Math.sin(((t - LANDED) / 6.5) * 2 * Math.PI)) {
    if (t <= 0) return 0
    let level = 0.18 * out3(t / 0.6)
    for (const beat of BEATS) {
      const since = t - beat
      if (since <= 0) break
      level += (0.82 / BEATS.length) * out3(since / 0.34)
      level += 0.07 * Math.exp(-since / 0.16) * (1 - Math.exp(-since / 0.03))
    }
    const since = t - LIT
    if (since > 0) {
      level += 0.08 * Math.exp(-since / 0.3) * (1 - Math.exp(-since / 0.05))
      level *= 1 + (CALM - 1) * smooth(since / 2.1)
    }
    const resting = t - LANDED
    return resting > 0 ? level * (1 + 0.07 * breath * smooth(resting / 2)) : level
  },

  /// How far the page behind goes down for it. Most of it comes back.
  dim: (t) => 0.62 * smooth(t / 0.7) - 0.36 * smooth((t - LIT) / 2.1),
  /// What gets round the card: tight and bright while the card is dark, and
  /// what is left of it later is the halo's to carry.
  rim: (t, level) => level * (1 - 0.45 * smooth((t - LIT) / 1.8)),
  halo: (t) => smooth((t - LIT) / 1.6),
  /// The light standing in front of the card drains off it as he comes out.
  haze: (t, level) => level * (1 - 0.62 * smooth((t - 0.75) / 1.05)),
  /// The thin line of it along the top of him.
  edge: (t, level) => level * smooth((t - 0.25) / 0.9),
  arrow(t) { const k = clamp((t - ARROW) / (LIT - ARROW)); return k * k * (2.2 - 1.2 * k) },
  /// How far down the card the light has come.
  front(t) { const k = clamp((t - LIT) / (LIT_THROUGH - LIT)); return -0.05 + 1.45 * (k * k * (3 - 2 * k) * 0.6 + k * 0.4) },
  /// The face is a little too bright as the light reaches it.
  glare: (t) => (t < LIT ? 0 : 0.42 * Math.exp(-(t - LIT) / 0.42)),
  letters: (t) => smooth((t - LETTERS) / (LETTERS_IN - LETTERS)),
  /// It waits a step back, leans in while the light climbs, and comes forward
  /// as it is lit, just past its place and onto it.
  scale(t) {
    const waiting = 0.82 + 0.05 * smooth(t / LIT)
    const x = clamp((t - LIT) / (LANDED - LIT)) - 1, back = 1.35
    return waiting + (1 - waiting) * (1 + (back + 1) * x * x * x + back * x * x)
  },
  /// Tipped back until it is lit, like something standing in the dark.
  tilt: (t) => 7 * (1 - out3((t - LIT) / (LANDED - LIT)))
}
