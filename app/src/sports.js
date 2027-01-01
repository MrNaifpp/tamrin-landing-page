import { t } from './words.js'
/// Football and volleyball: their positions, the six things a player is rated
/// on in each, and how six numbers become one. PlayerRating.swift, kept to the
/// letter, because the server computes the same Overall and the two must agree.

export const RATING_SPORTS = {
  soccer: {
    key: 'soccer',
    title: t('كرة القدم'),
    positionPrompt: t('مركزك في الملعب'),
    positions: ['حارس', 'دفاع', 'وسط', 'هجوم'],
    fallback: 'دفاع',
    attributes: [
      { key: 'pace', title: t('السرعة'), card: t('السرعــة'), prompt: t('كم ينطلق ويسبق اللي حوله؟') },
      { key: 'passing', title: t('التمرير'), card: t('التمريــر'), prompt: t('كم تمريراته توصل وتفتح اللعب؟') },
      { key: 'shooting', title: t('التسديد'), card: t('التسديــد'), prompt: t('كم تسديداته تصير أهداف؟') },
      { key: 'stamina', title: t('اللياقة'), card: t('اللياقــة'), prompt: t('كم يكمّل التمرين بنفس المستوى؟') },
      { key: 'defending', title: t('الدفاع'), card: t('الدفــاع'), prompt: t('كم يقطع الكرة ويغلق الفراغات؟') },
      { key: 'awareness', title: t('الوعي الكروي'), card: t('وعي كروي'), prompt: t('كم يقرأ اللعب ويختار القرار الصح؟') }
    ],
    /// Three columns of two, left to right, as the card letters them.
    columns: [['shooting', 'awareness'], ['passing', 'defending'], ['pace', 'stamina']]
  },
  volleyball: {
    key: 'volleyball',
    title: t('الكرة الطائرة'),
    positionPrompt: t('مركزك في الطائرة'),
    positions: ['معدّ', 'مستقبل', 'ضارب يسار', 'ضارب يمين', 'صادّ', 'ليبرو'],
    fallback: 'ضارب يسار',
    attributes: [
      { key: 'receiving', title: t('الاستقبال'), card: t('الاستقبال'), prompt: t('كم يستقبل الإرسال والضربات ويرفعها نظيفة؟') },
      { key: 'setting', title: t('الإعداد'), card: t('الإعــداد'), prompt: t('كم إعداده يوصل للضارب في المكان الصح؟') },
      { key: 'attacking', title: t('الهجوم'), card: t('الهجــوم'), prompt: t('كم ضرباته تنهي النقطة؟') },
      { key: 'blocking', title: t('الصد'), card: t('الصــد'), prompt: t('كم يقفل الشبكة ويرد الضربات؟') },
      { key: 'serving', title: t('الإرسال'), card: t('الإرســال'), prompt: t('كم إرساله يدخل ويصعّب الاستقبال؟') },
      { key: 'awareness', title: t('الوعي'), card: t('الوعــي'), prompt: t('كم يقرأ الملعب ويختار القرار الصح؟') }
    ],
    columns: [['attacking', 'awareness'], ['setting', 'blocking'], ['receiving', 'serving']]
  }
}

export const RATED_SPORTS = Object.keys(RATING_SPORTS)
export const isRated = (sport) => Boolean(RATING_SPORTS[sport])

/// The sport a position belongs to, or null for one neither sport offers.
export const sportOfPosition = (position) =>
  RATED_SPORTS.find((key) => RATING_SPORTS[key].positions.includes(String(position ?? '').trim())) ?? null

/// The position itself when this sport offers it, else null: a football
/// position never weighs a volleyball rating.
export const exactPosition = (position, sport) => {
  const trimmed = String(position ?? '').trim()
  return RATING_SPORTS[sport]?.positions.includes(trimmed) ? trimmed : null
}

/// Whole percentages that add up to 100, as the migrations hold them
/// (player_rating_overall, volleyball_rating_overall).
const WEIGHTS = {
  'وسط': { passing: 30, awareness: 20, shooting: 15, stamina: 15, defending: 10, pace: 10 },
  'هجوم': { shooting: 30, awareness: 20, passing: 15, stamina: 15, defending: 10, pace: 10 },
  'حارس': { defending: 35, awareness: 25, stamina: 15, passing: 10, pace: 10, shooting: 5 },
  'دفاع': { defending: 30, awareness: 20, passing: 15, stamina: 15, shooting: 10, pace: 10 },
  'معدّ': { setting: 35, awareness: 25, serving: 15, receiving: 10, blocking: 10, attacking: 5 },
  'مستقبل': { receiving: 30, awareness: 20, attacking: 15, serving: 15, blocking: 10, setting: 10 },
  'ضارب يسار': { attacking: 30, awareness: 20, receiving: 15, serving: 15, blocking: 10, setting: 10 },
  'ضارب يمين': { attacking: 30, awareness: 20, blocking: 15, serving: 15, receiving: 10, setting: 10 },
  'صادّ': { blocking: 30, awareness: 20, attacking: 15, serving: 15, receiving: 10, setting: 10 },
  'ليبرو': { receiving: 40, awareness: 25, setting: 20, attacking: 5, blocking: 5, serving: 5 }
}

