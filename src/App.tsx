import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { deleteGarment, loadData, saveGarment, signedImages, type GarmentInput } from './lib/api'
import { filterGarments } from './lib/wardrobe'
import { mergeGarmentSuggestion } from './lib/garmentAnalysis'
import { PhotoPicker } from './PhotoPicker'
import { Weather } from './Weather'
import { ColorSeason } from './ColorSeason'
import { GarmentAnalysis } from './GarmentAnalysis'
import { OutfitSuggestions } from './OutfitSuggestions'
import { OutfitStylist } from './OutfitStylist'
import { verifyAvailable } from './lib/stylist'
import { weatherMaxAge, type WeatherSnapshot } from './lib/outfitSuggestions'
import { translate, type Language, type Translator } from './i18n'
import type { Category, Garment, GarmentStatus, Outfit } from './types'

const client = supabase
const Wardrobe3D = lazy(() => import('./Wardrobe3D').then(module => ({ default: module.Wardrobe3D })))
const errorText = (error: unknown) => error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String(error.message) : String(error)

class Wardrobe3DBoundary extends Component<{ children: ReactNode; fallback: string }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <p role="alert" className="error">{this.props.fallback}</p> : this.props.children }
}

export default function App() {
  const [language, setLanguage] = useState<Language>(() => localStorage.getItem('aleva-language') === 'en' ? 'en' : 'it')
  const [dark, setDark] = useState(() => localStorage.getItem('aleva-theme') === 'dark')
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [sessionError, setSessionError] = useState('')
  const t = useMemo(() => translate(language), [language])

  useEffect(() => {
    document.documentElement.lang = language
    localStorage.setItem('aleva-language', language)
  }, [language])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('aleva-theme', dark ? 'dark' : 'light')
  }, [dark])
  useEffect(() => {
    if (!client) { setReady(true); return }
    let active = true
    client.auth.getSession().then(({ data, error }) => {
      if (active) { if (error) setSessionError(error.message); setSession(data.session); setReady(true) }
    }).catch(error => { if (active) { setSessionError(errorText(error)); setReady(true) } })
    const { data: listener } = client.auth.onAuthStateChange((_event, next) => { setSession(next); setReady(true) })
    return () => { active = false; listener.subscription.unsubscribe() }
  }, [])

  return <div className="app">
    <header className="topbar"><a className="logo" href="#home">ALEVA<span>.</span></a><span className="alpha">{t('alpha')}</span>
      <div className="header-controls">
        <button className="text-button" onClick={() => setLanguage(language === 'it' ? 'en' : 'it')} aria-label={t('language')}>{language.toUpperCase()}</button>
        <button className="text-button" onClick={() => setDark(!dark)} aria-label={t('theme')}>{dark ? '☀' : '☾'}</button>
        {session && <button className="text-button" onClick={async () => { const { error } = await client!.auth.signOut(); if (error) window.alert(error.message) }}>{t('logout')}</button>}
      </div>
    </header>
    {!client ? <main className="auth"><p className="eyebrow">{t('alpha')}</p><h1>{t('setup')}</h1><p>{t('setupText')}</p></main>
      : !ready ? <main className="auth">{t('loading')}</main>
      : sessionError ? <main className="auth"><h1>{t('error')}</h1><p role="alert">{sessionError}</p><button className="secondary" onClick={() => window.location.reload()}>{t('retry')}</button></main>
      : !session ? <Login t={t} />
      : <PrivateApp key={session.user.id} session={session} t={t} language={language} />}
  </div>
}

function Login({ t }: { t: Translator }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true); setError('')
    const result = await client!.auth.signInWithPassword({ email: String(form.get('email')).trim(), password: String(form.get('password')) })
    if (result.error) setError(result.error.message)
    setBusy(false)
  }
  return <main className="auth"><p className="eyebrow">{t('tagline')}</p><h1>{t('welcome')}</h1><p>{t('intro')}</p>
    <form className="auth-form" onSubmit={submit}>
      <label>{t('email')}<input name="email" type="email" autoComplete="email" required /></label>
      <label>{t('password')}<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? t('loading') : t('login')}</button>
    </form>
  </main>
}

