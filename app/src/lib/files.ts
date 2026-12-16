import imageCompression from 'browser-image-compression'
import { ApiError } from './api'

export type ReadyFile = { blob: Blob; contentType: string }
const MAX_BYTES = 10 * 1024 * 1024

function typeOf(file: File): string {
  if (file.type === 'image/heif') return 'image/heic'
  if (file.type) return file.type
  // Some phones leave the type blank for HEIC.
  if (/\.hei[cf]$/i.test(file.name)) return 'image/heic'
  if (/\.pdf$/i.test(file.name)) return 'application/pdf'
  return ''
}

/** Shrinks photos to 2000 px (which also drops GPS data) and checks type and size. */
export async function prepareFile(file: File): Promise<ReadyFile> {
  const type = typeOf(file)
  let ready: ReadyFile | null = null
  if (type === 'application/pdf') {
    ready = { blob: file, contentType: type }
  } else if (type.startsWith('image/')) {
    try {
      const blob = await imageCompression(file, {
        maxWidthOrHeight: 2000,
        maxSizeMB: 4,
        initialQuality: 0.85,
        fileType: 'image/jpeg',
        // The worker would load a script from a CDN; we allow no third-party scripts.
        useWebWorker: false,
      })
      ready = { blob, contentType: 'image/jpeg' }
    } catch {
      // Browsers that can't decode HEIC still upload the original.
      if (['image/jpeg', 'image/png', 'image/heic'].includes(type)) ready = { blob: file, contentType: type }
    }
  }
  if (!ready) throw new ApiError(400, 'bad_file', 'Upload a photo or a PDF.')
  if (ready.blob.size === 0) throw new ApiError(400, 'bad_file', 'That file is empty. Choose another.')
  if (ready.blob.size > MAX_BYTES) throw new ApiError(400, 'bad_file', 'That file is over 10 MB.')
  return ready
}

/** PUTs a file to its signed URL. fetch can't report upload progress, so this uses XHR. */
export function putFile(url: string, file: ReadyFile, onProgress: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('Content-Type', file.contentType)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100))
    xhr.onload = () =>
      xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, 'upload_failed', "That didn't upload. Please try again."))
    xhr.onerror = () => reject(new ApiError(0, 'network', 'The connection dropped while uploading.'))
    xhr.send(file.blob)
  })
}
