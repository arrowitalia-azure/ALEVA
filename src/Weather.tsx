import { useEffect, useRef, useState, type FormEvent } from 'react'
import { fetchForecast, searchPlaces, weatherKind, type Forecast, type Place } from './lib/weather'
import type { WeatherSnapshot } from './lib/outfitSuggestions'
import type { Language, Translator } from './i18n'

export function Weather({ t, language, onForecastChange }: { t: Translator; language: Language; onForecastChange: (weather: WeatherSnapshot | null) => void }) {
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[] | null>(null)
  const [searchState, setSearchState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [location, setLocation] = useState<Place | null>(null)
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [weatherState, setWeatherState] = useState<'idle' | 'locating' | 'loading' | 'error' | 'denied' | 'unavailable'>('idle')
  const searchController = useRef<AbortController | null>(null)
  const weatherController = useRef<AbortController | null>(null)
  const requestId = useRef(0)
  useEffect(() => () => { searchController.current?.abort(); weatherController.current?.abort(); requestId.current++ }, [])

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = query.trim()
    if (name.length < 2) { setPlaces(null); setSearchState('error'); return }
    searchController.current?.abort()
    const controller = new AbortController()
    searchController.current = controller
    setSearchState('loading'); setPlaces(null)
    try {
      const results = await searchPlaces(name, language, controller.signal)
      if (!controller.signal.aborted) { setPlaces(results); setSearchState('idle') }
    } catch {
      if (!controller.signal.aborted) setSearchState('error')
    }
  }

  async function load(place: Place, id: number) {
    const controller = new AbortController()
    weatherController.current = controller
    setLocation(place); setForecast(null); onForecastChange(null); setWeatherState('loading')
    try {
      const result = await fetchForecast(place.latitude, place.longitude, controller.signal)
      if (!controller.signal.aborted && id === requestId.current) { setForecast(result); onForecastChange({ forecast: result, receivedAt: Date.now(), label: place.name ? `${place.name}${place.detail ? ` — ${place.detail}` : ''}` : '' }); setWeatherState('idle') }
    } catch {
      if (!controller.signal.aborted && id === requestId.current) setWeatherState('error')
    }
  }

  function choose(place: Place) {
    searchController.current?.abort(); setSearchState('idle')
    weatherController.current?.abort()
    const id = ++requestId.current
    setPlaces(null)
    void load(place, id)
  }

  function locate() {
    searchController.current?.abort(); setSearchState('idle')
    weatherController.current?.abort()
    const id = ++requestId.current
    setForecast(null); onForecastChange(null); setLocation(null); setPlaces(null)
    if (!navigator.geolocation || !window.isSecureContext) { setWeatherState('unavailable'); return }
    setWeatherState('locating')
    navigator.geolocation.getCurrentPosition(
      position => { if (id === requestId.current) void load({ name: '', detail: '', latitude: position.coords.latitude, longitude: position.coords.longitude }, id) },
      error => { if (id === requestId.current) setWeatherState(error.code === 1 ? 'denied' : 'unavailable') },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 },
    )
  }

  const labels = { clear: 'weatherClear', cloudy: 'weatherCloudy', fog: 'weatherFog', rain: 'weatherRain', snow: 'weatherSnow', showers: 'weatherShowers', storm: 'weatherStorm', unknown: 'weatherUnknown' } as const
  const condition = (code: number) => t(labels[weatherKind(code)])
  return <section className="weather" aria-labelledby="weather-title">
    <p className="eyebrow">04 / ALEVA</p><h1 id="weather-title">{t('weather')}</h1>
    <p>{t('weatherPrivacy')}</p>
    <div className="weather-controls">
      <button className="secondary" type="button" onClick={locate}>{t('weatherUseGps')}</button>
      <form className="weather-search" onSubmit={e => void search(e)}>
        <label>{t('weatherCity')}<input value={query} onChange={e => { searchController.current?.abort(); setSearchState('idle'); setPlaces(null); setQuery(e.target.value) }} minLength={2} maxLength={100} required /></label>
        <button className="secondary" disabled={searchState === 'loading'}>{t('weatherSearch')}</button>
      </form>
    </div>
    {searchState === 'loading' && <p role="status">{t('loading')}</p>}
    {searchState === 'error' && <p className="error" role="alert">{t('weatherSearchError')}</p>}
    {places && (places.length ? <ul className="weather-places" aria-label={t('weatherResults')}>{places.map((place, index) => <li key={`${place.latitude}-${place.longitude}-${index}`}><button className="text-button" onClick={() => choose(place)}>{place.name}{place.detail ? ` — ${place.detail}` : ''}</button></li>)}</ul> : <p role="status">{t('weatherNoResults')}</p>)}
    {(weatherState === 'locating' || weatherState === 'loading') && <p role="status">{weatherState === 'locating' ? t('weatherLocating') : t('loading')}</p>}
    {weatherState === 'denied' && <p className="error" role="alert">{t('weatherDenied')}</p>}
    {weatherState === 'unavailable' && <p className="error" role="alert">{t('weatherUnavailable')}</p>}
    {weatherState === 'error' && <div role="alert" className="error"><p>{t('weatherError')}</p>{location && <button className="secondary" onClick={() => choose(location)}>{t('retry')}</button>}</div>}
    {forecast && location && <div className="weather-report">
      <h2>{location.name ? `${location.name}${location.detail ? ` — ${location.detail}` : ''}` : t('weatherGps')}</h2>
      <p>{t('weatherCurrent')}: <strong>{Math.round(forecast.current.temperature)} °C</strong> · {condition(forecast.current.code)}<br /><small>{t('weatherObserved')}: {forecast.current.time.replace('T', ' ')} ({forecast.timezone})</small></p>
      <h3>{t('weatherForecast')}</h3>
      <ul className="weather-days">{forecast.days.map(day => <li key={day.date}>
        <strong>{new Intl.DateTimeFormat(language, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day.date}T12:00:00Z`))}</strong>
        <span>{condition(day.code)}</span><span>{Math.round(day.min)}° / {Math.round(day.max)}°</span><span>{t('weatherRainChance')}: {day.rain === null ? '—' : `${day.rain}%`}</span>
      </li>)}</ul>
      <small>{t('weatherSource')}</small>
    </div>}
  </section>
}
