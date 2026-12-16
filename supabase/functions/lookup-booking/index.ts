import { z } from '../_shared/deps.ts'
import { HttpError, must, serve } from '../_shared/http.ts'
import { clientIp, createGuestToken, db, isSubmitted, rateLimit, todayIST } from '../_shared/server.ts'

const schema = z.object({
  confirmationCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{4,20}$/, 'Check the confirmation code.'),
  lastName: z.string().trim().min(1, 'Enter your last name.').max(80),
})

const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase()

/** "Mehta" also matches "Kumari Mehta", either way round: Airbnb's split of a name can differ from the guest's. */
function sameLastName(a: string, b: string): boolean {
  const [x, y] = [fold(a), fold(b)]
  return x === y || x.endsWith(` ${y}`) || y.endsWith(` ${x}`)
}

serve(schema, async ({ confirmationCode, lastName }, req) => {
  const ip = clientIp(req)
  await rateLimit(['lookup', ip, confirmationCode], 10)
  // Also per IP alone, or one machine could try endless different codes.
  await rateLimit(['lookup', ip], 30)

  let booking = must(await db.from('bookings')
    .select('id, source, lead_last_name, check_in, check_out, adults, status, consents(id)')
    .eq('confirmation_code', confirmationCode).maybeSingle())

  if (booking) {
    if (!sameLastName(booking.lead_last_name, lastName)) {
      throw new HttpError(404, 'no_match', "We couldn't match those details. Check the code and last name.")
    }
    if (booking.status === 'cancelled') throw new HttpError(410, 'cancelled', 'This booking has been cancelled.')
    if (booking.check_out && booking.check_out < todayIST()) {
      throw new HttpError(410, 'stay_ended', 'This stay has already ended.')
    }
  } else {
    await rateLimit(['new-booking', ip], 5, 3600)
    booking = must(await db.from('bookings')
      .insert({ confirmation_code: confirmationCode, lead_last_name: lastName, status: 'unmatched' })
      .select('id, source, lead_last_name, check_in, check_out, adults, status, consents(id)').single())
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
