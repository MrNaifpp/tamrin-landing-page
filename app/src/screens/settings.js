import { useEffect, useRef, useState } from '../../vendor/preact.js'
import { html, t, word } from '../words.js'
import { updateProfile } from '../api.js'
import { goBack, navigate } from '../router.js'
import { Icon, Menu, Toast } from '../ui.js'
import { useBarColor } from '../chrome.js'
import { useMine } from '../mine.js'
import { RATING_SPORTS, exactPosition } from '../sports.js'
import { PlayerCard } from '../card/art.js'
import { useWornCard } from '../card/worn.js'
import { CardZoom } from '../card/zoom.js'
import { AvatarPicker } from '../avatar-picker.js'
import { cardPhotoOf, isCardPhoto, putUp, takeDown, turnedDown } from '../avatar.js'
import { borderOf, hometownColumns, hometownOf, regionLabel } from '../places.js'
import { HometownSheet } from './hometown.js'
import { click, success } from '../haptics.js'
import { useTitle } from '../title.js'

/// «حسابي»: ProfileSettingsView. His card, his picture and his name, where he
/// is from, and his position in each sport he plays. What he changes stays on
/// the page until «حفظ», and leaving without it changes nothing.

const SPORT_ICONS = { soccer: Icon.soccer, volleyball: Icon.volleyball }

/// What he has changed while he is on a page that opens from this one, so
/// making his card does not lose the name he was typing.
let aside = null

/// A draft holds only what he touched. The rest is read from his profile as it
/// is now: it may be newer than the page, when he has changed it in the app or
/// his card has just lent it a picture.
const UNTOUCHED = { positions: {}, sport: null }
const photoOf = (profile) => ({ kind: profile.avatar_url ? (isCardPhoto(profile.avatar_url) ? 'card' : 'mine') : 'none', url: profile.avatar_url ?? null })
const samePlace = (a, b) => a === b || (a && b && a.name === b.name && a.lat === b.lat && a.lon === b.lon)

