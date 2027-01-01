import { useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { Icon, keyboardOver, MemberAvatar, Sheet } from '../ui.js'
import { counted, firstName } from '../format.js'
import { CHEERS, NOTE_MAX, OFFERED } from '../award.js'
import { EmojiSheet, ReactionButton } from '../emoji.js'
import { BarVeil } from '../chrome.js'
import { useSpoken } from '../title.js'

/// Under the winner's card (MatchAwardCheersView.swift): who has cheered, a
/// field to write to him in, and an emoji beside it. One cheer for each person:
/// writing again changes what was written, and the same emoji again takes it
/// back.

const CHEER = { singular: 'تهنئة', dual: 'تهنئتين', plural: 'تهاني', one: 'تهنئة واحدة', english: ['congratulation', 'congratulations'] }
/// What was typed and not sent waits here if he leaves it.
const drafts = new Map()

/// The three most used, equals in the order they arrived.
function topEmoji(cheers) {
  const counts = new Map()
  for (const { emoji } of cheers) if (emoji) counts.set(emoji, (counts.get(emoji) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([emoji]) => emoji)
}

/// How much of the page the phone's keyboard has taken.
function useKeyboard(active, inside) {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const view = window.visualViewport
    if (!active || !view) { setHeight(0); return }
    const box = inside.current.closest('.award')
    const read = () => setHeight(keyboardOver(box)[0])
    read()
    view.addEventListener('resize', read)
    view.addEventListener('scroll', read)
    return () => { view.removeEventListener('resize', read); view.removeEventListener('scroll', read) }
  }, [active])
  return height
}

