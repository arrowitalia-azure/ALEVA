import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchForecast, searchPlaces, weatherKind } from './weather'

afterEach(() => vi.unstubAllGlobals())

describe('Open-Meteo', () => {
  it('searches explicitly for a city and distinguishes similarly named places', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [
      { name: 'Roma', admin1: 'Lazio', country: 'Italy', latitude: 41.9, longitude: 12.5 },
      { name: 'Roma', admin1: 'Texas', country: 'United States', latitude: 26.4, longitude: -99 },
    ] }) })
    vi.stubGlobal('fetch', fetchMock)
    const controller = new AbortController()
    const results = await searchPlaces('Roma', 'it', controller.signal)
    expect(results.map(place => place.detail)).toEqual(['Lazio, Italy', 'Texas, United States'])
    const url = new URL(fetchMock.mock.calls[0][0])
    expect(url.searchParams.get('name')).toBe('Roma')
    expect(url.searchParams.get('language')).toBe('it')
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal)
  })

  it('handles empty results and failed requests without fabricating data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({}) }).mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ results: [{ name: 'Roma' }] }) }))
    const signal = new AbortController().signal
    await expect(searchPlaces('unknown', 'en', signal)).resolves.toEqual([])
    await expect(searchPlaces('Roma', 'en', signal)).rejects.toThrow()
    await expect(searchPlaces('Roma', 'en', signal)).rejects.toThrow('INVALID_GEOCODING_RESPONSE')
  })

  it('parses current and daily forecast, retaining missing precipitation', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      timezone: 'Europe/Rome',
      current: { temperature_2m: 12.5, weather_code: 3, time: '2026-12-29T12:00' },
      daily: { time: ['2026-12-29'], weather_code: [61], temperature_2m_min: [4], temperature_2m_max: [13], precipitation_probability_max: [null] },
    }) })
    vi.stubGlobal('fetch', fetchMock)
    const result = await fetchForecast(41.9, 12.5, new AbortController().signal)
    expect(result.days).toEqual([{ date: '2026-12-29', code: 61, min: 4, max: 13, rain: null }])
    expect(result.current.temperature).toBe(12.5)
    const url = new URL(fetchMock.mock.calls[0][0])
    expect(url.searchParams.get('latitude')).toBe('41.9')
    expect(url.searchParams.get('longitude')).toBe('12.5')
    expect(url.searchParams.get('forecast_days')).toBe('7')
    expect(weatherKind(61)).toBe('rain')
    expect(weatherKind(999)).toBe('unknown')
  })

  it('rejects malformed or incomplete forecasts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      timezone: 'Europe/Rome', current: { temperature_2m: 12, weather_code: 0, time: '2026-12-29T12:00' },
      daily: { time: ['2026-12-29'], weather_code: [], temperature_2m_min: [4], temperature_2m_max: [13], precipitation_probability_max: [10] },
    }) }))
    await expect(fetchForecast(41.9, 12.5, new AbortController().signal)).rejects.toThrow('INVALID_FORECAST_RESPONSE')
  })
})
