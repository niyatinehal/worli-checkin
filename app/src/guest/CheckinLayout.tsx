import { useCallback, useEffect, useRef } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { useToast } from '../components/Toast'
import { ApiError, messageOf } from '../lib/api'
import { emptyDetails, useStore } from './session'
import { Shell } from './Shell'

const steps = [
  ['welcome', 'Welcome'], ['details', 'Your details'], ['guests', 'Guests & IDs'], ['rules', 'House rules'], ['done', 'Done'],
] as const
const DONE = steps.length - 1

export function CheckinLayout() {
  const { session } = useStore()
  const path = useLocation().pathname.split('/')[2]
  const index = steps.findIndex(([p]) => p === path)
  const heading = useRef<HTMLDivElement>(null)
  const first = useRef(true)

  // On each new step, start at the top and tell screen readers where we are.
  useEffect(() => {
    document.title = `${steps[index]?.[1] ?? 'Check-in'} · Worli Cottage`
    if (first.current) {
      first.current = false
      return
    }
    heading.current?.scrollIntoView({ block: 'start' })
    heading.current?.querySelector<HTMLElement>('h1,h2')?.focus({ preventScroll: true })
  }, [index])

  if (!session) return <Navigate to="/" replace />
  const limit = session.booking.submitted ? DONE : Math.min(session.reached, DONE - 1)
  if (index < 0 || index > limit || (session.booking.submitted && index !== DONE)) {
    return <Navigate to={`/checkin/${steps[limit][0]}`} replace />
  }
  return (
    <Shell photo={index}>
      <div ref={heading} className="form-inner" style={{ width: '100%' }}>
        <ol className="steps" aria-label="Check-in progress">
          {steps.map(([p, label], i) => (
            <li key={p} className={i < index ? 'done' : i === index ? 'on' : ''} aria-current={i === index ? 'step' : undefined}>
              <span>{label}</span>
            </li>
          ))}
        </ol>
        <Outlet />
      </div>
    </Shell>
  )
}

/** Moves to a step, unlocking it first. */
export function useGoTo() {
  const navigate = useNavigate()
  const { update } = useStore()
  return useCallback((step: number) => {
    update((s) => ({ ...s, reached: Math.max(s.reached, step) }))
    navigate(`/checkin/${steps[step][0]}`)
  }, [navigate, update])
}

/** Handles errors any step can hit: an expired session, or a check-in finished elsewhere. */
export function useApiErrors() {
  const navigate = useNavigate()
  const toast = useToast()
  const { update } = useStore()
  return useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) {
      navigate('/', { state: { message: e.message } })
    } else if (e instanceof ApiError && e.code === 'already_checked_in') {
      update((s) => ({ ...s, token: null, details: emptyDetails, guests: [], booking: { ...s.booking, submitted: true } }))
      navigate('/checkin/done', { replace: true })
    } else {
      toast(messageOf(e))
    }
  }, [navigate, toast, update])
}

export function Actions({ onBack, label, busy }: { onBack?: () => void; label: string; busy?: boolean }) {
  return (
    <div className="actions">
      <button type="button" className="btn btn-ghost" onClick={onBack} style={onBack ? undefined : { visibility: 'hidden' }}>Back</button>
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : label}</button>
    </div>
  )
}
