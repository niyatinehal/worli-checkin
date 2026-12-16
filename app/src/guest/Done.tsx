import { shortDate } from '../lib/dates'
import { useSession } from './session'

const gallery = [
  ['hall', 'The main hall', 'The main hall with its chandeliers'], ['dining', 'Dining', 'Long teak dining table'],
  ['bedroom', 'Bedroom', 'Bedroom under a tiled roof'], ['courtyard', 'The courtyard', 'Courtyard wall with a motorcycle mural'],
  ['hut', 'The thatched hut', 'Thatched hut in the garden'], ['cat', 'The resident cat', 'The resident tabby cat'],
]

export function Done() {
  const { booking, details } = useSession().session
  const arriving = [booking.checkIn && shortDate(booking.checkIn), details.arrivalWindow].filter(Boolean).join(', ')
  return <>
    <div className="done-badge" aria-hidden="true">✓</div>
    <div className="stack-sm">
      <h1 className="h1" tabIndex={-1}>You're checked in</h1>
      <p className="lede">{booking.needsStayDetails
        ? 'Your host will confirm your booking and review the IDs before you arrive.'
        : 'Your host will review the IDs before you arrive.'}</p>
    </div>
    <div className="next">
      <div><b>Directions</b><span>Your host will send these before you arrive.</span></div>
      <div><b>Wi-Fi and gate code</b><span>Shared on your arrival day.</span></div>
      {arriving && <div><b>Arriving</b><span>{arriving}</span></div>}
      <div><b>Need anything?</b><span>Message your host on Airbnb or WhatsApp.</span></div>
    </div>
    <div className="stack">
      <p className="legend">A look at where you're headed</p>
      <div className="gallery">
        {gallery.map(([file, caption, alt]) => (
          <figure key={file}><img src={`/img/${file}.jpg`} alt={alt} loading="lazy" /><figcaption>{caption}</figcaption></figure>
        ))}
      </div>
    </div>
  </>
}
