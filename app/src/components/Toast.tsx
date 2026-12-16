import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'

const Context = createContext<(message: string) => void>(() => {})
export const useToast = () => useContext(Context)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState({ text: '', path: '' })
  const timer = useRef(0)
  const toast = useCallback((m: string) => {
    setShown({ text: m, path: window.location.pathname })
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setShown({ text: '', path: '' }), 4000)
  }, [])
  // A message about one screen makes no sense on the next.
  const { pathname } = useLocation()
  const message = shown.path === pathname ? shown.text : ''
  return (
    <Context.Provider value={toast}>
      {children}
      <div role="status" className={message ? 'toast' : undefined}>{message}</div>
    </Context.Provider>
  )
}
