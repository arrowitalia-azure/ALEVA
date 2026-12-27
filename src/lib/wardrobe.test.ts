import { describe, expect, it } from 'vitest'
import { filterGarments, imageExtension } from './wardrobe'
import type { Garment } from '../types'

const garment: Garment = {
  id: '1', user_id: 'user', name: 'Giacca', brand: 'Atelier', color: 'Nero', category_id: 'a',
  status: 'available', size: '', notes: '', price: null, wear_count: 0,
  original_image_path: null, processed_image_path: null, created_at: '',
}

describe('wardrobe', () => {
  it('combines case-insensitive search, category and status', () => {
    expect(filterGarments([garment], ' ATELIER ', 'a', 'available')).toEqual([garment])
    expect(filterGarments([garment], 'giacca', 'a', 'laundry')).toEqual([])
    expect(filterGarments([garment], '', 'b', '')).toEqual([])
  })
  it('filters garments without a name', () => {
    const unnamed = { ...garment, name: null }
    expect(filterGarments([unnamed], 'nero', '', '')).toEqual([unnamed])
    expect(filterGarments([unnamed], 'giacca', '', '')).toEqual([])
  })
  it('accepts only supported image types', () => {
    expect(imageExtension('image/jpeg')).toBe('jpg')
    expect(imageExtension('image/svg+xml')).toBeNull()
  })
})
