import { html, render, useState, useEffect, useCallback, useRef } from '../vendor/preact.js'
import { getSession, onAuthChange, getProfile } from './api.js'
import { repair as repairPush } from './push.js'
import { useRoute } from './router.js'
import { Spinner } from './ui.js'
import { LoginScreen } from './screens/login.js'
import { ProfileSetupScreen } from './screens/profile-setup.js'
import { HomeScreen } from './screens/home.js'
import { EventScreen } from './screens/event.js'
import { JoinScreen } from './screens/join.js'
import { TeamScreen } from './screens/team.js'
import { SettingsScreen } from './screens/settings.js'
import { AppSettingsScreen } from './screens/app-settings.js'
import { PlayerCardScreen } from './screens/player-card.js'
import { tidyPhoto } from './avatar.js'
import { sendUnsent } from './card/worn.js'
import { NomineeWatch } from './screens/nominee.js'
import { forgetFeed } from './feed.js'
import { withTransition } from './motion.js'

/// The member-side web build of تمرين. Everything an organizer does — creating
/// a group, opening a workout, confirming that money arrived — stays in the
/// iOS app; this is the half of the product that a member on any device needs.
function App() {
  const route = useRoute()
  const [session, setSession] = useState(undefined) // undefined = still checking
  const [profile, setProfile] = useState(undefined)
  const [error, setError] = useState(null)
  const [signsIn, setSignsIn] = useState(false) // from an invite, on to signing in

  useEffect(() => {
    getSession().then(setSession).catch(() => setSession(null))
    return onAuthChange(setSession)
  }, [])

  // What was read for one person is never shown to the next.
  const who = useRef(null)
  if (session && who.current !== session.user.id) { forgetFeed(); who.current = session.user.id }

  const loadProfile = useCallback(async () => {
    if (!session) {
      setProfile(undefined)
      return
    }
    try {
      setProfile(await getProfile(session.user.id))
    } catch (failure) {
      setError(failure.message)
    }
  }, [session])

  useEffect(() => { loadProfile() }, [loadProfile])

  /// What a screen has just written to his profile, without reading it back.
  const changeProfile = useCallback((columns) => setProfile((now) => ({ ...now, ...columns })), [])

  // What a visit sets right by itself, once the page has settled: a card that
  // never got through is sent, and a profile with no picture takes its card's.
  const settled = useRef(null)
  useEffect(() => {
    if (!session || !profile || settled.current === session.user.id) return
    settled.current = session.user.id
    const timer = setTimeout(async () => {
      const url = await sendUnsent(session.user.id).catch(() => null)
      if (url) changeProfile({ player_card_url: url })
      const picture = await tidyPhoto(session, { ...profile, ...(url && { player_card_url: url }) }).catch(() => undefined)
      if (picture !== undefined) changeProfile({ avatar_url: picture })
    }, 2500)
    return () => clearTimeout(timer)
  }, [session, profile === undefined || profile === null])

  // Notifications allowed but the subscription lost, or a new account on this
  // browser: re-save quietly. Never prompts.
  useEffect(() => { if (session) repairPush().catch(() => {}) }, [session])

  if (session === undefined) return html`<div class="app"><${Spinner} /></div>`

  // A member who followed an invite or event link before signing in keeps that
  // link in the address bar, so verifying the code lands them on it — the same
  // pendingJoinCode / pendingEventId walk the app does across its login flow.
  // An invite says what it is first.
  if (!session) {
    const isInvited = route.name === 'join'
    return isInvited && !signsIn
      ? html`<div class="enter-fade" key="invite"><${JoinScreen} key=${route.code} code=${route.code} session=${null}
               onSignIn=${() => withTransition('forward', () => setSignsIn(true))} /></div>`
      : html`<div class="enter-fade" key="auth"><${LoginScreen} route=${route}
               onLeave=${isInvited ? () => withTransition('back', () => setSignsIn(false)) : null} /></div>`
  }

  if (profile === undefined) return html`<div class="app"><${Spinner} /></div>`

  if (profile === null) {
    return html`
      <div class="enter-fade" key="setup"><${ProfileSetupScreen} session=${session} onSaved=${loadProfile} /></div>
    `
  }

  const screen = () => {
    switch (route.name) {
      case 'event':
        return html`<${EventScreen} key=${route.eventId} eventId=${route.eventId} entry=${route.entry}
                      session=${session} profile=${profile} />`
      case 'join':
        return html`<${JoinScreen} key=${route.code} code=${route.code} session=${session} />`
      case 'team':
        return html`<${TeamScreen} key=${route.workspaceId} workspaceId=${route.workspaceId} eventId=${route.eventId}
                      session=${session} />`
      case 'settings':
        return html`<${SettingsScreen} session=${session} profile=${profile} onProfile=${changeProfile} />`
      case 'app-settings':
        return html`<${AppSettingsScreen} session=${session} />`
      case 'player-card':
        return html`<${PlayerCardScreen} session=${session} profile=${profile} sport=${route.sport} onProfile=${changeProfile} />`
      default:
        return html`<${HomeScreen} session=${session} profile=${profile} />`
    }
  }

  // Keyed by phase, not by route: signing in or finishing a profile is a
  // change of scene and fades in, while moving between screens inside the app
  // is a navigation and belongs to the view transition instead.
  return html`
    <div>
      ${error && html`<div class="app"><div class="event-panel"><div class="notice notice-error">${error}</div></div></div>`}
      <div class="enter-fade" key="signed-in">${screen()}</div>
      <${NomineeWatch} session=${session} profile=${profile} route=${route} onProfile=${changeProfile} />
    </div>
  `
}

render(html`<${App} />`, document.getElementById('root'))
