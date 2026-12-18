// npm run demo: resets the local copy to a clean demo, then starts the app.
// Only ever touches the local Supabase, never the live project.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { addUser, checkIn, cleanUp, PUBLIC_KEY, sql, SUPABASE_URL } from '../app/e2e/backend.ts'

const root = join(import.meta.dirname, '..')
const socket = '/var/run/docker.sock'
if (!process.env.DOCKER_HOST && existsSync(socket)) process.env.DOCKER_HOST = `unix://${socket}`

const up = (url: string) => fetch(url).then(() => true, () => false)
const day = (n: number) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10)
const files: Record<string, string> = { front: 'id-front', back: 'id-back', passport_page: 'passport-page', visa_page: 'visa-page' }
const file = (side: string) => ({ contentType: 'image/jpeg', body: readFileSync(join(root, `demo/sample-ids/${files[side]}.jpg`)) })

if (!(await up(`${SUPABASE_URL}/auth/v1/health`))) {
  console.log('Starting the local database (about a minute)…')
  execFileSync('npx', ['supabase', 'start', '-x', 'studio,logflare,vector,imgproxy,realtime,supavisor,postgres-meta'], { cwd: root, stdio: 'ignore' })
}

console.log('Resetting the demo bookings…')
// Renamed so the normal clean-up also removes their files.
sql(`update public.bookings set confirmation_code = 'HMTESTE2E-' || upper(substr(md5(id::text), 1, 8))`)
await cleanUp()
sql('delete from public.import_problems')
if (!sql(`select 1 from auth.users where email = 'host@example.com'`).length) addUser('host@example.com', true)
sql(`insert into public.bookings (confirmation_code, source, lead_name, check_in, check_out, adults, children, contact_phone) values
  ('HMANANYA14', 'direct', 'Ananya Iyer',    '${day(1)}',  '${day(3)}',  2, null, null),
  ('HMBECKER16', 'airbnb', 'Thomas Becker',  '${day(2)}',  '${day(4)}',  2, null, null),
  ('HMRIYA2026', 'airbnb', 'Riya Mehta',   '${day(3)}',  '${day(6)}',  2, 1,    null),
  ('HMFARHAN26', 'airbnb', 'Farhan Qureshi', '${day(10)}', '${day(12)}', 3, null, '+910000000005')`)
await checkIn('HMANANYA14', 'Ananya Iyer', [{ fullName: 'Ananya Iyer' }, { fullName: 'Vikram Iyer' }], undefined,
  { file, details: { phone: '+910000000002', comingFrom: 'Chennai' } })
await checkIn('HMBECKER16', 'Thomas Becker', [{ fullName: 'Thomas Becker', foreign: true }, { fullName: 'Clara Becker', foreign: true }], undefined,
  { file, details: { phone: '+490000000003', arrivalWindow: '3–5 PM', comingFrom: 'Berlin' } })
// Not on the host's list, so it waits to be confirmed.
await checkIn('HMKAPOOR23', 'Sahil Kapoor', [{ fullName: 'Sahil Kapoor' }], { checkIn: day(7), checkOut: day(9), adults: 1 },
  { file, details: { phone: '+910000000004', arrivalWindow: 'After 9 PM' } })
sql('delete from public.rate_limits')

if (await up('http://localhost:5173')) {
  console.log('The app is already running.')
} else {
  spawn('npm', ['--prefix', 'app', 'run', 'dev', '--', '--port', '5173', '--strictPort'], {
    cwd: root, stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, VITE_SUPABASE_URL: SUPABASE_URL, VITE_SUPABASE_ANON_KEY: PUBLIC_KEY, VITE_SITE_URL: 'http://localhost:5173' },
  })
}
console.log(`
Demo ready. Press Ctrl+C to stop.

  Guest   http://localhost:5173/?code=HMRIYA2026     full name: Riya Mehta
  Host    http://localhost:5173/host                 email: host@example.com
  Inbox   http://127.0.0.1:55324                     sign-in emails arrive here
  IDs to upload are in ${join(root, 'demo/sample-ids')}
`)
