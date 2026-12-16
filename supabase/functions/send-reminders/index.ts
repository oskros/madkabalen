import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { clearPhotoTrash, PHOTO_BUCKET } from './photoTrash.ts'
import { run, type Db } from './send.ts'

function env(name: string): string {
  const v = Deno.env.get(name)
  if (!v) throw new Error(`${name} is not set`)
  return v
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Kun POST.', { status: 405 })
  if (!sameSecret(req.headers.get('x-cron-secret') ?? '', env('CRON_SECRET'))) return new Response('Nej.', { status: 403 })
  try {
    const client = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
    const db: Db = {
      rpc: async (fn, args) => {
        const { data, error } = await client.rpc(fn, args)
        if (error) throw new Error(`${fn}: ${error.message}`)
        return data
      },
    }
    const removePhotos = async (paths: string[]) => {
      const { error } = await client.storage.from(PHOTO_BUCKET).remove(paths)
      if (error) throw new Error(error.message)
    }
    const [result, photos] = await Promise.all([
      run(db, { publicKey: env('VAPID_PUBLIC_KEY'), privateKey: env('VAPID_PRIVATE_KEY'), subject: env('VAPID_SUBJECT') }),
      clearPhotoTrash(db, removePhotos),
    ])
    return Response.json({ ...result, ...photos })
  } catch (e) {
    console.error('send-reminders failed', e)
    return Response.json({ error: 'failed' }, { status: 500 })
  }
})
