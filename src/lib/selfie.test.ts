import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { createHandler, type SeasonResult } from '../../supabase/functions/selfie-season/core'
import { analyzeSelfie } from '../../supabase/functions/selfie-season/provider'
import { requestSelfieSuggestion } from './selfie'

// A synthetic JPEG-shaped byte sequence, not a photograph.
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0, 1, 0, 1, 0, 0xff, 0xda, 0, 2, 0xff, 0xd9])
const origin = 'https://example.test'
function setup() {
  const deps = {
    origin, enabled: true,
    authenticate: vi.fn(async (_token: string): Promise<string | null> => 'user-a'),
    allowed: vi.fn(async (_token: string): Promise<boolean> => true),
    reserve: vi.fn(async (_id: string): Promise<boolean> => true),
    analyze: vi.fn(async (_image: Uint8Array): Promise<SeasonResult> => 'spring'),
  }
  return { deps, handler: createHandler(deps) }
}
function request(body: Uint8Array = jpeg, headers: Record<string, string> = {}) {
  return new Request('https://function.example.test', { method: 'POST', headers: {
    origin, authorization: 'Bearer test-token', 'content-type': 'image/jpeg', 'x-aleva-consent': 'yes', ...headers,
  }, body: body as BodyInit })
}

describe('selfie request protection', () => {
  it('requires explicit consent and an authenticated allowed user', async () => {
    const { deps, handler } = setup()
    expect((await handler(request(jpeg, { 'x-aleva-consent': 'no' }))).status).toBe(400)
    deps.authenticate.mockResolvedValueOnce(null)
    expect((await handler(request())).status).toBe(401)
    deps.allowed.mockResolvedValueOnce(false)
    expect((await handler(request())).status).toBe(403)
    expect(deps.reserve).not.toHaveBeenCalled()
    expect(deps.analyze).not.toHaveBeenCalled()
  })

  it('reserves quota for the verified user before calling the provider', async () => {
    const { deps, handler } = setup()
    deps.reserve.mockResolvedValueOnce(false)
    expect((await handler(request())).status).toBe(429)
    expect(deps.reserve).toHaveBeenCalledWith('user-a')
    expect(deps.analyze).not.toHaveBeenCalled()
    const result = await handler(request())
    expect(await result.json()).toEqual({ result: 'spring' })
    expect(deps.analyze).toHaveBeenCalledTimes(1)
  })

  it('fails closed on quota errors and never calls the provider', async () => {
    const { deps, handler } = setup()
    deps.reserve.mockRejectedValueOnce(new Error('database unavailable'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await handler(request())).status).toBe(503)
    expect(deps.analyze).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it('rejects invalid, oversized, metadata-bearing or oversized-dimension images', async () => {
    const { deps, handler } = setup()
    expect((await handler(request(new Uint8Array([255, 216, 255, 217])))).status).toBe(400)
    expect((await handler(request(new Uint8Array(1024 * 1024 + 1)))).status).toBe(400)
    const exif = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 2, ...jpeg.slice(2)])
    expect((await handler(request(exif))).status).toBe(400)
    const large = jpeg.slice(); large[9] = 4; large[10] = 0
    expect((await handler(request(large))).status).toBe(400)
    expect(deps.reserve).not.toHaveBeenCalled()
    expect(deps.analyze).not.toHaveBeenCalled()
  })

  it('rejects other origins and a disabled service', async () => {
    const { deps, handler } = setup()
    expect((await handler(request(jpeg, { origin: 'https://other.example' }))).status).toBe(403)
    deps.enabled = false
    expect((await handler(request())).status).toBe(503)
    expect(deps.authenticate).not.toHaveBeenCalled()
  })

  it('does not turn a provider failure into a suggestion', async () => {
    const { deps, handler } = setup()
    deps.analyze.mockRejectedValueOnce(new Error('provider failed'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await handler(request())
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'unavailable' })
    log.mockRestore()
  })
})

describe('selfie client', () => {
  it('sends the image with explicit consent and handles uncertainty', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ result: 'uncertain' }), { headers: { 'Content-Type': 'application/json' } }))
    const client = createClient('http://localhost:54321', 'public-test-key', { global: { fetch: fetcher } })
    await expect(requestSelfieSuggestion(client, new Blob([jpeg], { type: 'image/jpeg' }), new AbortController().signal)).resolves.toBe('uncertain')
    const headers = new Headers(fetcher.mock.calls[0][1]?.headers)
    expect(headers.get('x-aleva-consent')).toBe('yes')
    expect(headers.get('content-type')).toBe('image/jpeg')
  })

  describe('Azure OpenAI integration', () => {
    it('uses a bounded structured request without storing the response', async () => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
        choices: [{ finish_reason: 'stop', message: { content: '{"result":"uncertain"}', refusal: null } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      await expect(analyzeSelfie(jpeg, 'test-resource', 'test-key', fetcher)).resolves.toBe('uncertain')
      const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body))
      expect(fetcher.mock.calls[0][0]).toBe('https://test-resource.services.ai.azure.com/openai/v1/chat/completions')
      expect(new Headers(fetcher.mock.calls[0][1]?.headers).get('api-key')).toBe('test-key')
      expect(fetcher.mock.calls[0][1]?.redirect).toBe('error')
      expect(body.model).toBe('aleva-selfie-nano')
      expect(body.store).toBe(false)
      expect(body.max_completion_tokens).toBe(128)
      expect(body.messages[0].content[0].type).toBe('text')
      expect(body.messages[0].content[1].image_url.detail).toBe('low')
      expect(body.response_format.json_schema.strict).toBe(true)
    })

    it('rejects refusal and malformed responses', async () => {
      const response = (content: object) => new Response(JSON.stringify(content), { status: 200, headers: { 'Content-Type': 'application/json' } })
      const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response({ choices: [{ finish_reason: 'stop', message: { refusal: 'refused', content: null } }] }))
        .mockResolvedValueOnce(response({ choices: [{ finish_reason: 'stop', message: { content: '{"result":["spring"]}' } }] }))
        .mockResolvedValueOnce(response({ choices: [{ finish_reason: 'length', message: { content: '{"result":"spring"}' } }] }))
      await expect(analyzeSelfie(jpeg, 'test-resource', 'test-key', fetcher)).rejects.toThrow()
      await expect(analyzeSelfie(jpeg, 'test-resource', 'test-key', fetcher)).rejects.toThrow()
      await expect(analyzeSelfie(jpeg, 'test-resource', 'test-key', fetcher)).rejects.toThrow()
    })

    it('logs only the HTTP status when the provider rejects a request', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('sensitive provider detail', { status: 401 }))
        await expect(analyzeSelfie(jpeg, 'test-resource', 'test-key', fetcher)).rejects.toThrow('Provider request failed')
        expect(log).toHaveBeenCalledWith('Selfie provider HTTP status:', 401)
      } finally {
        log.mockRestore()
      }
    })

    it('refuses invalid resource names without sending a key or image', async () => {
      const fetcher = vi.fn<typeof fetch>()
      await expect(analyzeSelfie(jpeg, 'evil.example/path', 'test-key', fetcher)).rejects.toThrow('Invalid Azure resource')
      expect(fetcher).not.toHaveBeenCalled()
    })
  })
})
