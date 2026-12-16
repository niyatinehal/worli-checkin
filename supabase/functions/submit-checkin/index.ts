import { z } from '../_shared/deps.ts'
import { HttpError, must, serve } from '../_shared/http.ts'
import { clientIp, db, guestBooking, requiredSides } from '../_shared/server.ts'

// Change this whenever the house rules, consent wording or privacy page changes.
const CONSENT_TEXT_VERSION = '2026-12-16.2'

const schema = z.object({
  rulesAccepted: z.literal(true, 'Tick the house rules box to continue.'),
  dataConsent: z.literal(true, 'Tick the consent box so we can keep the IDs on file.'),
  signedName: z.string().trim().min(1, 'Type your full name to sign.').max(120),
})

const fold = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

serve(schema, async ({ signedName }, req) => {
  const booking = await guestBooking(req, 'submit-checkin')
  const guests = must(await db.from('guests')
    .select('full_name, is_lead, nationality, doc_type, phone, email, home_address, id_documents(side, doc_type, uploaded_at, deleted_at)')
    .eq('booking_id', booking.id).order('is_lead', { ascending: false }).order('created_at').order('id'))

  const lead = guests[0]
  if (!lead?.is_lead || !lead.phone || !lead.email || !lead.home_address || !booking.arrival_window) {
    throw new HttpError(409, 'details_first', 'Fill in your details first.')
  }
  if (guests.length !== booking.adults) throw new HttpError(409, 'guests_missing', 'Some guests still need a name or ID')
  for (const g of guests) {
    const have = g.id_documents.filter((d) => d.uploaded_at && !d.deleted_at && d.doc_type === g.doc_type).map((d) => d.side)
    if (!g.full_name.trim() || !requiredSides(g.nationality).every((s) => have.includes(s))) {
      throw new HttpError(409, 'guests_missing', 'Some guests still need a name or ID')
    }
  }
  if (fold(signedName) !== fold(lead.full_name)) {
    throw new HttpError(400, 'signature_mismatch', `Type your name exactly as above: ${lead.full_name}`)
  }

  const { data: status, error } = await db.rpc('submit_checkin', {
    p_booking_id: booking.id, p_signed_name: signedName, p_ip: clientIp(req),
    p_user_agent: req.headers.get('user-agent')?.slice(0, 400) ?? null, p_version: CONSENT_TEXT_VERSION,
  })
  if (error?.code === '23505') throw new HttpError(409, 'already_checked_in', 'This check-in is already complete.')
  if (error) throw new Error(error.message)
  return { status, arrivalWindow: booking.arrival_window, checkIn: booking.check_in }
})
