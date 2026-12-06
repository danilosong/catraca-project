import type { NextConfig } from 'next'

// NEXT_DIST_DIR permite ao `npm run gates` compilar em outro diretório sem tocar no build do `npm run up`.
const nextConfig: NextConfig = { distDir: process.env.NEXT_DIST_DIR || '.next' }

export default nextConfig
