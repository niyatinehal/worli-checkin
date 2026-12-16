import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { Dashboard } from './Dashboard'
import './host.css'
import { Login } from './Login'
import { supabase } from './supabase'

type Access = 'checking' | 'host' | 'denied' | 'failed'

export default function HostApp() {
  // undefined until we know whether someone is signed in.
  const [session, setSession] = useState<Session | null>()
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])
  if (session === undefined) return <main className="login wrap"><p className="hint">Loading…</p></main>
  return (
    <Routes>
      <Route path="login" element={session ? <Navigate to="/host" replace /> : <Login />} />
      <Route index element={session ? <HostOnly key={session.user.id} session={session} /> : <Navigate to="/host/login" replace />} />
      <Route path="*" element={<Navigate to="/host" replace />} />
    </Routes>
  )
}

/** Only decides what to show. The database refuses non-hosts whatever happens here. */
function HostOnly({ session }: { session: Session }) {
  const [access, setAccess] = useState<Access>('checking')
  useEffect(() => {
    supabase.from('hosts').select('id').eq('id', session.user.id).maybeSingle()
      .then(({ data, error }) => setAccess(error ? 'failed' : data ? 'host' : 'denied'))
  }, [session.user.id])
  if (access === 'host') return <Dashboard email={session.user.email ?? ''} />
  return (
    <main className="login wrap">
      {access === 'checking' ? <p className="hint">Loading…</p> : <>
        <h1 className="h1">{access === 'denied' ? 'No host access' : "Couldn't load the dashboard"}</h1>
        <p className="lede">{access === 'denied'
          ? `${session.user.email} isn't set up as a host for Worli Cottage.`
          : 'Check your internet connection, then reload the page.'}</p>
        <button type="button" className="btn btn-line" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </>}
    </main>
  )
}
