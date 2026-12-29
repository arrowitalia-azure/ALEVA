import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { isSeason, loadSeason, saveSeason } from './colorSeason'

const userId = '00000000-0000-0000-0000-000000000001'
const json = (body: object, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
})
const clientWith = (fetcher: typeof fetch) => createClient('http://localhost:54321', 'public-test-key', { global: { fetch: fetcher } })

describe('manual color season', () => {
  it('loads the selected user profile and supports no selection', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ color_season: null })).mockResolvedValueOnce(json({ color_season: 'autumn' }))
    const client = clientWith(fetcher)
    await expect(loadSeason(client, userId)).resolves.toBeNull()
    await expect(loadSeason(client, userId)).resolves.toBe('autumn')
    const url = new URL(String(fetcher.mock.calls[0][0]))
    expect(url.searchParams.get('user_id')).toBe(`eq.${userId}`)
    expect(url.searchParams.get('select')).toBe('color_season')
    expect(isSeason('unknown')).toBe(false)
  })

  it('rejects invalid data and reports missing schema or access errors', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ color_season: 'unknown' })).mockResolvedValueOnce(json({ message: 'column missing' }, 400))
    const client = clientWith(fetcher)
    await expect(loadSeason(client, userId)).rejects.toThrow('INVALID_COLOR_SEASON')
    await expect(loadSeason(client, userId)).rejects.toMatchObject({ message: 'column missing' })
  })

  it('saves and clears only the selected user profile', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => json({ user_id: userId }))
    const client = clientWith(fetcher)
    await saveSeason(client, userId, 'winter')
    await saveSeason(client, userId, null)
    expect(new URL(String(fetcher.mock.calls[0][0])).searchParams.get('user_id')).toBe(`eq.${userId}`)
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ color_season: 'winter' })
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({ color_season: null })
  })

  it('surfaces a failed save rather than reporting success', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ message: 'denied' }, 403))
    await expect(saveSeason(clientWith(fetcher), userId, 'spring')).rejects.toMatchObject({ message: 'denied' })
  })
})
