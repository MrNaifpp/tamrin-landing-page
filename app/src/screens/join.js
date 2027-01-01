import { useEffect, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { navigate } from '../router.js'
import { done, Icon, OtherLanguage, Spinner } from '../ui.js'
import { BarEdges, useBarColor } from '../chrome.js'
import { counted, NOUNS } from '../format.js'
import { forgetFeed, place } from '../feed.js'
import { useInvite } from '../invite.js'
import { pushState, shouldOfferNow } from '../push.js'
import { useTitle } from '../title.js'
import { NotifySheet } from './notify.js'

/// JoinWorkspaceView — the other end of a shared invite link. On an iPhone
/// with the app the same address opens there; everywhere else it lands here.
///
/// It is often the first page of تمرين a person sees, so it says who invited
/// him to what before it asks him to sign in. A group whose admin lets people
/// in by hand gets the same page with another end: the button sends a request,
/// and the page stays to say where it stands.
export function JoinScreen({ code, session, onSignIn }) {
  useBarColor('.invite-page')
  const invite = useInvite(code)
  const { request, busy } = invite
  const [hears, setHears] = useState(false)
  const [offers, setOffers] = useState(false)
  const listen = () => { pushState().then((state) => setHears(state === 'on')).catch(() => {}) }
  useEffect(listen, [])
  // Without an account the server may keep the group's name to itself. The
  // invitation is still one, and signing in is what opens it.
  const isInvalid = invite.error?.cause?.message === 'Invalid invite link'
  const unnamed = !session && invite.error && !isInvalid
  const preview = unnamed ? { name: t('دعوة إلى تمرين') } : invite.preview
  useTitle(invite.preview ? t`دعوة إلى ${invite.preview.name}` : t('دعوة'))

  const home = () => navigate({ name: 'home' }, { replace: true, direction: 'forward' })
  async function act() {
    if (!session) { onSignIn(); return }
    if (preview.is_member) { home(); return }
    const joined = await invite.join()
    if (!joined) {
      // The one thing left to do here is to wait, and a browser that may not
      // notify him would leave him guessing.
      if (joined === null && shouldOfferNow()) setOffers(true)
      return
    }
    forgetFeed()
    place.toast = done(t`انضممت إلى ${preview.name}`)
    home()
  }

  if (!preview) {
    return html`
      <div class="app is-wide">
        <div class="invite-page" role="main">
          <${BarEdges} foot="rgb(26, 77, 59)" />
          ${!invite.error ? html`<${Spinner} />` : html`
            <div class="invite-main enter">
              <span class="invite-mark"><${Icon.link} /></span>
              <p class="invite-dead">${isInvalid
                ? html`رابط الدعوة غير صالح أو مُبطَل.<br />اطلب رابطًا جديدًا من صاحب التمرين.`
                : invite.error.message}</p>
            </div>
            <footer class="invite-foot">
              ${!isInvalid && html`<button class="card-action" onClick=${invite.read}>إعادة المحاولة</button>`}
              <button class=${isInvalid ? 'card-action' : 'invite-quiet'} onClick=${home}>${session ? t('الرئيسية') : t('تسجيل الدخول')}</button>
            </footer>`}
        </div>
      </div>
    `
  }

  return html`
    <div class="app is-wide">
      <div class="invite-page" role="main">
        <${BarEdges} foot="rgb(26, 77, 59)" />
        ${!session && html`<${OtherLanguage} />`}
        <div class="invite-main enter">
          ${preview.id ? html`<${GroupBadge} id=${preview.id} name=${preview.name} />` : html`<span class="invite-mark"><${Icon.link} /></span>`}
          <h1>${preview.name}</h1>
          <p>${preview.is_member ? t('أنت عضو في هذا التمرين') : preview.owner_name ? t`دعاك ${preview.owner_name} للانضمام` : t('دُعيت للانضمام')}</p>
          ${preview.member_count > 0 && html`<small>${counted(preview.member_count, NOUNS.member)}</small>`}
          <div class="invite-state" aria-live="polite">
            ${request
              ? html`<div class="invite-request change" key=${request}>${request === 'pending'
                  ? html`<strong><${Icon.hourglass} /> طلبك عند المشرف</strong><span>${hears ? t('يوصلك تنبيه أول ما يقبلك المشرف.') : t('افتح نفس الرابط بعدين، وتشوف وين وصل طلبك.')}</span>`
                  : html`<strong>المشرف ما قبل طلبك.</strong>`}</div>`
              : invite.asks && html`<div class="invite-note change" key="asks"><${Icon.clockPerson} /> الانضمام لهذه المجموعة بموافقة المشرف</div>`}
          </div>
        </div>
        <footer class="invite-foot">
          ${invite.trouble && html`<p class="invite-trouble" role="alert">${invite.trouble}</p>`}
          <button class="card-action" disabled=${Boolean(busy)} aria-busy=${busy === 'join'} onClick=${request ? home : act}>
            ${busy === 'join' ? html`<span class="card-spin" aria-label="لحظة…"></span>`
              : html`<span class="change" key=${request ?? 'ask'}>${request ? t('إغلاق')
                  : preview.is_member ? t('فتح التمرين')
                  : !session ? t('سجّل الدخول للانضمام')
                  : invite.asks ? t('اطلب الانضمام') : t('انضمام')}</span>`}
          </button>
          ${request === 'pending'
            ? html`<button class="invite-quiet" disabled=${Boolean(busy)} onClick=${invite.withdraw}>${busy === 'withdraw' ? t('نسحب الطلب…') : t('اسحب الطلب')}</button>`
            : !request && session && !preview.is_member && html`<button class="invite-quiet" onClick=${home}>ليس الآن</button>`}
        </footer>
      </div>
      ${offers && html`<${NotifySheet} message="ننبّهك أول ما يقبلك المشرف، وقبل موعد كل تمرين." onClose=${() => setOffers(false)} onEnabled=${listen} onFailed=${() => {}} />`}
    </div>
  `
}

/// WorkspaceAvatar: the group's first letter on a colour its id decides, so it
/// is the same one everywhere and on every device.
export function GroupBadge({ id, name, size = 64 }) {
  const bytes = (id.replace(/-/g, '').match(/../g) ?? []).map((pair) => parseInt(pair, 16))
  const hue = bytes.reduce((sum, byte) => (sum * 31 + byte) & 0xffff, 0) % 360
  return html`<span class="group-badge" aria-hidden="true" style=${`--size:${size}px;--hue:${hue}`}>${[...name.trim()][0] ?? ''}</span>`
}
