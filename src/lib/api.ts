import type { SupabaseClient } from '@supabase/supabase-js'
import type { Category, Garment, Outfit } from '../types'
import { imageExtension } from './wardrobe'

const bucket = 'aleva-wardrobe'
export type GarmentInput = Pick<Garment, 'name' | 'category_id' | 'brand' | 'color' | 'size' | 'notes' | 'status' | 'price' | 'wear_count'>

export async function loadData(client: SupabaseClient, userId: string) {
  const profile = await client.from('aleva_profiles').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true })
  if (profile.error) throw profile.error
  const [p, categories, garments, outfits] = await Promise.all([
    client.from('aleva_profiles').select('display_name').single(),
    client.from('aleva_categories').select('*').order('name'),
    client.from('aleva_garments').select('*').order('created_at', { ascending: false }),
    client.from('aleva_outfits').select('*, outfit_items:aleva_outfit_items(garment_id, position)').order('created_at', { ascending: false }),
  ])
  for (const result of [p, categories, garments, outfits]) if (result.error) throw result.error
  return {
    displayName: p.data!.display_name as string,
    categories: categories.data as Category[],
    garments: garments.data as Garment[],
    outfits: outfits.data as Outfit[],
  }
}

export async function signedImages(client: SupabaseClient, garments: Garment[]) {
  const paths = [...new Set(garments.map(g => g.original_image_path).filter((path): path is string => !!path))]
  if (!paths.length) return { urls: {} as Record<string, string>, failed: false }
  const { data, error } = await client.storage.from(bucket).createSignedUrls(paths, 3600)
  if (error) throw error
  const urls: Record<string, string> = {}
  let failed = false
  for (const [index, item] of data.entries()) {
    if (item.error || !item.signedUrl) failed = true
    else urls[paths[index]] = item.signedUrl
  }
  return { urls, failed }
}

export async function saveGarment(client: SupabaseClient, userId: string, input: GarmentInput, existing: Garment | null, file: File | null) {
  let path = existing?.original_image_path ?? null
  if (file) {
    const extension = imageExtension(file.type)
    if (!extension || file.size > 5 * 1024 * 1024) throw new Error('INVALID_PHOTO')
    path = `${userId}/${crypto.randomUUID()}.${extension}`
    const upload = await client.storage.from(bucket).upload(path, file, { contentType: file.type })
    if (upload.error) throw upload.error
  }
  const payload = { ...input, user_id: userId, original_image_path: path }
  const result = existing
    ? await client.from('aleva_garments').update(payload).eq('id', existing.id)
    : await client.from('aleva_garments').insert(payload)
  if (result.error) {
    if (file && path) {
      const cleanup = await client.storage.from(bucket).remove([path])
      if (cleanup.error) throw new Error(`${result.error.message}; image cleanup: ${cleanup.error.message}`)
    }
    throw result.error
  }
  if (file && existing?.original_image_path) {
    const cleanup = await client.storage.from(bucket).remove([existing.original_image_path])
    return !!cleanup.error
  }
  return false
}

export async function deleteGarment(client: SupabaseClient, garment: Garment) {
  const result = await client.from('aleva_garments').delete().eq('id', garment.id)
  if (result.error) throw result.error
  const paths = [garment.original_image_path, garment.processed_image_path].filter((path): path is string => !!path)
  if (!paths.length) return false
  const cleanup = await client.storage.from(bucket).remove([...new Set(paths)])
  return !!cleanup.error
}
