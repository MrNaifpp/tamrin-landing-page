import { html, render, useState, useEffect, useCallback, useRef } from '../vendor/preact.js'
import { getSession, lastSession, onAuthChange, getProfile, askAhead } from './api.js'
import { repair as repairPush } from './push.js'
import { useRoute } from './router.js'
import { Spinner, Trouble } from './ui.js'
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
import { openFeed, knownEvent } from './feed.js'
import { recall, keep } from './kept.js'
import { withTransition } from './motion.js'

/// The member-side web build of تمرين. Everything an organizer does — creating
/// a group, opening a workout, confirming that money arrived — stays in the
/// iOS app; this is the half of the product that a member on any device needs.
function App() {
  const route = useRoute()
  const [session, setSession] = useState(undefined) // undefined = still checking
  const [profile, setProfile] = useState(undefined)
  const [isRead, setIsRead] = useState(false) // the profile is this visit's own, not the last one's
  const [error, setError] = useState(null)
  const [signsIn, setSignsIn] = useState(false) // from an invite, on to signing in

  // What was read for one person is never shown to the next. What his own last
  // visit read is, until this one has read it again.
  const who = useRef(null)
  const meet = useCallback((session) => {
    const user = session?.user.id ?? null
    if (user !== who.current) {
      who.current = user
      openFeed(user)
      setProfile(recall(user).profile)
      setIsRead(false)
      if (user) askAhead(route, route.name === 'event' && knownEvent(route.eventId))
    }
    setSession(session)
  }, [])

  // He is who he was last time, and the page opens on that: whether he still is
  // takes a trip to the server once an hour has passed.
  useEffect(() => {
    const last = lastSession()
    if (last) meet(last)
    getSession().then(meet).catch(() => meet(null))
    return onAuthChange(meet)
  }, [])

  const user = session?.user.id
  const loadProfile = useCallback(async () => {
    if (!user) return
    setError(null)
    try {
      setProfile(await getProfile(user))
      setIsRead(true)
    } catch (failure) {
      setError(failure.message)
    }
  }, [user])

  useEffect(() => {
    loadProfile()
    window.addEventListener('online', loadProfile)
    return () => window.removeEventListener('online', loadProfile)
  }, [loadProfile])
  useEffect(() => { if (user && profile) keep(user, { profile }) }, [user, profile])

  /// What a screen has just written to his profile, without reading it back.
  const changeProfile = useCallback((columns) => setProfile((now) => ({ ...now, ...columns })), [])

  // What a visit sets right by itself, once the page has settled: a card that
  // never got through is sent, and a profile with no picture takes its card's.
  const settled = useRef(null)
  useEffect(() => {
    if (!session || !profile || !isRead || settled.current === session.user.id) return
    settled.current = session.user.id
    const timer = setTimeout(async () => {
      const url = await sendUnsent(session.user.id, profile).catch(() => null)
      if (url) changeProfile({ player_card_url: url })
      const picture = await tidyPhoto(session, { ...profile, ...(url && { player_card_url: url }) }).catch(() => undefined)
      if (picture !== undefined) changeProfile({ avatar_url: picture })
    }, 2500)
    return () => clearTimeout(timer)
  }, [session, isRead])

  // Notifications allowed but the subscription lost, or a new account on this
  // browser: re-save quietly. Never prompts.
  useEffect(() => { if (session) repairPush().catch(() => {}) }, [session])

  if (session === undefined) return html`<div class="app is-wide"><${Spinner} /></div>`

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

  if (profile === undefined) {
    return error ? html`<${Trouble} text=${error} onAction=${loadProfile} />` : html`<div class="app is-wide"><${Spinner} /></div>`
  }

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
      <div class="enter-fade" key="signed-in">${screen()}</div>
      <${NomineeWatch} session=${session} profile=${profile} route=${route} onProfile=${changeProfile} />
    </div>
  `
}

// An iPhone may run this before the styles are here. One that could not come has
// taken itself out of the page.
await Promise.all([...document.querySelectorAll('link[rel="stylesheet"][href^="/app/"]')].map((link) => (
  link.sheet || new Promise((done) => { link.onload = link.onerror = done })
)))

// Nobody should see the page in other letters and then in ours, so it waits for
// them too: two seconds from when he opened it, which is long on a fair
// connection, or a moment more if everything else took that long. On a weak one
// he reads in the system's until they come. This is last, for an iPhone forgets
// the letters it had ready when another stylesheet is added.
const enough = Math.max(2000, performance.now() + 300)
const letters = () => Promise.all([300, 400, 500, 700].map((weight) => document.fonts.load(`${weight} 16px "Thmanyah Sans"`, 'ت')))
while ((await letters()).some((found) => !found.length) && performance.now() < enough) await new Promise((done) => setTimeout(done, 20))

// The words that were there for the iPhone's sake (index.html).
document.querySelector('.unseen')?.remove()
render(html`<${App} />`, document.getElementById('root'))
