import { z } from '../_shared/deps.ts'
import { HttpError, must, serve } from '../_shared/http.ts'
import { db, FOREIGN_IDS, guestBooking, INDIAN_IDS, removeDocuments } from '../_shared/server.ts'

// A blank name is allowed here so IDs can upload first; submit-checkin requires it.
const common = { id: z.uuid().optional(), fullName: z.string().trim().max(120) }
const guest = z.discriminatedUnion('nationality', [
  z.object({ ...common, nationality: z.literal('indian'), docType: z.enum(INDIAN_IDS) }),
  z.object({ ...common, nationality: z.literal('foreign'), docType: z.enum(FOREIGN_IDS), country: z.string().trim().max(80).optional() }),
])
// The full list every time, lead guest first.
const schema = z.object({ guests: z.array(guest).min(1).max(30) })

serve(schema, async ({ guests }, req) => {
  const booking = await guestBooking(req, 'save-guests')
  const existing = must(await db.from('guests')
    .select('id, is_lead, doc_type, id_documents(id, storage_path, doc_type, deleted_at)')
    .eq('booking_id', booking.id).order('is_lead', { ascending: false }).order('created_at').order('id'))
  if (!existing[0]?.is_lead) throw new HttpError(409, 'details_first', 'Fill in your details first.')
  if (guests.length !== booking.adults) {
    throw new HttpError(400, 'wrong_guest_count', `This booking is for ${booking.adults} adult${booking.adults === 1 ? '' : 's'}. If that's changed, message your host.`)
  }

  // Match by id where given. A guest returning on another device has no ids, so
  // the rest fill the remaining rows in order.
  const given = guests.map((g) => g.id).filter(Boolean)
  if (new Set(given).size !== given.length || given.some((id) => !existing.some((e) => e.id === id))) {
    throw new HttpError(400, 'unknown_guest', 'That guest is not on this booking.')
  }
  if (guests[0].id && guests[0].id !== existing[0].id) throw new HttpError(400, 'lead_first', 'The lead guest must come first.')
  const spare = existing.slice(1).filter((e) => !given.includes(e.id))
  const rows = guests.map((g, i) => i === 0 ? existing[0] : g.id ? existing.find((e) => e.id === g.id)! : spare.shift())

  // Guests no longer on the list, and files for an ID type that was switched away from.
  const live = (e: (typeof existing)[number]) => e.id_documents.filter((d) => !d.deleted_at)
  const changed = rows.flatMap((r, i) => r ? live(r).filter((d) => d.doc_type !== guests[i].docType) : [])
  await removeDocuments([...spare.flatMap(live), ...changed])
  if (spare.length) {
    const ids = spare.map((e) => e.id)
    must(await db.from('id_documents').delete().in('guest_id', ids).select('id'))
    must(await db.from('guests').delete().in('id', ids).select('id'))
  }

  const saved: { id: string; fullName: string }[] = []
  for (const [i, g] of guests.entries()) {
    const values = {
      booking_id: booking.id, is_lead: i === 0, full_name: g.fullName, nationality: g.nationality, doc_type: g.docType,
      country: g.nationality === 'foreign' ? g.country || null : 'India',
    }
    const row = rows[i]
    const { id } = row
      ? must(await db.from('guests').update(values).eq('id', row.id).select('id').single())
      : must(await db.from('guests').insert(values).select('id').single())
    saved.push({ id, fullName: g.fullName })
  }
  return { guests: saved }
})
