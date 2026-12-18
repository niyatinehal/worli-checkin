import { expect, test, type Page } from '@playwright/test'
import { cleanUp, sql, SUPABASE_URL } from './backend'
import { inspect } from './inspect'

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)

test.beforeAll(async () => {
  await cleanUp()
  sql(`insert into public.bookings (confirmation_code, lead_name, check_in, check_out, adults) values
    ('HMTESTE2E1', 'Test Guest', '${day(4)}', '${day(7)}', 2), ('HMTESTE2E3', 'Test Guest', '${day(4)}', '${day(5)}', 1)`)
})
test.afterAll(cleanUp)

async function photo(page: Page, name: string, width = 3000, height = 2250) {
  const base64 = await page.evaluate(([w, h]) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const x = c.getContext('2d')!
    x.fillStyle = '#c9d8e8'; x.fillRect(0, 0, w, h)
    x.fillStyle = '#334'; x.font = `${w / 12}px sans-serif`; x.fillText('FAKE TEST ID', w / 8, h / 2)
    return c.toDataURL('image/jpeg', 0.9).split(',')[1]
  }, [width, height])
  return { name, mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') }
}

async function find(page: Page, code: string, fullName: string) {
  await page.goto('/')
  await page.getByLabel('Confirmation code').fill(code)
  await page.getByLabel('Full name').fill(fullName)
  await page.getByRole('button', { name: 'Find my booking' }).click()
}

async function fillDetails(page: Page, name = 'Test Guest') {
  await page.getByLabel('Full name, as on your ID').fill(name)
  await page.getByLabel('WhatsApp number').fill('90000 00001')
  await page.getByLabel('Email').fill('guest@example.com')
  await page.getByLabel('Home address').fill('1 Test Street, Mumbai')
  await page.getByLabel('Arrival time').selectOption('3–5 PM')
}

const next = (page: Page, name = 'Continue') => page.getByRole('button', { name, exact: true }).click()

