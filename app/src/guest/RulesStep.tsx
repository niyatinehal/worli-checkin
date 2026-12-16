import { useState, type FormEvent } from 'react'
import { ApiError, callFunction } from '../lib/api'
import { Actions, useApiErrors, useGoTo } from './CheckinLayout'
import { emptyDetails, useSession } from './session'

// If any wording here changes, bump CONSENT_TEXT_VERSION in the submit-checkin function.
const rules = [
  ['Quiet hours', '10 PM to 7 AM. Music stays indoors after 10.'],
  ['Smoking', 'Outdoors only, away from the thatched hut.'],
  ['Bonfire', "Only in the fire pit, with the caretaker's help."],
  ['Visitors', 'Only the guests listed in this check-in can stay overnight.'],
  ['Pool', 'Not in use right now.'],
  ['Check-out', 'By 11 AM. Leave keys with the caretaker.'],
]

const fold = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

export function RulesStep() {
  const { session, update } = useSession()
  const [accepted, setAccepted] = useState(false)
  const [consent, setConsent] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [signature, setSignature] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const goTo = useGoTo()
  const onApiError = useApiErrors()
  // The name on the ID card is the one the server checks the signature against.
  const name = session.guests[0]?.fullName.trim() ?? ''

  async function submit(e: FormEvent) {
    e.preventDefault()
    const [message, field] =
      !accepted ? ['Tick the house rules box to continue.', 'accept-rules']
      : !consent ? ['Tick the consent box so we can keep the IDs on file.', 'consent']
      : !signature.trim() ? ['Type your full name to sign.', 'signature']
      : fold(signature) !== fold(name) ? [`Type your name exactly as above: ${name}`, 'signature']
      : ['', '']
    setError(message)
    if (message) return document.getElementById(field)?.focus()
    setBusy(true)
    try {
      // Not retried automatically: the first try may have gone through.
      await callFunction('submit-checkin', { rulesAccepted: true, dataConsent: true, signedName: signature }, session.token)
      // Nothing personal needs to stay on this phone now, bar the arrival time shown next.
      update((s) => ({
        ...s, token: null, guests: [], details: { ...emptyDetails, arrivalWindow: s.details.arrivalWindow },
        booking: { ...s.booking, submitted: true },
      }))
      goTo(4)
    } catch (err) {
      setBusy(false)
      if (err instanceof ApiError && err.status !== 401 && err.code !== 'already_checked_in') setError(err.message)
      else onApiError(err)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="stack-sm">
        <span className="eyebrow">Step 3 of 3</span>
        <h1 className="h2" tabIndex={-1}>House rules</h1>
        <p className="lede">A quick read so the stay goes smoothly for everyone, including the neighbours and the resident cat.</p>
      </div>
      <ul className="rules">{rules.map(([title, text]) => <li key={title}><b>{title}</b><span>{text}</span></li>)}</ul>
      <label className="consent" htmlFor="accept-rules">
        <input type="checkbox" id="accept-rules" checked={accepted} onChange={(e) => { setAccepted(e.target.checked); setError('') }} />
        <span>I've read the house rules and will share them with my group.</span>
      </label>
      <div className="stack-sm">
        <label className="consent" htmlFor="consent">
          <input type="checkbox" id="consent" checked={consent} onChange={(e) => { setConsent(e.target.checked); setError('') }} />
          <span>I agree that Worli Cottage can store these IDs to meet guest-registration rules. They are kept private, used for nothing else, and deleted 6 months after check-out.</span>
        </label>
        <button type="button" className="linkbtn" style={{ alignSelf: 'flex-start' }} aria-expanded={privacy} aria-controls="privacy" onClick={() => setPrivacy(!privacy)}>How we handle your data</button>
        <div className="note" id="privacy" hidden={!privacy}>
          <strong>How we handle your data</strong>
          <span>IDs are stored encrypted and only the host can see them. For guests who aren't Indian citizens, we check that each visa is valid for the dates of the stay. You can ask us to delete your data after check-out by messaging your host.</span>
        </div>
      </div>
      <div className="field">
        <label htmlFor="signature">Type your full name to sign</label>
        <input type="text" id="signature" autoComplete="off" maxLength={120} placeholder={name} value={signature}
          aria-describedby={error ? 'rules-error' : undefined} onChange={(e) => { setSignature(e.target.value); setError('') }} />
      </div>
      {error && <p className="err" id="rules-error" role="alert">{error}</p>}
      <Actions onBack={() => goTo(2)} label="Finish check-in" busy={busy} />
    </form>
  )
}
