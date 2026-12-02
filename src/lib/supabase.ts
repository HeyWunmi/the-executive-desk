import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
export const authConfigured = Boolean(url && /^https:\/\/.+/.test(url) && key)
export const supabase = authConfigured ? createClient(url!, key!) : null
