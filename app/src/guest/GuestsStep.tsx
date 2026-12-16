import { useState, type FormEvent } from 'react'
import { Field } from '../components/Field'
import { useToast } from '../components/Toast'
import { Actions, useApiErrors, useGoTo } from './CheckinLayout'
import { sidesFor, useSession, type Guest, type Nationality, type Side, type Upload } from './session'
import { useUploads } from './useUploads'

const idTypes: Record<Nationality, [string, string][]> = {
  indian: [['masked_aadhaar', 'Masked Aadhaar'], ['passport', 'Passport'], ['driving_licence', 'Driving licence'], ['voter_id', 'Voter ID']],
  foreign: [['passport_visa', 'Passport and visa'], ['oci_passport', 'OCI card and passport']],
}

function sideLabel(side: Side, docType: string): string {
  if (side === 'visa_page') return docType === 'oci_passport' ? 'OCI card' : 'Visa page'
  return { front: 'Front', back: 'Back', passport_page: 'Passport page' }[side]
}

const countDone = (g: Guest) => sidesFor(g.nationality).filter((s) => g.uploads[s]?.status === 'done').length

function problem(g: Guest): { field?: 'name' | 'country'; message: string } | null {
  if (!g.fullName.trim()) return { field: 'name', message: "Add this guest's name." }
  if (g.nationality === 'foreign' && !g.country.trim()) return { field: 'country', message: 'Add the country on their passport.' }
  if (sidesFor(g.nationality).some((s) => g.uploads[s]?.status === 'uploading')) return { message: 'Wait for the upload to finish.' }
  const done = countDone(g)
  if (done === 2) return null
  return { message: done === 0 ? 'Upload both sides of the ID.' : 'Upload the other side too.' }
}

