import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

/** Accessibility in light and dark, no sideways scrolling, and a screenshot of each. */
export async function inspect(page: Page, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect.soft(violations.map((v) => `${name}/${colorScheme}: ${v.id} ${v.nodes.map((n) => n.target + ' ' + (n.any[0]?.message ?? '')).join(' | ')}`)).toEqual([])
    await page.screenshot({ path: `test-results/screens/${name}-${colorScheme}.png`, fullPage: true })
  }
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(375)
  await page.emulateMedia({ colorScheme: 'light' })
}
