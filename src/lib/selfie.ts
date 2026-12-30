import type { SupabaseClient } from '@supabase/supabase-js'
import { isSeason, type Season } from './colorSeason'

export async function prepareSelfie(file: File): Promise<Blob> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) throw new Error('INVALID_SELFIE')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('INVALID_SELFIE')
    const scale = Math.min(1, 768 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('INVALID_SELFIE')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8))
    if (!blob || blob.type !== 'image/jpeg' || blob.size > 1024 * 1024) throw new Error('INVALID_SELFIE')
    return blob
  } finally { URL.revokeObjectURL(url) }
}

export async function requestSelfieSuggestion(client: SupabaseClient, image: Blob, signal: AbortSignal): Promise<Season | 'uncertain'> {
  const { data, error } = await client.functions.invoke('selfie-season', {
    body: image, headers: { 'Content-Type': 'image/jpeg', 'x-aleva-consent': 'yes' }, signal,
  })
  if (error) throw error
  if (!data || (data.result !== 'uncertain' && !isSeason(data.result))) throw new Error('INVALID_SELFIE_RESULT')
  return data.result
}
