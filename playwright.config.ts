import { defineConfig, devices } from '@playwright/test'

const PORT = Number(process.env.E2E_PORT || 3100)
const distDir = process.env.NEXT_DIST_DIR || '.next'

// O E2E sobe o app compilado (next start) na porta E2E (`E2E_PORT`, padrão 3100), sem conflitar com `npm run up` (3000).
// Requer `next build` prévio (o `npm run gates` já faz) e o banco do compose com a seed aplicada (schema public).
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `node node_modules/next/dist/bin/next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { NODE_ENV: 'production', NEXT_DIST_DIR: distDir },
  },
})
