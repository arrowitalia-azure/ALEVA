import { useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Translator } from './i18n'
import type { Category, Garment } from './types'
import { loadSeason, type Season } from './lib/colorSeason'
import { freshWeather, needsOuterwear, suggestOutfits, type WeatherSnapshot } from './lib/outfitSuggestions'

type Props = {
  client: SupabaseClient
  userId: string
  garments: Garment[]
  categories: Category[]
  urls: Record<string, string>
  weather: WeatherSnapshot | null
  t: Translator
  onUse: (ids: string[]) => void
}

export function OutfitSuggestions({ client, userId, garments, categories, urls, weather, t, onUse }: Props) {
  const [season, setSeason] = useState<Season | null>(null)
  const [seasonState, setSeasonState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    setSeasonState('loading')
    loadSeason(client, userId).then(value => {
      if (active) { setSeason(value); setSeasonState('ready') }
    }).catch(() => { if (active) { setSeason(null); setSeasonState('error') } })
    return () => { active = false }
  }, [client, userId, retry])

  const forecast = freshWeather(weather, Date.now())
  const result = useMemo(
    () => suggestOutfits(garments, categories, userId, forecast, seasonState === 'ready' ? season : null),
    [garments, categories, userId, forecast, seasonState, season],
  )
  return <section className="outfit-suggestions" aria-labelledby="outfit-suggestions-title">
    <h2 id="outfit-suggestions-title">{t('outfitIdeas')}</h2>
    <p>{t('outfitIdeasIntro')}</p>
    <p>{forecast
      ? <>{t('outfitWeatherUsed')} {weather?.label || t('weatherGps')} · {Math.round(forecast.current.temperature)} °C · {forecast.current.time.replace('T', ' ')} ({forecast.timezone}). {needsOuterwear(forecast) ? t('outfitWeatherLayer') : t('outfitWeatherNoLayer')}</>
      : t('outfitWeatherMissing')}</p>
    {seasonState === 'loading' && <p role="status">{t('loading')}</p>}
    {seasonState === 'error' && <p role="alert">{t('outfitSeasonError')} <button type="button" className="text-button" onClick={() => setRetry(value => value + 1)}>{t('retry')}</button></p>}
    {seasonState === 'ready' && <p>{season ? <>{t('outfitSeasonUsed')} {t(season)}. {t('outfitSeasonExact')}</> : t('outfitSeasonMissing')}</p>}
    {seasonState !== 'loading' && <>
      {!result.outfits.length ? <p role="status">{t('outfitInsufficient')}</p> : <>
        <p>{t('outfitUseHelp')}</p>
        {!result.hasFootwear && <p>{t('outfitNoShoes')}</p>}
        {forecast && needsOuterwear(forecast) && !result.hasOuterwear && <p>{t('outfitNoLayer')}</p>}
        <div className="outfit-ideas">{result.outfits.map((outfit, index) => <article className="outfit-idea" key={outfit.garments.map(garment => garment.id).join('|')}>
          <h3>{t('outfitIdea')} {index + 1}</h3>
          <div className="outfit-idea-pieces">{outfit.garments.map(garment => {
            const name = garment.name || t('unnamedGarment')
            const url = garment.original_image_path ? urls[garment.original_image_path] : undefined
            return <div key={garment.id}>{url ? <img src={url} alt="" /> : <span className="placeholder">{t('noPhoto')}</span>}<span>{name}</span></div>
          })}</div>
          {seasonState === 'ready' && season && <p>{t('outfitPaletteMatches')}: {outfit.paletteMatches}</p>}
          {outfit.coordinatedBase && <p>{t('outfitColorRule')}</p>}
          <button type="button" className="secondary" onClick={() => onUse(outfit.garments.map(garment => garment.id))} aria-label={`${t('outfitUse')} ${index + 1}`}>{t('outfitUse')}</button>
        </article>)}</div>
      </>}
    </>}
  </section>
}
