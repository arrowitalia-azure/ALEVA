import { describe, expect, it } from 'vitest'
import { wardrobePage } from './wardrobe3d'

describe('wardrobePage', () => {
  it('makes every garment reachable without duplication', () => {
    const garments = Array.from({ length: 19 }, (_, index) => index)
    const result = Array.from({ length: wardrobePage(garments, 0).pages }, (_, page) => wardrobePage(garments, page).items).flat()
    expect(result).toEqual(garments)
  })

  it('clamps a page after garments are removed and handles an empty wardrobe', () => {
    expect(wardrobePage([1, 2], 3)).toEqual({ page: 0, pages: 1, items: [1, 2] })
    expect(wardrobePage([], -1)).toEqual({ page: 0, pages: 1, items: [] })
  })
})
