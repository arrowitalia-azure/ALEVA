import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { createGarmentHandler } from '../../supabase/functions/garment-analysis/core'
import { analyzeGarment } from '../../supabase/functions/garment-analysis/provider'
import { mergeGarmentSuggestion, requestGarmentSuggestion } from './garmentAnalysis'

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0, 1, 0, 1, 0, 0xff, 0xda, 0, 2, 0xff, 0xd9])
const origin = 'https://example.test'
const suggestion = { kind: 'footwear', color: 'black', material: 'uncertain' } as const
function setup() {
  const deps = {
    origin, enabled: true,
    authenticate: vi.fn(async (_token: string): Promise<string | null> => 'user-a'),
    allowed: vi.fn(async (_token: string): Promise<boolean> => true),
    reserve: vi.fn(async (_id: string): Promise<boolean> => true),
    analyze: vi.fn(async (_image: Uint8Array) => suggestion),
  }
  return { deps, handler: createGarmentHandler(deps) }
}
function request(body: Uint8Array = jpeg, headers: Record<string, string> = {}) {
  return new Request('https://function.example.test', { method: 'POST', headers: {
    origin, authorization: 'Bearer test-token', 'content-type': 'image/jpeg', 'x-aleva-consent': 'yes', ...headers,
  }, body: body as BodyInit })
}

describe('garment analysis protection', () => {
  it('requires consent, authentication and Alpha authorization before reserving quota', async () => {
    const { deps, handler } = setup()
    expect((await handler(request(jpeg, { 'x-aleva-consent': 'no' }))).status).toBe(400)
    deps.authenticate.mockResolvedValueOnce(null)
    expect((await handler(request())).status).toBe(401)
    deps.allowed.mockResolvedValueOnce(false)
    expect((await handler(request())).status).toBe(403)
    expect(deps.reserve).not.toHaveBeenCalled()
    expect(deps.analyze).not.toHaveBeenCalled()
  })

  it('rejects invalid images and reserves for the authenticated identity before inference', async () => {
    const { deps, handler } = setup()
    expect((await handler(request(new Uint8Array(1024 * 1024 + 1)))).status).toBe(400)
    expect((await handler(request(new Uint8Array([255, 216, 255, 217])))).status).toBe(400)
    const metadata = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 2, ...jpeg.slice(2)])
    expect((await handler(request(metadata))).status).toBe(400)
    expect(deps.reserve).not.toHaveBeenCalled()
    deps.reserve.mockResolvedValueOnce(false)
    expect((await handler(request())).status).toBe(429)
    expect(deps.reserve).toHaveBeenCalledWith('user-a')
    expect(deps.analyze).not.toHaveBeenCalled()
    expect(await (await handler(request())).json()).toEqual({ result: suggestion })
  })

  it('fails closed for origin, disabled service, quota failure and provider failure', async () => {
    const { deps, handler } = setup()
    expect((await handler(request(jpeg, { origin: 'https://other.example' }))).status).toBe(403)
    deps.enabled = false
    expect((await handler(request())).status).toBe(503)
    deps.enabled = true
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      deps.reserve.mockRejectedValueOnce(new Error('database unavailable'))
      expect((await handler(request())).status).toBe(503)
      expect(deps.analyze).not.toHaveBeenCalled()
      deps.analyze.mockRejectedValueOnce(new Error('provider failed'))
      expect((await handler(request())).status).toBe(503)
    } finally { log.mockRestore() }
  })
})

