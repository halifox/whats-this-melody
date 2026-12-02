import { defineConfig } from '@playwright/test'
import { FIRST_RUN_STORAGE_KEY, FIRST_RUN_VERSION } from './src/features/first-run/acceptance'

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4179'

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.pw.ts',
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    storageState: {
      cookies: [],
      origins: [{
        origin: baseURL,
        localStorage: [{ name: FIRST_RUN_STORAGE_KEY, value: FIRST_RUN_VERSION }],
      }],
    },
    trace: 'retain-on-failure',
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : {
    command: 'pnpm dev --hostname 127.0.0.1 --port 4179',
    url: baseURL,
  },
})
