import { useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { Sheet } from '../ui.js'
import { Bell } from '../bell.js'
import { useDismissible } from '../motion.js'
import { enable, rememberLater } from '../push.js'

/// NotificationReminderSheet, shown once a registration succeeds: the moment
/// reminders obviously matter. The browser's own question follows the press;
/// closing the sheet any other way counts as «later».
export function NotifySheet({ message = t('ننبّهك إذا فتح التسجيل وقبل موعد التمرين.'), onClose, onEnabled, onFailed }) {
  const { closing, dismiss } = useDismissible(null)
  const [busy, setBusy] = useState(false)

  async function turnOn() {
    setBusy(true)
    try {
      const granted = await enable()
      dismiss(() => { onClose(); if (granted) onEnabled() })
    } catch {
      dismiss(() => { onClose(); onFailed(t('تعذر تفعيل التنبيهات. جرّب من الإعدادات.')) })
    }
  }

  return html`
    <${Sheet} title="" label="لا يفوتك التمرين" onClose=${() => { rememberLater(); onClose() }} closing=${closing} class="notify">
      <${Bell} />
      <h3>لا يفوتك التمرين</h3>
      <p>${message}</p>
      <button class="action action-prominent" disabled=${busy} aria-busy=${busy} onClick=${turnOn}>
        ${busy ? html`<span class="card-spin" aria-label="لحظة…"></span>` : t('تفعيل التنبيهات')}
      </button>
    <//>
  `
}
