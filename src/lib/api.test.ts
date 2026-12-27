import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { loadData, saveGarment, type GarmentInput } from './api'

const userId = '00000000-0000-0000-0000-000000000001'
const input: GarmentInput = {
  name: 'Giacca', category_id: null, brand: '', color: '', size: '', notes: '',
  status: 'available', price: null, wear_count: 0,
}
const json = (body: object, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
})

describe('garment image persistence', () => {
  it('removes an uploaded image if the database insert fails', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ Key: 'uploaded' }))
      .mockResolvedValueOnce(json({ message: 'database denied' }, 403))
      .mockResolvedValueOnce(json([]))
    const client = createClient('http://localhost:54321', 'public-test-key', { global: { fetch: fetcher } })
    const file = new File(['image'], 'photo.jpg', { type: 'image/jpeg' })
    await expect(saveGarment(client, userId, input, null, file)).rejects.toMatchObject({ message: 'database denied' })
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(String(fetcher.mock.calls[0][0])).toContain(`/aleva-wardrobe/${userId}/`)
    expect(fetcher.mock.calls[2][1]?.method).toBe('DELETE')
  })

  describe('wardrobe loading', () => {
    it('loads outfit items through their actual table relationship', async () => {
      const fetcher = vi.fn<typeof fetch>().mockImplementation(async (request, init) => {
        const path = new URL(String(request)).pathname
        if (path.endsWith('/aleva_profiles') && init?.method !== 'POST') return json({ display_name: '' })
        if (path.endsWith('/aleva_profiles')) return json({})
        return json([])
      })
      const client = createClient('http://localhost:54321', 'public-test-key', { global: { fetch: fetcher } })
      await loadData(client, userId)
      const outfitRequest = fetcher.mock.calls.map(([url]) => new URL(String(url))).find(url => url.pathname.endsWith('/aleva_outfits'))
      expect(outfitRequest?.searchParams.get('select')).toContain('outfit_items:aleva_outfit_items(garment_id,position)')
    })
  })

  it('rejects unsupported images before uploading', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = createClient('http://localhost:54321', 'public-test-key', { global: { fetch: fetcher } })
    const file = new File(['image'], 'photo.svg', { type: 'image/svg+xml' })
    await expect(saveGarment(client, userId, input, null, file)).rejects.toThrow('INVALID_PHOTO')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('saves a photo-only garment with an unknown wear count', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ Key: 'uploaded' }))
      .mockResolvedValueOnce(json({}))
    const client = createClient('http://localhost:54321', 'public-test-key', { global: { fetch: fetcher } })
    const file = new File(['image'], 'photo.jpg', { type: 'image/jpeg' })
    await saveGarment(client, userId, { ...input, name: null, price: null, wear_count: null }, null, file)
    const payload = JSON.parse(String(fetcher.mock.calls[1][1]?.body))
    expect(payload).toMatchObject({ name: null, price: null, wear_count: null })
    expect(payload.original_image_path).toContain(`${userId}/`)
  })

  it('preserves zero as a known wear count', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({}))
    const client = createClient('http://localhost:54321', 'public-test-key', { global: { fetch: fetcher } })
    await saveGarment(client, userId, { ...input, wear_count: 0 }, null, null)
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).wear_count).toBe(0)
  })
})
