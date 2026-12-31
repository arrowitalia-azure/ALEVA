import { createClient } from 'npm:@supabase/supabase-js@2.121.0'
import { validAzureResource } from '../selfie-season/provider.ts'
import { createGarmentHandler } from './core.ts'
import { analyzeGarment, validDeployment } from './provider.ts'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const azureKey = Deno.env.get('AZURE_OPENAI_API_KEY') ?? ''
const azureResource = Deno.env.get('AZURE_OPENAI_RESOURCE') ?? ''
const deployment = Deno.env.get('ALEVA_GARMENT_AZURE_DEPLOYMENT') ?? ''
const origin = Deno.env.get('ALEVA_GARMENT_ORIGIN') ?? ''
const enabled = Deno.env.get('ALEVA_GARMENT_ENABLED') === 'true' && !!url && !!anonKey && !!serviceKey && !!azureKey && validAzureResource(azureResource) && validDeployment(deployment) && !!origin
const options = { auth: { persistSession: false, autoRefreshToken: false } }

Deno.serve(createGarmentHandler({
  origin, enabled,
  async authenticate(token) {
    const { data, error } = await createClient(url, anonKey, options).auth.getUser(token)
    if (error || !data.user) return null
    return data.user.id
  },
  async allowed(token) {
    const client = createClient(url, anonKey, { ...options, global: { headers: { Authorization: `Bearer ${token}` } } })
    const { data, error } = await client.rpc('aleva_is_alpha')
    if (error) throw new Error('Authorization unavailable')
    return data === true
  },
  async reserve(userId) {
    const { data, error } = await createClient(url, serviceKey, options).rpc('aleva_reserve_garment_request', { p_user_id: userId })
    if (error) throw new Error('Quota unavailable')
    return data === true
  },
  analyze: image => analyzeGarment(image, azureResource, azureKey, deployment),
}))
