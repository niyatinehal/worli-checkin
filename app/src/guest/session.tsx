import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

export type Side = 'front' | 'back' | 'passport_page' | 'visa_page'
export type Nationality = 'indian' | 'foreign'

export type Upload = {
  stamp: number
  fileName: string
  status: 'uploading' | 'done' | 'error'
  progress: number
  preview?: string
  error?: string
}

export type Guest = {
  id?: string
  fullName: string
  nationality: Nationality
  country: string
  docType: string
  /** The ID type the server last stored; uploads must wait until it matches. */
  savedDocType?: string
  uploads: Partial<Record<Side, Upload>>
}

export type Booking = {
  confirmationCode: string
  source: 'airbnb' | 'direct'
  checkIn: string | null
  checkOut: string | null
  adults: number | null
  submitted: boolean
  needsStayDetails: boolean
}

export type Details = {
  fullName: string
  countryCode: string
  phone: string
  email: string
  homeAddress: string
  arrivalWindow: string
  purpose: string
  comingFrom: string
}

export type Session = {
  token: string | null
  booking: Booking
  details: Details
  guests: Guest[]
  /** Furthest step the guest may open. */
  reached: number
}

export const emptyDetails: Details = {
  fullName: '', countryCode: '+91', phone: '', email: '', homeAddress: '', arrivalWindow: '', purpose: 'Holiday', comingFrom: '',
}
export const newGuest = (fullName = ''): Guest => ({
  fullName, nationality: 'indian', country: '', docType: 'masked_aadhaar', uploads: {},
})
export const sidesFor = (n: Nationality): Side[] => (n === 'foreign' ? ['passport_page', 'visa_page'] : ['front', 'back'])

const KEY = 'worli-checkin'

/** Kept for this tab only: phones often reload the page after opening the camera. */
function load(): Session | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}

function store(session: Session | null) {
  try {
    if (!session) return sessionStorage.removeItem(KEY)
    const guests = session.guests.map((g) => ({
      ...g,
      // Only finished uploads survive a reload, and previews never do.
      uploads: Object.fromEntries(
        Object.entries(g.uploads).filter(([, u]) => u.status === 'done').map(([s, u]) => [s, { ...u, preview: undefined }]),
      ),
    }))
    sessionStorage.setItem(KEY, JSON.stringify({ ...session, guests }))
  } catch {
    // Private browsing can refuse storage; the check-in still works without it.
  }
}

type Store = {
  session: Session | null
  /** The latest value, for code that runs after an await. */
  latest: () => Session | null
  set: (next: Session | null) => void
  update: (change: (s: Session) => Session) => void
}
const Context = createContext<Store | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(load)
  const ref = useRef(session)
  const latest = useCallback(() => ref.current, [])
  const set = useCallback((next: Session | null) => {
    ref.current = next
    store(next)
    setSession(next)
  }, [])
  const update = useCallback((change: (s: Session) => Session) => {
    if (ref.current) set(change(ref.current))
  }, [set])
  const value = useMemo(() => ({ session, latest, set, update }), [session, latest, set, update])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useStore(): Store {
  const value = useContext(Context)
  if (!value) throw new Error('SessionProvider is missing')
  return value
}

/** For screens inside the check-in, where the layout guarantees a session. */
export function useSession(): Store & { session: Session } {
  const value = useStore()
  if (!value.session) throw new Error('No booking loaded')
  return value as Store & { session: Session }
}