test('full check-in with an Indian and a foreign guest', async ({ page }) => {
  const outside = new Set<string>()
  page.on('request', (r) => { if (/^https?:/.test(r.url())) outside.add(new URL(r.url()).origin) })
  let sentWidth = 0
  page.on('request', (r) => {
    const body = r.method() === 'PUT' ? r.postDataBuffer() : null
    for (let i = 2; body && i < body.length - 9; i += 2 + body.readUInt16BE(i + 2)) {
      if (body[i + 1] >= 0xc0 && body[i + 1] <= 0xc2) { sentWidth = body.readUInt16BE(i + 7); break }
    }
  })

  await page.goto('/')
  await inspect(page, '0-find')
  await find(page, 'hmteste2e1', 'test guest')
  await expect(page.getByText('2 adults')).toBeVisible()
  await inspect(page, '1-welcome')
  await next(page, 'Start check-in')

  await next(page)
  await expect(page.getByText('Enter a valid email.')).toBeVisible()
  // The name typed on the first screen is already filled in.
  await expect(page.getByLabel('Full name, as on your ID')).toHaveValue('test guest')
  await expect(page.getByLabel('WhatsApp number')).toBeFocused()
  await inspect(page, '2-details-errors')
  await fillDetails(page)
  await inspect(page, '2-details')
  await next(page)

  // Upload before the second guest has a name, with the connection down at first.
  const you = page.getByRole('region', { name: 'You', exact: true })
  const second = page.getByRole('region', { name: 'Guest 2' })
  for (const input of await page.locator('input[type=file]').all()) {
    await expect(input).toHaveAttribute('accept', 'image/*,application/pdf')
    expect(await input.getAttribute('capture')).toBeNull()
  }
  await page.route('**/storage/v1/**', (r) => r.abort())
  await you.getByLabel('Front').setInputFiles(await photo(page, 'front.jpg'))
  await expect(you.getByText('The connection dropped while uploading.')).toBeVisible()
  await inspect(page, '3-guests-upload-failed')
  await page.unroute('**/storage/v1/**')
  await you.getByRole('button', { name: 'Try again' }).click()
  await expect(you.getByText('1 of 2 pages')).toBeVisible()
  expect(sentWidth).toBe(2000)

  await next(page)
  await expect(you.getByText('Upload the other side too.')).toBeVisible()
  await you.getByLabel('Back').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(you.getByText('Upload a photo or a PDF.')).toBeVisible()
  await you.getByLabel('Back').setInputFiles(await photo(page, 'back.jpg'))
  await expect(you.getByText('ID added')).toBeVisible()

  // Phones may reload the page after using the camera.
  await page.reload()
  await expect(you.getByText('ID added')).toBeVisible()

  await second.getByText('Other', { exact: true }).click()
  await second.getByLabel('Full name').fill('Foreign Guest')
  await second.getByLabel('Passport page').setInputFiles(await photo(page, 'passport.jpg', 800, 600))
  await second.getByLabel('Visa page').setInputFiles({ name: 'visa.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 fake') })
  await expect(second.getByText('ID added')).toBeVisible()
  await next(page)
  await expect(second.getByText('Add the country on their passport.')).toBeVisible()
  await second.getByLabel('Passport country').fill('Germany')
  await inspect(page, '3-guests')
  await next(page)

  await next(page, 'Finish check-in')
  await expect(page.getByRole('alert')).toHaveText('Tick the house rules box to continue.')
  await page.getByLabel("I've read the house rules").check()
  await page.getByLabel('I agree that Worli Cottage').check()
  const [privacy] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'How we handle your data' }).click()])
  await expect(privacy.getByText('deleted automatically 6 months after check-out')).toBeVisible()
  await inspect(privacy, '4-privacy')
  await privacy.close()
  await page.getByLabel('Type your full name to sign').fill('Someone Else')
  await next(page, 'Finish check-in')
  await expect(page.getByRole('alert')).toHaveText('Type your name exactly as above: Test Guest')
  await page.getByLabel('Type your full name to sign').fill('test guest')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByText('Some guests still need')).toHaveCount(0)
  await inspect(page, '4-rules')
  await next(page, 'Finish check-in')

  await expect(page.getByRole('heading', { name: "You're checked in" })).toBeVisible()
  await expect(page.getByText('3–5 PM')).toBeVisible()
  await inspect(page, '5-done')
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.screenshot({ path: 'test-results/screens/5-done-desktop.png' })
  await page.setViewportSize({ width: 375, height: 667 })
  expect(await page.evaluate(() => sessionStorage.getItem('worli-checkin'))).not.toMatch(/guest@example|Test Street|eyJ/)
  await page.goto('/checkin/details')
  await expect(page).toHaveURL(/\/checkin\/done$/)

  expect([...outside].filter((o) => o !== 'http://localhost:5173' && o !== SUPABASE_URL)).toEqual([])

  const [booking] = sql(`select b.status, (select count(*) from public.visa_checks v where v.booking_id = b.id) visa,
    (select json_agg(json_build_object('name', full_name, 'country', country) order by is_lead desc) from public.guests g where g.booking_id = b.id) guests,
    (select json_agg(o.metadata->>'mimetype' order by o.name) from storage.objects o where o.bucket_id = 'guest-ids' and o.name like b.id || '/%') files
    from public.bookings b where confirmation_code = 'HMTESTE2E1'`)
  expect(booking).toMatchObject({
    status: 'visa_check', visa: 1, guests: [{ name: 'Test Guest', country: 'India' }, { name: 'Foreign Guest', country: 'Germany' }],
  })
  expect((booking.files as string[]).sort()).toEqual(['application/pdf', 'image/jpeg', 'image/jpeg', 'image/jpeg'])
  const [{ path }] = sql<{ path: string }>(`select name path from storage.objects where bucket_id = 'guest-ids' limit 1`)
  expect((await fetch(`${SUPABASE_URL}/storage/v1/object/public/guest-ids/${path}`)).ok).toBe(false)
})

