import { defineConfig } from '@playwright/test'
import { PUBLIC_KEY, SUPABASE_URL } from './e2e/backend'

// Needs the local Supabase: run `npx supabase start` first.

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    viewport: { width: 375, height: 667 },
    hasTouch: true,
    isMobile: true,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    url: 'http://localhost:5173',
    // Never reuse a dev server: it may be pointing at the live project.
    reuseExistingServer: false,
    env: { VITE_SUPABASE_URL: SUPABASE_URL, VITE_SUPABASE_ANON_KEY: PUBLIC_KEY, VITE_SITE_URL: 'https://checkin.worlicottage.com' },
  },
})
