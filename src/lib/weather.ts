export type Place = { name: string; latitude: number; longitude: number; detail: string }
export type Forecast = {
  timezone: string
  current: { temperature: number; code: number; time: string }
  days: { date: string; code: number; min: number; max: number; rain: number | null }[]
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

async function getJson(url: URL, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error('WEATHER_REQUEST_FAILED')
  return response.json()
}

export async function searchPlaces(query: string, language: string, signal: AbortSignal): Promise<Place[]> {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search')
  url.search = new URLSearchParams({ name: query, count: '10', language, format: 'json' }).toString()
  const data = await getJson(url, signal)
  if (!data || typeof data !== 'object' || !('results' in data)) {
    if (data && typeof data === 'object' && !('error' in data)) return []
    throw new Error('INVALID_GEOCODING_RESPONSE')
  }
  if (!Array.isArray(data.results)) throw new Error('INVALID_GEOCODING_RESPONSE')
  return data.results.map((item: unknown) => {
    if (!item || typeof item !== 'object' || !('name' in item) || typeof item.name !== 'string' ||
      !('latitude' in item) || !isNumber(item.latitude) || !('longitude' in item) || !isNumber(item.longitude)) throw new Error('INVALID_GEOCODING_RESPONSE')
    const parts = ['admin1', 'country'].map(key => key in item ? (item as Record<string, unknown>)[key] : '').filter((value): value is string => typeof value === 'string' && !!value)
    return { name: item.name, latitude: item.latitude, longitude: item.longitude, detail: parts.join(', ') }
  })
}

export async function fetchForecast(latitude: number, longitude: number, signal: AbortSignal): Promise<Forecast> {
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: String(latitude), longitude: String(longitude), current: 'temperature_2m,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto', forecast_days: '7',
  }).toString()
  const data = await getJson(url, signal)
  if (!data || typeof data !== 'object' || !('current' in data) || !('daily' in data) || !('timezone' in data) ||
    typeof data.timezone !== 'string' || !data.current || typeof data.current !== 'object' ||
    !('temperature_2m' in data.current) || !isNumber(data.current.temperature_2m) ||
    !('weather_code' in data.current) || !isNumber(data.current.weather_code) ||
    !('time' in data.current) || typeof data.current.time !== 'string' ||
    !data.daily || typeof data.daily !== 'object') throw new Error('INVALID_FORECAST_RESPONSE')
  const daily = data.daily as Record<string, unknown>
  const { time, weather_code: code, temperature_2m_min: min, temperature_2m_max: max, precipitation_probability_max: rain } = daily
  if (!Array.isArray(time) || !time.length || !Array.isArray(code) || !Array.isArray(min) || !Array.isArray(max) || !Array.isArray(rain) ||
    [code, min, max, rain].some(values => values.length !== time.length) ||
    time.some((date, i) => typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !isNumber(code[i]) || !isNumber(min[i]) || !isNumber(max[i]) || (rain[i] !== null && !isNumber(rain[i])))) {
    throw new Error('INVALID_FORECAST_RESPONSE')
  }
  return {
    timezone: data.timezone,
    current: { temperature: data.current.temperature_2m, code: data.current.weather_code, time: data.current.time },
    days: time.map((date, i) => ({ date, code: code[i], min: min[i], max: max[i], rain: rain[i] })),
  }
}

export function weatherKind(code: number): 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'showers' | 'storm' | 'unknown' {
  if (code === 0) return 'clear'
  if ([1, 2, 3].includes(code)) return 'cloudy'
  if ([45, 48].includes(code)) return 'fog'
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67].includes(code)) return 'rain'
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow'
  if ([80, 81, 82].includes(code)) return 'showers'
  if ([95, 96, 99].includes(code)) return 'storm'
  return 'unknown'
}
