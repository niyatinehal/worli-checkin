import { useEffect, useRef, type ReactNode } from 'react'

export function Dialog({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className={wide ? 'wide' : undefined} aria-labelledby="dialog-title" onCancel={(e) => { e.preventDefault(); onClose() }}>
      <div className="body">
        <div className="row between">
          <h2 id="dialog-title">{title}</h2>
          <button type="button" className="btn btn-line btn-sm" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
