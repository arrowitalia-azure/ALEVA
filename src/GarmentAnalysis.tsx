import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Category } from './types'
import type { Translator } from './i18n'
import type { GarmentSuggestion } from '../supabase/functions/garment-analysis/schema'
import { prepareSelfie } from './lib/selfie'
import { requestGarmentSuggestion } from './lib/garmentAnalysis'

type Props = {
  client: SupabaseClient
  photo: File | null
  categories: Category[]
  t: Translator
  onApply: (category: string, color: string) => boolean
}

export function GarmentAnalysis({ client, photo, categories, t, onApply }: Props) {
  const enabled = import.meta.env.VITE_GARMENT_AI_ENABLED === 'true'
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'photo' | 'limit' | 'unavailable' | null>(null)
  const [result, setResult] = useState<GarmentSuggestion | null>(null)
  const [category, setCategory] = useState('')
  const [applied, setApplied] = useState<boolean | null>(null)
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    setConsent(false); setResult(null); setError(null); setCategory(''); setApplied(null); setBusy(false)
    return () => { abort.current?.abort(); abort.current = null }
  }, [photo])

  async function analyze() {
    if (!photo || !consent || busy) return
    const controller = new AbortController()
    abort.current = controller
    setBusy(true); setConsent(false); setError(null); setResult(null); setApplied(null)
    try {
      let prepared: Blob
      try { prepared = await prepareSelfie(photo) } catch { if (!controller.signal.aborted) setError('photo'); return }
      if (controller.signal.aborted) return
      const next = await requestGarmentSuggestion(client, prepared, controller.signal)
      if (!controller.signal.aborted) setResult(next)
    } catch (failure) {
      if (!controller.signal.aborted) {
        const status = typeof failure === 'object' && failure !== null && 'context' in failure && failure.context instanceof Response ? failure.context.status : 0
        setError(status === 429 ? 'limit' : 'unavailable')
      }
    } finally { if (!controller.signal.aborted) setBusy(false) }
  }

  return <section className="garment-analysis full" aria-labelledby="garment-analysis-title">
    <h3 id="garment-analysis-title">{t('garmentAiTitle')}</h3>
    {!enabled ? <p>{t('garmentAiDisabled')}</p> : <>
      <p>{t('garmentAiIntro')}</p><p>{t('garmentAiPrivacy')}</p>
      <p><a className="selfie-link" href="https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/openai/data-privacy" target="_blank" rel="noopener noreferrer">{t('selfiePrivacyLink')}</a></p>
      <label className="checkbox-row"><input type="checkbox" checked={consent} disabled={!photo || busy} onChange={event => setConsent(event.target.checked)} />{t('garmentAiConsent')}</label>
      <button type="button" className="secondary" disabled={!photo || !consent || busy} onClick={() => void analyze()}>{busy ? t('selfieAnalyzing') : t('garmentAiAnalyze')}</button>
      {error && <p className="error" role="alert">{t(error === 'photo' ? 'selfieInvalid' : error === 'limit' ? 'selfieLimit' : 'selfieError')}</p>}
      {result && <div className="garment-analysis-result" role="status">
        <p>{t('garmentAiResult')}</p>
        <dl>
          <div><dt>{t('garmentAiKind')}</dt><dd>{t(`garmentKind_${result.kind}`)}</dd></div>
          <div><dt>{t('color')}</dt><dd>{t(`garmentColor_${result.color}`)}</dd></div>
          <div><dt>{t('garmentAiMaterial')}</dt><dd>{t(`garmentMaterial_${result.material}`)}</dd></div>
        </dl>
        <p>{t('garmentAiMaterialHelp')}</p>
        <label>{t('garmentAiCategory')}<select value={category} onChange={event => { setCategory(event.target.value); setApplied(null) }}>
          <option value="">{t('garmentAiNoCategory')}</option>
          {categories.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select></label>
        <button type="button" className="secondary" onClick={() => setApplied(onApply(category, result.color === 'uncertain' ? '' : t(`garmentColor_${result.color}`)))}>{t('garmentAiApply')}</button>
        {applied !== null && <p role="status">{t(applied ? 'garmentAiApplied' : 'garmentAiNothingApplied')}</p>}
      </div>}
    </>}
  </section>
}
