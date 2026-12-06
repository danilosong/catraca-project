import { NextResponse, type NextRequest } from 'next/server'

// Filtro grosseiro: sem cookie de sessão → login. A autorização real fica nos guards (sem acesso ao banco aqui).
export function proxy(request: NextRequest) {
  if (request.cookies.has('catraca_session')) return NextResponse.next()
  const { pathname, search } = request.nextUrl
  const url = request.nextUrl.clone()
  url.pathname = '/entrar'
  url.search = ''
  url.searchParams.set('next', pathname + search)
  return NextResponse.redirect(url)
}

export const config = { matcher: ['/gestao/:path*', '/meus-ingressos/:path*'] }
