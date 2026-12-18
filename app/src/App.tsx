import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { ToastProvider } from './components/Toast'
import { CheckinLayout } from './guest/CheckinLayout'
import { DetailsStep } from './guest/DetailsStep'
import { Done } from './guest/Done'
import { FindBooking } from './guest/FindBooking'
import { GuestsStep } from './guest/GuestsStep'
import { Privacy } from './guest/Privacy'
import { RulesStep } from './guest/RulesStep'
import { SessionProvider } from './guest/session'
import { Welcome } from './guest/Welcome'

// Two sites are built from this app (see vite.config.ts):
//   `vite build --mode guest` -> checkin.worlicottage.com, guest pages only
//   `vite build --mode host`  -> host.worlicottage.com, host pages only
// Any other mode (local dev, tests) serves both.
// MODE is replaced at build time, so the other site's code is left out of the bundle.
const guestSite = import.meta.env.MODE !== 'host'
const hostSite = import.meta.env.MODE !== 'guest'

// Separate download, so guests don't fetch the host dashboard.
const HostApp = hostSite ? lazy(() => import('./host/HostApp')) : () => null

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        {guestSite ? (
          <SessionProvider>
            <Routes>
              <Route path="/" element={<FindBooking />} />
              <Route path="/checkin" element={<CheckinLayout />}>
                <Route index element={<Navigate to="welcome" replace />} />
                <Route path="welcome" element={<Welcome />} />
                <Route path="details" element={<DetailsStep />} />
                <Route path="guests" element={<GuestsStep />} />
                <Route path="rules" element={<RulesStep />} />
                <Route path="done" element={<Done />} />
                <Route path="*" element={null} />
              </Route>
              <Route path="/privacy" element={<Privacy />} />
              {hostSite && <Route path="/host/*" element={<Suspense fallback={null}><HostApp /></Suspense>} />}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </SessionProvider>
        ) : (
          <Routes>
            <Route path="/host/*" element={<Suspense fallback={null}><HostApp /></Suspense>} />
            <Route path="*" element={<Navigate to="/host" replace />} />
          </Routes>
        )}
      </ToastProvider>
    </BrowserRouter>
  )
}
