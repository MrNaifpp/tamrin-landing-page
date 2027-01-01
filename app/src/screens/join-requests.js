import { useCallback, useEffect, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { answerJoinRequest, getJoinRequests } from '../api.js'
import { noteGroup } from '../feed.js'
import { Icon, MemberAvatar } from '../ui.js'
import { click, success } from '../haptics.js'

/// «طلبات الانضمام»: who opened the invite link of a group whose admin lets
/// people in by hand (JoinRequestsSection). Only the admin has any, and with
/// nobody waiting nothing is drawn.
export function JoinRequests({ workspaceId, onAdmitted }) {
  const [waiting, setWaiting] = useState([])
  const [error, setError] = useState(null)

  const read = useCallback(async () => {
    const rows = await getJoinRequests(workspaceId)
    setWaiting(rows)
    noteGroup(workspaceId, { pending_join_requests: rows.length })
  }, [workspaceId])
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') read().catch(() => {}) }
    look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [read])

  // The row leaves with the press, so the press is where the hand is told, and
  // comes back to its own place if the answer did not get through.
  async function answer(request, accept) {
    setError(null)
    if (accept) success()
    else click(0.5)
    setWaiting((rows) => rows.filter(({ id }) => id !== request.id))
    try {
      await answerJoinRequest(request.id, accept)
      noteGroup(workspaceId, { pending_join_requests: waiting.length - 1 })
      if (accept) onAdmitted()
    } catch (failure) {
      setWaiting((rows) => [...rows, request].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))))
      setError(failure.message)
    }
  }

  if (!waiting.length) return null
  return html`
    <section class="team-section enter">
      <div class="team-section-head"><h2>طلبات الانضمام <span class="count-tag">${waiting.length}</span></h2></div>
      <div class="row-stack">
        ${waiting.map((request) => {
          const name = request.display_name ?? t('عضو')
          return html`
            <div class="row-card" key=${request.id}>
              <${MemberAvatar} name=${name} url=${request.avatar_url} />
              <span class="grow"><span class="title truncate">${name}</span></span>
              <button class="decide is-no" onClick=${() => answer(request, false)} aria-label=${t`رفض طلب ${name}`} title="رفض"><${Icon.close} /></button>
              <button class="decide is-yes" onClick=${() => answer(request, true)} aria-label=${t`قبول طلب ${name}`} title="قبول"><${Icon.check} /></button>
            </div>`
        })}
      </div>
      ${error && html`<p class="team-trouble" role="alert">${error}</p>`}
    </section>
  `
}