describe('garment analysis provider and client', () => {
  it('only fills empty fields with an explicitly chosen valid category and suggested color', () => {
    const proposal = { category: 'shoes', color: 'Black' }
    expect(mergeGarmentSuggestion({ category: '', color: '' }, proposal, ['shoes'])).toEqual(proposal)
    expect(mergeGarmentSuggestion({ category: 'tops', color: 'Blue' }, proposal, ['shoes', 'tops'])).toEqual({ category: 'tops', color: 'Blue' })
    expect(mergeGarmentSuggestion({ category: '', color: ' ' }, proposal, ['tops'])).toEqual({ category: '', color: 'Black' })
  })

  it('bounds the Azure request and accepts only known structured values', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(suggestion), refusal: null } }],
    }), { status: 200 }))
    await expect(analyzeGarment(jpeg, 'test-resource', 'test-key', 'test-deployment', fetcher)).resolves.toEqual(suggestion)
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body))
    expect(body.model).toBe('test-deployment')
    expect(body.store).toBe(false)
    expect(body.max_completion_tokens).toBe(128)
    expect(body.messages[0].content[1].image_url.detail).toBe('low')
    expect(body.response_format.json_schema.strict).toBe(true)
    expect(fetcher.mock.calls[0][1]?.redirect).toBe('error')
  })

  it('refuses invalid configuration, refusal, extra fields and invented values', async () => {
    const fetcher = vi.fn<typeof fetch>()
    await expect(analyzeGarment(jpeg, 'evil.example/path', 'test-key', 'test', fetcher)).rejects.toThrow()
    await expect(analyzeGarment(jpeg, 'test-resource', 'test-key', '../bad', fetcher)).rejects.toThrow()
    expect(fetcher).not.toHaveBeenCalled()
    for (const content of [
      { ...suggestion, identity: 'unexpected' },
      { ...suggestion, color: 'imaginary' },
      { ...suggestion, material: null },
    ]) {
      fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }] })))
      await expect(analyzeGarment(jpeg, 'test-resource', 'test-key', 'test', fetcher)).rejects.toThrow()
    }
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { refusal: 'refused', content: null } }] })))
    await expect(analyzeGarment(jpeg, 'test-resource', 'test-key', 'test', fetcher)).rejects.toThrow()
  })

  it('sends explicit consent and rejects invalid function responses', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(JSON.stringify({ result: suggestion }), { headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: { ...suggestion, color: 'imaginary' } }), { headers: { 'Content-Type': 'application/json' } }))
    const client = createClient('http://localhost:54321', 'public-test-key', { global: { fetch: fetcher } })
    const image = new Blob([jpeg], { type: 'image/jpeg' })
    await expect(requestGarmentSuggestion(client, image, new AbortController().signal)).resolves.toEqual(suggestion)
    const headers = new Headers(fetcher.mock.calls[0][1]?.headers)
    expect(headers.get('x-aleva-consent')).toBe('yes')
    expect(headers.get('content-type')).toBe('image/jpeg')
    await expect(requestGarmentSuggestion(client, image, new AbortController().signal)).rejects.toThrow('INVALID_GARMENT_RESULT')
  })

  it('connects the client, authenticated handler, independent quotas and a mocked provider', async () => {
    const calls: string[] = []
    const counts = new Map<string, number>()
    const provider = vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(suggestion) } }],
    }), { status: 200 }))
    const handler = createGarmentHandler({
      origin, enabled: true,
      authenticate: async token => ({ 'token-a': 'user-a', 'token-b': 'user-b', 'token-c': 'user-c' } as Record<string, string>)[token] ?? null,
      allowed: async token => token === 'token-a' || token === 'token-b',
      reserve: async user => {
        calls.push(user)
        const count = counts.get(user) ?? 0
        if (count >= 3) return false
        counts.set(user, count + 1)
        return true
      },
      analyze: image => analyzeGarment(image, 'test-resource', 'test-key', 'test-deployment', provider),
    })
    const fetcher: typeof fetch = async (input, init) => handler(new Request(input, init))
    const client = (token: string) => createClient('http://localhost:54321', 'public-test-key', {
      auth: { persistSession: false },
      global: { fetch: fetcher, headers: { Authorization: `Bearer ${token}`, 'x-user-id': 'user-b' } },
    })
    const image = new Blob([jpeg], { type: 'image/jpeg' })
    const invoke = (token: string) => requestGarmentSuggestion(client(token), image, new AbortController().signal)
    await expect(invoke('token-c')).rejects.toMatchObject({ context: { status: 403 } })
    expect(calls).toEqual([])
    for (let i = 0; i < 3; i++) await expect(invoke('token-a')).resolves.toEqual(suggestion)
    await expect(invoke('token-a')).rejects.toMatchObject({ context: { status: 429 } })
    await expect(invoke('token-b')).resolves.toEqual(suggestion)
    expect(calls).toEqual(['user-a', 'user-a', 'user-a', 'user-a', 'user-b'])
    expect(provider).toHaveBeenCalledTimes(4)
  })
})