/// Where an unrated attribute starts.
export const NEUTRAL = 50
export const neutralScores = (sport) =>
  Object.fromEntries(RATING_SPORTS[sport].attributes.map(({ key }) => [key, NEUTRAL]))

/// Integers all the way, halves up, the way Postgres rounds them.
export function overallFor(scores, position, sport = sportOfPosition(position) ?? 'soccer') {
  const weights = WEIGHTS[exactPosition(position, sport) ?? RATING_SPORTS[sport].fallback]
  const hundredths = RATING_SPORTS[sport].attributes
    .reduce((sum, { key }) => sum + Math.round(scores?.[key] ?? NEUTRAL) * weights[key], 0)
  return Math.floor((hundredths + 50) / 100)
}

// ── What a number says ────────────────────────────────────────────────────

/// RatingBand: the word a number falls under, and its colour on light and on
/// dark. One scale from red to a very deep green.
const BANDS = [
  { from: 0, label: t('سيء جدًا'), light: 0xc23b34, dark: 0xee6a61 },
  { from: 50, label: t('سيء'), light: 0xd2672f, dark: 0xee8e57 },
  { from: 65, label: t('مقبول'), light: 0xc4922a, dark: 0xe2b652 },
  { from: 75, label: t('ممتاز'), light: 0x5f9446, dark: 0x8cbb74 },
  { from: 85, label: t('ممتاز جدًا'), light: 0x2f7a3c, dark: 0x62b06c },
  { from: 95, label: t('خارق'), light: 0x14502f, dark: 0x2f9262 }
]
const bandOf = (value) => BANDS.filter((band) => value >= band.from).pop() ?? BANDS[0]
export const bandLabel = (value) => bandOf(value).label
export const bandRank = (value) => BANDS.indexOf(bandOf(value))
/// What is written on a band's colour: white on the red and the two deep
/// greens, and on a dark ground only on the deepest.
export const bandInk = (value, tone = 'dark') =>
  (tone === 'dark' ? [5] : [0, 4, 5]).includes(bandRank(value)) ? '#fff' : '#141414'

const channels = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
/// The band's own colour, mixed with its neighbour's for three points either
/// side of the line between them, so a number never jumps colour.
export function bandColor(value, tone = 'dark') {
  for (let i = 1; i < BANDS.length; i++) {
    const t = (value - (BANDS[i].from - 0.5 - 3)) / 6
    if (t <= 0 || t >= 1) continue
    const s = t * t * (3 - 2 * t)
    const a = channels(BANDS[i - 1][tone]), b = channels(BANDS[i][tone])
    return `rgb(${a.map((c, k) => Math.round(c + (b[k] - c) * s)).join(', ')})`
  }
  return `rgb(${channels(bandOf(value)[tone]).join(', ')})`
}

/// RatingOutlier: a rating far from what everyone else gave the same player.
/// It says which side and never how far, or it would be a way to read the
/// average the sheet is keeping locked.
export function outlierOf(overall, summary) {
  const average = summary?.average?.overall
  if (average == null) return null
  const mine = summary.has_rated ? 1 : 0
  const others = (summary.ratings_count ?? 0) - mine
  if (others < 3) return null
  const total = average * summary.ratings_count - (mine ? summary.mine?.overall ?? average : 0)
  const difference = overall - total / others
  if (difference <= -15) return { title: t('خاف الله في الرجال'), message: t('تقييمك أقل بكثير من متوسط تقييمات زملائه.') }
  if (difference >= 15) return { title: t('خلّك حقّاني'), message: t('تقييمك أعلى بكثير من متوسط تقييمات زملائه.') }
  return null
}

// ── Position colours, on a pitch and in tags ──────────────────────────────

export const POSITION_TINTS = {
  'هجوم': 'rgb(107, 199, 89)',
  'وسط': 'rgb(242, 184, 51)',
  'دفاع': 'rgb(222, 82, 69)',
  'حارس': 'rgb(74, 140, 230)',
  'معدّ': 'rgb(242, 184, 51)',
  'مستقبل': 'rgb(74, 140, 230)',
  'ضارب يسار': 'rgb(107, 199, 89)',
  'ضارب يمين': 'rgb(107, 199, 89)',
  'صادّ': 'rgb(222, 82, 69)',
  'ليبرو': 'rgb(158, 115, 224)'
}
