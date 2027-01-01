import { useEffect, useState } from '../../vendor/preact.js'
import { html, LANGUAGES, language, speak, t } from '../words.js'
import { deleteAccount, signOut } from '../api.js'
import { pushState, enable, disable } from '../push.js'
import { goBack, href } from '../router.js'
import { Icon, Menu, Toast } from '../ui.js'
import { useBarColor } from '../chrome.js'
import { hapticsAvailable, hapticsOn, setHaptics, click } from '../haptics.js'
import { forgetAlbum, forgetPictures } from '../card/album.js'
import { portraits } from '../card/service.js'
import { erasePicture } from '../avatar.js'
import { useInstall, isInstalled, isOnApple } from '../install.js'
import { APP_STORE_URL } from '../config.js'
import { useTitle } from '../title.js'
import { ConfirmSheet } from './confirm.js'

/// «الإعدادات»: AppSettingsView. How the site behaves on this device, and the
/// two ways out of the account. Every row does something: one that this
/// browser cannot do is not shown.
export function AppSettingsScreen({ session }) {
  useBarColor('.settings-page')
  useTitle(t('الإعدادات'))
  const user = session.user.id
  // null while the browser is being asked.
  const [push, setPush] = useState(null)
  const [pushBusy, setPushBusy] = useState(false)
  const [buzz, setBuzz] = useState(hapticsOn)
  const [asks, setAsks] = useState(null)
  const [leaving, setLeaving] = useState(null) // which of the two ways out he is on
  const [refused, setRefused] = useState(null)
  const [toast, setToast] = useState(null)
  const install = useInstall()

  useEffect(() => {
    const read = () => pushState().then(setPush, () => setPush('unsupported'))
    read()
    // Permission is usually changed in the browser's own page, and he comes
    // back from it to this one.
    const back = () => { if (!document.hidden) read() }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])

  async function togglePush() {
    setPushBusy(true)
    try {
      push === 'on' ? await disable() : await enable()
      setPush(await pushState())
    } catch { setToast(t('تعذّر تغيير الإشعارات. حاول مرة ثانية.')) } finally { setPushBusy(false) }
  }

  const home = () => { location.href = href({ name: 'home' }) }
  async function logOut() {
    setLeaving('out')
    await forgetPictures(user).catch(() => {})
    await signOut()
    home()
  }
  async function remove() {
    setLeaving('deleted')
    setRefused(null)
    try {
      await deleteAccount()
    } catch (failure) {
      setRefused(failure.message)
      setLeaving(null)
      return
    }
    // The portraits made for his card outlive its saving, so they go with the
    // account, here and on the server. So does the picture on his profile.
    await Promise.allSettled([erasePicture(user), portraits.discardResults(user), forgetAlbum(user)])
    await signOut().catch(() => {})
    home()
  }

  const pushLine = { on: t('مفعّلة'), off: t('متوقفة'), blocked: t('محظورة من المتصفح') }[push]

  return html`
    <div class="app is-wide">
      <div class="settings-page">
        <header class="sheet-bar">
          <button class="is-round" onClick=${() => goBack({ name: 'settings' })} aria-label="رجوع"><${Icon.back} /></button>
          <h2 aria-level="1">الإعدادات</h2>
          <span></span>
        </header>

        <main class="settings-list enter">
          ${push && push !== 'unsupported' && html`
            <section>
              <h3 class="field-label">التنبيهات</h3>
              <div class="rows">
                <${SwitchRow} icon=${Icon.bell} title="الإشعارات" line=${pushLine} on=${push === 'on'}
                              disabled=${pushBusy || push === 'blocked'} onChange=${togglePush} />
              </div>
              ${push === 'blocked' && html`<p class="rows-note">اضغط الرمز بجانب عنوان الموقع في المتصفح، واسمح بالإشعارات، ثم ارجع هنا.</p>`}
            </section>`}

          ${push === 'unsupported' && isOnApple && !isInstalled && html`
            <section>
              <h3 class="field-label">التنبيهات</h3>
              <div class="rows">
                <div class="row">
                  <span class="row-icon"><${Icon.bell} /></span>
                  <span class="row-words"><strong>الإشعارات</strong><small>تصلك من تطبيق تمرين</small></span>
                  <a class="app-pill" href=${APP_STORE_URL} target="_blank" rel="noopener">حمّل التطبيق</a>
                </div>
              </div>
            </section>`}

          <section>
            <h3 class="field-label">التطبيق</h3>
            <div class="rows">
              ${install && html`
                <div class="row">
                  <span class="row-icon"><${Icon.install} /></span>
                  <span class="row-words"><strong>تمرين على جهازك</strong><small>أيقونة على شاشتك، ويفتح بلا متصفح</small></span>
                  <button class="app-pill" onClick=${install}>ثبّته</button>
                </div>`}
              ${hapticsAvailable && html`<${SwitchRow} icon=${Icon.hand} title="الاهتزاز" line="اهتزاز خفيف عند التسجيل والتأكيد" on=${buzz}
                            onChange=${() => { setHaptics(!buzz); setBuzz(!buzz); if (!buzz) click(1) }} />`}
              <${Menu} class="row" items=${LANGUAGES.map(({ key, name }) => ({ title: name, lang: key, isOn: key === language, onSelect: () => speak(key) }))}>
                <span class="row-icon"><${Icon.globe} /></span>
                <span class="row-words"><strong>اللغة</strong><small>${LANGUAGES.find(({ key }) => key === language).name}</small></span>
                <span class="chev"><${Icon.upDown} /></span>
              <//>
            </div>
          </section>

          <section class="ways-out">
            <button class="way-out" disabled=${leaving} onClick=${() => setAsks('leave')}>
              ${leaving === 'out' ? html`<span class="card-spin"></span> جارٍ الخروج…` : html`<${Icon.exit} /> تسجيل الخروج`}
            </button>
            <button class="way-out is-danger" disabled=${leaving} onClick=${() => setAsks('delete')}>
              ${leaving === 'deleted' ? html`<span class="card-spin"></span> جارٍ الحذف…` : html`<${Icon.trash} /> حذف الحساب`}
            </button>
            ${refused && html`<div class="notice notice-error" role="alert">${refused}</div>`}
            <p class="rows-note">حذف الحساب نهائي ولا يمكن استرجاع بياناتك بعده.</p>
          </section>
        </main>
      </div>

      ${asks === 'leave' && html`<${ConfirmSheet} tone="auto" title="تسجيل الخروج؟" message="بطاقتك وبياناتك محفوظة، وتلقاها لما ترجع."
                                   confirm="تسجيل الخروج" onConfirm=${() => { setAsks(null); logOut() }} onClose=${() => setAsks(null)} />`}
      ${asks === 'delete' && html`<${ConfirmSheet} tone="auto" title="حذف الحساب نهائيًا؟"
                                   message="سيُحذف حسابك وكل بياناتك: تمارينك، مواعيدك، تسجيلاتك ومدفوعاتك. لا يمكن التراجع عن هذا الإجراء."
                                   confirm="حذف الحساب" onConfirm=${() => { setAsks(null); remove() }} onClose=${() => setAsks(null)} />`}
      ${toast && html`<${Toast} text=${toast} onDone=${() => setToast(null)} />`}
    </div>
  `
}

function SwitchRow({ icon, title, line, on, disabled, onChange }) {
  return html`
    <label class="row">
      <span class="row-icon"><${icon} /></span>
      <span class="row-words"><strong>${title}</strong>${line && html`<small>${line}</small>`}</span>
      <input type="checkbox" role="switch" class="switch" checked=${on} disabled=${disabled} onChange=${onChange} aria-label=${title} />
    </label>
  `
}
