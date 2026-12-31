import type { SupabaseClient } from '@supabase/supabase-js'
import { isStylistResult, type StylistRequest, type StylistResult } from '../../supabase/functions/outfit-stylist/schema'

export async function requestStylist(client: SupabaseClient, input: StylistRequest, signal: AbortSignal): Promise<StylistResult> {
  const { data, error } = await client.functions.invoke('outfit-stylist', {
    body: input, headers: { 'x-aleva-consent': 'yes' }, signal,
  })
  if (error) throw error
  if (!isStylistResult(data?.result)) throw new Error('INVALID_STYLIST_RESULT')
  return data.result
}

export async function verifyAvailable(client: SupabaseClient, userId: string, ids: string[]): Promise<boolean> {
  if (!ids.length || new Set(ids).size !== ids.length) return false
  const { data, error } = await client.from('aleva_garments').select('id').eq('user_id', userId).eq('status', 'available').in('id', ids)
  if (error) throw error
  return data.length === ids.length && ids.every(id => data.some(row => row.id === id))
}
