import { useState, type FormEvent } from 'react'
import { Field } from '../components/Field'
import { addDays, todayIST } from '../lib/dates'
import { cleanPhone, type HostBooking } from './bookings'
import { Dialog } from './Dialog'
import { supabase } from './supabase'

/** Adds a booking, edits one, or confirms one a guest started. */
export function BookingForm({ booking, onClose, onSaved }: {
  booking: HostBooking | null
  onClose: () => void
  onSaved: (id: string, message: string) => void
}) {
  const confirming = booking?.status === 'unmatched'
  const [f, setF] = useState({
    code: booking?.confirmation_code ?? '', lastName: booking?.lead_last_name ?? '', checkIn: booking?.check_in ?? '',
    checkOut: booking?.check_out ?? '', adults: String(booking?.adults ?? ''), source: booking?.source ?? 'airbnb', phone: booking?.contact_phone ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const edit = (key: keyof typeof f) => (e: { target: { value: string } }) => {
    setF({ ...f, [key]: e.target.value })
    setErrors({ ...errors, [key]: '', form: '' })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const code = f.code.replace(/\s/g, '').toUpperCase()
    const adults = Number(f.adults)
    const phone = f.phone.trim() ? cleanPhone(f.phone) : null
    const nights = (Date.parse(f.checkOut) - Date.parse(f.checkIn)) / 86_400_000
    const found: Record<string, string> = {}
    if (!/^[A-Z0-9-]{4,20}$/.test(code)) found.code = 'Use 4 to 20 letters and numbers.'
    if (!f.lastName.trim()) found.lastName = "Enter the guest's last name."
    if (!f.checkIn) found.checkIn = 'Enter the check-in date.'
    if (!f.checkOut) found.checkOut = 'Enter the check-out date.'
    else if (nights < 1) found.checkOut = 'Check-out must be after check-in.'
    else if (nights > 90) found.checkOut = 'Stays can be up to 90 nights.'
    if (!Number.isInteger(adults) || adults < 1 || adults > 30) found.adults = 'Enter the number of adults.'
    if (f.phone.trim() && !phone) found.phone = 'Enter a valid number with its country code.'
    setErrors(found)
    const first = Object.keys(f).find((k) => found[k])
    if (first) return document.getElementById(`b-${first}`)?.focus()

    setBusy(true)
    const save = (id: string) => supabase.rpc('save_booking', {
      p_id: id, p_last_name: f.lastName.trim(), p_check_in: f.checkIn, p_check_out: f.checkOut, p_adults: adults, p_source: f.source, p_phone: phone,
    })
    const fail = (message: string) => { setBusy(false); setErrors({ form: message }) }
    if (booking) {
      const { error } = await save(booking.id)
      return error ? fail("That didn't save. Please try again.") : onSaved(booking.id, confirming ? 'Booking confirmed' : 'Booking updated')
    }
    const { data, error } = await supabase.from('bookings').insert({
      confirmation_code: code, lead_last_name: f.lastName.trim(), check_in: f.checkIn, check_out: f.checkOut, adults, source: f.source, contact_phone: phone,
    }).select('id').single()
    if (data) return onSaved(data.id, 'Booking added')
    if (error?.code !== '23505') return fail("That didn't save. Please try again.")
    // The code exists. If a guest got there first, these details confirm their booking.
    const { data: existing } = await supabase.from('bookings').select('id, status').eq('confirmation_code', code).maybeSingle()
    if (existing?.status !== 'unmatched') return fail('A booking with this code is already on the dashboard.')
    const merged = await save(existing.id)
    if (merged.error) return fail("That didn't save. Please try again.")
    onSaved(existing.id, 'The guest had already started this check-in, so it has been confirmed')
  }

  return (
    <Dialog title={!booking ? 'Add booking' : confirming ? 'Confirm booking' : 'Edit booking'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {confirming && <p className="hint">The guest entered these details. Check them against Airbnb, correct anything that's wrong, then confirm.</p>}
        <div className="grid2">
          <Field id="b-code" label="Confirmation code" error={errors.code}>
            <input type="text" className="mono" value={f.code} onChange={edit('code')} readOnly={!!booking} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={24} placeholder="HMABC12345" />
          </Field>
          <Field id="b-lastName" label="Last name" error={errors.lastName}>
            <input type="text" value={f.lastName} onChange={edit('lastName')} autoComplete="off" maxLength={80} />
          </Field>
          <Field id="b-checkIn" label="Check-in" error={errors.checkIn}>
            <input type="date" value={f.checkIn} onChange={edit('checkIn')} />
          </Field>
          <Field id="b-checkOut" label="Check-out" error={errors.checkOut}>
            <input type="date" value={f.checkOut} min={addDays(f.checkIn || todayIST(), 1)} onChange={edit('checkOut')} />
          </Field>
          <Field id="b-adults" label="Adults" error={errors.adults}>
            <input type="number" inputMode="numeric" min={1} max={30} value={f.adults} onChange={edit('adults')} />
          </Field>
          <Field id="b-source" label="Booked via">
            <select value={f.source} onChange={edit('source')}><option value="airbnb">Airbnb</option><option value="direct">Direct</option></select>
          </Field>
        </div>
        <Field id="b-phone" label="WhatsApp number (optional)" error={errors.phone} hint="For reminders, until the guest gives their own.">
          <input type="tel" value={f.phone} onChange={edit('phone')} autoComplete="off" maxLength={24} placeholder="+91 98000 00000" />
        </Field>
        {errors.form && <p className="err" role="alert">{errors.form}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : !booking ? 'Add booking' : confirming ? 'Confirm booking' : 'Save changes'}</button>
      </form>
    </Dialog>
  )
}
