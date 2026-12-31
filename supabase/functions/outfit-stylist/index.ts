import { createClient } from 'npm:@supabase/supabase-js@2.121.0'
import { validAzureResource } from '../selfie-season/provider.ts'
import { validDeployment } from '../garment-analysis/provider.ts'
import { createStylistHandler } from './core.ts'
import { suggestStylist } from './provider.ts'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const azureKey = Deno.env.get('AZURE_OPENAI_API_KEY') ?? ''
const resource = Deno.env.get('AZURE_OPENAI_RESOURCE') ?? ''
const deployment = Deno.env.get('ALEVA_STYLIST_AZURE_DEPLOYMENT') ?? ''
const origin = Deno.env.get('ALEVA_STYLIST_ORIGIN') ?? ''
const enabled = Deno.env.get('ALEVA_STYLIST_ENABLED') === 'true' && !!url && !!anonKey && !!serviceKey && !!azureKey && validAzureResource(resource) && validDeployment(deployment) && !!origin
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const userClient = (token: string) => createClient(url, anonKey, { ...options, global: { headers: { Authorization: `Bearer ${token}` } } })

Deno.serve(createStylistHandler({
  origin, enabled,
  async authenticate(token) {
    const { data, error } = await createClient(url, anonKey, options).auth.getUser(token)
    return error || !data.user ? null : data.user.id
  },
  async allowed(token) {
    const { data, error } = await userClient(token).rpc('aleva_is_alpha')
    if (error) throw new Error('Authorization unavailable')
    return data === true
  },
  async wardrobe(token, userId) {
    const client = userClient(token)
    const [items, categories] = await Promise.all([
      client.from('aleva_garments').select('id,name,color,category_id').eq('user_id', userId).eq('status', 'available').order('id').limit(151),
      client.from('aleva_categories').select('id,name').eq('user_id', userId),
    ])
    if (items.error || categories.error) throw new Error('Wardrobe unavailable')
    const byId = new Map(categories.data.map(category => [category.id, category.name]))
    return items.data.map(item => ({
      id: item.id, name: item.name, color: item.color, category: byId.get(item.category_id) ?? '',
    }))
  },
  async reserve(userId) {
    const { data, error } = await createClient(url, serviceKey, options).rpc('aleva_reserve_stylist_request', { p_user_id: userId })
    if (error) throw new Error('Quota unavailable')
    return data === true
  },
  analyze: (request, wardrobe) => suggestStylist(request, wardrobe, resource, azureKey, deployment),
}))