/// `onCover` hears when something stands over the scene, which holds still
/// under it.
export function Cheers({ model, me, onCover }) {
  const { award } = model
  const cheers = award.cheers ?? []
  const sent = award.myCheer?.note ?? ''
  const [text, setText] = useState(drafts.get(award.eventId) ?? '')
  const [writing, setWriting] = useState(false)
  const [sending, setSending] = useState(false)
  const [picking, setPicking] = useState(false)
  const [sheet, setSheet] = useState(null) // all | emoji
  const field = useRef(null)
  const keyboard = useKeyboard(writing, field)
  const draft = text.trim().replace(/\s+/g, ' ')
  const left = NOTE_MAX - [...text].length
  useSpoken(sent ? t`وصلت تهنئتك: ${sent}` : t('حُذفت تهنئتك'))
  useSpoken(award.myCheer?.emoji ? t`تفاعلك ${award.myCheer.emoji}` : t('أُلغي تفاعلك'))

  const write = (next) => { setText(next); drafts.set(award.eventId, next) }
  useEffect(() => { onCover(writing || sheet != null) }, [writing, sheet])
  useEffect(() => () => onCover(false), [])
  useEffect(() => {
    if (!model.error) return
    const timer = setTimeout(model.forget, 5000)
    return () => clearTimeout(timer)
  }, [model.error])
  // It grows with his words, so he reads all of them before they go.
  useLayoutEffect(() => {
    const node = field.current
    if (!node) return
    node.style.height = 'auto'
    node.style.height = writing ? `${Math.min(node.scrollHeight, 92)}px` : ''
    if (!writing) node.scrollTop = 0
  }, [text, writing])

  const onFocus = () => {
    setWriting(true)
    setPicking(false)
    // What he wrote before is his to change, not to write again.
    if (!draft && sent) write(sent)
  }
  const onBlur = () => { setWriting(false); if (!sending && draft === sent) write('') }
  const send = async () => {
    if (sending) return
    // Nothing new to send: the key only puts the keyboard away.
    if (draft === sent) { field.current.blur(); return }
    setSending(true)
    field.current.blur()
    const failure = await model.cheer(award.myCheer?.emoji ?? null, draft)
    setSending(false)
    // What did not go out stays written, with why in the row above.
    if (!failure) write('')
  }
  // The button goes as it is pressed, and what is left of the press belongs to
  // the field around it: that would take the focus back, and the keyboard.
  const press = (event) => { event.preventDefault(); send() }
  const action = sending ? 'wait' : !draft ? (writing && sent ? 'delete' : null) : draft === sent ? null : 'send'

  const noted = cheers.find(({ note }) => note)
  const away = writing || picking
  return html`
    ${away && html`<button class="award-veil ${writing ? 'is-deep' : ''}" aria-label="إغلاق" onPointerDown=${(event) => { event.preventDefault(); field.current?.blur(); setPicking(false) }}></button>
      <${BarVeil} share=${writing ? 0.5 : 0.7} after=${200} foot />`}
    <footer class="award-foot award-cheers" style=${keyboard ? `transform:translateY(calc(${-keyboard}px + env(safe-area-inset-bottom, 0px)))` : ''}><div>
      ${model.error
        ? html`<p class="cheer-failure" role="alert">${model.error}</p>`
        : cheers.length > 0 && html`
          <button class="cheer-sum ${away ? 'is-away' : ''}" inert=${away} onClick=${() => setSheet('all')} aria-label=${t`${counted(cheers.length, CHEER)}، يعرض كل التهاني`}>
            <span class="cheer-faces">${cheers.slice(0, 3).map((each) => html`<${MemberAvatar} key=${each.userId} name=${each.name} url=${each.avatarURL} size=${26} />`)}</span>
            <span class="cheer-lines">
              ${noted && html`<span class="truncate"><span class="cheer-who">${firstName(noted.name)}: </span><b dir="auto">${noted.note}</b></span>`}
              <small><bdi>${topEmoji(cheers).join('')}</bdi>  التهاني · ${cheers.length}</small>
            </span>
            <span class="chev"><${Icon.chevronStart} /></span>
          </button>`}
      ${award.canCheer && html`
        <div class="cheer-write">
          <label class="cheer-field">
            <textarea ref=${field} rows="1" value=${text} disabled=${sending} dir=${text ? 'auto' : undefined} enterkeyhint="send" aria-label="تهنئتك"
                      placeholder=${sent ? t('عدّل تهنئتك…') : t('بارك له…')}
                      onInput=${(event) => write([...event.target.value.replace(/\n/g, ' ')].slice(0, NOTE_MAX).join(''))}
                      onKeyDown=${(event) => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); send() } }}
                      onFocus=${onFocus} onBlur=${onBlur}></textarea>
            ${writing && left <= 15 && html`<small>${left}</small>`}
            ${action === 'wait' && html`<span class="spinner spinner-small"></span>`}
            ${(action === 'send' || action === 'delete') && html`
              <button class="cheer-send ${action === 'delete' ? 'is-delete' : ''}" key=${action} aria-label=${action === 'delete' ? t('حذف تهنئتي') : t('إرسال التهنئة')}
                      onPointerDown=${(event) => event.preventDefault()} onClick=${press}><${action === 'delete' ? Icon.trash : Icon.arrowUp} /></button>`}
          </label>
          <${ReactionButton} mine=${award.myCheer?.emoji ?? null} ready=${CHEERS} open=${picking} disabled=${model.saving}
            onOpen=${(open) => { if (open) field.current?.blur(); setPicking(open) }}
            onPick=${(emoji) => model.cheer(emoji, sent)} onBrowse=${() => setSheet('emoji')} />
        </div>`}
    </div></footer>
    ${sheet === 'all' && html`<${CheersSheet} cheers=${cheers} me=${me} canCheer=${award.canCheer} onRemove=${() => model.cheer(null, null)} onClose=${() => setSheet(null)} />`}
    ${sheet === 'emoji' && html`<${EmojiSheet} title="اختر تفاعلك" offered=${OFFERED} selected=${award.myCheer?.emoji ?? null} onPick=${(emoji) => model.cheer(emoji, sent)} onClose=${() => setSheet(null)} />`}
  `
}

/// Every cheer: what was said is what the list is opened for, so it is the
/// large line and the name the small one.
function CheersSheet({ cheers, me, canCheer, onRemove, onClose }) {
  return html`
    <${Sheet} title="التهاني" subtitle=${t`${cheers.length} من الفريق`} onClose=${onClose} class="cheers-sheet">
      <div class="cheer-list">
        ${cheers.map((each) => html`
          <div class="cheer-row" key=${each.userId}>
            <${MemberAvatar} name=${each.name} url=${each.avatarURL} size=${40} />
            <span class="cheer-said"><small>${each.name}</small>${each.note && html`<b dir="auto">${each.note}</b>`}</span>
            ${each.emoji && html`<span class="cheer-emoji">${each.emoji}</span>`}
            ${each.userId === me.id && canCheer && html`<button class="cheer-remove" aria-label="حذف تهنئتي" title="حذف تهنئتي" onClick=${onRemove}><${Icon.trash} /></button>`}
          </div>`)}
        ${!cheers.length && html`<p class="confirm-message">ما بقي أحد بارك له بعد.</p>`}
      </div>
    <//>
  `
}
