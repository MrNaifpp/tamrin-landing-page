import { useCallback, useEffect, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { getWorkspace, getWorkspaceEvents, getEventById, leaveWorkspace } from '../api.js'
import { goBack, goHome } from '../router.js'
import { done, FitLine, Icon, Menu, RowCard, Toast, sportOf, useWide } from '../ui.js'
import { ArtEdges, useBarColor } from '../chrome.js'
import { parseDate, arabicDay, arabicTime, cleanAmount, counted, isPast, NOUNS } from '../format.js'
import { DirectionsMenu, hasDirections } from '../directions.js'
import { artOf, smallArt } from '../session-art.js'
import { forgetFeed, knownEvent, place } from '../feed.js'
import { success } from '../haptics.js'
import { useTitle } from '../title.js'
import { ConfirmSheet } from './confirm.js'
import { JoinRequests } from './join-requests.js'
import { PlayerSheet } from './player.js'

/// ExerciseDetailsOverlayPage — «تفاصيل التمرين», opened from a date's page.
/// Three questions in this order: the standing plan, who is in the group, and
/// how paying works. The organizer's own menu (edit, skip, delete) is the
/// app's; a member's has the way out of the group.
///
/// There is no template to read, so the plan is synthesized from the date the
/// page was opened from, exactly as HomeStore.synthesizePlan does on the
/// phone. What Home already knows of it is on the page at once.
export function TeamScreen({ workspaceId, eventId, session }) {
  const userId = session.user.id
  const wide = useWide()
  const [known] = useState(() => (eventId ? knownEvent(eventId) : null))
  const [detail, setDetail] = useState(null)
  const [plan, setPlan] = useState(known?.event)
  const [error, setError] = useState(null)
  const [player, setPlayer] = useState(null)
  const [asks, setAsks] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [toast, setToast] = useState(null)

  const readGroup = useCallback(async () => {
    setError(null)
    try { setDetail(await getWorkspace(workspaceId)) } catch (failure) { setError(failure.message) }
  }, [workspaceId])
  useEffect(() => {
    readGroup()
    const record = eventId
      ? getEventById(eventId)
      : getWorkspaceEvents(workspaceId).then((list) => list.find((each) => !each.cancelled_at) ?? list[0] ?? null)
    record.then(setPlan).catch(() => setPlan((now) => now ?? null))
  }, [readGroup, eventId])

  const group = detail?.workspace ?? known?.workspaces.find(({ id }) => id === workspaceId) ?? null
  useTitle(group?.name ? t`تفاصيل ${group.name}` : t('تفاصيل التمرين'))
  const isOwner = group?.owner_id === userId
  const art = plan && group ? artOf(plan, sportOf(group), { over: isPast(plan) }) : null
  useBarColor(art ? { art, dim: 0.31, end: 'foot' } : '.team')

  const members = [...(detail?.members ?? [])].sort((a, b) => {
    if (a.is_owner !== b.is_owner) return a.is_owner ? -1 : 1
    return nameKey(a.display_name).localeCompare(nameKey(b.display_name), 'ar')
  })

  const startAt = plan ? parseDate(plan.start_date) : null
  const endAt = plan ? parseDate(plan.end_date) ?? new Date((startAt?.getTime() ?? 0) + 2 * 3_600_000) : null
  const share = Number(plan?.price_per_person ?? plan?.total_price ?? 0)
  const venue = plan?.location?.trim() ?? ''

  async function leave() {
    setAsks(false)
    setLeaving(true)
    try {
      await leaveWorkspace(workspaceId)
    } catch (failure) {
      setToast(failure.message)
      setLeaving(false)
      return
    }
    success()
    forgetFeed()
    place.toast = done(t`خرجت من ${group.name}`)
    goHome()
  }

  const venueRow = html`
    <span class="info-mark"><${Icon.court} /></span>
    <span class="info-words"><small>الملعب</small><${FitLine}>${venue || (hasDirections(plan ?? {}) ? t('الموقع على الخريطة') : t('غير محدد'))}<//></span>
  `

  return html`
    <div class="app is-wide is-team">
      <div class="team ${wide ? 'is-beside' : ''}">
        ${art && html`<div class="team-ground"><img src=${smallArt(art)} alt="" /><${ArtEdges} art=${art} dim=${[0.31]} /><i class="bar-tail is-foot" style="--edge:var(--bar)" aria-hidden="true"></i></div>`}
        <header class="team-bar">
          <button class="glass-circle" onClick=${() => goBack()} aria-label="إغلاق تفاصيل التمرين" title="إغلاق"><${Icon.close} /></button>
          <h2 class="truncate" aria-level="1">تفاصيل التمرين</h2>
          ${group && !isOwner && detail
            ? html`<${Menu} class="glass-circle" label="خيارات التمرين" items=${[
                { title: t('الخروج من التمرين'), icon: Icon.exit, danger: true, onSelect: () => setAsks(true) }
              ]}>${leaving ? html`<span class="spinner spinner-small"></span>` : html`<${Icon.more} />`}<//>`
            : html`<span class="bar-gap"></span>`}
        </header>

        <div class="team-body" role="main">
          <div class="team-plan">
            ${plan && html`
              <section class="team-section enter" style="--i:0">
                <div class="team-section-head"><h2>قالب التمرين</h2></div>
                <div class="stat-grid">
                  <${Stat} icon=${Icon.calendar} title="يوم التمرين" value=${arabicDay(startAt)} />
                  <${Stat} icon=${Icon.clock} title="وقت التمرين" value=${`${arabicTime(startAt)} – ${arabicTime(endAt)}`} />
                  <${Stat} icon=${Icon.person} title="قطة كل لاعب" value=${share === 0 ? t('مجاني') : t`${cleanAmount(share)} ر.س`} />
                  <${Stat} icon=${Icon.people} title="سعة التمرين" value=${counted(plan.max_participants ?? 0, NOUNS.player)} />
                </div>
                ${hasDirections(plan)
                  ? html`<${DirectionsMenu} event=${plan} class="info-row">${venueRow}<span class="chev"><${Icon.chevronStart} /></span><//>`
                  : html`<div class="info-row">${venueRow}</div>`}
              </section>`}
            ${plan === null && html`<p class="team-empty">لا يوجد موعد</p>`}
          </div>

          <div class="team-people">
            ${isOwner && html`<${JoinRequests} workspaceId=${workspaceId} onAdmitted=${readGroup} />`}
            <section class="team-section enter" style="--i:1">
              <div class="team-section-head">
                <h2>الأعضاء</h2>
                ${members.length > 0 && html`<span class="caption">${counted(members.length, NOUNS.member)}</span>`}
              </div>
              ${members.length
                ? html`
                    <div class="member-grid">
                      ${members.map((member, at) => html`
                        <${RowCard} key=${member.user_id} index=${Math.min(2 + at, 10)} name=${member.display_name ?? t('عضو')} avatarUrl=${member.avatar_url}
                          subtitle=${member.is_owner ? t('مشرف التمرين') : t('عضو')}
                          accessory=${member.is_owner ? html`<span class="crown"><${Icon.crown} /></span>` : null}
                          onClick=${() => setPlayer({
                            userId: member.user_id,
                            name: member.display_name ?? t('عضو'),
                            avatarUrl: member.avatar_url,
                            cardUrl: member.player_card_url,
                            position: member.postion
                          })} />`)}
                    </div>`
                : error
                  ? html`<div class="team-again"><p class="team-empty">تعذر تحميل قائمة الأعضاء الآن.</p><button class="glass-pill" onClick=${readGroup}>إعادة المحاولة</button></div>`
                  : detail
                    ? html`<p class="team-empty">ما انضم أحد إلى التمرين بعد.</p>`
                    : html`<p class="team-empty is-loading"><span class="spinner spinner-small"></span> يجهّز قائمة الأعضاء…</p>`}
            </section>
          </div>

          ${share > 0 && !isOwner && html`
            <section class="team-section team-pay enter" style="--i:2">
              <div class="team-section-head"><h2>الدفع</h2></div>
              <div class="pay-note"><span class="pay-note-mark"><${Icon.card} /></span>تظهر لك تفاصيل الدفع ضمن خطوات التسجيل في هذا الموعد.</div>
            </section>`}
        </div>
      </div>

      ${asks && html`<${ConfirmSheet} title=${t`الخروج من «${group.name}»؟`}
        message=${group.join_policy === 'approval'
          ? t('ستغادر المجموعة بالكامل، وتختفي تمارينها من عندك. الرجوع لها يحتاج موافقة المشرف.')
          : t('ستغادر المجموعة بالكامل، وتختفي تمارينها من عندك. تقدر ترجع للمجموعة برمز الدعوة.')}
        confirm="الخروج من التمرين" onConfirm=${leave} onClose=${() => setAsks(false)} />`}
      ${player && html`<${PlayerSheet} player=${player} workspaceId=${workspaceId} sport=${sportOf(group)} meId=${userId} onClose=${() => setPlayer(null)} />`}
      ${toast && html`<${Toast} text=${toast} onDone=${() => setToast(null)} />`}
    </div>
  `
}

/// Names sort the way the app sorts them: Arabic script first, then Latin,
/// with any leading emoji or digits ignored.
function nameKey(name) {
  const trimmed = String(name ?? '').replace(/^[^\p{L}]+/u, '')
  return (/^\p{Script=Arabic}/u.test(trimmed) ? '0' : '1') + trimmed
}

const Stat = ({ icon, title, value }) => html`
  <div class="stat">
    <span class="stat-icon"><${icon} /></span>
    <small>${title}</small>
    <${FitLine} least=${0.58}>${value}<//>
  </div>
`
