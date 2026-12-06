import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'

export default defineConfig([
  ...nextVitals,
  globalIgnores(['.next/**', '.next-gates/**', 'out/**', 'build/**', 'next-env.d.ts', 'src/generated/**', 'scripts/*.d.mts', 'playwright-report/**', 'test-results/**']),
])
