import { isStylistRequest, isStylistResult, type StylistGarment, type StylistRequest, type StylistResult } from './schema.ts'

type Dependencies = {
  origin: string
  enabled: boolean
  authenticate: (token: string) => Promise<string | null>
  allowed: (token: string) => Promise<boolean>
  wardrobe: (token: string, userId: string) => Promise<StylistGarment[]>
  reserve: (userId: string) => Promise<boolean>
  analyze: (request: StylistRequest, wardrobe: StylistGarment[]) => Promise<unknown>
}

async function readBody(request: Request): Promise<unknown> {
  if (!request.body) return null
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > 8192) { await reader.cancel(); return null }
    chunks.push(value)
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) } catch { return null }
}

export function createStylistHandler(deps: Dependencies) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('origin')
    const cors: Record<string, string> = origin === deps.origin ? { 'Access-Control-Allow-Origin': deps.origin, Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-aleva-consent, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' } : {}
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
    if (origin && origin !== deps.origin) return reply(403, { error: 'forbidden' })
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'POST') return reply(405, { error: 'method' })
    if (!deps.enabled) return reply(503, { error: 'unavailable' })
    const match = /^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization') ?? '')
    if (!match) return reply(401, { error: 'unauthorized' })
    if (request.headers.get('x-aleva-consent') !== 'yes') return reply(400, { error: 'consent' })
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) return reply(415, { error: 'format' })
    try {
      const userId = await deps.authenticate(match[1])
      if (!userId) return reply(401, { error: 'unauthorized' })
      if (!await deps.allowed(match[1])) return reply(403, { error: 'forbidden' })
      const input = await readBody(request)
      if (!isStylistRequest(input)) return reply(400, { error: 'input' })
      const wardrobe = await deps.wardrobe(match[1], userId)
      if (wardrobe.length > 150) return reply(422, { error: 'wardrobe_limit' })
      const allowedIds = new Set(wardrobe.map(item => item.id))
      if (input.turns.some(turn => turn.previousIds.some(id => !allowedIds.has(id)))) return reply(409, { error: 'wardrobe_changed' })
      if (!wardrobe.length) return reply(422, { error: 'wardrobe_empty' })
      if (!await deps.reserve(userId)) return reply(429, { error: 'limit' })
      const result = await deps.analyze(input, wardrobe)
      if (!isStylistResult(result) || result.garmentIds.some(id => !allowedIds.has(id))) throw new Error('Invalid result')
      if (!await deps.allowed(match[1])) return reply(403, { error: 'forbidden' })
      const latest = new Set((await deps.wardrobe(match[1], userId)).map(item => item.id))
      if (result.garmentIds.some(id => !latest.has(id))) return reply(409, { error: 'wardrobe_changed' })
      return reply(200, { result: result as StylistResult })
    } catch {
      console.error('Stylist request failed')
      return reply(503, { error: 'unavailable' })
    }
  }
}
