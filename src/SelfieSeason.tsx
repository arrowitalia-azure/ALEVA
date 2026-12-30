import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Translator } from './i18n'
import type { Season } from './lib/colorSeason'
import { prepareSelfie, requestSelfieSuggestion } from './lib/selfie'
import { PhotoPicker } from './PhotoPicker'

export function SelfieSeason({ client, t, onSuggestion }: { client: SupabaseClient; t: Translator; onSuggestion: (season: Season) => void }) {
  const enabled = import.meta.env.VITE_SELFIE_AI_ENABLED === 'true'
  const [photo, setPhoto] = useState<File | null>(null)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'photo' | 'limit' | 'unavailable' | null>(null)
  const [result, setResult] = useState<Season | 'uncertain' | null>(null)
  const [pickerKey, setPickerKey] = useState(0)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  async function analyze() {
    if (!photo || !consent || busy) return
    const controller = new AbortController()
    abort.current = controller
    setBusy(true); setConsent(false); setError(null); setResult(null)
    try {
      let prepared: Blob
      try { prepared = await prepareSelfie(photo) } catch { if (!controller.signal.aborted) setError('photo'); return }
      if (controller.signal.aborted) return
      const next = await requestSelfieSuggestion(client, prepared, controller.signal)
      if (!controller.signal.aborted) setResult(next)
    } catch (failure) {
      if (!controller.signal.aborted) {
        const status = typeof failure === 'object' && failure !== null && 'context' in failure && failure.context instanceof Response ? failure.context.status : 0
        setError(status === 429 ? 'limit' : 'unavailable')
      }
    } finally { if (!controller.signal.aborted) setBusy(false) }
  }
  return <section className="selfie-season" aria-labelledby="selfie-title">
    <h2 id="selfie-title">{t('selfieTitle')}</h2>
    {!enabled ? <p>{t('selfieDisabled')}</p> : <>
      <p>{t('selfieIntro')}</p><p>{t('selfiePrivacy')}</p>
      <p><a className="selfie-link" href="https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/openai/data-privacy" target="_blank" rel="noopener noreferrer">{t('selfiePrivacyLink')}</a></p>
      <PhotoPicker key={pickerKey} t={t} selfie disabled={busy} onChange={file => { abort.current?.abort(); setBusy(false); setPhoto(file); setConsent(false); setResult(null); setError(null) }} />
      {photo && <button className="text-button" type="button" disabled={busy} onClick={() => { setPhoto(null); setConsent(false); setResult(null); setError(null); setPickerKey(value => value + 1) }}>{t('selfieRemove')}</button>}
      <label className="checkbox-row"><input type="checkbox" checked={consent} disabled={!photo || busy} onChange={event => setConsent(event.target.checked)} />{t('selfieConsent')}</label>
      <button type="button" className="secondary" disabled={!photo || !consent || busy} onClick={() => void analyze()}>{busy ? t('selfieAnalyzing') : t('selfieAnalyze')}</button>
      {error && <p className="error" role="alert">{t(error === 'photo' ? 'selfieInvalid' : error === 'limit' ? 'selfieLimit' : 'selfieError')}</p>}
      {result === 'uncertain' && <p role="status">{t('selfieUncertain')}</p>}
      {result && result !== 'uncertain' && <div role="status"><p>{t('selfieSuggestion')}: <strong>{t(result)}</strong>. {t('selfieReview')}</p><button type="button" className="secondary" onClick={() => { onSuggestion(result); setResult(null) }}>{t('selfieUseSuggestion')}</button></div>}
    </>}
  </section>
}
