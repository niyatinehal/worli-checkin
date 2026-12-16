const BASE = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`

export class ApiError extends Error {
  status: number
  code: string
  fields: { field: string; message: string }[]
  constructor(status: number, code: string, message: string, fields: { field: string; message: string }[] = []) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

/** Calls an Edge Function. Throws ApiError with a message that is safe to show. */
export async function callFunction<T>(name: string, body: unknown, token?: string | null): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE}/${name}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'network', 'No connection. Check your internet and try again.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? 'server_error', data?.message ?? 'Something went wrong. Please try again.', data?.fields)
  }
  return data as T
}

export const messageOf = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Something went wrong. Please try again.'

/** Retries dropped connections and server errors, not refusals. */
export async function withRetry<T>(run: () => Promise<T>, tries = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run()
    } catch (e) {
      const temporary = e instanceof ApiError && (e.status === 0 || e.status >= 500)
      if (!temporary || attempt === tries) throw e
      await new Promise((r) => setTimeout(r, attempt * 800))
    }
  }
}

/**
 * Storage links built inside a function use the server's own address for the
 * project. That is an internal one when running locally, so always use ours.
 */
export function storageUrl(url: string): string {
  const { pathname, search } = new URL(url)
  return new URL(pathname + search, import.meta.env.VITE_SUPABASE_URL).href
}
