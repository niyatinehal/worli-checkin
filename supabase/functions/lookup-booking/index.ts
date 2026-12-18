import { z } from '../_shared/deps.ts'
import { HttpError, must, serve } from '../_shared/http.ts'
import { clientIp, createGuestToken, db, isSubmitted, rateLimit, todayIST } from '../_shared/server.ts'

const schema = z.object({
  confirmationCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{4,20}$/, 'Check the confirmation code.'),
  fullName: z.string().trim().min(1, 'Enter your full name.').max(120).transform((s) => s.replace(/\s+/g, ' ')),
})

const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/\./g, ' ').trim().replace(/\s+/g, ' ').toLowerCase()

/** The full name must match word for word; capitals, spacing, dots and accents don't count. */
const sameName = (a: string, b: string) => fold(a) === fold(b)

serve(schema, async ({ confirmationCode, fullName }, req) => {
  const ip = clientIp(req)
  await rateLimit(['lookup', ip, confirmationCode], 10)
  // Also per IP alone, or one machine could try endless different codes.
  await rateLimit(['lookup', ip], 30)

  let booking = must(await db.from('bookings')
    .select('id, source, lead_name, check_in, check_out, adults, status, consents(id)')
    .eq('confirmation_code', confirmationCode).maybeSingle())

  if (booking) {
    if (!sameName(booking.lead_name, fullName)) {
      throw new HttpError(404, 'no_match', "We couldn't match those details. Check the code, and enter the full name exactly as on the booking.")
    }
    if (booking.status === 'cancelled') throw new HttpError(410, 'cancelled', 'This booking has been cancelled.')
    if (booking.check_out && booking.check_out < todayIST()) {
      throw new HttpError(410, 'stay_ended', 'This stay has already ended.')
    }
  } else {
    await rateLimit(['new-booking', ip], 5, 3600)
    booking = must(await db.from('bookings')
      .insert({ confirmation_code: confirmationCode, lead_name: fullName, status: 'unmatched' })
      .select('id, source, lead_name, check_in, check_out, adults, status, consents(id)').single())
  }

  const submitted = isSubmitted(booking.status, booking.consents)
  return {
    token: submitted ? null : await createGuestToken(booking.id),
    booking: {
      confirmationCode,
      source: booking.source,
      checkIn: booking.check_in,
      checkOut: booking.check_out,
      adults: booking.adults,
      status: booking.status,
      submitted,
      needsStayDetails: booking.status === 'unmatched',
    },
  }
})
