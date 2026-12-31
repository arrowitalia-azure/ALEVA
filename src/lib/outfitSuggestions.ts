import type { Category, Garment } from '../types'
import { palettes, type Season } from './colorSeason'
import { translate } from '../i18n'
import { weatherKind, type Forecast } from './weather'

export type WeatherSnapshot = { forecast: Forecast; receivedAt: number; label: string }
export const weatherMaxAge = 60 * 60 * 1000

export function freshWeather(snapshot: WeatherSnapshot | null, now: number): Forecast | null {
  if (!snapshot || snapshot.receivedAt > now || now - snapshot.receivedAt >= weatherMaxAge) return null
  return snapshot.forecast
}

type Role = 'top' | 'bottom' | 'dress' | 'footwear' | 'outerwear'
const patterns: Record<Role, RegExp> = {
  top: /\b(t-?shirts?|magliett[ae]|maglie|maglia|camicie|camicia|blus[ae]|blouses?|shirts?|tops?|pullover|maglion[ei]|sweaters?|felp[ae]|hoodies?)\b/,
  bottom: /\b(pantalon[ei]|trousers?|pants?|jeans|gonn[ae]|skirts?|shorts?)\b/,
  dress: /\b(abit[oi]|vestit[oi]|dresses|dress|tut[ae]|jumpsuits?)\b/,
  footwear: /\b(scarp[ae]|shoes?|sneakers?|stival[ei]|boots?|sandal[oi]|sandals?)\b/,
  outerwear: /\b(giacch[ae]|giubbot[tio]|cappott[oi]|soprabit[oi]|blazers?|jackets?|coats?|impermeabil[ei])\b/,
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ')
}

function roleFromText(text: string): Role | null {
  const found = (Object.keys(patterns) as Role[]).filter(role => patterns[role].test(normalize(text)))
  return found.length === 1 ? found[0] : null
}

function roleFor(garment: Garment, categories: Map<string, Category>): Role | null {
  const category = garment.category_id ? categories.get(garment.category_id) : undefined
  return roleFromText(category?.name ?? '') ?? roleFromText(garment.name ?? '')
}

function paletteColor(color: string, season: Season | null): boolean {
  if (!season || !color.trim()) return false
  const value = normalize(color)
  const palette = palettes[season]
  return [...palette.recommended, ...palette.alternatives].some(key =>
    [translate('it')(key), translate('en')(key)].some(label => normalize(label) === value),
  )
}

const colorNames: Record<string, string> = {
  nero: 'black', black: 'black', bianco: 'white', white: 'white',
  grigio: 'gray', gray: 'gray', grey: 'gray', beige: 'beige',
  blu: 'blue', blue: 'blue', verde: 'green', green: 'green',
  rosso: 'red', red: 'red', rosa: 'pink', pink: 'pink',
  viola: 'purple', purple: 'purple', giallo: 'yellow', yellow: 'yellow',
  arancione: 'orange', orange: 'orange', marrone: 'brown', brown: 'brown',
}
const neutralColors = new Set(['black', 'white', 'gray', 'beige'])

function coordinatedBase(base: Garment[]): boolean {
  if (base.length !== 2) return false
  const [first, second] = base.map(piece => colorNames[normalize(piece.color)])
  return !!first && !!second && (first === second || neutralColors.has(first) || neutralColors.has(second))
}

export function needsOuterwear(forecast: Forecast | null) {
  if (!forecast) return false
  const kind = weatherKind(forecast.current.code)
  return forecast.current.temperature < 15 || ['rain', 'snow', 'showers', 'storm'].includes(kind)
}

export type OutfitSuggestion = { garments: Garment[]; paletteMatches: number; hasOuterwear: boolean; coordinatedBase: boolean }
export type OutfitSuggestions = { outfits: OutfitSuggestion[]; hasFootwear: boolean; hasOuterwear: boolean }

export function suggestOutfits(
  garments: Garment[], categories: Category[], userId: string, forecast: Forecast | null, season: Season | null,
): OutfitSuggestions {
  const ownedCategories = new Map(categories.filter(category => category.user_id === userId).map(category => [category.id, category]))
  const groups: Record<Role, Garment[]> = { top: [], bottom: [], dress: [], footwear: [], outerwear: [] }
  for (const garment of garments) {
    if (garment.user_id !== userId || garment.status !== 'available') continue
    const role = roleFor(garment, ownedCategories)
    if (role) groups[role].push(garment)
  }
  const sorted = (role: Role, limit: number) => [...groups[role]].sort((a, b) => Number(paletteColor(b.color, season)) - Number(paletteColor(a.color, season))).slice(0, limit)
  const tops = sorted('top', 30), bottoms = sorted('bottom', 30), dresses = sorted('dress', 30)
  const shoes: (Garment | null)[] = groups.footwear.length ? sorted('footwear', 3) : [null]
  const layers: (Garment | null)[] = needsOuterwear(forecast) && groups.outerwear.length ? sorted('outerwear', 3) : [null]
  const bases: Garment[][] = [...dresses.map(dress => [dress]), ...tops.flatMap(top => bottoms.map(bottom => [top, bottom]))]
  const candidates: OutfitSuggestion[] = []
  for (const base of bases) for (const shoe of shoes) for (const layer of layers) {
    const pieces = [...base, ...(shoe ? [shoe] : []), ...(layer ? [layer] : [])]
    candidates.push({ garments: pieces, paletteMatches: pieces.filter(piece => paletteColor(piece.color, season)).length, hasOuterwear: !!layer, coordinatedBase: coordinatedBase(base) })
  }
  candidates.sort((a, b) => b.paletteMatches - a.paletteMatches || Number(b.coordinatedBase) - Number(a.coordinatedBase))
  const unique = new Set<string>()
  const outfits = candidates.filter(candidate => {
    const key = candidate.garments.map(garment => garment.id).sort().join('|')
    if (unique.has(key)) return false
    unique.add(key)
    return true
  }).slice(0, 3)
  return { outfits, hasFootwear: groups.footwear.length > 0, hasOuterwear: groups.outerwear.length > 0 }
}