function PrivateApp({ session, t, language }: { session: Session; t: Translator; language: Language }) {
  const [access, setAccess] = useState<'loading' | 'allowed' | 'denied' | 'error'>('loading')
  const [accessError, setAccessError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    setAccess('loading')
    client!.rpc('aleva_is_alpha').then(({ data, error }) => {
      if (!active) return
      if (error) { setAccessError(error.message); setAccess('error') }
      else setAccess(data === true ? 'allowed' : 'denied')
    })
    return () => { active = false }
  }, [session.user.id, retry])
  if (access === 'loading') return <main className="auth">{t('loading')}</main>
  if (access !== 'allowed') return <main className="auth"><h1>{access === 'denied' ? t('denied') : t('error')}</h1>
    {accessError && access === 'error' && <p role="alert">{accessError}</p>}
    <button className="secondary" onClick={() => setRetry(value => value + 1)}>{t('retry')}</button>
  </main>
  return <Workspace session={session} t={t} language={language} />
}

function Workspace({ session, t, language }: { session: Session; t: Translator; language: Language }) {
  const [tab, setTab] = useState<'wardrobe' | 'outfits' | 'settings' | 'weather' | 'colorSeason' | 'wardrobe3d'>('wardrobe')
  const [visitedColorSeason, setVisitedColorSeason] = useState(false)
  const [visitedOutfits, setVisitedOutfits] = useState(false)
  const [outfitWeather, setOutfitWeather] = useState<WeatherSnapshot | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [garments, setGarments] = useState<Garment[]>([])
  const [outfits, setOutfits] = useState<Outfit[]>([])
  const [displayName, setDisplayName] = useState('')
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState<Garment | 'new' | null>(null)
  const [detail, setDetail] = useState<Garment | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [stylistSelection, setStylistSelection] = useState(false)
  const [outfitName, setOutfitName] = useState('')
  const userId = session.user.id

  const refresh = useCallback(async () => {
    const result = await loadData(client!, userId)
    setCategories(result.categories); setGarments(result.garments); setOutfits(result.outfits); setDisplayName(result.displayName)
  }, [userId])
  useEffect(() => {
    let active = true
    loadData(client!, userId).then(result => {
      if (!active) return
      setCategories(result.categories); setGarments(result.garments); setOutfits(result.outfits); setDisplayName(result.displayName)
    }).catch(e => { if (active) setError(errorText(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [userId])
  useEffect(() => {
    let active = true
    const load = () => signedImages(client!, garments).then(result => {
      if (active) { setUrls(result.urls); if (result.failed) setError(t('imageLoadError')) }
    }).catch(e => { if (active) setError(`${t('imageLoadError')} ${errorText(e)}`) })
    void load()
    const timer = window.setInterval(load, 45 * 60 * 1000)
    return () => { active = false; window.clearInterval(timer) }
  }, [garments, t])
  useEffect(() => {
    if (!outfitWeather) return
    const remaining = outfitWeather.receivedAt + weatherMaxAge - Date.now()
    if (remaining <= 0) { setOutfitWeather(null); return }
    const timer = window.setTimeout(() => setOutfitWeather(null), remaining)
    return () => window.clearTimeout(timer)
  }, [outfitWeather])

  async function run(action: () => Promise<void>, success = true) {
    setBusy(true); setError(''); setNotice('')
    try { await action(); await refresh(); if (success) setNotice(t('updated')); return true }
    catch (e) { setError(errorText(e) === 'INVALID_PHOTO' ? t('invalidPhoto') : errorText(e)); return false }
    finally { setBusy(false) }
  }
  async function categoryAction(action: 'add' | 'rename' | 'delete', item?: Category, name?: string) {
    if (action === 'delete' && !window.confirm(t('confirmCategory'))) return false
    const next = action === 'rename' ? window.prompt(t('name'), item!.name)?.trim() : name?.trim()
    if (action !== 'delete' && !next) return false
    return run(async () => {
      const request = action === 'add'
        ? client!.from('aleva_categories').insert({ user_id: userId, name: next })
        : action === 'rename'
          ? client!.from('aleva_categories').update({ name: next }).eq('id', item!.id)
          : client!.from('aleva_categories').delete().eq('id', item!.id)
      const result = await request
      if (result.error) throw result.error
    })
  }
  const filtered = filterGarments(garments, query, category, status)
  const image = (garment: Garment) => garment.original_image_path ? urls[garment.original_image_path] : undefined
  const garmentName = (garment: Garment) => garment.name || t('unnamedGarment')
  const selectedGarments = selected.map(id => garments.find(g => g.id === id)).filter((g): g is Garment => !!g)
  function move(index: number, direction: number) {
    const copy = [...selected]; const other = index + direction
    if (other < 0 || other >= copy.length) return
    ;[copy[index], copy[other]] = [copy[other], copy[index]]
    setSelected(copy)
  }
  if (loading) return <main className="auth">{t('loading')}</main>
  return <main className="workspace" id="home">
    <nav className="tabs" aria-label="ALEVA">
      {(['wardrobe', 'outfits', 'settings', 'weather', 'colorSeason', 'wardrobe3d'] as const).map(item => <button key={item} className={tab === item ? 'active' : ''} onClick={() => { setTab(item); if (item === 'colorSeason') setVisitedColorSeason(true); if (item === 'outfits') setVisitedOutfits(true) }} aria-current={tab === item ? 'page' : undefined}>{t(item)}</button>)}
    </nav>
    {error && <div className="banner error" role="alert">{t('error')}: {error}<button onClick={() => setError('')} aria-label={t('close')}>×</button></div>}
    {notice && <div className="banner" role="status">{notice}<button onClick={() => setNotice('')} aria-label={t('close')}>×</button></div>}
    <div hidden={tab !== 'weather'}><Weather t={t} language={language} onForecastChange={setOutfitWeather} /></div>
    {visitedColorSeason && <div hidden={tab !== 'colorSeason'}><ColorSeason client={client!} userId={userId} t={t} visible={tab === 'colorSeason'} /></div>}
    {tab === 'wardrobe3d' && <Wardrobe3DBoundary fallback={t('wardrobe3dLoadError')}><Suspense fallback={<p role="status">{t('loading')}</p>}><Wardrobe3D garments={garments} urls={urls} t={t} onDetails={setDetail} /></Suspense></Wardrobe3DBoundary>}
    {tab === 'wardrobe' && <>
      <div className="section-heading"><div><p className="eyebrow">01 / ALEVA</p><h1>{t('pieces')}</h1><p>{t('wardrobeIntro')}</p></div><button className="primary" onClick={() => setEditing('new')}>+ {t('addGarment')}</button></div>
      <div className="filters">
        <input aria-label={t('search')} placeholder={t('search')} value={query} onChange={e => setQuery(e.target.value)} />
        <select aria-label={t('category')} value={category} onChange={e => setCategory(e.target.value)}><option value="">{t('allCategories')}</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select aria-label={t('status')} value={status} onChange={e => setStatus(e.target.value)}><option value="">{t('allStatuses')}</option>{(['available', 'laundry', 'archived'] as const).map(s => <option key={s} value={s}>{t(s)}</option>)}</select>
      </div>
      <div className="cards">{filtered.map(g => <article className="garment-card" key={g.id}>
        <button className="image-button" onClick={() => setDetail(g)} aria-label={`${t('details')}: ${garmentName(g)}`}><GarmentImage url={image(g)} alt={garmentName(g)} noPhoto={t('noPhoto')} /></button>
        <div className="card-content"><div><p className="eyebrow">{categories.find(c => c.id === g.category_id)?.name ?? t('noCategory')}</p><h3>{garmentName(g)}</h3><p>{g.brand || t(g.status)}</p></div><button className="text-button" onClick={() => setEditing(g)}>{t('edit')}</button></div>
      </article>)}</div>
      {!filtered.length && <p className="empty">{garments.length ? t('noResults') : t('empty')}</p>}
      <section className="categories"><h2>{t('categories')}</h2><form className="inline-form" onSubmit={e => { e.preventDefault(); const form = e.currentTarget; const name = String(new FormData(form).get('name')); void categoryAction('add', undefined, name).then(saved => { if (saved) form.reset() }) }}><input name="name" aria-label={t('newCategory')} placeholder={t('newCategory')} maxLength={80} required /><button className="secondary" disabled={busy}>{t('add')}</button></form>
        <div className="category-list">{categories.map(c => <div key={c.id}><span>{c.name}</span><button className="text-button" onClick={() => void categoryAction('rename', c)}>{t('rename')}</button><button className="text-button" onClick={() => void categoryAction('delete', c)}>{t('delete')}</button></div>)}</div>
      </section>
    </>}
    {visitedOutfits && <section hidden={tab !== 'outfits'}><div className="section-heading"><div><p className="eyebrow">02 / ALEVA</p><h1>{t('build')}</h1><p>{t('buildIntro')}</p></div></div>
      <OutfitStylist client={client!} userId={userId} garments={garments} weather={outfitWeather} language={language} t={t} onUse={async ids => {
        if (selected.length && !window.confirm(t('outfitReplaceSelection'))) return false
        if (!await verifyAvailable(client!, userId, ids)) throw new Error(t('stylistChanged'))
        await refresh()
        setSelected(ids); setStylistSelection(true); return true
      }} />
      {tab === 'outfits' && <OutfitSuggestions client={client!} userId={userId} garments={garments} categories={categories} urls={urls} weather={outfitWeather} t={t} onUse={ids => {
        if (selected.length && !window.confirm(t('outfitReplaceSelection'))) return
        setSelected(ids); setStylistSelection(false)
      }} />}
      <div className="builder"><div className="builder-pieces">{garments.map(g => <button className={`pick ${selected.includes(g.id) ? 'picked' : ''}`} key={g.id} onClick={() => setSelected(selected.includes(g.id) ? selected.filter(id => id !== g.id) : [...selected, g.id])} aria-pressed={selected.includes(g.id)}><GarmentImage url={image(g)} alt="" noPhoto={t('noPhoto')} /><span>{garmentName(g)}</span></button>)}{!garments.length && <p>{t('noPieces')}</p>}</div>
        <div className="canvas"><p className="eyebrow">{selected.length} {t('selected')}</p><div className="canvas-items">{selectedGarments.map((g, index) => <div className="canvas-item" key={g.id}><GarmentImage url={image(g)} alt={garmentName(g)} noPhoto={t('noPhoto')} /><span>{garmentName(g)}</span><div><button onClick={() => move(index, -1)} aria-label={`${t('moveUp')}: ${garmentName(g)}`} disabled={index === 0}>↑</button><button onClick={() => move(index, 1)} aria-label={`${t('moveDown')}: ${garmentName(g)}`} disabled={index === selectedGarments.length - 1}>↓</button></div></div>)}</div>
          <form onSubmit={e => { e.preventDefault(); if (!selected.length) { setError(t('choosePieces')); return } void run(async () => { if (stylistSelection && !await verifyAvailable(client!, userId, selected)) throw new Error(t('stylistChanged')); const result = await client!.rpc(stylistSelection ? 'aleva_create_stylist_outfit' : 'aleva_create_outfit', { outfit_name: outfitName.trim(), garment_ids: selected }); if (result.error) throw result.error; setSelected([]); setStylistSelection(false); setOutfitName('') }) }}><label>{t('outfitName')}<input value={outfitName} onChange={e => setOutfitName(e.target.value)} maxLength={120} required /></label><button className="primary" disabled={busy || !selected.length}>{t('saveOutfit')}</button></form><p className="muted">{t('builderNote')}</p>
        </div></div>
      <h2>{t('savedOutfits')}</h2><div className="outfit-list">{outfits.map(o => <article className="outfit-card" key={o.id}><div className="outfit-images">{[...o.outfit_items].sort((a, b) => a.position - b.position).map(item => { const g = garments.find(piece => piece.id === item.garment_id); return g ? <GarmentImage key={item.garment_id} url={image(g)} alt={garmentName(g)} noPhoto={t('noPhoto')} /> : <span key={item.garment_id}>{t('missingGarment')}</span> })}</div><div className="card-content"><h3>{o.name}</h3><button className="text-button" disabled={busy} onClick={() => { if (window.confirm(t('confirmOutfit'))) void run(async () => { const result = await client!.from('aleva_outfits').delete().eq('id', o.id); if (result.error) throw result.error }) }}>{t('delete')}</button></div></article>)}</div>{!outfits.length && <p className="empty">{t('emptyOutfits')}</p>}
    </section>}
    {tab === 'settings' && <section className="profile"><p className="eyebrow">03 / ALEVA</p><h1>{t('settings')}</h1><p>{t('profileIntro')}</p><p>{session.user.email}</p><form onSubmit={e => { e.preventDefault(); void run(async () => { const result = await client!.from('aleva_profiles').update({ display_name: displayName.trim() }).eq('user_id', userId); if (result.error) throw result.error }) }}><label>{t('displayName')}<input value={displayName} maxLength={100} onChange={e => setDisplayName(e.target.value)} /></label><button className="primary" disabled={busy}>{t('saveProfile')}</button></form></section>}
    {editing && <GarmentForm key={editing === 'new' ? 'new' : editing.id} item={editing === 'new' ? null : editing} categories={categories} t={t} busy={busy} error={error} onClose={() => setEditing(null)} onSave={(input, file) => void run(async () => { const warning = await saveGarment(client!, userId, input, editing === 'new' ? null : editing, file); setEditing(null); if (warning) setError(t('imageCleanup')) })} />}
    {detail && <div className="modal-backdrop" onClick={() => setDetail(null)}><section className="modal" role="dialog" aria-modal="true" aria-label={garmentName(detail)} onClick={e => e.stopPropagation()}><button className="close" onClick={() => setDetail(null)} aria-label={t('close')}>×</button><div className="detail-image"><GarmentImage url={image(detail)} alt={garmentName(detail)} noPhoto={t('noPhoto')} /></div><p className="eyebrow">{categories.find(c => c.id === detail.category_id)?.name ?? t('noCategory')}</p><h2>{garmentName(detail)}</h2><dl>{([[t('brand'), detail.brand], [t('color'), detail.color], [t('size'), detail.size], [t('status'), t(detail.status)], [t('price'), detail.price === null ? '' : String(detail.price)], [t('wearCount'), detail.wear_count === null ? t('dontRemember') : String(detail.wear_count)], [t('notes'), detail.notes]]).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl><div className="actions"><button className="secondary" onClick={() => { setDetail(null); setEditing(detail) }}>{t('edit')}</button><button className="text-button" disabled={busy} onClick={() => { if (window.confirm(t('confirmGarment'))) void run(async () => { const warning = await deleteGarment(client!, detail); setDetail(null); setSelected(ids => ids.filter(id => id !== detail.id)); if (warning) setError(t('imageCleanup')) }) }}>{t('delete')}</button></div></section></div>}
  </main>
}

function GarmentImage({ url, alt, noPhoto }: { url?: string; alt: string; noPhoto: string }) {
  return url ? <img src={url} alt={alt} /> : <span className="placeholder">{noPhoto}</span>
}

function GarmentForm({ item, categories, t, busy, error, onClose, onSave }: {
  item: Garment | null; categories: Category[]; t: Translator; busy: boolean; error: string; onClose: () => void
  onSave: (input: GarmentInput, file: File | null) => void
}) {
  const [photo, setPhoto] = useState<File | null>(null)
  const [dontRemember, setDontRemember] = useState(item?.wear_count == null)
  const [formError, setFormError] = useState('')
  const categoryRef = useRef<HTMLSelectElement>(null)
  const colorRef = useRef<HTMLInputElement>(null)
  function applySuggestion(category: string, color: string) {
    if (!categoryRef.current || !colorRef.current) return false
    const current = { category: categoryRef.current.value, color: colorRef.current.value }
    const next = mergeGarmentSuggestion(current, { category, color }, categories.map(item => item.id))
    categoryRef.current.value = next.category
    colorRef.current.value = next.color
    return current.category !== next.category || current.color !== next.color
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const name = String(data.get('name')).trim()
    if (!name && !photo && !item?.original_image_path && !item?.processed_image_path) { setFormError(t('photoOrName')); return }
    setFormError('')
    onSave({
      name: name || null, category_id: String(data.get('category')) || null,
      brand: String(data.get('brand')).trim(), color: String(data.get('color')).trim(), size: String(data.get('size')).trim(),
      notes: String(data.get('notes')).trim(), status: String(data.get('status')) as GarmentStatus,
      price: data.get('price') === '' ? null : Number(data.get('price')), wear_count: dontRemember ? null : Number(data.get('wear_count')),
    }, photo)
  }
  return <div className="modal-backdrop" onClick={onClose}><section className="modal" role="dialog" aria-modal="true" aria-label={item ? t('editGarment') : t('addGarment')} onClick={e => e.stopPropagation()}><button className="close" onClick={onClose} aria-label={t('close')}>×</button><p className="eyebrow">ALEVA / {t('wardrobe')}</p><h2>{item ? t('editGarment') : t('addGarment')}</h2>
    <form className="form-grid" onSubmit={submit}>
      <label>{t('name')}<input name="name" defaultValue={item?.name ?? ''} maxLength={120} /></label>
      <label>{t('category')}<select ref={categoryRef} name="category" defaultValue={item?.category_id ?? ''}><option value="">{t('noCategory')}</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>{t('brand')}<input name="brand" defaultValue={item?.brand} maxLength={120} /></label>
      <label>{t('color')}<input ref={colorRef} name="color" defaultValue={item?.color} maxLength={80} /></label>
      <label>{t('size')}<input name="size" defaultValue={item?.size} maxLength={80} /></label>
      <label>{t('status')}<select name="status" defaultValue={item?.status ?? 'available'}>{(['available', 'laundry', 'archived'] as const).map(s => <option key={s} value={s}>{t(s)}</option>)}</select></label>
      <label>{t('price')}<input name="price" type="number" step="0.01" min="0" max="9999999999.99" defaultValue={item?.price ?? ''} /></label>
      <div className="wear-field"><label>{t('wearCount')}<input name="wear_count" type="number" min="0" max="2147483647" step="1" defaultValue={item?.wear_count ?? ''} disabled={dontRemember} required={!dontRemember} /></label><label className="checkbox-row"><input type="checkbox" checked={dontRemember} onChange={event => setDontRemember(event.target.checked)} />{t('dontRemember')}</label></div>
      <label className="full">{t('notes')}<textarea name="notes" defaultValue={item?.notes} maxLength={2000} /></label>
      <PhotoPicker t={t} onChange={setPhoto} />
      <GarmentAnalysis client={client!} photo={photo} categories={categories} t={t} onApply={applySuggestion} />
      {(formError || error) && <p className="error full" role="alert">{formError || `${t('error')}: ${error}`}</p>}
      <div className="actions full"><button className="primary" disabled={busy}>{busy ? t('saving') : t('save')}</button><button className="secondary" type="button" onClick={onClose}>{t('cancel')}</button></div>
    </form></section></div>
}
