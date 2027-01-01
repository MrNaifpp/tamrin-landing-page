import { useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact.js'
import { html, t } from '../words.js'
import { findPlaces, searchMap, warmPlaces } from '../places.js'
import { Icon, Sheet } from '../ui.js'
import { useDismissible } from '../motion.js'
import { click } from '../haptics.js'

/// HometownPicker. The kingdom's towns and villages answer as he types; a
/// place smaller than that list is looked for on the map when he asks.
export function HometownSheet({ place, onPick, onRemove, onClose }) {
  const { closing, dismiss } = useDismissible(null)
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState([])
  /// What the map said to one name: { query, busy, rows, failed }.
  const [map, setMap] = useState(null)
  const [at, setAt] = useState(0)
  const input = useRef(null), list = useRef(null)
  const typed = query.trim()

  useLayoutEffect(() => { warmPlaces(); input.current.focus({ preventScroll: true }) }, [])
  useEffect(() => {
    let live = true
    setAt(0)
    if (map && map.query !== typed) setMap(null)
    findPlaces(typed).then((found) => { if (live) setRows(found) }, () => { if (live) setRows([]) })
    return () => { live = false }
  }, [typed])

  const fromMap = map?.query === typed ? map : null
  const shown = fromMap?.rows?.length ? fromMap.rows : rows
  const canAsk = typed.length > 1 && !fromMap
  const count = shown.length + (canAsk ? 1 : 0)

  async function ask() {
    setMap({ query: typed, busy: true })
    try { setMap({ query: typed, rows: await searchMap(typed) }) } catch { setMap({ query: typed, failed: true }) }
    setAt(0)
  }
  const pick = (row) => { click(0.5); dismiss(() => onPick({ name: row.name, lat: row.lat, lon: row.lon, region: row.region, border: null })) }
  const key = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      if (!typed) return
      at < shown.length ? pick(shown[at]) : canAsk && ask()
      return
    }
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!by || !count) return
    event.preventDefault()
    const next = (at + by + count) % count
    setAt(next)
    list.current?.querySelectorAll('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' })
  }

  return html`
    <${Sheet} title="من وين طال عمرك؟" tone="auto" tall leave="إلغاء" closing=${closing} onClose=${onClose} class="places">
      <label class="search-field">
        <${Icon.search} />
        <input ref=${input} type="text" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false"
               role="combobox" aria-expanded=${count > 0} aria-controls="places-list" aria-autocomplete="list"
               aria-activedescendant=${count ? `place-${at}` : undefined} aria-label="اسم القرية أو المحافظة أو المدينة"
               placeholder="اسم القرية أو المحافظة أو المدينة" value=${query}
               onInput=${(event) => setQuery(event.target.value)} onKeyDown=${key} />
        ${query && html`<button type="button" onClick=${() => { setQuery(''); input.current.focus({ preventScroll: true }) }} aria-label="امسح"><${Icon.xmarkCircle} /></button>`}
      </label>

      <div class="places-body">
        ${!typed && html`
          <div class="places-empty">
            <${Icon.pin} />
            <h3>من وين طال عمرك؟</h3>
            <p>اكتب أصغر مكان أنت منه: القرية أو المحافظة أو المدينة. منه يبدأ إعلانك لو صرت رجل المباراة.</p>
            ${place && html`<button class="quiet-button" onClick=${() => dismiss(onRemove)}>إزالة «${place.name}»</button>`}
          </div>`}

        ${typed && count > 0 && html`
          <ul class="places-list" id="places-list" role="listbox" aria-label="الأماكن" ref=${list}>
            ${shown.map((row, i) => html`
              <li key=${row.id} id=${`place-${i}`} role="option" aria-selected=${i === at} class=${i === at ? 'is-at' : ''}
                  onPointerMove=${() => setAt(i)} onClick=${() => pick(row)}>
                <strong>${row.name}</strong><span>${row.about}</span>
              </li>`)}
            ${canAsk && html`
              <li key="ask" id=${`place-${shown.length}`} role="option" aria-selected=${at === shown.length}
                  class="places-ask ${at === shown.length ? 'is-at' : ''}" onPointerMove=${() => setAt(shown.length)} onClick=${ask}>
                <${Icon.search} /><strong>${rows.length ? t`مو موجود؟ ابحث عن «${typed}» في الخريطة` : t`ابحث عن «${typed}» في الخريطة`}</strong>
              </li>`}
          </ul>`}

        ${fromMap?.busy && html`<div class="places-note"><span class="card-spin"></span></div>`}
        ${fromMap?.failed && html`<p class="places-note">تعذّر البحث في الخريطة. <button onClick=${ask}>حاول مرة ثانية</button></p>`}
        ${fromMap?.rows && !fromMap.rows.length && html`<p class="places-note">ما لقينا «${typed}» داخل السعودية. جرّب اسم أقرب محافظة أو مدينة.</p>`}
        ${typed && count > 0 && html`<a class="places-source" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">الأماكن من © OpenStreetMap</a>`}
      </div>
    <//>
  `
}
