import { useLayoutEffect, useRef, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { requestOtp, verifyOtp } from '../api.js'
import { asciiDigits } from '../format.js'
import { APP_STORE_URL } from '../config.js'
import { BarEdges, useBarColor } from '../chrome.js'
import { useLayer } from '../router.js'
import { withTransition } from '../motion.js'
import { isInstalled } from '../install.js'
import { say, useTitle } from '../title.js'
import { holdKeyboard, Icon, OtherLanguage, useClock, useWide } from '../ui.js'

/// A code that is on its way, `{ email, at }`. He leaves for his mail to read
/// it, and a phone may let go of the page meanwhile: it opens again where he
/// left it. A site on the home screen keeps nothing of a tab, so there it is
/// written down for longer than one.
const WAITS = 'tamrin.code', LASTS = 15 * 60_000
const shelf = () => (isInstalled ? localStorage : sessionStorage)
function codeSent() {
  try {
    const sent = JSON.parse(shelf().getItem(WAITS))
    return sent && Date.now() - sent.at < LASTS ? sent : null
  } catch { return null }
}
function keepCode(sent) { try { sent ? shelf().setItem(WAITS, JSON.stringify(sent)) : shelf().removeItem(WAITS) } catch {} }

/// The app's three sign-in screens, in order: LoginOnbord, LoginView, then
/// LoginOTPView. On a computer the first two stand side by side.
///
/// Apple sign-in is the one control that cannot cross over: it needs a web
/// Service ID on the Supabase project that the app has never had, so its place
/// carries the download link instead.
///
/// Whoever followed a link before signing in keeps it in the address bar, and
/// entering the code lands him on it. `onLeave` is the way back to an invite.
export function LoginScreen({ route, onLeave }) {
  useBarColor('.auth')
  const wide = useWide()
  const [sent, setSent] = useState(codeSent)
  const [step, setStep] = useState(sent ? 'code' : 'welcome')
  const [email, setEmail] = useState(sent?.email ?? '')
  const send = (next) => { keepCode(next); setSent(next) }
  const at = wide && step === 'welcome' ? 'email' : step
  useTitle(at === 'code' ? t('رمز التفعيل') : t('تسجيل الدخول'))
  const go = (to, direction) => withTransition(direction, () => setStep(to))
  const bound = { event: t('سجّل دخولك، ونفتح لك الموعد اللي وصلك رابطه.'), join: t('سجّل دخولك، ونكمّل انضمامك بعدها.') }[route.name]

  const hero = html`
    <div class="auth-hero">
      <div class="auth-balls" aria-hidden="true">
        <span class="ball" style="font-size:54px;left:22%;top:${wide ? 52 : 34}%">⚽</span>
        <span class="ball" style="font-size:46px;left:48%;top:${wide ? 30 : 24}%">🎾</span>
        <span class="ball" style="font-size:50px;left:28%;top:${wide ? 88 : 50}%">🏀</span>
        <span class="ball" style="font-size:52px;left:78%;top:${wide ? 42 : 30}%">🏃</span>
        <span class="ball" style="font-size:48px;left:74%;top:${wide ? 84 : 54}%">🚴</span>
      </div>
      <div class="auth-copy">
        <div class="kicker">تمريــن</div>
        <h1>تجربــة مثاليـــة<br />لإدارة التماريـن<br />تبـدأ <span>مـن هنـــا</span></h1>
        ${wide && html`<p>أنشئ وسجِّل في التمارين بطريقة رائعة، وادفع أو اجمع القطة بسهولة.</p>`}
      </div>
    </div>
  `
  const viaApp = html`
    <a class="auth-button is-light" href=${APP_STORE_URL} target="_blank" rel="noopener">تسجيل الدخول عبر Apple في التطبيق</a>
  `

  return html`
    <div class="app is-wide">
      <div class="auth ${wide ? 'is-beside' : ''}" role="main">
        ${at !== 'code' && html`<${OtherLanguage} />`}
        ${at === 'welcome' ? html`
          ${onLeave && html`<${Layer} close=${onLeave} />`}
          <${BarEdges} top="rgb(218, 240, 226)" />
          ${hero}
          <div class="auth-foot">
            <p>${bound ?? t('أنشئ وسجِّل في التمارين بطريقة رائعة، وادفع أو اجمع القطة بسهولة.')}</p>
            <button class="auth-button" onClick=${() => { holdKeyboard('email'); go('email', 'forward') }}>سجل بالبريد الالكتروني</button>
            ${viaApp}
          </div>`
        : html`
          ${wide && hero}
          <div class="auth-side">
            ${at === 'email'
              ? html`<${EmailStep} key="email" email=${email} onEmail=${setEmail} bound=${bound} below=${wide && viaApp}
                                   onBack=${!wide ? () => go('welcome', 'back') : onLeave} onSent=${() => { send({ email: email.trim(), at: Date.now() }); go('code', 'forward') }} />`
              : html`<${CodeStep} key="code" sent=${sent} onSent=${send} onBack=${() => { keepCode(null); go('email', 'back') }} />`}
          </div>`}
      </div>
    </div>
  `
}

/// A step the browser's own back button leaves.
function Layer({ close }) { useLayer(close); return null }

function EmailStep({ email, onEmail, bound, below, onBack, onSent }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const field = useRef(null)
  const isValid = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email.trim())
  useLayoutEffect(() => { field.current?.focus({ preventScroll: true }) }, [])

  async function send(event) {
    event.preventDefault()
    if (!isValid || busy) return
    holdKeyboard('numeric')
    setBusy(true)
    setError(null)
    try {
      await requestOtp(email.trim())
      onSent()
    } catch (failure) {
      setError(failure.message)
      field.current?.focus({ preventScroll: true })
    }
    setBusy(false)
  }

  return html`
    <form class="auth-page" onSubmit=${send} novalidate>
      ${onBack && html`<${Layer} close=${onBack} /><button type="button" class="auth-back" onClick=${onBack} aria-label="رجوع"><${Icon.back} /></button>`}
      <div class="auth-person"><${Icon.person} /></div>
      <h1>سجـل بالبريـد الالكتروني</h1>
      <p>${bound ?? t('سجـل أو أنشئ حسابك بالبريـد الالكتروني')}</p>
      <input class="auth-field" ref=${field} type="email" dir="ltr" name="email" inputmode="email" autocomplete="email" autocapitalize="none"
             spellcheck="false" enterkeyhint="send" aria-label="البريد الإلكتروني" placeholder="example@example.com" value=${email}
             onInput=${(event) => { setError(null); onEmail(event.target.value) }} />
      ${error && html`<div class="auth-error" role="alert">${error}</div>`}
      <button class="auth-button" disabled=${!isValid || busy} aria-busy=${busy}>${busy ? html`<span class="card-spin" aria-label="نرسل الرمز…"></span>` : t('التالي')}</button>
      ${below}
    </form>
  `
}

