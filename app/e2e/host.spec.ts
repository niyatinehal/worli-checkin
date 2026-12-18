import { expect, test, type Page } from '@playwright/test'
import { addUser, checkIn, cleanUp, clearMail, magicLink, mailCount, sql } from './backend'
import { inspect } from './inspect'

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const HOST = 'e2e-host@example.com'

test.beforeAll(async () => {
  await cleanUp()
  await clearMail()
  addUser(HOST, true)
  addUser('e2e-stranger@example.com', false)
  sql(`insert into public.bookings (confirmation_code, lead_name, check_in, check_out, adults) values
    ('HMTESTE2EV', 'Tom Becker', '${day(2)}', '${day(4)}', 2)`)
  await checkIn('HMTESTE2EV', 'Tom Becker', [{ fullName: 'Tom Becker', foreign: true }, { fullName: 'Asha Rao' }])
  await checkIn('HMTESTE2EU', 'Dev Nair', [{ fullName: 'Dev Nair' }], { checkIn: day(6), checkOut: day(8), adults: 1 })
})
test.afterAll(cleanUp)

async function askForLink(page: Page, email: string) {
  await page.goto('/host')
  await expect(page).toHaveURL(/\/host\/login$/)
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Email me a link' }).click()
  await expect(page.getByText('Check your email')).toBeVisible()
}

const row = (page: Page, code: string) => page.getByRole('row').filter({ hasText: code })
const details = (page: Page) => page.getByRole('complementary', { name: 'Booking details' })

test('only hosts get in', async ({ page }) => {
  await page.goto('/host/login')
  await expect(page.getByRole('heading', { name: 'Host sign-in' })).toBeVisible()
  await inspect(page, '6-login')
  // An address with no account gets the same answer, but no email.
  await askForLink(page, 'e2e-nobody@example.com')
  expect(await mailCount()).toBe(0)

  // Signed in, but not a host: nothing on screen and nothing from the database.
  await askForLink(page, 'e2e-stranger@example.com')
  await page.goto(await magicLink('e2e-stranger@example.com'))
  await expect(page.getByRole('heading', { name: 'No host access' })).toBeVisible()
  await expect(page.getByText('HMTEST')).toHaveCount(0)
  const seen = await page.evaluate(async () => {
    const { supabase } = await import('/src/host/supabase.ts' as string)
    const rows: Record<string, number> = {}
    for (const t of ['bookings', 'guests', 'id_documents', 'consents', 'visa_checks', 'hosts']) rows[t] = (await supabase.from(t).select('*')).data.length
    const { data } = await supabase.auth.getSession()
    const reopen = await supabase.rpc('reopen_checkin', { p_booking_id: '00000000-0000-4000-8000-000000000001' })
    return { rows, signedIn: !!data.session, reopen: reopen.error?.code }
  })
  expect(seen).toEqual({ signedIn: true, reopen: '42501', rows: { bookings: 0, guests: 0, id_documents: 0, consents: 0, visa_checks: 0, hosts: 0 } })
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Host sign-in' })).toBeVisible()
})

