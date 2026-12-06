import type { ReactNode } from 'react'
import { Nav } from '@/components/Nav'
import './globals.css'

export const metadata = { title: 'Catraca', description: 'Gestão de eventos e ingressos' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <header>
          <Nav />
        </header>
        {children}
      </body>
    </html>
  )
}
