import { useState, type FormEvent } from 'react'
import { Field } from '../components/Field'
import { useToast } from '../components/Toast'
import { ApiError, callFunction, withRetry } from '../lib/api'
import { countryCodes } from '../lib/countryCodes'
import { addDays, todayIST } from '../lib/dates'
import { Actions, useApiErrors, useGoTo } from './CheckinLayout'
import { newGuest, useSession, type Details } from './session'

const ids: Record<string, string> = {
  fullName: 'full-name', phone: 'phone', email: 'email', homeAddress: 'address', arrivalWindow: 'arrival',
  'stay.checkIn': 'check-in', 'stay.checkOut': 'check-out', 'stay.adults': 'adults',
}

export function DetailsStep() {
  const { session, update } = useSession()
  const { details: d, booking } = session
  const [adults, setAdults] = useState(String(booking.adults ?? ''))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const goTo = useGoTo()
  const onApiError = useApiErrors()

  const clearError = (key: string) => setErrors((all) => ({ ...all, [key]: '' }))
  const edit = (key: keyof Details) => (e: { target: { value: string } }) => {
    const { value } = e.target
    update((s) => ({ ...s, details: { ...s.details, [key]: value } }))
    clearError(key === 'countryCode' ? 'phone' : key)
  }
  const editStay = (key: 'checkIn' | 'checkOut') => (e: { target: { value: string } }) => {
    const value = e.target.value || null
    update((s) => ({ ...s, booking: { ...s.booking, [key]: value } }))
    clearError(`stay.${key}`)
  }

  function showErrors(found: Record<string, string>) {
    setErrors(found)
    toast('Fill in the highlighted fields to continue')
    const first = Object.keys(ids).find((k) => found[k])
    if (first) document.getElementById(ids[first])?.focus()
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const found: Record<string, string> = {}
    const phone = d.countryCode + d.phone.replace(/\D/g, '').replace(/^0+/, '')
    const count = Number(adults)
    if (booking.needsStayDetails) {
      if (!booking.checkIn) found['stay.checkIn'] = 'Enter your check-in date.'
      if (!booking.checkOut) found['stay.checkOut'] = 'Enter your check-out date.'
      else if (booking.checkIn && booking.checkOut <= booking.checkIn) found['stay.checkOut'] = 'Check-out must be after check-in.'
      if (!Number.isInteger(count) || count < 1 || count > 30) found['stay.adults'] = 'Enter the number of adults.'
    }
    if (!d.fullName.trim()) found.fullName = 'Enter your full name.'
    if (!/^\+\d{7,15}$/.test(phone) || (d.countryCode === '+91' && phone.length !== 13)) found.phone = 'Enter a valid WhatsApp number.'
    if (!/^\S+@\S+\.\S+$/.test(d.email.trim())) found.email = 'Enter a valid email.'
    if (!d.homeAddress.trim()) found.homeAddress = 'Enter your home address.'
    if (!d.arrivalWindow) found.arrivalWindow = 'Choose an arrival time.'
    if (Object.keys(found).length) return showErrors(found)

    setErrors({})
    setBusy(true)
    try {
      const { leadGuestId } = await withRetry(() => callFunction<{ leadGuestId: string }>('save-details', {
        fullName: d.fullName, phone, email: d.email, homeAddress: d.homeAddress,
        arrivalWindow: d.arrivalWindow, purpose: d.purpose, comingFrom: d.comingFrom,
        stay: booking.needsStayDetails ? { checkIn: booking.checkIn, checkOut: booking.checkOut, adults: count } : undefined,
      }, session.token))
      update((s) => {
        const total = booking.needsStayDetails ? count : s.booking.adults ?? 1
        const guests = Array.from({ length: total }, (_, i) => s.guests[i] ?? newGuest())
        guests[0] = { ...guests[0], id: leadGuestId, fullName: s.details.fullName.trim() }
        return { ...s, guests, booking: { ...s.booking, adults: total } }
      })
      goTo(2)
    } catch (err) {
      setBusy(false)
      if (err instanceof ApiError && err.fields.length) showErrors(Object.fromEntries(err.fields.map((f) => [f.field, f.message])))
      else onApiError(err)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="stack-sm">
        <span className="eyebrow">Step 1 of 3</span>
        <h1 className="h2" tabIndex={-1}>Your details</h1>
        <p className="lede">We'll use these to reach you about your stay.</p>
      </div>
      {booking.needsStayDetails && <>
        <div className="grid2">
          <Field id="check-in" label="Check-in date" error={errors['stay.checkIn']}>
            <input type="date" value={booking.checkIn ?? ''} min={todayIST()} onChange={editStay('checkIn')} />
          </Field>
          <Field id="check-out" label="Check-out date" error={errors['stay.checkOut']}>
            <input type="date" value={booking.checkOut ?? ''} min={addDays(booking.checkIn ?? todayIST(), 1)} onChange={editStay('checkOut')} />
          </Field>
        </div>
        <Field id="adults" label="Number of adults" error={errors['stay.adults']} hint="Don't count children under 18.">
          <input type="number" inputMode="numeric" min={1} max={30} value={adults} onChange={(e) => { setAdults(e.target.value); clearError('stay.adults') }} />
        </Field>
      </>}
      <Field id="full-name" label="Full name, as on your ID" error={errors.fullName}>
        <input type="text" autoComplete="name" maxLength={120} value={d.fullName} onChange={edit('fullName')} />
      </Field>
      <div className="grid2">
        <div className="field">
          <label htmlFor="phone">WhatsApp number</label>
          <div className="phone">
            <select aria-label="Country code" value={d.countryCode} onChange={edit('countryCode')}>
              {countryCodes.map(([code, name]) => <option key={code} value={code}>{code} {name}</option>)}
            </select>
            <input id="phone" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={20} value={d.phone} onChange={edit('phone')}
              className={errors.phone && 'invalid'} aria-invalid={!!errors.phone} aria-describedby={errors.phone && 'phone-error'} />
          </div>
          {errors.phone && <span className="err" id="phone-error">{errors.phone}</span>}
        </div>
        <Field id="email" label="Email" error={errors.email}>
          <input type="email" autoComplete="email" maxLength={200} value={d.email} onChange={edit('email')} />
        </Field>
      </div>
      <Field id="address" label="Home address" error={errors.homeAddress}>
        <input type="text" autoComplete="street-address" maxLength={400} placeholder="Flat, street, city, PIN" value={d.homeAddress} onChange={edit('homeAddress')} />
      </Field>
      <div className="grid2">
        <Field id="arrival" label="Arrival time" error={errors.arrivalWindow}>
          <select value={d.arrivalWindow} onChange={edit('arrivalWindow')}>
            <option value="">Choose a time</option>
            {['1–3 PM', '3–5 PM', '5–7 PM', '7–9 PM', 'After 9 PM'].map((o) => <option key={o}>{o}</option>)}
          </select>
        </Field>
        <Field id="purpose" label="Purpose of visit">
          <select value={d.purpose} onChange={edit('purpose')}>
            {['Holiday', 'Family function', 'Work offsite', 'Other'].map((o) => <option key={o}>{o}</option>)}
          </select>
        </Field>
      </div>
      <Field id="coming-from" label="Coming from" hint="Lodging registers ask where guests travelled from.">
        <input type="text" maxLength={120} placeholder="e.g. Mumbai" value={d.comingFrom} onChange={edit('comingFrom')} />
      </Field>
      <Actions onBack={() => goTo(0)} label="Continue" busy={busy} />
    </form>
  )
}