test('a host runs the dashboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await askForLink(page, HOST)
  const link = await magicLink(HOST)
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Upcoming check-ins' })).toBeVisible()
  await expect(page.getByText(/^\d+ bookings? to confirm$/)).toBeVisible()

  // Viewing an ID: the photo displays, the PDF is linked, both views are logged.
  await row(page, 'HMTESTE2EV').click()
  await expect(details(page).getByRole('heading', { name: 'Tom Becker' })).toBeVisible()
  await expect(details(page).getByText('IDs (2/2)')).toBeVisible()
  await inspect(page, '7-dashboard')
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'test-results/screens/7-dashboard-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 375, height: 667 })
  await details(page).getByRole('button', { name: 'View ID for Tom Becker' }).click()
  const viewer = page.getByRole('dialog', { name: 'Tom Becker' })
  await expect(viewer.getByRole('link', { name: 'Open PDF' })).toBeVisible()
  const photo = viewer.getByRole('img', { name: 'Passport page' })
  await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0)
  await inspect(page, '8-viewer')
  expect(sql(`select count(*) n from public.access_log where host_id = (select id from auth.users where email = '${HOST}')`)).toEqual([{ n: 2 }])
  await page.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)

  await details(page).getByRole('button', { name: 'Mark visas checked' }).click()
  await expect(row(page, 'HMTESTE2EV').getByText('Checked in')).toBeVisible()
  expect(sql(`select checked_at is not null done, checked_by = (select id from auth.users where email = '${HOST}') by_host
    from public.visa_checks where booking_id = (select id from public.bookings where confirmation_code = 'HMTESTE2EV')`)).toEqual([{ done: true, by_host: true }])

  // Confirm the booking a guest started; correcting the name is allowed.
  await row(page, 'HMTESTE2EU').click()
  await details(page).getByRole('button', { name: 'Confirm booking' }).click()
  const confirm = page.getByRole('dialog', { name: 'Confirm booking' })
  await confirm.getByLabel("Guest's full name").fill('Dev Nayar')
  await inspect(page, '9-confirm')
  await confirm.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(row(page, 'HMTESTE2EU').getByText('Checked in')).toBeVisible()

  // Add a booking, then remind the guest.
  await page.getByRole('button', { name: 'Add booking' }).click()
  const add = page.getByRole('dialog', { name: 'Add booking' })
  await add.getByRole('button', { name: 'Add booking' }).click()
  await expect(add.getByText("Enter the guest's full name.")).toBeVisible()
  await add.getByLabel('Confirmation code').fill('hmteste2ev')
  await add.getByLabel("Guest's full name").fill('Sahil Kapoor')
  await add.getByLabel('Check-in').fill(day(9))
  await add.getByLabel('Check-out').fill(day(11))
  await add.getByLabel('Adults').fill('1')
  await add.getByLabel('WhatsApp number').fill('98000 00002')
  await add.getByRole('button', { name: 'Add booking' }).click()
  await expect(add.getByRole('alert')).toHaveText('A booking with this code is already on the dashboard.')
  await add.getByLabel('Confirmation code').fill('HMTESTE2EN')
  await add.getByRole('button', { name: 'Add booking' }).click()
  await expect(details(page).getByRole('heading', { name: 'Sahil Kapoor' })).toBeVisible()
  const reminder = new URL((await details(page).getByRole('link', { name: 'Send WhatsApp reminder' }).getAttribute('href'))!)
  expect(reminder.origin + reminder.pathname).toBe('https://wa.me/919800000002')
  expect(reminder.searchParams.get('text')).toContain('https://checkin.worlicottage.com/?code=HMTESTE2EN')
  await details(page).getByRole('button', { name: 'Copy check-in link' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://checkin.worlicottage.com/?code=HMTESTE2EN')

  // A direct booking needs no code: one is made and goes in the link.
  await page.getByRole('button', { name: 'Add booking' }).click()
  await add.getByLabel('Booked via').selectOption('direct')
  await add.getByLabel("Guest's full name").fill('E2E Meera Joshi')
  await add.getByLabel('Check-in').fill(day(14))
  await add.getByLabel('Check-out').fill(day(15))
  await add.getByLabel('Adults').fill('1')
  await add.getByRole('button', { name: 'Add booking' }).click()
  await expect(page.getByText(/Booking added with code WC[A-Z0-9]{8}/)).toBeVisible()
  const [{ confirmation_code: direct }] = sql(`select confirmation_code from public.bookings where lead_name = 'E2E Meera Joshi'`)
  expect(direct).toMatch(/^WC[A-HJKMNP-Z2-9]{8}$/)
  await details(page).getByRole('button', { name: 'Copy check-in link' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`https://checkin.worlicottage.com/?code=${direct}`)
  await checkIn(direct, 'e2e  meera joshi', [{ fullName: 'E2E Meera Joshi' }])

  // A guest who started first, then gets added by the host, is merged rather than duplicated.
  await checkIn('HMTESTE2EM', 'Isha Shah', [{ fullName: 'Isha Shah' }], { checkIn: day(12), checkOut: day(13), adults: 1 })
  await page.getByRole('button', { name: 'Add booking' }).click()
  await add.getByLabel('Confirmation code').fill('HMTESTE2EM')
  await add.getByLabel("Guest's full name").fill('Isha Shah')
  await add.getByLabel('Check-in').fill(day(12))
  await add.getByLabel('Check-out').fill(day(13))
  await add.getByLabel('Adults').fill('1')
  await add.getByRole('button', { name: 'Add booking' }).click()
  await expect(page.getByText('The guest had already started this check-in')).toBeVisible()
  await expect(row(page, 'HMTESTE2EM').getByText('Checked in')).toBeVisible()

  // Let a guest redo a finished check-in, and they really can.
  page.on('dialog', (d) => d.accept())
  await details(page).getByRole('button', { name: 'Let guest redo check-in' }).click()
  await expect(row(page, 'HMTESTE2EM').getByText('In progress')).toBeVisible()
  await checkIn('HMTESTE2EM', 'Isha Shah', [{ fullName: 'Isha Shah' }])

  await page.getByRole('button', { name: 'Past', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Past stays' })).toBeVisible()

  // A used link doesn't work twice.
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Host sign-in' })).toBeVisible()
  await page.goto(link)
  await expect(page.getByText('That sign-in link has expired or was already used.')).toBeVisible()
})
