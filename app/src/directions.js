import { useState, useEffect } from '../vendor/preact.js'
import { html, t } from './words.js'
import { getEventMapLink } from './api.js'
import { Icon, Menu } from './ui.js'
import { click } from './haptics.js'

/// EventDirections.swift: where the exercise is, in whatever form the record
/// has it. A pin when the organizer dropped one on the map, otherwise the
/// venue's name for a maps app to search.

const pinOf = ({ latitude, longitude }) =>
  Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
    ? { latitude, longitude }
    : null

export const hasDirections = (event) => Boolean(event.location?.trim() || pinOf(event))

const googleMapsUrl = (event) => {
  const pin = pinOf(event)
  const to = pin ? `${pin.latitude},${pin.longitude}` : event.location?.trim() ?? ''
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: 1, destination: to })}`
}

/// The place link the organizer pasted first, since it opens the named place,
/// and in the app when it is installed. Hudhud's own map for a pin. A venue
/// known only by name still opens Hudhud, just without a pin: the person chose
/// Hudhud, not another map.
const hudhudUrl = (event, link) => {
  try {
    const pasted = new URL(link)
    if (pasted.hostname === 'l.hudhud.sa' && pasted.pathname.startsWith('/p/')) return pasted.href
  } catch { /* none, or not an address */ }
  const pin = pinOf(event)
  return pin
    ? `https://web.hudhud.sa/preview?${new URLSearchParams({ lat: pin.latitude, lng: pin.longitude })}`
    : 'https://l.hudhud.sa/'
}

/// Whatever stands for the venue on a page, opening the two map apps people
/// here navigate with.
export function DirectionsMenu({ event, class: extra, children }) {
  const [link, setLink] = useState(null)
  useEffect(() => {
    let live = true
    getEventMapLink(event.id).then((answer) => live && setLink(answer)).catch(() => {})
    return () => { live = false }
  }, [event.id])

  const venue = event.location?.trim()
  return html`
    <${Menu} class=${extra} label=${venue ? t`الاتجاهات إلى ${venue}` : t('الاتجاهات')} items=${[
      { title: t('هدهد'), icon: Icon.hudhud, href: hudhudUrl(event, link), onSelect: click },
      { title: t('خرائط قوقل'), icon: Icon.googleMaps, href: googleMapsUrl(event), onSelect: click }
    ]}>${children}<//>
  `
}
