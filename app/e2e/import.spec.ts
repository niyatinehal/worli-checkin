import { expect, test } from '@playwright/test'
import { createRequire } from 'node:module'
import { addUser, checkIn, cleanUp, importEmail, magicLink, sql } from './backend'
import { inspect } from './inspect'

const { parseAirbnbEmail } = createRequire(import.meta.url)('../../gmail/parse.js') as
  { parseAirbnbEmail: (subject: string, text: string, at: Date) => Record<string, unknown> }

// Codes must look like Airbnb's: HM plus eight characters.
const day = (n: number) => new Date(Date.now() + n * 86_400_000)
const short = (n: number) => day(n).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const iso = (n: number) => day(n).toISOString().slice(0, 10)
let id = 0
function read(subject: string, text: string) {
  const at = new Date()
  return { ...parseAirbnbEmail(subject, text, at), subject, messageId: `e2e-${++id}`, receivedAt: at.toISOString() }
}
const confirmed = (code: string, name: string, guests = '1 adult, 2 children') =>
  read(`Reservation confirmed - ${name} arrives soon`, `Check-in      Check-out\n${short(5)}    ${short(8)}\n1:00 PM   11:00 AM\nGuests\n${guests}\nConfirmation code\n${code}`)
const row = (code: string) => sql(`select status, source, lead_name, check_in::text, check_out::text, adults, children from public.bookings where confirmation_code = '${code}'`)

const clear = async () => {
  sql(`update public.bookings set confirmation_code = 'HMTESTE2E-' || right(confirmation_code, 2) where confirmation_code like 'HME2EMAIL%'`)
  await cleanUp()
}
test.beforeAll(clear)
test.afterAll(clear)

test('Airbnb emails become bookings', async ({ page }) => {
  expect(await importEmail(confirmed('HME2EMAIL1', 'Riya Kumari Mehta'), 'wrong')).toMatchObject({ status: 401 })
  expect(await importEmail(confirmed('HME2EMAIL1', 'Riya Kumari Mehta'))).toMatchObject({ result: 'added' })
  expect(row('HME2EMAIL1')).toEqual([{ status: 'link_sent', source: 'airbnb', lead_name: 'Riya Kumari Mehta', check_in: iso(5), check_out: iso(8), adults: 1, children: 2 }])
  expect(await importEmail(confirmed('HME2EMAIL1', 'Riya Kumari Mehta'))).toMatchObject({ result: 'unchanged' })

  // The guest types only their full name. Dates and guest count are never asked for.
  await page.goto('/?code=HME2EMAIL1')
  await page.getByLabel('Full name').fill('Riya Kumari Mehta')
  await page.getByRole('button', { name: 'Find my booking' }).click()
  await expect(page.getByText('1 adult')).toBeVisible()
  await page.getByRole('button', { name: 'Start check-in' }).click()
  await expect(page.getByLabel('Full name, as on your ID')).toBeVisible()
  await expect(page.getByLabel('Number of adults')).toHaveCount(0)

  // A guest who started before the email was read is confirmed by it.
  await checkIn('HME2EMAIL2', 'Asha Rao', [{ fullName: 'Asha Rao' }], { checkIn: iso(5), checkOut: iso(8), adults: 1 })
  expect(await importEmail(confirmed('HME2EMAIL2', 'Asha Rao'))).toMatchObject({ result: 'confirmed' })
  expect(row('HME2EMAIL2')[0].status).toBe('checked_in')

  expect(await importEmail(read('Reservation updated - Riya Mehta', `Check-in ${short(6)}\nCheckout ${short(9)}\n3 adults\nHME2EMAIL1`))).toMatchObject({ result: 'updated' })
  expect(row('HME2EMAIL1')[0]).toMatchObject({ check_in: iso(6), check_out: iso(9), adults: 3, children: 0 })

  expect(await importEmail(read('Cancelled: Reservation HME2EMAIL1', 'Your guest cancelled HME2EMAIL1.'))).toMatchObject({ result: 'cancelled' })
  await page.goto('/?code=HME2EMAIL1')
  await page.getByLabel('Full name').fill('Riya Kumari Mehta')
  await page.getByRole('button', { name: 'Find my booking' }).click()
  await expect(page.getByText('This booking has been cancelled.')).toBeVisible()

  // An email it can't read is put in front of the host rather than dropped.
  expect(await importEmail(read('Reservation confirmed - Riya arrives soon', 'New layout. HME2EMAIL3'))).toMatchObject({ result: 'reported' })
  addUser('e2e-importer@example.com', true)
  await page.goto('/host')
  await page.getByLabel('Email').fill('e2e-importer@example.com')
  await page.getByRole('button', { name: 'Email me a link' }).click()
  await page.goto(await magicLink('e2e-importer@example.com'))
  await expect(page.getByText("Couldn't read an Airbnb email")).toBeVisible()
  await expect(page.getByText('Booking HME2EMAIL3: could not find')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'HME2EMAIL1' }).getByText('Cancelled')).toBeVisible()
  await inspect(page, '10-import')
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByText("Couldn't read an Airbnb email")).toHaveCount(0)
})
