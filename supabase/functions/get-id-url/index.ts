import { z } from '../_shared/deps.ts'
import { HttpError, must, serve } from '../_shared/http.ts'
import { BUCKET, db, rateLimit, requireHost } from '../_shared/server.ts'

const EXPIRES_IN = 300

serve(z.object({ documentId: z.uuid() }), async ({ documentId }, req) => {
  const hostId = await requireHost(req)
  await rateLimit(['get-id-url', hostId], 100)

  const doc = must(await db.from('id_documents').select('id, storage_path')
    .eq('id', documentId).is('deleted_at', null).maybeSingle())
  const signed = doc && (await db.storage.from(BUCKET).createSignedUrl(doc.storage_path, EXPIRES_IN)).data
  if (!signed) throw new HttpError(404, 'not_found', 'This ID file is no longer available.')

  // If the view can't be logged, the host doesn't get the link.
  must(await db.from('access_log').insert({ host_id: hostId, id_document_id: doc.id, action: 'view' }).select('id').single())
  return { url: signed.signedUrl, expiresIn: EXPIRES_IN }
})
