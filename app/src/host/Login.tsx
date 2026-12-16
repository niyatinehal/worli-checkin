import { useEffect, useState, type FormEvent } from 'react'
import { Field } from '../components/Field'
import { signInLinkFailed, supabase } from './supabase'

export function Login() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    document.title = 'Host sign-in · Worli Cottage'
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email.')
    setError('')
    setBusy(true)
    const { error: failed } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/host` },
    })
    setBusy(false)
    // An unknown address gets the same answer as a known one, so nobody can probe for hosts.
    if (!failed || failed.code === 'otp_disabled' || failed.code === 'signup_disabled' || failed.code === 'user_not_found') return setSent(true)
    setError(failed.status === 429 ? 'Please wait a minute before asking for another link.' : "We couldn't send the link. Please try again.")
  }

  return (
    <main className="login wrap">
      <div className="stack">
        <span className="eyebrow">Worli Cottage</span>
        <h1 className="h1">Host sign-in</h1>
        {!sent && <p className="lede">We'll email you a link that signs you in. No password needed.</p>}
      </div>
      {sent ? <>
        <div className="note" role="status">
          <strong>Check your email</strong>
          <span>If {email.trim()} has host access, a sign-in link is on its way. It works once and expires in an hour.</span>
        </div>
        <button type="button" className="btn btn-line" onClick={() => setSent(false)}>Use a different email</button>
      </> : (
        <form onSubmit={submit} noValidate>
          {signInLinkFailed && <div className="note" role="status"><span>That sign-in link has expired or was already used. Ask for a new one.</span></div>}
          <Field id="host-email" label="Email" error={error}>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Email me a link'}</button>
        </form>
      )}
    </main>
  )
}
