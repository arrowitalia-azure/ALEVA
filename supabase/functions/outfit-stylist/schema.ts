export type StylistResult = { garmentIds: string[]; explanation: string }
export type StylistTurn = { text: string; previousIds: string[] }
export type StylistWeather = { temperature: number; code: number; observedAt: string; timezone: string }
export type StylistRequest = { turns: StylistTurn[]; weather: StylistWeather | null; language: 'it' | 'en' }
export type StylistGarment = { id: string; name: string | null; color: string; category: string }

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
function keys(value: Record<string, unknown>, expected: string[]) {
  return Object.keys(value).length === expected.length && expected.every(key => key in value)
}
function ids(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 8 && value.every(id => typeof id === 'string' && uuid.test(id)) && new Set(value).size === value.length
}
export function isStylistResult(value: unknown): value is StylistResult {
  return object(value) && keys(value, ['garmentIds', 'explanation']) && ids(value.garmentIds) &&
    typeof value.explanation === 'string' && value.explanation.trim().length > 0 && value.explanation.length <= 800
}
export function isStylistRequest(value: unknown): value is StylistRequest {
  if (!object(value) || !keys(value, ['turns', 'weather', 'language']) || !['it', 'en'].includes(String(value.language)) ||
    !Array.isArray(value.turns) || value.turns.length < 1 || value.turns.length > 5) return false
  if (!value.turns.every(turn => object(turn) && keys(turn, ['text', 'previousIds']) && typeof turn.text === 'string' &&
    turn.text.trim().length > 0 && turn.text.length <= 500 && ids(turn.previousIds))) return false
  if (value.turns[0].previousIds.length !== 0) return false
  if (value.weather === null) return true
  const w = value.weather
  return object(w) && keys(w, ['temperature', 'code', 'observedAt', 'timezone']) &&
    typeof w.temperature === 'number' && Number.isFinite(w.temperature) && w.temperature >= -90 && w.temperature <= 65 &&
    typeof w.code === 'number' && Number.isInteger(w.code) && w.code >= 0 && w.code <= 99 &&
    typeof w.observedAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(w.observedAt) &&
    typeof w.timezone === 'string' && /^[A-Za-z0-9_+\-/]{1,64}$/.test(w.timezone)
}
