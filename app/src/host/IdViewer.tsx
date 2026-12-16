import { useEffect, useState } from 'react'
import { callFunction, messageOf, storageUrl } from '../lib/api'
import { docTypeLabel, sideLabel } from '../lib/idTypes'
import { pagesOf, type Document, type HostGuest } from './bookings'
import { Dialog } from './Dialog'
import { supabase } from './supabase'

/** Each page shown asks the server for a 5-minute link, and that view is logged. */
export function IdViewer({ guest, onClose }: { guest: HostGuest; onClose: () => void }) {
  return (
    <Dialog title={guest.full_name || 'Guest ID'} wide onClose={onClose}>
      <p className="hint">{docTypeLabel(guest.doc_type)}{guest.country ? ` · ${guest.country}` : ''}. Each view is recorded.</p>
      <div className="pages">{pagesOf(guest).map((d) => <Page key={d.id} doc={d} />)}</div>
    </Dialog>
  )
}

function Page({ doc }: { doc: Document }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [unviewable, setUnviewable] = useState(false)
  useEffect(() => {
    let live = true
    // The delay means React's development double-mount doesn't log the view twice.
    const timer = setTimeout(async () => {
      try {
        const { data } = await supabase.auth.getSession()
        const { url: link } = await callFunction<{ url: string }>('get-id-url', { documentId: doc.id }, data.session?.access_token)
        if (live) setUrl(storageUrl(link))
      } catch (e) {
        if (live) setError(messageOf(e))
      }
    })
    return () => { live = false; clearTimeout(timer) }
  }, [doc.id])

  const label = sideLabel(doc.side, doc.doc_type)
  const pdf = url.split('?')[0].endsWith('.pdf')
  return (
    <figure>
      <figcaption>{label}</figcaption>
      {error ? <p className="err">{error}</p>
        : !url ? <p className="hint">Loading…</p>
        : pdf ? <a className="btn btn-line" href={url} target="_blank" rel="noopener noreferrer">Open PDF</a>
        // iPhone HEIC photos only display in Safari.
        : unviewable ? <><p className="hint">This browser can't show this photo format.</p><a className="btn btn-line" href={`${url}&download=`}>Download</a></>
        : <img src={url} alt={label} onError={() => setUnviewable(true)} />}
    </figure>
  )
}
