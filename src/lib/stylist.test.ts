import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { createStylistHandler } from '../../supabase/functions/outfit-stylist/core'
import { suggestStylist } from '../../supabase/functions/outfit-stylist/provider'
import type { StylistGarment, StylistRequest } from '../../supabase/functions/outfit-stylist/schema'
import { requestStylist, verifyAvailable } from './stylist'

const a = '00000000-0000-4000-8000-000000000001'
const b = '00000000-0000-4000-8000-000000000002'
const c = '00000000-0000-4000-8000-000000000003'
const origin = 'https://example.test'
const initial: StylistRequest = { language: 'it', weather: null, turns: [{ text: 'Una cena', previousIds: [] }] }
const proposal = { garmentIds: [a], explanation: 'Puoi provare questo capo.' }
const item = { id: a, name: 'Giacca', color: 'Nero', category: 'Giacche' }
function setup() {
  const deps = {
    origin, enabled: true,
    authenticate: vi.fn(async (_token: string): Promise<string | null> => 'user-a'),
    allowed: vi.fn(async (_token: string) => true),
    wardrobe: vi.fn(async (_token: string, _user: string) => [item]),
    reserve: vi.fn(async (_user: string) => true),
    analyze: vi.fn(async (_input: StylistRequest, _items: StylistGarment[]): Promise<unknown> => proposal),
  }
  return { deps, handler: createStylistHandler(deps) }
}
function request(input: unknown = initial, headers: Record<string, string> = {}) {
  return new Request('https://function.example.test', { method: 'POST', headers: {
    origin, authorization: 'Bearer session', 'content-type': 'application/json', 'x-aleva-consent': 'yes', ...headers,
  }, body: JSON.stringify(input) })
}

describe('stylist handler', () => {
  it('requires explicit consent, real authentication and Alpha before reading the wardrobe or using quota', async () => {
    const { deps, handler } = setup()
    expect((await handler(request(initial, { 'x-aleva-consent': 'no' }))).status).toBe(400)
    deps.authenticate.mockResolvedValueOnce(null)
    expect((await handler(request())).status).toBe(401)
    deps.allowed.mockResolvedValueOnce(false)
    expect((await handler(request())).status).toBe(403)
    expect(deps.wardrobe).not.toHaveBeenCalled()
    expect(deps.reserve).not.toHaveBeenCalled()
    expect(deps.analyze).not.toHaveBeenCalled()
  })
  it('fails closed on invalid input, unauthorized prior IDs, oversize messages and quotas', async () => {
    const { deps, handler } = setup()
    expect((await handler(request({ ...initial, userId: 'other' }))).status).toBe(400)
    expect((await handler(request({ ...initial, turns: [{ text: 'x'.repeat(501), previousIds: [] }] }))).status).toBe(400)
    expect((await handler(request({ ...initial, turns: [...initial.turns, { text: 'Non queste', previousIds: [b] }] }))).status).toBe(409)
    expect(deps.reserve).not.toHaveBeenCalled()
    deps.reserve.mockResolvedValueOnce(false)
    expect((await handler(request())).status).toBe(429)
    expect(deps.reserve).toHaveBeenCalledWith('user-a')
    expect(deps.analyze).not.toHaveBeenCalled()
  })
  it('refuses oversized payloads and wardrobes before consuming quota', async () => {
    const { deps, handler } = setup()
    const requestWithLargeBody = new Request('https://function.example.test', { method: 'POST', headers: {
      origin, authorization: 'Bearer session', 'content-type': 'application/json', 'x-aleva-consent': 'yes',
    }, body: ' '.repeat(8193) })
    expect((await handler(requestWithLargeBody)).status).toBe(400)
    deps.wardrobe.mockResolvedValueOnce([])
    expect((await handler(request())).status).toBe(422)
    deps.wardrobe.mockResolvedValueOnce(Array.from({ length: 151 }, () => item))
    expect((await handler(request())).status).toBe(422)
    expect(deps.reserve).not.toHaveBeenCalled()
  })
  it('rejects nonexistent, foreign, unavailable, duplicate and malformed model IDs', async () => {
    const { deps, handler } = setup()
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      for (const result of [
        { garmentIds: [b], explanation: 'Non esiste' },
        { garmentIds: [c], explanation: 'Altro proprietario' },
        { garmentIds: [a, a], explanation: 'Duplicato' },
        { garmentIds: ['invalid'], explanation: 'Non valido' },
        { garmentIds: [a], explanation: 'x', extra: true },
      ]) {
        deps.analyze.mockResolvedValueOnce(result)
        expect((await handler(request())).status).toBe(503)
      }
    } finally { log.mockRestore() }
  })
  it('rechecks authorization and availability after inference', async () => {
    const { deps, handler } = setup()
    deps.wardrobe.mockResolvedValueOnce([item]).mockResolvedValueOnce([])
    expect((await handler(request())).status).toBe(409)
    deps.allowed.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    expect((await handler(request())).status).toBe(403)
  })
  it('supports follow-ups using only the authenticated wardrobe and no implicit success', async () => {
    const { deps, handler } = setup()
    const second = { ...initial, turns: [...initial.turns, { text: 'Non mi piace questa giacca', previousIds: [a] }] }
    expect(await (await handler(request())).json()).toEqual({ result: proposal })
    expect(await (await handler(request(second))).json()).toEqual({ result: proposal })
    expect(deps.analyze).toHaveBeenLastCalledWith(second, [item])
    deps.enabled = false
    expect((await handler(request())).status).toBe(503)
  })
})

