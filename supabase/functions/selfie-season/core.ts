export type SeasonResult = 'spring' | 'summer' | 'autumn' | 'winter' | 'uncertain'
type Dependencies = {
  origin: string
  enabled: boolean
  authenticate: (token: string) => Promise<string | null>
  allowed: (token: string) => Promise<boolean>
  reserve: (userId: string) => Promise<boolean>
  analyze: (image: Uint8Array) => Promise<SeasonResult>
}

const maxBytes = 1024 * 1024
const validResults: SeasonResult[] = ['spring', 'summer', 'autumn', 'winter', 'uncertain']

function validJpeg(bytes: Uint8Array): boolean {
  const length = bytes.length
  if (length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[length - 2] !== 0xff || bytes[length - 1] !== 0xd9) return false
  let offset = 2
  let frame = false
  while (offset + 3 < length) {
    if (bytes[offset++] !== 0xff) return false
    while (bytes[offset] === 0xff) offset++
    const marker = bytes[offset++]
    if (marker === 0xda) return frame && offset + 2 < length && (bytes[offset] * 256 + bytes[offset + 1]) >= 2 && offset + bytes[offset] * 256 + bytes[offset + 1] <= length - 2
    if (marker === 0xd9 || marker === 0xd8 || marker === 0x00) return false
    const segmentLength = bytes[offset] * 256 + bytes[offset + 1]
    if (segmentLength < 2 || offset + segmentLength > length - 2) return false
    if (marker === 0xe1 || marker === 0xed || marker === 0xfe) return false
    if (marker === 0xc0 || marker === 0xc2) {
      if (segmentLength < 8) return false
      const height = bytes[offset + 3] * 256 + bytes[offset + 4]
      const width = bytes[offset + 5] * 256 + bytes[offset + 6]
      if (!width || !height || width > 768 || height > 768) return false
      frame = true
    }
    offset += segmentLength
  }
  return false
}

export async function readImage(request: Request): Promise<Uint8Array | null> {
  if (!request.body) return null
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > maxBytes) { await reader.cancel(); return null }
    chunks.push(value)
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  return validJpeg(bytes) ? bytes : null
}

export function createHandler(deps: Dependencies) {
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
      if (!validResults.includes(result)) throw new Error('Invalid result')
      return reply(200, { result })
    } catch {
      // Do not log request bodies, tokens, provider responses, or errors containing them.
      console.error('Selfie request failed')
      return reply(503, { error: 'unavailable' })
    }
  }
}
