import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Language, Translator } from './i18n'
import type { Garment } from './types'
import { freshWeather, type WeatherSnapshot } from './lib/outfitSuggestions'
import { requestStylist, verifyAvailable } from './lib/stylist'
import type { StylistResult, StylistTurn } from '../supabase/functions/outfit-stylist/schema'

type Props = {
  client: SupabaseClient; userId: string; garments: Garment[]; weather: WeatherSnapshot | null
  language: Language; t: Translator; onUse: (ids: string[]) => Promise<boolean>
}
type Message = { text: string; result: StylistResult }

export function OutfitStylist({ client, userId, garments, weather, language, t, onUse }: Props) {
  const enabled = import.meta.env.VITE_STYLIST_ENABLED === 'true'
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'unavailable' | 'limit' | 'changed' | 'empty' | 'tooMany' | null>(null)
  const [notice, setNotice] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => { controller.current?.abort() }, [])
  const forecast = freshWeather(weather, Date.now())

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!enabled || !consent || busy || !text.trim() || messages.length >= 5) return
    const request = new AbortController()
    controller.current = request
    const turns: StylistTurn[] = messages.map((message, index) => ({ text: message.text, previousIds: index ? messages[index - 1].result.garmentIds : [] }))
    turns.push({ text: text.trim(), previousIds: messages.length ? messages[messages.length - 1].result.garmentIds : [] })
    setBusy(true); setConsent(false); setError(null); setNotice(false)
    try {
      const current = freshWeather(weather, Date.now())
      const result = await requestStylist(client, {
        turns, language,
        weather: current ? { temperature: current.current.temperature, code: current.current.code, observedAt: current.current.time, timezone: current.timezone } : null,
      }, request.signal)
      if (!request.signal.aborted) { setMessages([...messages, { text: text.trim(), result }]); setText('') }
    } catch (failure) {
      if (!request.signal.aborted) {
        const status = typeof failure === 'object' && failure !== null && 'context' in failure && failure.context instanceof Response ? failure.context.status : 0
        let code = ''
        if (typeof failure === 'object' && failure !== null && 'context' in failure && failure.context instanceof Response) {
          try { code = (await failure.context.clone().json()).error } catch { code = '' }
        }
        setError(status === 429 ? 'limit' : status === 409 ? 'changed' : code === 'wardrobe_empty' ? 'empty' : code === 'wardrobe_limit' ? 'tooMany' : 'unavailable')
      }
    } finally { if (!request.signal.aborted) setBusy(false) }
  }
  async function use(ids: string[]) {
    setBusy(true); setError(null); setNotice(false)
    try {
      if (!await verifyAvailable(client, userId, ids)) { setError('changed'); return }
      if (await onUse(ids)) setNotice(true)
    } catch { setError('unavailable') }
    finally { setBusy(false) }
  }
  function reset() { setMessages([]); setText(''); setConsent(false); setError(null); setNotice(false) }

  return <section className="outfit-suggestions" aria-labelledby="stylist-title">
    <h2 id="stylist-title">{t('stylistTitle')}</h2>
    {!enabled ? <p>{t('stylistDisabled')}</p> : <>
      <p>{t('stylistIntro')}</p><p>{t('stylistPrivacy')}</p><p>{t('stylistQuota')}</p>
      <p><a className="selfie-link" href="https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/openai/data-privacy" target="_blank" rel="noopener noreferrer">{t('selfiePrivacyLink')}</a></p>
      <p>{forecast ? <>{t('stylistWeather')} {weather?.label || t('weatherGps')} · {Math.round(forecast.current.temperature)} °C · {forecast.current.time.replace('T', ' ')} ({forecast.timezone})</> : t('stylistNoWeather')}</p>
      {messages.map((message, index) => <article className="stylist-message" key={index}>
        <p><strong>{t('stylistYou')}:</strong> {message.text}</p>
        <p><strong>{t('stylistTitle')}:</strong> {message.result.explanation}</p>
        {message.result.garmentIds.length > 0 && <><ul>{message.result.garmentIds.map(id => {
          const item = garments.find(garment => garment.id === id && garment.user_id === userId && garment.status === 'available')
          return <li key={id}>{item ? item.name || t('unnamedGarment') : t('missingGarment')}</li>
        })}</ul><button type="button" className="secondary" disabled={busy} onClick={() => void use(message.result.garmentIds)}>{t('outfitUse')}</button></>}
      </article>)}
      {error && <p className="error" role="alert">{t(error === 'limit' ? 'stylistLimit' : error === 'changed' ? 'stylistChanged' : error === 'empty' ? 'stylistEmpty' : error === 'tooMany' ? 'stylistTooMany' : 'stylistError')}</p>}
      {notice && <p role="status">{t('stylistApplied')}</p>}
      {messages.length < 5 ? <form onSubmit={event => void submit(event)}>
        <label>{t('stylistMessage')}<textarea value={text} maxLength={500} required disabled={busy} onChange={event => setText(event.target.value)} /></label>
        <label className="checkbox-row"><input type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)} />{t('stylistConsent')}</label>
        <button className="primary" disabled={busy || !consent || !text.trim()}>{busy ? t('loading') : t('stylistSend')}</button>
      </form> : <p>{t('stylistMaxTurns')}</p>}
      <button type="button" className="text-button" disabled={busy} onClick={reset}>{t('stylistReset')}</button>
    </>}
  </section>
}
