import { useState } from '../../vendor/preact.js'
import { html, t, word } from '../words.js'
import { updateProfile } from '../api.js'
import { POSITIONS, Toast } from '../ui.js'
import { useBarColor } from '../chrome.js'
import { AvatarPicker } from '../avatar-picker.js'
import { putUp } from '../avatar.js'
import { click } from '../haptics.js'
import { useTitle } from '../title.js'

/// SignupView: a first sign-in has an auth user but no row in public.users,
/// and every roster reads its name from there. His picture, his name and where
/// he plays; where he is from and his card wait for him on his profile.
export function ProfileSetupScreen({ session, onSaved }) {
  useBarColor('.settings-page')
  const user = session.user
  const [name, setName] = useState(user.user_metadata?.full_name ?? '')
  const [position, setPosition] = useState('وسط')
  const [photo, setPhoto] = useState({ kind: 'none', url: null })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [toast, setToast] = useState(null)
  const trimmed = name.trim()
  useTitle(t('كمّل ملفك الشخصي'))

  async function submit(event) {
    event.preventDefault()
    if (!trimmed || busy) return
    setBusy(true)
    setError(null)
    try {
      await updateProfile(user.id, { name: trimmed, postion: position })
      // A picture that does not get through should not keep him at the door: it
      // can be added from his profile.
      if (photo.jpeg) await putUp(session, photo.jpeg).catch(() => {})
      await onSaved()
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
    }
  }

  return html`
    <div class="app is-wide">
      <div class="settings-page setup">
        <form class="setup-form enter" onSubmit=${submit}>
          <h1>كمــل ملفـك الشخـصي</h1>
          <p>هذا اللي يشوفه أصحابك في قائمة التمرين.</p>
          <${AvatarPicker} name=${trimmed} photo=${photo} size=${112}
                           onPhoto=${(next) => setPhoto(next.jpeg ? next : { kind: 'none', url: null })}
                           onUnreadable=${() => setToast(t('تعذّر فتح الصورة. جرّب صورة ثانية.'))} />
          <div>
            <label class="field-label" for="name">اسـم الكريـم</label>
            <input id="name" class="text-field" value=${name} placeholder="الاسم" autocomplete="name" maxlength="60" enterkeyhint="done"
                   onInput=${(event) => setName(event.target.value)} />
          </div>
          <div>
            <span class="field-label" id="setup-position">مركزك في الملعب</span>
            <div class="position-grid" role="group" aria-labelledby="setup-position">
              ${POSITIONS.map((each) => html`
                <button type="button" class="chip" key=${each} aria-pressed=${position === each} onClick=${() => { click(); setPosition(each) }}>${word(each)}</button>`)}
            </div>
          </div>
          ${error && html`<div class="notice notice-error" role="alert">${error}</div>`}
          <button class="solid-button" disabled=${!trimmed || busy} aria-busy=${busy}>${busy ? html`<span class="card-spin" aria-label="نحفظ…"></span>` : t('التالي')}</button>
        </form>
      </div>
      ${toast && html`<${Toast} text=${toast} onDone=${() => setToast(null)} />`}
    </div>
  `
}