test('a booking the host has not added yet', async ({ page }) => {
  await find(page, 'HMTESTE2E2', 'Newcomer')
  await expect(page.getByText("We haven't matched this booking yet")).toBeVisible()
  await inspect(page, '1-welcome-unmatched')
  await next(page, 'Start check-in')
  await fillDetails(page, 'New Comer')
  await next(page)
  await expect(page.getByText('Enter your check-in date.')).toBeVisible()
  await page.getByLabel('Check-in date').fill(day(10))
  await page.getByLabel('Check-out date').fill(day(12))
  await page.getByLabel('Number of adults').fill('1')
  await inspect(page, '2-details-unmatched')
  await next(page)

  // Switching ID type clears the pages already added.
  await page.getByLabel('Front').setInputFiles(await photo(page, 'a.jpg', 600, 400))
  await expect(page.getByText('1 of 2 pages')).toBeVisible()
  await page.getByLabel('ID type').selectOption('Passport')
  await expect(page.getByText('ID needed')).toBeVisible()
  await page.getByLabel('Front').setInputFiles(await photo(page, 'b.jpg', 600, 400))
  await page.getByLabel('Back').setInputFiles(await photo(page, 'c.jpg', 600, 400))
  await expect(page.getByText('ID added')).toBeVisible()
  await next(page)
  await page.getByLabel("I've read the house rules").check()
  await page.getByLabel('I agree that Worli Cottage').check()
  await page.getByLabel('Type your full name to sign').fill('New Comer')
  await next(page, 'Finish check-in')
  await expect(page.getByText('Your host will confirm your booking')).toBeVisible()
  const [row] = sql(`select b.status, (select count(*) from storage.objects o where o.name like b.id || '/%') files,
    (select count(*) from public.consents c where c.booking_id = b.id) consents from public.bookings b where confirmation_code = 'HMTESTE2E2'`)
  expect(row).toEqual({ status: 'unmatched', files: 2, consents: 1 })

  await find(page, 'HMTESTE2E2', 'Newcomer')
  await expect(page.getByRole('heading', { name: "You're checked in" })).toBeVisible()
})

test('the link in the Airbnb message fills in the code', async ({ page }) => {
  // If the host forgot to swap in the placeholder, the box is just empty.
  await page.goto('/?code=[Confirmation code]')
  await expect(page.getByLabel('Confirmation code')).toHaveValue('')
  await page.goto('/?code=HMTESTE2E3')
  await expect(page.getByLabel('Confirmation code')).toHaveValue('HMTESTE2E3')
  // Capitals and extra spaces don't matter.
  await page.getByLabel('Full name').fill('  test   GUEST ')
  await page.getByRole('button', { name: 'Find my booking' }).click()
  await expect(page.getByText('1 adult')).toBeVisible()
})

test('wrong name, skipping ahead, and an expired session', async ({ page }) => {
  await page.goto('/checkin/rules')
  await expect(page.getByRole('heading', { name: 'Find your booking' })).toBeVisible()
  await next(page, 'Find my booking')
  await expect(page.getByText('Enter your full name.')).toBeVisible()
  await find(page, 'HMTESTE2E3', 'Wrong Guest')
  await expect(page.getByRole('alert')).toContainText("We couldn't match those details")
  // The last name alone isn't enough any more.
  await find(page, 'HMTESTE2E3', 'Guest')
  await expect(page.getByRole('alert')).toContainText("We couldn't match those details")

  await find(page, 'HMTESTE2E3', 'Test Guest')
  await expect(page.getByText('1 adult')).toBeVisible()
  await page.goto('/checkin/rules')
  await expect(page).toHaveURL(/\/checkin\/welcome$/)
  await next(page, 'Start check-in')
  await fillDetails(page)
  await page.evaluate(() => {
    const s = JSON.parse(sessionStorage.getItem('worli-checkin')!)
    sessionStorage.setItem('worli-checkin', JSON.stringify({ ...s, token: 'expired' }))
  })
  await page.reload()
  await next(page)
  await expect(page.getByText('Your session has expired')).toBeVisible()
  await page.getByLabel('Full name').fill('Test Guest')
  await next(page, 'Find my booking')
  await next(page, 'Start check-in')
  await expect(page.getByLabel('Home address')).toHaveValue('1 Test Street, Mumbai')
})