export function GuestsStep() {
  const { session, latest } = useSession()
  const { guests, booking } = session
  const { editGuest, saveGuests, upload, canRetry } = useUploads()
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const goTo = useGoTo()
  const onApiError = useApiErrors()

  async function submit(e: FormEvent) {
    e.preventDefault()
    setChecked(true)
    const bad = guests.findIndex(problem)
    if (bad >= 0) {
      toast('Some guests still need a name or ID')
      const field = problem(guests[bad])!.field
      const target = document.getElementById(field ? `g${bad}-${field}` : `g${bad}-card`)
      target?.scrollIntoView({ block: field ? 'center' : 'start' })
      target?.focus({ preventScroll: true })
      return
    }
    setBusy(true)
    try {
      await saveGuests()
      if (latest()) goTo(3)
    } catch (err) {
      onApiError(err)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="stack-sm">
        <span className="eyebrow">Step 2 of 3</span>
        <h1 className="h2" tabIndex={-1}>Guests and IDs</h1>
        <p className="lede">Local rules ask us to keep a photo ID for every adult staying. Children under 18 don't need one.</p>
      </div>
      <div className="note">
        <strong>Sharing Aadhaar? Use the masked version.</strong>
        <span>It shows only the last 4 digits. Download it from the UIDAI website: myAadhaar → Download Aadhaar → tick "Masked Aadhaar".</span>
      </div>
      {guests.map((g, i) => (
        <GuestCard key={i} index={i} guest={g} error={checked ? problem(g) : null}
          onEdit={(change) => editGuest(i, change)} onFile={(side, file) => upload(i, side, file)} canRetry={(side) => canRetry(i, side)} />
      ))}
      <p className="hint">Booking is for {booking.adults} adult{booking.adults === 1 ? '' : 's'}. If that's changed, message your host before arrival.</p>
      <Actions onBack={() => goTo(1)} label="Continue" busy={busy} />
    </form>
  )
}

function GuestCard({ index: i, guest: g, error, onEdit, onFile, canRetry }: {
  index: number
  guest: Guest
  error: ReturnType<typeof problem>
  onEdit: (change: (g: Guest) => Guest) => void
  onFile: (side: Side, file?: File) => void
  canRetry: (side: Side) => boolean
}) {
  const done = countDone(g)
  const [pill, text] = done === 2 ? ['p-ok', 'ID added'] : done === 1 ? ['p-wait', '1 of 2 pages'] : ['p-mute', 'ID needed']
  const title = i === 0 ? 'You' : `Guest ${i + 1}`
  // Different papers, so earlier uploads no longer apply.
  const setNationality = (nationality: Nationality) =>
    onEdit((x) => x.nationality === nationality ? x : { ...x, nationality, docType: idTypes[nationality][0][0], uploads: {} })
  return (
    <section className="guestcard" id={`g${i}-card`} tabIndex={-1} aria-labelledby={`g${i}-title`}>
      <header><h2 id={`g${i}-title`}>{title}</h2><span className={`pill ${pill}`}>{text}</span></header>
      <div className="grid2">
        <Field id={`g${i}-name`} label="Full name" error={error?.field === 'name' ? error.message : undefined}>
          <input type="text" placeholder="As on their ID" maxLength={120} autoComplete="off" value={g.fullName}
            onChange={(e) => onEdit((x) => ({ ...x, fullName: e.target.value }))} />
        </Field>
        <div className="field">
          <span className="legend" id={`g${i}-nat`}>Nationality</span>
          <div className="choice" role="radiogroup" aria-labelledby={`g${i}-nat`}>
            {([['indian', 'Indian'], ['foreign', 'Other']] as const).map(([value, label]) => (
              <label key={value}>
                <input type="radio" name={`g${i}-nat`} checked={g.nationality === value} onChange={() => setNationality(value)} />{label}
              </label>
            ))}
          </div>
        </div>
      </div>
      {g.nationality === 'foreign' && (
        <Field id={`g${i}-country`} label="Passport country" error={error?.field === 'country' ? error.message : undefined}>
          <input type="text" placeholder="e.g. Germany" maxLength={80} autoComplete="off" value={g.country}
            onChange={(e) => onEdit((x) => ({ ...x, country: e.target.value }))} />
        </Field>
      )}
      <Field id={`g${i}-type`} label="ID type">
        <select value={g.docType} onChange={(e) => onEdit((x) => ({ ...x, docType: e.target.value, uploads: {} }))}>
          {idTypes[g.nationality].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </Field>
      <div className="uploads">
        {sidesFor(g.nationality).map((side) => (
          <UploadTile key={`${g.docType}-${side}`} label={sideLabel(side, g.docType)} who={title} upload={g.uploads[side]}
            onFile={(file) => onFile(side, file)} canRetry={canRetry(side)} />
        ))}
      </div>
      {g.nationality === 'foreign' && (
        <p className="hint">For guests who aren't Indian citizens we need the passport photo page and the {g.docType === 'oci_passport' ? 'OCI card' : 'visa page, so we can check the visa covers your stay'}.</p>
      )}
      {error && !error.field && <p className="err">{error.message}</p>}
    </section>
  )
}

function UploadTile({ label, who, upload: u, onFile, canRetry }: {
  label: string
  who: string
  upload?: Upload
  onFile: (file?: File) => void
  canRetry: boolean
}) {
  const done = u?.status === 'done'
  const state = !u ? 'not added' : done ? 'added' : u.status === 'uploading' ? 'uploading' : 'failed'
  return (
    <div className="upload">
      <label className={`drop${done ? ' has' : ''}${u?.status === 'error' ? ' bad' : ''}`}>
        {/* No capture attribute: phones then offer the camera, gallery and files. */}
        <input type="file" accept="image/*,application/pdf" aria-label={`${label}, ${who}: ${state}`}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
        {done && u.preview ? <img src={u.preview} alt="" /> : <strong className={done ? 'file-added' : undefined}>{done ? `${label} added` : label}</strong>}
        {!u && <span>Take a photo or upload a file</span>}
        {u?.status === 'uploading' && <><span>Uploading {u.progress}%</span><span className="bar"><i style={{ width: `${u.progress}%` }} /></span></>}
        {u?.status === 'error' && <span>Choose another file</span>}
        {done && <span className="fn">{u.fileName}</span>}
      </label>
      {u?.status === 'error' && <>
        <span className="err" role="alert">{u.error}</span>
        {canRetry && <button type="button" className="btn btn-line btn-sm" onClick={() => onFile()}>Try again</button>}
      </>}
    </div>
  )
}
