// Test data in the local Supabase (npx supabase start). Never touches the live project.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../..')
const env = (file: string) =>
  Object.fromEntries(readFileSync(join(root, file), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => {
    const at = l.indexOf('=')
    return [l.slice(0, at), l.slice(at + 1)]
  }))
export const SUPABASE_URL = 'http://127.0.0.1:55321'
// The same published key on every local Supabase, not a secret.
export const PUBLIC_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'
const MAIL_URL = 'http://127.0.0.1:55324'

/** Runs SQL and returns the last statement's rows. No semicolons inside strings, please. */
export function sql<T = Record<string, unknown>>(query: string): T[] {
  let rows: T[] = []
  for (const statement of query.split(';').map((q) => q.trim()).filter(Boolean)) {
    const file = join(tmpdir(), `worli-e2e-${process.pid}.sql`)
    writeFileSync(file, statement)
    const out = execFileSync('npx', ['supabase', 'db', 'query', '-o', 'json', '-f', file],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    const start = out.search(/[[{]/)
    const result = start < 0 ? [] : JSON.parse(out.slice(start))
    rows = Array.isArray(result) ? result : (result.rows ?? [])
  }
  return rows
}

/** Ages the test bookings so the real purge function deletes their files, then removes the rows. */
export async function cleanUp() {
  sql(`update public.bookings set check_in = current_date - 202, check_out = current_date - 200
       where confirmation_code like 'HMTESTE2E%' or lead_name like 'E2E %'`)
  const res = await fetch(`${SUPABASE_URL}/functions/v1/purge-expired-ids`, {
    method: 'POST', headers: { 'x-cron-secret': env('supabase/functions/.env').CRON_SECRET }, body: '{}',
  })
  if (!res.ok) throw new Error(`purge failed: ${res.status}`)
  sql(`delete from public.access_log where host_id in (select id from auth.users where email like 'e2e-%@example.com');
       delete from public.id_documents d using public.guests g, public.bookings b
         where d.guest_id = g.id and g.booking_id = b.id and (b.confirmation_code like 'HMTESTE2E%' or b.lead_name like 'E2E %');
       delete from public.bookings where confirmation_code like 'HMTESTE2E%' or lead_name like 'E2E %';
       delete from public.import_problems where message_id like 'e2e-%';
       delete from auth.users where email like 'e2e-%@example.com';
       delete from public.rate_limits`)
}

/** Creates a login that can receive a magic link; only hosts get a row in the hosts table. */
export function addUser(email: string, host: boolean) {
  sql(`insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data,
      confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', '${email}', now(), now(), now(),
      '{"provider":"email","providers":["email"]}', '{}', '', '', '', '');
    ${host ? `insert into public.hosts (id, name, email, role) select id, 'Test Host', email, 'owner' from auth.users where email = '${email}';` : ''}`)
}

type Mail = { messages: { ID: string }[] }
export async function clearMail() {
  await fetch(`${MAIL_URL}/api/v1/messages`, { method: 'DELETE' })
}
export async function mailCount(): Promise<number> {
  return ((await (await fetch(`${MAIL_URL}/api/v1/messages`)).json()) as Mail).messages.length
}
export async function magicLink(email: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const { messages } = (await (await fetch(`${MAIL_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as Mail
    if (messages[0]) {
      const { HTML } = (await (await fetch(`${MAIL_URL}/api/v1/message/${messages[0].ID}`)).json()) as { HTML: string }
      const link = HTML.match(/href="([^"]*\/verify[^"]*)"/)?.[1]
      if (link) return link.replaceAll('&amp;', '&')
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`no sign-in email for ${email}`)
}

async function call<T>(name: string, body: unknown, token?: string): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', apikey: PUBLIC_KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  })
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`)
  return res.json() as Promise<T>
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

/** A complete guest check-in through the real functions, as a phone would do it. */
export async function checkIn(code: string, fullName: string, guests: { fullName: string; foreign?: boolean }[], stay?: object,
  options: { details?: object; file?: (side: string) => { contentType: string; body: Buffer } } = {}) {
  const { token } = await call<{ token: string }>('lookup-booking', { confirmationCode: code, fullName })
  await call('save-details', {
    fullName: guests[0].fullName, phone: '+910000000001', email: 'guest@example.com', homeAddress: '1 Test Street',
    arrivalWindow: '5–7 PM', purpose: 'Holiday', comingFrom: '', stay, ...options.details,
  }, token)
  const saved = await call<{ guests: { id: string }[] }>('save-guests', {
    guests: guests.map((g) => g.foreign
      ? { fullName: g.fullName, nationality: 'foreign', country: 'Germany', docType: 'passport_visa' }
      : { fullName: g.fullName, nationality: 'indian', docType: 'masked_aadhaar' }),
  }, token)
  for (const [i, g] of guests.entries()) {
    for (const side of g.foreign ? ['passport_page', 'visa_page'] : ['front', 'back']) {
      const pdf = side === 'visa_page'
      const { contentType, body } = options.file?.(side) ?? (pdf ? { contentType: 'application/pdf', body: Buffer.from('%PDF-1.4 fake') } : { contentType: 'image/png', body: PNG })
      const { documentId, uploadUrl } = await call<{ documentId: string; uploadUrl: string }>('create-upload-url',
        { guestId: saved.guests[i].id, side, contentType, size: 100 }, token)
      const { pathname, search } = new URL(uploadUrl)
      const put = await fetch(SUPABASE_URL + pathname + search, { method: 'PUT', headers: { 'Content-Type': contentType }, body })
      if (!put.ok) throw new Error(`upload: ${put.status}`)
      await call('create-upload-url', { confirmDocumentId: documentId }, token)
    }
  }
  await call('submit-checkin', { rulesAccepted: true, dataConsent: true, signedName: guests[0].fullName }, token)
}

/** What the Gmail script sends after reading an email. */
export async function importEmail(body: object, secret = env('supabase/functions/.env').IMPORT_SECRET) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/import-booking`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'x-import-secret': secret },
  })
  return { status: res.status, ...((await res.json()) as { result?: string; error?: string }) }
}
