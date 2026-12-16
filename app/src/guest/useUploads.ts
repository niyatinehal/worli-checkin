import { useCallback, useRef } from 'react'
import { ApiError, callFunction, messageOf, storageUrl, withRetry } from '../lib/api'
import { prepareFile, putFile } from '../lib/files'
import { useApiErrors } from './CheckinLayout'
import { useSession, type Guest, type Side, type Upload } from './session'

let stamps = 0

/** Saves the guest list and uploads ID pages, one guest row at a time on the server. */
export function useUploads() {
  const { latest, update } = useSession()
  const onApiError = useApiErrors()
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const files = useRef(new Map<string, File>())

  const editGuest = useCallback((i: number, change: (g: Guest) => Guest) => {
    update((s) => ({ ...s, guests: s.guests.map((g, n) => (n === i ? change(g) : g)) }))
  }, [update])

  const save = useCallback(async () => {
    const { guests, token } = latest()!
    const saved = await withRetry(() => callFunction<{ guests: { id: string }[] }>('save-guests', {
      guests: guests.map((g) => ({
        id: g.id, fullName: g.fullName, nationality: g.nationality, docType: g.docType,
        ...(g.nationality === 'foreign' ? { country: g.country } : {}),
      })),
    }, token))
    update((s) => ({
      ...s,
      guests: s.guests.map((g, i) => ({ ...g, id: saved.guests[i]?.id, savedDocType: guests[i]?.docType })),
    }))
  }, [latest, update])

  // Saves run one after another; two at once could create a guest twice.
  const enqueue = useCallback((run: () => Promise<void>) => {
    const next = queue.current.then(run)
    queue.current = next.catch(() => {})
    return next
  }, [])
  const saveGuests = useCallback(() => enqueue(save), [enqueue, save])

  const upload = useCallback(async (i: number, side: Side, picked?: File) => {
    const key = `${i}-${side}`
    const file = picked ?? files.current.get(key)
    if (!file) return
    files.current.set(key, file)
    const stamp = Date.now() + stamps++ / 1000
    // A newer file or a changed ID type makes this upload irrelevant.
    const isCurrent = () => latest()?.guests[i]?.uploads[side]?.stamp === stamp
    const patch = (p: Partial<Upload>) => {
      if (isCurrent()) editGuest(i, (g) => ({ ...g, uploads: { ...g.uploads, [side]: { ...g.uploads[side]!, ...p } } }))
    }
    editGuest(i, (g) => ({ ...g, uploads: { ...g.uploads, [side]: { stamp, fileName: file.name, status: 'uploading', progress: 0 } } }))
    try {
      const ready = await prepareFile(file)
      if (ready.contentType === 'image/jpeg' || ready.contentType === 'image/png') patch({ preview: URL.createObjectURL(ready.blob) })
      await enqueue(async () => {
        const g = latest()?.guests[i]
        if (g && (!g.id || g.savedDocType !== g.docType)) await save()
      })
      if (!isCurrent()) return
      const { token, guests } = latest()!
      await withRetry(async () => {
        const { documentId, uploadUrl } = await callFunction<{ documentId: string; uploadUrl: string }>('create-upload-url', {
          guestId: guests[i].id, side, contentType: ready.contentType, size: ready.blob.size,
        }, token)
        await putFile(storageUrl(uploadUrl), ready, (progress) => patch({ progress }))
        if (isCurrent()) await callFunction('create-upload-url', { confirmDocumentId: documentId }, token)
      })
      patch({ status: 'done', progress: 100 })
      if (isCurrent()) files.current.delete(key)
    } catch (e) {
      if (!isCurrent()) return
      if (e instanceof ApiError && e.code === 'bad_file') files.current.delete(key)
      patch({ status: 'error', error: messageOf(e) })
      if (e instanceof ApiError && (e.status === 401 || e.code === 'already_checked_in')) onApiError(e)
    }
  }, [editGuest, enqueue, latest, onApiError, save])

  const canRetry = useCallback((i: number, side: Side) => files.current.has(`${i}-${side}`), [])
  return { editGuest, saveGuests, upload, canRetry }
}