export function SettingsScreen({ session, profile, onProfile }) {
  useBarColor('.settings-page')
  useTitle(t('حسابي'))
  const user = session.user.id
  const mine = useMine(user, profile)
  const [draft, setDraft] = useState(() => (aside?.user === user ? aside.draft : UNTOUCHED))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [toast, setToast] = useState(null)
  const [placing, setPlacing] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const [cardPhoto, setCardPhoto] = useState(null)
  const thumb = useRef(null)
  /// The border of the place he picked, looked up while he goes on.
  const border = useRef(aside?.user === user ? aside.border : null)
  const change = (part) => setDraft((now) => ({ ...now, ...part }))

  const worn = useWornCard(user, profile)
  const sport = draft.sport ?? (mine.ready ? mine.first : 'soccer')
  const { positions, positionPrompt } = RATING_SPORTS[sport]
  const positionIn = (each) => draft.positions[each] ?? mine.positionIn(each)
  const written = draft.name ?? profile.name ?? '', name = written.trim()
  const place = draft.place === undefined ? hometownOf(profile) : draft.place
  const card = mine.card(sport, { position: positionIn(sport) })

  // The picture his card offers, for the menu on his own.
  useEffect(() => {
    let live = true
    setCardPhoto(null)
    if (profile.player_card_url) {
      cardPhotoOf(user, profile).then((jpeg) => { if (live && jpeg) setCardPhoto({ jpeg, url: URL.createObjectURL(jpeg) }) }, () => {})
    }
    return () => { live = false }
  }, [user, profile.player_card_url])

  const open = (route) => { aside = { user, draft, border: border.current }; navigate(route) }
  const editCard = () => open({ name: 'player-card', sport })
  const leave = () => { aside = null; goBack() }
  // Coming back from one of them picks the draft up; going anywhere else
  // drops it, as closing the app's sheet does.
  useEffect(() => { aside = null }, [])

  function pickPlace(place) {
    change({ place })
    border.current = place && { place, found: borderOf(place).catch(() => null) }
  }

  async function addSport(added) {
    change({ sport: added })
    try { await mine.savePosition(added, null) } catch { change({ sport: 'soccer' }); setToast(t('تعذّرت إضافة الرياضة. حاول مرة ثانية.')) }
  }
  async function dropSport(dropped) {
    const { [dropped]: _, ...positions } = draft.positions
    change({ sport: 'soccer', positions })
    try { await mine.remove(dropped) } catch { setToast(t('تعذّرت إزالة الرياضة. حاول مرة ثانية.')) }
  }

  async function save() {
    if (!name || busy) return
    setBusy(true)
    setMessage(null)
    try {
      const columns = {}
      if (draft.name !== undefined && name !== profile.name) columns.name = name
      if (draft.positions.soccer && draft.positions.soccer !== profile.postion) columns.postion = draft.positions.soccer
      // The same place picked again is for the border it was saved without.
      const from = hometownOf(profile), isSame = samePlace(draft.place, from)
      if (draft.place !== undefined && !(isSame && (!from || from.border))) {
        // A border that is slow to come is left behind rather than waited for:
        // the map lights his region without it.
        const found = border.current?.place === draft.place
          ? await Promise.race([border.current.found, new Promise((done) => setTimeout(done, 5000))]) : null
        if (!isSame || found) Object.assign(columns, hometownColumns(draft.place && { ...draft.place, border: found ?? null }))
      }
      if (Object.keys(columns).length) { await updateProfile(user, columns); onProfile(columns) }
      for (const [each, position] of Object.entries(draft.positions)) {
        if (each !== 'soccer' && mine.sports.includes(each) && position !== mine.positionIn(each)) await mine.savePosition(each, position)
      }
    } catch (failure) {
      setMessage(failure.message)
      setBusy(false)
      return
    }
    try {
      const { photo } = draft
      if (photo) {
        if (photo.kind === 'none') { await takeDown(session, { cardToo: photo.cardToo }); onProfile({ avatar_url: null }) }
        else onProfile({ avatar_url: await putUp(session, photo.jpeg, { fromCard: photo.kind === 'card' }) })
      }
    } catch {
      setMessage(t('حُفظت بياناتك، وتعذّر حفظ الصورة. تأكد من الاتصال وحاول مرة ثانية.'))
      setBusy(false)
      return
    }
    success()
    leave()
  }

  return html`
    <div class="app is-wide">
      <div class="settings-page ${zoomed ? 'is-behind' : ''}">
        <header class="sheet-bar">
          <button onClick=${leave}>إلغاء</button>
          <h2 aria-level="1">حسابي</h2>
          <button class="is-strong" disabled=${!name || busy} aria-busy=${busy} onClick=${save}>${busy ? html`<span class="card-spin" aria-label="نحفظ…"></span>` : t('حفظ')}</button>
        </header>

        <main class="mine">
          <section class="mine-card enter">
            <button class="mine-thumb" ref=${thumb} onClick=${() => (worn.has ? setZoomed(true) : editCard())}
                    aria-label=${worn.has ? t`تكبير بطاقة ${card.name}` : t('أنشئ بطاقتك')}>
              <span class="mine-drift"><span class="mine-drift">
                <${PlayerCard} card=${card} portrait=${worn.portrait} rect=${worn.rect} stir=${sport} decorative />
                <span class="mine-sheen"></span>
              </span></span>
            </button>
            <button class="link-button" onClick=${editCard}>${worn.has ? t('تعديل البطاقة') : t('أنشئ بطاقتك')}</button>
          </section>

          <form class="mine-form enter" style="--i:1" onSubmit=${(event) => { event.preventDefault(); save() }}>
            ${message && html`<div class="notice notice-error" role="alert">${message}</div>`}

            <div class="mine-who">
              <${AvatarPicker} name=${name} photo=${draft.photo ?? photoOf(profile)} cardPhoto=${cardPhoto} turnedDown=${turnedDown(session)}
                               onPhoto=${(photo) => change({ photo })}
                               onUnreadable=${() => setToast(t('تعذّر فتح الصورة. جرّب صورة ثانية.'))} />
              <input class="text-field" value=${written} placeholder="الاسم" aria-label="الاسم" autocomplete="name" maxlength="60"
                     enterkeyhint="done" onInput=${(event) => change({ name: event.target.value })} />
            </div>

            <div>
              <span class="field-label" id="place-label">من وين طال عمرك؟</span>
              <button type="button" class="text-field place-field ${place ? '' : 'is-empty'}" aria-labelledby="place-label place-value" onClick=${() => setPlacing(true)}>
                <${Icon.pin} />
                <span class="truncate" id="place-value">${place?.name ?? t('القرية أو المحافظة أو المدينة')}</span>
                ${place && html`<small>${regionLabel(place.region)}</small>`}
              </button>
            </div>

            <div>
              <div class="sport-tags">
                ${mine.sports.map((each) => html`
                  <span class="sport-tag ${each === sport ? 'is-on' : ''}" key=${each}>
                    <button type="button" aria-pressed=${each === sport} onClick=${() => { click(); change({ sport: each }) }}>
                      <${SPORT_ICONS[each]} /> ${RATING_SPORTS[each].title}
                    </button>
                    ${each === sport && !mine.fromGroup(each) && html`
                      <button type="button" class="sport-drop" aria-label=${t`إزالة ${RATING_SPORTS[each].title}`} onClick=${() => dropSport(each)}><${Icon.close} /></button>`}
                  </span>`)}
                ${mine.ready && mine.addable.length > 0 && html`
                  <${Menu} class="sport-add" items=${mine.addable.map((each) => ({ title: RATING_SPORTS[each].title, icon: SPORT_ICONS[each], onSelect: () => addSport(each) }))}>
                    <${Icon.plus} /> إضافة رياضة
                  <//>`}
              </div>
              <div class="change" key=${sport}>
                <span class="field-label" id="position-label">${positionPrompt}</span>
                <div class="position-grid" role="group" aria-labelledby="position-label">
                  ${positions.map((each) => html`
                    <button type="button" class="chip" key=${each} aria-pressed=${exactPosition(positionIn(sport), sport) === each}
                            onClick=${() => { click(); change({ positions: { ...draft.positions, [sport]: each } }) }}>${word(each)}</button>`)}
                </div>
              </div>
            </div>

            <button type="button" class="nav-row" onClick=${() => open({ name: 'app-settings' })}>
              <${Icon.gear} /><span>الإعدادات</span><${Icon.chevronStart} />
            </button>
            <button type="submit" hidden></button>
          </form>
        </main>
      </div>

      ${zoomed && html`<${CardZoom} from=${thumb} card=${card} portrait=${worn.portrait} rect=${worn.rect} edit=${editCard} onClose=${() => setZoomed(false)} />`}
      ${placing && html`<${HometownSheet} place=${place} onPick=${(place) => { setPlacing(false); pickPlace(place) }}
                          onRemove=${() => { setPlacing(false); pickPlace(null) }} onClose=${() => setPlacing(false)} />`}
      ${toast && html`<${Toast} text=${toast} onDone=${() => setToast(null)} />`}
    </div>
  `
}
