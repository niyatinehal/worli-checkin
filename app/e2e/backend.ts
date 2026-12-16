// Test data in the linked Supabase project. Only touches HMTESTE2E* bookings.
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
export const SUPABASE_URL = env('app/.env.local').VITE_SUPABASE_URL

export function sql<T = Record<string, unknown>>(query: string): T[] {
  const file = join(tmpdir(), `worli-e2e-${process.pid}.sql`)
  writeFileSync(file, query)
  const out = execFileSync('npx', ['supabase', 'db', 'query', '--remote', '--yes', '-o', 'json', '-f', file],
    { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  return JSON.parse(out.slice(out.indexOf('{'))).rows
}

/** Ages the test bookings so the real purge function deletes their files, then removes the rows. */
export async function cleanUp() {
  sql(`update public.bookings set check_in = current_date - 202, check_out = current_date - 200
       where confirmation_code like 'HMTESTE2E%'; select 1 as ok;`)
  const res = await fetch(`${SUPABASE_URL}/functions/v1/purge-expired-ids`, {
    method: 'POST', headers: { 'x-cron-secret': env('supabase/functions/.env').CRON_SECRET }, body: '{}',
  })
  if (!res.ok) throw new Error(`purge failed: ${res.status}`)
  sql(`delete from public.id_documents d using public.guests g, public.bookings b
         where d.guest_id = g.id and g.booking_id = b.id and b.confirmation_code like 'HMTESTE2E%';
       delete from public.bookings where confirmation_code like 'HMTESTE2E%';
       delete from public.rate_limits; select 1 as ok;`)
}
