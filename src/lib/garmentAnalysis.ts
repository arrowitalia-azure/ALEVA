import type { SupabaseClient } from '@supabase/supabase-js'
import { isGarmentSuggestion, type GarmentSuggestion } from '../../supabase/functions/garment-analysis/schema'

export function mergeGarmentSuggestion(current: { category: string; color: string }, proposed: { category: string; color: string }, categories: string[]) {
  return {
    category: !current.category && categories.includes(proposed.category) ? proposed.category : current.category,
    color: !current.color.trim() && proposed.color ? proposed.color : current.color,
  }
}

export async function requestGarmentSuggestion(client: SupabaseClient, image: Blob, signal: AbortSignal): Promise<GarmentSuggestion> {
  const { data, error } = await client.functions.invoke('garment-analysis', {
    body: image, headers: { 'Content-Type': 'image/jpeg', 'x-aleva-consent': 'yes' }, signal,
  })
  if (error) throw error
  if (!isGarmentSuggestion(data?.result)) throw new Error('INVALID_GARMENT_RESULT')
  return data.result
}
