import { z } from '../_shared/deps.ts'
import { HttpError, must, serve } from '../_shared/http.ts'
import { BUCKET, db, removeDocuments, todayIST } from '../_shared/server.ts'

const BATCH = 200

async function sameSecret(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [x, y] = await Promise.all([digest(a), digest(b)])
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0
}

serve(z.object({}), async (_body, req) => {
  const secret = Deno.env.get('CRON_SECRET')
  if (!secret || !(await sameSecret(req.headers.get('x-cron-secret') ?? '', secret))) {
    throw new HttpError(401, 'unauthorized', 'Not allowed.')
  }
  const today = todayIST()

  let filesDeleted = 0
  while (true) {
    const docs = must(await db.from('id_documents').select('id, storage_path')
      .is('deleted_at', null).lt('delete_after', today).limit(BATCH))
    if (docs.length === 0) break
    await removeDocuments(docs)
    filesDeleted += docs.length
  }

  // An upload link outlives a replaced file by up to 2 hours, so sweep recent
  // deletions again in case something was uploaded late.
  const since = new Date(Date.now() - 2 * 86_400_000).toISOString()
  const recent = must(await db.from('id_documents').select('storage_path').gt('deleted_at', since).limit(1000))
  if (recent.length) must(await db.storage.from(BUCKET).remove(recent.map((d) => d.storage_path)))

  const { n: bookingsDeleted } = must(await db.rpc('delete_expired_bookings', { p_today: today })
    .then((r) => ({ data: { n: r.data as number }, error: r.error })))
  return { filesDeleted, bookingsDeleted }
})
