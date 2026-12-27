import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

function validUrl(value: string | undefined) {
  if (!value) return false
  try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false }
}

// Missing configuration must never be replaced with a fake backend.
export const supabase = validUrl(url) && key ? createClient(url, key) : null
