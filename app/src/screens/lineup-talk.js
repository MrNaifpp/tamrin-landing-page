import { html, useEffect, useRef, useState } from '../../vendor/preact.js'
import { Icon, MemberAvatar, Sheet } from '../ui.js'
import { useDismissible } from '../motion.js'
import { firstName, parseDate, relativeTo } from '../format.js'
import { click, success } from '../haptics.js'
import { MAX, REACTIONS, VERDICTS, topReaction } from '../talk.js'

// «خواطر التشكيلة» on screen (LineupTalkViews.swift): the note over a player
// on the pitch, the row of everyone's thoughts with yours first, the verdict
// on the split, and the two sheets behind them.

/// A thought drawn as a note: a small white bubble whose tail is a dot, which
/// says thinking and not speaking.
export const Thought = ({ text, reaction, small, empty }) => html`
  <span class="thought ${small ? 'is-small' : ''} ${empty ? 'is-empty' : ''}">
    <span class="thought-text" dir="auto">${text}</span>${reaction && html`<span class="thought-mark">${reaction}</span>`}
  </span>
`

/// Everyone's thoughts in one row, mine first, then the verdict.
export function TalkSection({ talk, me, face, canWrite, isOwner, onCompose, onOpen, onVerdict }) {
  const mine = talk.thoughts.find((each) => each.user_id === me.id)
  const others = talk.thoughts.filter((each) => each !== mine)
  return html`
    <div class="talk">
      ${talk.is_open && (canWrite || talk.thoughts.length > 0) && html`
        <section>
          <div class="section-label">الخواطر</div>
          <div class="talk-row">
            ${canWrite && html`
              <${Note} key="mine" name="خاطرتك" who=${me.name} url=${face(me.id)} text=${mine?.body ?? 'اكتب خاطرتك'} reaction=${mine && topReaction(mine)}
                       empty=${!mine} onClick=${() => (mine ? onOpen(mine) : onCompose())} />`}
            ${others.map((each) => html`
              <${Note} key=${each.user_id} name=${firstName(each.name)} who=${each.name} url=${face(each.user_id)} text=${each.body}
                       reaction=${topReaction(each)} onClick=${() => onOpen(each)} />`)}
          </div>
        </section>`}
      <${Verdicts} talk=${talk} isOwner=${isOwner} disabled=${!canWrite || !talk.is_open} onSelect=${onVerdict} />
    </div>
  `
}

const Note = ({ name, who, url, text, reaction, empty, onClick }) => html`
  <button class="talk-note" onClick=${onClick} aria-label=${empty ? text : `خاطرة ${name}: ${text}`}>
    <${Thought} text=${text} reaction=${reaction} empty=${empty} />
    <span class="talk-face">
      <${MemberAvatar} name=${who} url=${url} size=${54} />
      ${empty && html`<span class="talk-plus"><${Icon.plus} /></span>`}
    </span>
    <span class="talk-name truncate">${name}</span>
  </button>
`

/// What everyone makes of the split. The organizer also gets the reading of
/// the room in one line, the one he wants before kick-off.
function Verdicts({ talk, isOwner, disabled, onSelect }) {
  const counts = VERDICTS.map(({ key }) => talk.verdicts?.[key] ?? 0)
  const total = counts.reduce((sum, each) => sum + each, 0), most = Math.max(...counts)
  const lead = counts.filter((each) => each === most).length === 1 ? VERDICTS[counts.indexOf(most)] : null
  return html`
    <section>
      <div class="section-label">رأيك في التشكيلة</div>
      <div class="verdicts">
        ${VERDICTS.map(({ key, title, emoji }, i) => {
          const chosen = talk.my_verdict === key
          return html`
            <button key=${key} class="verdict" aria-pressed=${chosen} disabled=${disabled} aria-label=${`${title}، ${counts[i]}`}
                    onClick=${() => { click(0.4); onSelect(chosen ? null : key) }}>
              <span class="verdict-mark">${emoji}</span>
              <strong>${title}</strong>
              <small class="change" key=${counts[i]}>${counts[i]}</small>
            </button>`
        })}
      </div>
      ${isOwner && html`
        <div class="verdict-sum">${!total ? 'ما أحد قال رأيه بعد' : !lead ? 'الآراء متقاربة' : `${most} من ${total} شافوها ${lead.title}`}</div>`}
    </section>
  `
}

const SUGGESTIONS = ['فريقنا أقوى 😤', 'جاهز 💪', 'أبي أكون حارس 🧤', 'الدفاع جدار 🧱', 'الليلة لنا 🔥']
const cut = (text) => [...text].slice(0, MAX).join('')

