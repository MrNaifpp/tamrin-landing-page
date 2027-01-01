import { html, useState } from '../../vendor/preact.js'
import { ASSETS, Icon, Over, useModal } from '../ui.js'
import { useDismissible } from '../motion.js'
import { useLayer } from '../router.js'

const SEEN_KEY = 'rating.onboarding.seen'

export function shouldShowRatingOnboarding() {
  try { return localStorage.getItem(SEEN_KEY) !== '1' } catch { return false }
}
function markSeen() {
  try { localStorage.setItem(SEEN_KEY, '1') } catch {}
}

const ONBOARDING = [
  { title: 'ميزة جديدة، تقييم اللاعبين ✨', body: 'الآن يمديك تقييم اللاعبين اللي معك في التمرين.', art: 'film' },
  { title: 'تقييمك مستور 👀', body: 'ما يظهر لك من اللي قيّموك، ولا يظهر لهم من قيّمهم.', art: Icon.eyeSlash },
  { title: 'المقياس تمرينكم', body: 'لا تقارن باللاعبين العالميين، قارن بتمرينكم.', art: Icon.people }
]

/// RatingOnboardingSheet: three cards, once, the first time Home loads with a
/// group behind it (or just before the first rating). A wrong idea here makes
/// wrong numbers, and a number once given cannot be taken out of the average.
export const RatingOnboarding = (props) => html`<${Over}><${Cards} ...${props} /><//>`

function Cards({ onClose }) {
  const [step, setStep] = useState(0)
  const [filmFailed, setFilmFailed] = useState(false)
  const { closing, dismiss } = useDismissible(onClose)
  const card = ONBOARDING[step]
  const last = step === ONBOARDING.length - 1
  const finish = () => { markSeen(); dismiss() }
  const box = useModal(finish)
  useLayer(finish)
  const glyph = card.art === 'film' ? Icon.star : card.art

  return html`
    <div class="onboarding-ground ${closing ? 'is-closing' : ''}">
      <div class="onboarding" ref=${box} tabindex="-1" role="dialog" aria-modal="true" aria-label=${card.title}>
        ${!last && html`<button class="onboarding-skip" onClick=${finish}>تخطٍ</button>`}
        <div class="onboarding-art change" key=${step}>
          ${card.art === 'film' && !filmFailed
            ? html`<video src=${`${ASSETS}media/rating-onboarding.mp4`} autoplay muted loop playsinline onError=${() => setFilmFailed(true)}></video>`
            : html`<span class="onboarding-glyph"><${glyph} /></span>`}
        </div>
        <div class="onboarding-copy change" key=${`copy-${step}`}>
          <h1>${card.title}</h1>
          <p>${card.body}</p>
        </div>
        <div class="onboarding-dots" aria-hidden="true">${ONBOARDING.map((_, i) => html`<span class=${i === step ? 'on' : ''}></span>`)}</div>
        <button class="blue-button" onClick=${() => (last ? finish() : setStep(step + 1))}>${last ? 'تم' : 'التالي'}</button>
      </div>
    </div>
  `
}
