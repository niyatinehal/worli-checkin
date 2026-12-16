import { nightsBetween, shortDate, startsWhen } from '../lib/dates'
import { Actions, useGoTo } from './CheckinLayout'
import { useSession } from './session'

export function Welcome() {
  const { booking } = useSession().session
  const goTo = useGoTo()
  const { checkIn, checkOut, adults } = booking
  const nights = checkIn && checkOut ? nightsBetween(checkIn, checkOut) : 0
  return (
    <form onSubmit={(e) => { e.preventDefault(); goTo(1) }}>
      <div className="stack">
        <span className="eyebrow">Online check-in</span>
        <h1 className="h1" tabIndex={-1}>{checkIn ? `Your stay ${startsWhen(checkIn)}` : "Let's get you checked in"}</h1>
        <p className="lede">Check in now so you can walk straight in when you arrive. It takes about 3 minutes.</p>
      </div>
      <dl className="booking">
        {checkIn && checkOut && adults && <>
          <div><dt>Check-in</dt><dd>{shortDate(checkIn)}</dd><dd className="sub">from 1:00 PM</dd></div>
          <div><dt>Check-out</dt><dd>{shortDate(checkOut)}</dd><dd className="sub">by 11:00 AM</dd></div>
          <div><dt>Guests</dt><dd>{adults} adult{adults === 1 ? '' : 's'}</dd><dd className="sub">{nights} night{nights === 1 ? '' : 's'}</dd></div>
        </>}
        <div className="full"><dt>Booking</dt><dd className="mono">{booking.confirmationCode}</dd></div>
        {!booking.needsStayDetails && <div className="full"><dt>Booked via</dt><dd>{booking.source === 'airbnb' ? 'Airbnb' : 'Direct'}</dd></div>}
      </dl>
      {booking.needsStayDetails && (
        <div className="note">
          <strong>We haven't matched this booking yet</strong>
          <span>You can still check in. We'll ask for your dates next, and your host will confirm the booking.</span>
        </div>
      )}
      <div className="stack">
        <p className="legend">Keep these ready</p>
        <ul className="checklist">
          {['A photo ID for every adult: masked Aadhaar, passport, driving licence or voter ID',
            'Passport and visa pages for anyone who is not an Indian citizen',
            "Roughly when you'll arrive"].map((t) => (
            <li key={t}><span className="tick" aria-hidden="true">✓</span><span>{t}</span></li>
          ))}
        </ul>
      </div>
      <Actions label="Start check-in" />
    </form>
  )
}