describe('stylist provider and client', () => {
  it('passes bounded text and wardrobe only to the mocked Azure provider', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(proposal) } }],
    })))
    expect(await suggestStylist(initial, [item], 'test-resource', 'test-key', 'nano', fetcher)).toEqual(proposal)
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body))
    expect(body.store).toBe(false)
    expect(body.max_completion_tokens).toBe(512)
    expect(body.messages[1].content).toContain('Una cena')
    expect(body.messages[1].content).not.toContain('image_url')
    expect(fetcher.mock.calls[0][1]?.redirect).toBe('error')
  })
  it('rejects provider refusal and incomplete results', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce(async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { refusal: 'refused' } }] })))
      .mockImplementationOnce(async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: JSON.stringify(proposal) } }] })))
    await expect(suggestStylist(initial, [item], 'test-resource', 'test-key', 'nano', fetcher)).rejects.toThrow()
    await expect(suggestStylist(initial, [item], 'test-resource', 'test-key', 'nano', fetcher)).rejects.toThrow()
  })
  it('connects client and handler without trusting a client-supplied wardrobe', async () => {
    const { deps, handler } = setup()
    const fetcher: typeof fetch = async (input, init) => handler(new Request(input, init))
    const client = createClient('http://localhost:54321', 'key', { auth: { persistSession: false }, global: { fetch: fetcher, headers: { Authorization: 'Bearer session' } } })
    expect(await requestStylist(client, initial, new AbortController().signal)).toEqual(proposal)
    expect(deps.wardrobe).toHaveBeenCalledWith('session', 'user-a')
  })
  it('checks current availability before applying a suggestion', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify([{ id: a }]), { headers: { 'Content-Type': 'application/json' } }))
    const client = createClient('http://localhost:54321', 'key', { auth: { persistSession: false }, global: { fetch: fetcher } })
    expect(await verifyAvailable(client, 'user-a', [a])).toBe(true)
    const url = String(fetcher.mock.calls[0][0])
    expect(url).toContain('user_id=eq.user-a')
    expect(url).toContain('status=eq.available')
    expect(await verifyAvailable(client, 'user-a', [a, b])).toBe(false)
    expect(await verifyAvailable(client, 'user-a', [a, a])).toBe(false)
  })
})