const DIGITS = 6
/// How long the mail server makes a person wait between two codes.
const AGAIN = 60

function CodeStep({ sent: { email, at }, onSent, onBack }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [resent, setResent] = useState(false)
  const left = Math.min(AGAIN, Math.ceil((at - useClock()) / 1000) + AGAIN)
  const field = useRef(null), live = useRef(true)
  useLayoutEffect(() => { field.current?.focus({ preventScroll: true }); return () => { live.current = false } }, [])

  // The last digit sends it, as on the phone; the button is for whoever looks
  // for one.
  const type = (value) => {
    const digits = asciiDigits(value).replace(/\D/g, '').slice(0, DIGITS)
    setCode(digits)
    setError(null)
    if (digits.length === DIGITS && digits !== code) verify(digits)
  }
  async function verify(digits) {
    if (busy || digits.length < DIGITS) return
    setBusy(true)
    setError(null)
    try {
      await verifyOtp(email, digits)
      keepCode(null)
    } catch (failure) {
      if (!live.current) return
      setError(failure.message)
      setCode('')
      setBusy(false)
      requestAnimationFrame(() => field.current?.focus({ preventScroll: true }))
    }
  }
  async function again() {
    setError(null)
    setResent(false)
    onSent({ email, at: Date.now() })
    try {
      await requestOtp(email)
      if (!live.current) return
      setResent(true)
      say(t('أرسلنا رمزًا جديدًا'))
    } catch (failure) {
      if (!live.current) return
      // The one he has is as good as it was. Sent too soon, the server says
      // how long is left.
      setError(failure.message)
      onSent({ email, at: Date.now() - (AGAIN - Number(/\d+/.exec(failure.message)?.[0] ?? 0)) * 1000 })
    }
    field.current?.focus({ preventScroll: true })
  }

  return html`
    <form class="auth-page" onSubmit=${(event) => { event.preventDefault(); verify(code) }}>
      <${Layer} close=${onBack} />
      <button type="button" class="auth-back" onClick=${onBack} aria-label="غيّر البريد"><${Icon.back} /></button>
      <h1 class="is-large">ادخل رمز التفعيل</h1>
      <p>أرسلنا لك رمز تفعيل على بريدك</p>
      <p class="auth-address" dir="ltr">${email}</p>
      <div class="otp ${busy ? 'is-busy' : ''} ${error ? 'is-wrong' : ''}" dir="ltr">
        <input ref=${field} inputmode="numeric" autocomplete="one-time-code" name="code" aria-label=${t`رمز التفعيل، ${DIGITS} أرقام`}
               value=${code} readonly=${busy} onInput=${(event) => { type(event.target.value); event.target.value = asciiDigits(event.target.value).replace(/\D/g, '').slice(0, DIGITS) }} />
        ${Array.from({ length: DIGITS }, (_, slot) => html`
          <span key=${slot} class="otp-slot ${slot === code.length ? 'is-next' : ''}" aria-hidden="true">${code[slot] ?? html`<i></i>`}</span>`)}
      </div>
      <div class="auth-error" role="alert">${error}</div>
      <button class="auth-button" disabled=${code.length < DIGITS || busy} aria-busy=${busy}>${busy ? html`<span class="card-spin" aria-label="نتحقق…"></span>` : t('التالي')}</button>
      <div class="auth-again">
        ${resent && html`<span>أرسلنا رمزًا جديدًا.</span>`}
        ${left > 0
          ? html`<span>إعادة إرسال الرمز بعد <b dir="ltr">${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</b></span>`
          : html`<button type="button" disabled=${busy} onClick=${again}>إعادة إرسال الرمز</button>`}
      </div>
    </form>
  `
}
