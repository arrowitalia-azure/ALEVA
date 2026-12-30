import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Translator } from './i18n'
import { colors, isSeason, loadSeason, palettes, saveSeason, seasons, type Color, type Season } from './lib/colorSeason'
import { SelfieSeason } from './SelfieSeason'

export function ColorSeason({ client, userId, t, visible }: { client: SupabaseClient; userId: string; t: Translator; visible: boolean }) {
  const [selected, setSelected] = useState<Season | null>(null)
  const [saved, setSaved] = useState<Season | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'loadError' | 'saving'>('loading')
  const [saveError, setSaveError] = useState(false)
  const [notice, setNotice] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    setState('loading')
    loadSeason(client, userId).then(value => {
      if (active) { setSaved(value); setSelected(value); setState('ready') }
    }).catch(() => { if (active) setState('loadError') })
    return () => { active = false }
  }, [client, userId, retry])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setState('saving'); setSaveError(false); setNotice(false)
    try {
      await saveSeason(client, userId, selected)
      setSaved(selected); setNotice(true)
    } catch { setSaveError(true) }
    finally { setState('ready') }
  }

  const swatch = (color: Color) => <li key={color}><span className="color-swatch" style={{ backgroundColor: colors[color] }} aria-hidden="true" /><span>{t(color)}</span></li>
  return <section className="color-season" aria-labelledby="color-season-title">
    <p className="eyebrow">05 / ALEVA</p><h1 id="color-season-title">{t('colorSeason')}</h1>
    <p>{t('colorSeasonIntro')}</p><p>{t('colorSeasonPrivacy')}</p>
    {state === 'loading' && <p role="status">{t('loading')}</p>}
    {state === 'loadError' && <div role="alert" className="error"><p>{t('colorSeasonLoadError')}</p><button className="secondary" onClick={() => setRetry(value => value + 1)}>{t('retry')}</button></div>}
    {(state === 'ready' || state === 'saving') && <>
      {visible && <SelfieSeason client={client} t={t} onSuggestion={season => { setSelected(season); setNotice(false); setSaveError(false) }} />}
      <form className="color-season-form" onSubmit={e => void submit(e)}>
        <label>{t('colorSeasonChoose')}<select value={selected ?? ''} disabled={state === 'saving'} onChange={e => { setSelected(isSeason(e.target.value) ? e.target.value : null); setNotice(false); setSaveError(false) }}>
          <option value="">{t('colorSeasonNone')}</option>
          {seasons.map(season => <option key={season} value={season}>{t(season)}</option>)}
        </select></label>
        <button className="primary" disabled={state === 'saving' || selected === saved}>{state === 'saving' ? t('saving') : t('save')}</button>
      </form>
      {selected !== saved && <p role="status">{t('colorSeasonUnsaved')}</p>}
      {notice && <p role="status">{t('updated')}</p>}
      {saveError && <p className="error" role="alert">{t('colorSeasonSaveError')}</p>}
      {selected ? <div className="color-palette">
        <h2>{t(selected)}</h2>
        <h3>{t('colorRecommended')}</h3><ul className="color-swatches">{palettes[selected].recommended.map(swatch)}</ul>
        <h3>{t('colorAlternatives')}</h3><ul className="color-swatches">{palettes[selected].alternatives.map(swatch)}</ul>
        <h3>{t('colorCombinations')}</h3><ul>{palettes[selected].combinations.map(([first, second]) => <li key={`${first}-${second}`}>{t(first)} + {t(second)}</li>)}</ul>
      </div> : <p>{t('colorSeasonEmpty')}</p>}
    </>}
  </section>
}
