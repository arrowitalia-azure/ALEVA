import type { SupabaseClient } from '@supabase/supabase-js'

export const seasons = ['spring', 'summer', 'autumn', 'winter'] as const
export type Season = typeof seasons[number]
export type Color = 'coral' | 'warmIvory' | 'leafGreen' | 'aqua' | 'camel' | 'warmNavy' | 'dustyRose' | 'lavender' | 'slateBlue' | 'coolGray' | 'plum' | 'softWhite' | 'terracotta' | 'olive' | 'mustard' | 'cream' | 'teal' | 'brown' | 'cobalt' | 'fuchsia' | 'emerald' | 'white' | 'black' | 'burgundy'

export const colors: Record<Color, string> = {
  coral: '#e47765', warmIvory: '#f5e6ca', leafGreen: '#78a756', aqua: '#65c4bd', camel: '#c69a68', warmNavy: '#30495b',
  dustyRose: '#bc8e9b', lavender: '#aa9abc', slateBlue: '#6e87a1', coolGray: '#a5a9ae', plum: '#795976', softWhite: '#eeedf0',
  terracotta: '#b85f41', olive: '#777d3f', mustard: '#c49a38', cream: '#e9d8b8', teal: '#397a75', brown: '#6a4934',
  cobalt: '#2455b3', fuchsia: '#c32e80', emerald: '#087953', white: '#ffffff', black: '#1d1d1d', burgundy: '#792b45',
}

type Palette = { recommended: Color[]; alternatives: Color[]; combinations: [Color, Color][] }
export const palettes: Record<Season, Palette> = {
  spring: { recommended: ['coral', 'warmIvory', 'leafGreen', 'aqua'], alternatives: ['camel', 'warmNavy'], combinations: [['coral', 'warmIvory'], ['aqua', 'camel']] },
  summer: { recommended: ['dustyRose', 'lavender', 'slateBlue', 'coolGray'], alternatives: ['plum', 'softWhite'], combinations: [['dustyRose', 'coolGray'], ['slateBlue', 'softWhite']] },
  autumn: { recommended: ['terracotta', 'olive', 'mustard', 'cream'], alternatives: ['teal', 'brown'], combinations: [['terracotta', 'cream'], ['olive', 'brown']] },
  winter: { recommended: ['cobalt', 'fuchsia', 'emerald', 'white'], alternatives: ['black', 'burgundy'], combinations: [['cobalt', 'white'], ['emerald', 'black']] },
}

export function isSeason(value: unknown): value is Season {
  return typeof value === 'string' && seasons.some(season => season === value)
}

export async function loadSeason(client: SupabaseClient, userId: string): Promise<Season | null> {
  const { data, error } = await client.from('aleva_profiles').select('color_season').eq('user_id', userId).single()
  if (error) throw error
  if (!data || (data.color_season !== null && !isSeason(data.color_season))) throw new Error('INVALID_COLOR_SEASON')
  return data.color_season
}

export async function saveSeason(client: SupabaseClient, userId: string, season: Season | null): Promise<void> {
  const { error } = await client.from('aleva_profiles').update({ color_season: season }).eq('user_id', userId).select('user_id').single()
  if (error) throw error
}
