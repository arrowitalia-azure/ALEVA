import type { SeasonResult } from './core.ts'

export function validAzureResource(resource: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(resource)
}

export async function analyzeSelfie(image: Uint8Array, resource: string, key: string, fetcher: typeof fetch = fetch): Promise<SeasonResult> {
  if (!validAzureResource(resource)) throw new Error('Invalid Azure resource')
  let binary = ''
  for (let i = 0; i < image.length; i += 8192) binary += String.fromCharCode(...image.subarray(i, i + 8192))
  const response = await fetcher(`https://${resource}.services.ai.azure.com/openai/v1/chat/completions`, {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      model: 'aleva-selfie-nano', store: false, max_completion_tokens: 128, reasoning_effort: 'none',
      messages: [{ role: 'user', content: [
        { type: 'text', text: 'Suggest one seasonal color palette (spring, summer, autumn, winter) only if the image provides enough reliable visual evidence. If lighting, filters, makeup, image quality, or other uncertainty prevents a reliable choice, return uncertain. This is a subjective style suggestion, not a professional assessment. Do not infer identity, ethnicity, race, health, age, gender, or other sensitive attributes. Return only the specified result.' },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${btoa(binary)}`, detail: 'low' } },
      ] }],
      response_format: { type: 'json_schema', json_schema: { name: 'season', strict: true, schema: { type: 'object', properties: { result: { type: 'string', enum: ['spring', 'summer', 'autumn', 'winter', 'uncertain'] } }, required: ['result'], additionalProperties: false } } },
    }),
  })
  if (!response.ok) {
    console.error('Selfie provider HTTP status:', response.status)
    throw new Error('Provider request failed')
  }
  const data = await response.json()
  if (!Array.isArray(data.choices) || data.choices.length !== 1 || data.choices[0].finish_reason !== 'stop') throw new Error('Incomplete provider response')
  const message = data.choices[0].message
  if (!message || message.refusal || typeof message.content !== 'string') throw new Error('Missing provider response')
  const parsed: unknown = JSON.parse(message.content)
  if (!parsed || typeof parsed !== 'object' || !('result' in parsed)) throw new Error('Invalid provider response')
  const result = parsed.result
  if (result !== 'spring' && result !== 'summer' && result !== 'autumn' && result !== 'winter' && result !== 'uncertain') throw new Error('Invalid provider response')
  return result
}
