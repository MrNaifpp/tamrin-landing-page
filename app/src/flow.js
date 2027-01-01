import { html } from '../vendor/preact.js'
import { MistEdges } from './chrome.js'

/// A page standing as one step of a longer flow (FlowStep.swift): which step it
/// is and what happens at the end of it. `step` is { number, count, isOptional,
/// leave, finished }. Such a page has no way out of its own. It shows the
/// flow's, and only where the flow allows one. `finished` is awaited with the
/// page's button still busy, so nothing flashes between one step and the next.

/// Which step he is on. A flow of one step has nothing to count.
export const FlowDots = ({ step }) => step.count > 1 && html`
  <div class="flow-dots" role="img" aria-label=${`الخطوة ${step.number} من ${step.count}`}>
    ${Array.from({ length: step.count }, (_, i) => html`<i key=${i} class=${i + 1 === step.number ? 'is-on' : ''}></i>`)}
  </div>
`

/// What every one of these steps stands on: the page it came over, far out of
/// focus.
export const FlowGround = () => html`
  <div class="flow-ground"></div>
  <${MistEdges} shares=${[0.48, 0.24]} />
`

export const FlowLater = ({ onClick, children = 'بعدين' }) => html`<button class="flow-later" onClick=${onClick}>${children}</button>`
