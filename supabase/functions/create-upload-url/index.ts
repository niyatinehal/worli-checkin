import { z } from '../_shared/deps.ts'
import { HttpError, must, serve } from '../_shared/http.ts'
import { BUCKET, db, guestBooking, removeDocuments, requiredSides } from '../_shared/server.ts'

const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'application/pdf': 'pdf' } as const

// Two calls per file: ask for a URL, upload to it, then confirm the file arrived.
const schema = z.union([
  z.object({ confirmDocumentId: z.uuid() }),
  z.object({
    guestId: z.uuid(),
    side: z.enum(['front', 'back', 'passport_page', 'visa_page']),
    contentType: z.enum(['image/jpeg', 'image/png', 'image/heic', 'application/pdf'], 'Upload a photo or a PDF.'),
    size: z.number().int().positive().max(10 * 1024 * 1024, 'That file is over 10 MB.'),
  }),
])

serve(schema, async (body, req) => {
  const booking = await guestBooking(req, 'create-upload-url')

  if ('confirmDocumentId' in body) {
    const doc = must(await db.from('id_documents').select('id, guest_id, side, storage_path, guests!inner(booking_id)')
      .eq('id', body.confirmDocumentId).eq('guests.booking_id', booking.id).is('deleted_at', null).maybeSingle())
    if (!doc) throw new HttpError(404, 'unknown_document', 'That upload was not found. Please try again.')
    const { data: exists } = await db.storage.from(BUCKET).exists(doc.storage_path)
    if (!exists) throw new HttpError(409, 'not_uploaded', "The file didn't finish uploading. Please try again.")
    must(await db.from('id_documents').update({ uploaded_at: new Date().toISOString() }).eq('id', doc.id).select('id').single())
    // Only now is it safe to drop the file this one replaces.
    await removeDocuments(must(await db.from('id_documents').select('id, storage_path')
      .eq('guest_id', doc.guest_id).eq('side', doc.side).neq('id', doc.id).is('deleted_at', null)))
    return { documentId: doc.id, uploaded: true }
  }

  const guest = must(await db.from('guests').select('id, nationality, doc_type')
    .eq('id', body.guestId).eq('booking_id', booking.id).maybeSingle())
  if (!guest) throw new HttpError(404, 'unknown_guest', 'That guest is not on this booking.')
  if (!guest.doc_type) throw new HttpError(409, 'guests_first', 'Choose an ID type first.')
  if (!requiredSides(guest.nationality).includes(body.side)) {
    throw new HttpError(400, 'wrong_side', 'That page does not match the ID type.')
  }

  const path = `${booking.id}/${guest.id}/${body.side}-${crypto.randomUUID()}.${extensions[body.contentType]}`
  // delete_after is filled in by a database trigger.
  const doc = must(await db.from('id_documents')
    .insert({ guest_id: guest.id, doc_type: guest.doc_type, side: body.side, storage_path: path }).select('id').single())
  const signed = must(await db.storage.from(BUCKET).createSignedUploadUrl(path))
  return { documentId: doc.id, uploadUrl: signed.signedUrl, path: signed.path, uploadToken: signed.token }
})
