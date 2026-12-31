import { readImage } from '../selfie-season/core.ts'
import { isGarmentSuggestion, type GarmentSuggestion } from './schema.ts'

type Dependencies = {
  origin: string
  enabled: boolean
  authenticate: (token: string) => Promise<string | null>
  allowed: (token: string) => Promise<boolean>
  reserve: (userId: string) => Promise<boolean>
  analyze: (image: Uint8Array) => Promise<GarmentSuggestion>
}

export function createGarmentHandler(deps: Dependencies) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('origin')
    const cors: Record<string, string> = origin === deps.origin ? { 'Access-Control-Allow-Origin': deps.origin, 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-aleva-consent, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' } : {}
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
    if (origin && origin !== deps.origin) return reply(403, { error: 'forbidden' })
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'POST') return reply(405, { error: 'method' })
    if (!deps.enabled) return reply(503, { error: 'unavailable' })
    const match = /^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization') ?? '')
    if (!match) return reply(401, { error: 'unauthorized' })
    if (request.headers.get('x-aleva-consent') !== 'yes') return reply(400, { error: 'consent' })
    if (request.headers.get('content-type') !== 'image/jpeg') return reply(415, { error: 'format' })
    try {
      const userId = await deps.authenticate(match[1])
      if (!userId) return reply(401, { error: 'unauthorized' })
      if (!await deps.allowed(match[1])) return reply(403, { error: 'forbidden' })
      const image = await readImage(request)
      if (!image) return reply(400, { error: 'image' })
      if (!await deps.reserve(userId)) return reply(429, { error: 'limit' })
      const result = await deps.analyze(image)
      if (!isGarmentSuggestion(result)) throw new Error('Invalid result')
      return reply(200, { result })
    } catch {
      console.error('Garment analysis failed')
      return reply(503, { error: 'unavailable' })
    }
  }
}
