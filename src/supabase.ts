import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string,
)

export const isLocal = (import.meta.env.VITE_SUPABASE_URL as string).includes('127.0.0.1')