/// Writing one. It stays up while it sends, so a refusal has somewhere to say
/// so and nothing typed is lost.
export function ThoughtComposer({ existing, onSave, onClose }) {
  const { closing, dismiss } = useDismissible(onClose)
  const [text, setText] = useState(existing ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const input = useRef(null)
  const typed = text.trim()
  useEffect(() => { input.current.focus({ preventScroll: true }) }, [])

  async function save(body) {
    if (busy || (body !== null && (!body || body === existing))) return
    setBusy(true)
    setError(null)
    const failure = await onSave(body)
    setBusy(false)
    if (failure) setError(failure)
    else { success(); dismiss() }
  }

  return html`
    <${Sheet} title="خاطرتك" tone="auto" closing=${closing} onClose=${onClose} class="composer"
      leading=${html`<button onClick=${() => dismiss()}>إلغاء</button>`}
      trailing=${html`<button class="is-strong" disabled=${busy || !typed || typed === existing} aria-busy=${busy} onClick=${() => save(typed)}>
        ${busy ? html`<span class="card-spin"></span>` : 'نشر'}</button>`}>
      <form class="vstack" onSubmit=${(event) => { event.preventDefault(); save(typed) }}>
        <label class="line-field">
          <input ref=${input} type="text" dir=${text ? 'auto' : undefined} enterkeyhint="done" autocomplete="off" placeholder="وش في بالك عن التشكيلة؟"
                 aria-label="وش في بالك عن التشكيلة؟" value=${text} readonly=${busy}
                 onInput=${(event) => { event.target.value = cut(event.target.value); setText(event.target.value) }} />
          <small>${[...text].length}/${MAX}</small>
        </label>
        <div class="suggestions">
          ${SUGGESTIONS.map((each) => html`
            <button type="button" key=${each} onClick=${() => { click(0.4); setText(each); input.current.focus({ preventScroll: true }) }}>${each}</button>`)}
        </div>
        ${existing && html`
          <button type="button" class="danger-link" disabled=${busy} onClick=${() => save(null)}><${Icon.trash} /> حذف خاطرتي</button>`}
        ${error && html`<div class="notice notice-error" role="alert"><${Icon.exclamation} /><span>${error}</span></div>`}
      </form>
    <//>
  `
}

/// One thought, opened: what to answer it with, the thought itself, who
/// answered, and a line to answer in words.
export function ThoughtSheet({ talk, authorId, me, face, canWrite, actions, onEdit, onClose }) {
  const { closing, dismiss } = useDismissible(onClose)
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const [asking, setAsking] = useState(null)
  const [error, setError] = useState(null)
  const end = useRef(null)
  const thought = talk?.thoughts.find((each) => each.user_id === authorId)
  const isMine = authorId === me.id
  const open = canWrite && talk?.is_open
  const mark = thought?.reactions.find((each) => each.user_id === me.id)?.emoji
  const nameOf = (each) => (each.user_id === me.id ? 'أنت' : each.name)

  async function send(event) {
    event.preventDefault()
    const body = reply.trim()
    if (!body || sending) return
    setSending(true)
    setReply('')
    const sent = actions.reply(authorId, body)
    requestAnimationFrame(() => end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }))
    const failure = await sent
    setSending(false)
    setError(failure)
    if (failure) setReply(body)
    else success()
  }
  const run = async (work) => setError(await work)

  return html`
    <${Sheet} title=${isMine ? 'خاطرتك' : thought?.name ?? ''} tone="auto" closing=${closing} onClose=${onClose} class="thought-sheet"
      leading=${html`<button onClick=${() => dismiss()}>إغلاق</button>`}
      trailing=${isMine && open ? html`<button onClick=${() => dismiss(onEdit)}>تعديل</button>` : html`<span style="min-width:44px"></span>`}>
      <div class="thought-body">
        ${!thought ? html`<p class="thought-gone">انحذفت الخاطرة</p>` : html`
          ${open && html`
            <div class="reaction-strip" role="group" aria-label="تفاعلك">
              ${REACTIONS.map((emoji) => html`
                <button key=${emoji} aria-pressed=${mark === emoji} aria-label=${emoji}
                        onClick=${() => { click(0.5); run(actions.react(authorId, mark === emoji ? null : emoji)) }}>${emoji}</button>`)}
            </div>`}
          <div class="thought-said">
            <p dir="auto">${thought.body}</p>
            <small>${relativeTo(parseDate(thought.updated_at))}</small>
          </div>
          ${thought.reactions.length > 0 && html`
            <div class="field-label">التفاعلات</div>
            <div class="talk-list">
              ${thought.reactions.map((each) => html`
                <div key=${each.user_id}><${MemberAvatar} name=${each.name} url=${face(each.user_id)} size=${32} /><span class="grow truncate">${nameOf(each)}</span><span class="talk-emoji">${each.emoji}</span></div>`)}
            </div>`}
          ${thought.replies.length > 0 && html`
            <div class="field-label">الردود</div>
            <div class="talk-list">
              ${thought.replies.map((each) => html`
                <div key=${each.id}>
                  <${MemberAvatar} name=${each.name} url=${face(each.user_id)} size=${32} />
                  <span class="grow"><strong>${nameOf(each)}</strong><span dir="auto">${each.body}</span></span>
                  ${open && (isMine || each.user_id === me.id) && (asking === each.id
                    ? html`<button class="reply-delete is-sure" onClick=${() => { setAsking(null); run(actions.unreply(each.id)) }}
                                   onBlur=${() => setAsking(null)} ref=${(node) => node?.focus()}>حذف الرد</button>`
                    : html`<button class="reply-delete" aria-label="حذف الرد" title="حذف الرد" onClick=${() => setAsking(each.id)}><${Icon.trash} /></button>`)}
                </div>`)}
            </div>`}`}
        ${error && html`<div class="notice notice-error" role="alert"><${Icon.exclamation} /><span>${error}</span></div>`}
        <span ref=${end}></span>
      </div>
      ${thought && open && html`
        <form class="reply-line" onSubmit=${send}>
          <input type="text" dir=${reply ? 'auto' : undefined} enterkeyhint="send" autocomplete="off" placeholder="رد…" aria-label="اكتب ردك" value=${reply}
                 onInput=${(event) => { event.target.value = cut(event.target.value); setReply(event.target.value) }} />
          <button disabled=${sending || !reply.trim()} aria-label="إرسال الرد"><${Icon.arrowUp} /></button>
        </form>`}
    <//>
  `
}
