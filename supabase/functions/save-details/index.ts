import { z } from '../_shared/deps.ts'
import { HttpError, must, serve } from '../_shared/http.ts'
import { db, guestBooking, todayIST } from '../_shared/server.ts'

const text = (max: number, message: string) => z.string().trim().min(1, message).max(max)

const schema = z.object({
  fullName: text(120, 'Enter your full name.'),
  phone: z.string().transform((s) => s.replace(/[\s()-]/g, '')).pipe(z.string().regex(/^\+\d{7,15}$/, 'Enter a valid WhatsApp number.')),
  email: z.string().trim().pipe(z.email('Enter a valid email.').max(200)),
  homeAddress: text(400, 'Enter your home address.'),
  arrivalWindow: z.enum(['1–3 PM', '3–5 PM', '5–7 PM', '7–9 PM', 'After 9 PM'], 'Choose an arrival time.'),
  purpose: z.enum(['Holiday', 'Family function', 'Work offsite', 'Other']),
  comingFrom: z.string().trim().max(120).default(''),
  // Only used when the host has not added this booking yet.
  stay: z.object({
    checkIn: z.iso.date('Enter your check-in date.'),
    checkOut: z.iso.date('Enter your check-out date.'),
    adults: z.number().int().min(1).max(30),
  }).optional(),
})

const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000

serve(schema, async (body, req) => {
  const booking = await guestBooking(req, 'save-details')
  const update: Record<string, unknown> = {
    arrival_window: body.arrivalWindow, purpose: body.purpose, coming_from: body.comingFrom || null,
  }

  if (booking.status === 'unmatched') {
    if (!body.stay) throw new HttpError(400, 'stay_required', 'Add your stay dates and number of adults.')
    const { checkIn, checkOut, adults } = body.stay
    const nights = days(checkIn, checkOut)
    const ahead = days(todayIST(), checkIn)
    if (nights < 1 || nights > 90) throw new HttpError(400, 'bad_dates', 'Check-out must be after check-in.')
    if (ahead < -1 || ahead > 550) throw new HttpError(400, 'bad_dates', 'Check your check-in date.')
    Object.assign(update, { check_in: checkIn, check_out: checkOut, adults })
  } else {
    update.status = 'in_progress'
  }
  must(await db.from('bookings').update(update).eq('id', booking.id).select('id').single())

  const lead = {
    booking_id: booking.id, is_lead: true, full_name: body.fullName,
    phone: body.phone, email: body.email, home_address: body.homeAddress,
  }
  const existing = must(await db.from('guests').select('id').eq('booking_id', booking.id).eq('is_lead', true).maybeSingle())
  const saved = existing
    ? must(await db.from('guests').update(lead).eq('id', existing.id).select('id').single())
    : must(await db.from('guests').insert(lead).select('id').single())
  return { leadGuestId: saved.id }
})
