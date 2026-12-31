import { describe, expect, it } from 'vitest'
import type { Category, Garment } from '../types'
import type { Forecast } from './weather'
import { freshWeather, needsOuterwear, suggestOutfits, weatherMaxAge } from './outfitSuggestions'

const category = (id: string, name: string, user_id = 'alice'): Category => ({ id, name, user_id })
const garment = (id: string, category_id: string | null, overrides: Partial<Garment> = {}): Garment => ({
  id, user_id: 'alice', name: id, category_id, brand: '', color: '', size: '', notes: '',
  status: 'available', price: null, wear_count: null, original_image_path: null,
  processed_image_path: null, created_at: '', ...overrides,
})
const categories = [category('top', 'Maglie'), category('bottom', 'Pantaloni'), category('shoes', 'Scarpe'), category('layer', 'Giacche'), category('dress', 'Abiti')]
const forecast = (temperature: number, code: number): Forecast => ({
  timezone: 'Europe/Rome', current: { temperature, code, time: '2026-12-31T12:00' }, days: [],
})

describe('outfit suggestions', () => {
  it('uses only available items owned by the current user and creates distinct alternatives', () => {
    const garments = [
      garment('top1', 'top'), garment('top2', 'top'), garment('pants1', 'bottom'),
      garment('pants2', 'bottom', { status: 'laundry' }), garment('other', 'bottom', { user_id: 'bob' }),
      garment('shoes', 'shoes'), garment('archived', 'dress', { status: 'archived' }),
    ]
    const result = suggestOutfits(garments, categories, 'alice', null, null)
    expect(result.outfits).toHaveLength(2)
    expect(result.outfits.map(outfit => outfit.garments.map(piece => piece.id))).toEqual([
      ['top1', 'pants1', 'shoes'], ['top2', 'pants1', 'shoes'],
    ])
    expect(result.hasFootwear).toBe(true)
  })

  it('requires a recognizable dress or top and bottom, without inventing shoes', () => {
    const missing = suggestOutfits([garment('top', 'top'), garment('unknown', null)], categories, 'alice', null, null)
    expect(missing.outfits).toEqual([])
    const dress = suggestOutfits([garment('dress', 'dress')], categories, 'alice', null, null)
    expect(dress.outfits[0].garments.map(piece => piece.id)).toEqual(['dress'])
    expect(dress.hasFootwear).toBe(false)
  })

  it('uses owned category names first and falls back to recognizable item names', () => {
    const items = [garment('blue shirt', null), garment('skirt', 'foreign'), garment('shirt pants', null)]
    const result = suggestOutfits(items, [category('foreign', 'Shoes', 'bob')], 'alice', null, null)
    expect(result.outfits.map(outfit => outfit.garments.map(piece => piece.id))).toEqual([['blue shirt', 'skirt']])
  })

  it('adds available outerwear for cold or rain, but not without current weather', () => {
    const items = [garment('top', 'top'), garment('pants', 'bottom'), garment('coat', 'layer')]
    expect(suggestOutfits(items, categories, 'alice', forecast(8, 0), null).outfits[0].garments.map(piece => piece.id)).toEqual(['top', 'pants', 'coat'])
    expect(suggestOutfits(items, categories, 'alice', forecast(20, 61), null).outfits[0].hasOuterwear).toBe(true)
    expect(suggestOutfits(items, categories, 'alice', null, null).outfits[0].hasOuterwear).toBe(false)
    expect(needsOuterwear(forecast(20, 0))).toBe(false)
  })

  it('prioritizes exact saved palette colors without claiming partial matches', () => {
    const items = [
      garment('top', 'top', { color: 'blu' }),
      garment('unmatched', 'bottom', { color: 'blu' }),
      garment('matched', 'bottom', { color: 'Bianco' }),
    ]
    const withSeason = suggestOutfits(items, categories, 'alice', null, 'winter')
    expect(withSeason.outfits[0].garments[1].id).toBe('matched')
    expect(withSeason.outfits[0].paletteMatches).toBe(1)
    expect(withSeason.outfits[1].paletteMatches).toBe(0)
    expect(suggestOutfits(items, categories, 'alice', null, null).outfits[0].garments[1].id).toBe('unmatched')
  })

  it('limits suggestions to three while using actual different pieces', () => {
    const items = [garment('top', 'top'), garment('pants', 'bottom'), ...['a', 'b', 'c', 'd'].map(id => garment(id, 'shoes'))]
    const result = suggestOutfits(items, categories, 'alice', null, null)
    expect(result.outfits).toHaveLength(3)
    expect(new Set(result.outfits.map(outfit => outfit.garments.map(piece => piece.id).join(','))).size).toBe(3)
  })

  it('prefers an explicitly recognized neutral or matching base color', () => {
    const items = [
      garment('top', 'top', { color: 'Rosso' }), garment('pants1', 'bottom', { color: 'Verde' }),
      garment('pants2', 'bottom', { color: 'Black' }), garment('pants3', 'bottom', { color: '' }),
    ]
    const result = suggestOutfits(items, categories, 'alice', null, null)
    expect(result.outfits[0].garments[1].id).toBe('pants2')
    expect(result.outfits[0].coordinatedBase).toBe(true)
    expect(result.outfits[1].coordinatedBase).toBe(false)
  })

  it('discards missing, stale and future weather observations', () => {
    const data = forecast(7, 0)
    expect(freshWeather(null, 5000)).toBeNull()
    expect(freshWeather({ forecast: data, receivedAt: 5000, label: '' }, 5000 + weatherMaxAge - 1)).toBe(data)
    expect(freshWeather({ forecast: data, receivedAt: 5000, label: '' }, 5000 + weatherMaxAge)).toBeNull()
    expect(freshWeather({ forecast: data, receivedAt: 5001, label: '' }, 5000)).toBeNull()
  })
})
