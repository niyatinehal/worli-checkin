import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Field } from '../components/Field'
import { callFunction, messageOf, withRetry } from '../lib/api'
import { emptyDetails, useStore, type Booking } from './session'
import { Shell } from './Shell'

const CODE = /^[A-Z0-9-]{4,20}$/

/** The link we send (Airbnb message or WhatsApp) is /?code=..., so guests needn't type it. */
function codeFromLink(search: string): string {
  const code = (new URLSearchParams(search).get('code') ?? '').replace(/\s/g, '').toUpperCase()
  return CODE.test(code) ? code : ''
}

export function FindBooking() {
  const { session, set } = useStore()
  const navigate = useNavigate()
  const location = useLocation()
  const notice = (location.state as { message?: string } | null)?.message
  const linkCode = codeFromLink(location.search)
  const [code, setCode] = useState(linkCode || (session?.booking.confirmationCode ?? ''))
  const [fullName, setFullName] = useState('')
  const [errors, setErrors] = useState<{ code?: string; fullName?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    document.title = 'Find your booking · Worli Cottage'
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const confirmationCode = code.replace(/\s/g, '').toUpperCase()
    const found: typeof errors = {}
    if (!CODE.test(confirmationCode)) found.code = 'Enter the code from your booking, e.g. HMABC12345.'
    if (!fullName.trim()) found.fullName = 'Enter your full name.'
    setErrors(found)
    if (found.code || found.fullName) {
      document.getElementById(found.code ? 'code' : 'full-name')?.focus()
      return
    }
    setBusy(true)
    try {
      const { token, booking } = await withRetry(() =>
        callFunction<{ token: string | null; booking: Booking }>('lookup-booking', { confirmationCode, fullName: fullName.trim() }))
      // Same booking again, say after the session expired: keep what was typed.
      const resume = session && !booking.submitted && session.booking.confirmationCode === confirmationCode
      set(resume
        ? { ...session, token, booking: { ...booking, adults: booking.adults ?? session.booking.adults } }
        : { token, booking, details: { ...emptyDetails, fullName: fullName.trim().replace(/\s+/g, ' ') }, guests: [], reached: 0 })
      navigate(booking.submitted ? '/checkin/done' : '/checkin/welcome')
    } catch (err) {
      setErrors({ form: messageOf(err) })
      setBusy(false)
    }
  }

  return (
    <Shell photo={0}>
      <div className="stack">
        <span className="eyebrow">Online check-in</span>
        <h1 className="h1">Find your booking</h1>
        <p className="lede">Check in now so you can walk straight in when you arrive. It takes about 3 minutes.</p>
      </div>
      {notice && <div className="note" role="status"><span>{notice}</span></div>}
      <form onSubmit={submit} noValidate>
        <Field id="code" label="Confirmation code" error={errors.code} hint={linkCode && code === linkCode ? 'Filled in from your link.' : 'On Airbnb, open Trips and choose your stay to see it. It starts with HM. Booked directly with us? Open the link we sent you.'}>
          <input type="text" className="mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="HMABC12345"
            autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={24} />
        </Field>
        <Field id="full-name" label="Full name" error={errors.fullName} hint="Of the person who made the booking, exactly as on the booking.">
          <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" maxLength={120} />
        </Field>
        {errors.form && <p className="err" role="alert">{errors.form}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Looking…' : 'Find my booking'}</button>
      </form>
    </Shell>
  )
}
