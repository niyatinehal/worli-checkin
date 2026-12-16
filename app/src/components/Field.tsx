import type { ReactElement, ReactNode } from 'react'
import { cloneElement } from 'react'

/** A labelled input with its hint and error wired up for screen readers. */
export function Field({ id, label, hint, error, children }: {
  id: string
  label: string
  hint?: ReactNode
  error?: string
  children: ReactElement<{ id?: string; className?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }>
}) {
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id, className: error ? 'invalid' : undefined, 'aria-invalid': !!error, 'aria-describedby': described })}
      {hint && <span className="hint" id={`${id}-hint`}>{hint}</span>}
      {error && <span className="err" id={`${id}-error`}>{error}</span>}
    </div>
  )
}
