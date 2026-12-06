import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '@/server/db'
import * as capacity from '@/server/events/capacity'
import {
  createEvent,
  getEventForSale,
  getOwnedEvent,
  listEventsForSale,
  listOwnedEvents,
  publishEvent,
  updateEvent,
} from '@/server/events/service'
import { runSeed } from '../../prisma/seed-lib'

let A: { id: string }
let B: { id: string }

const DAY = 24 * 3600 * 1000
const pad = (n: number) => String(n).padStart(2, '0')
/** "YYYY-MM-DDTHH:mm" daqui a `days` dias (data civil em UTC; o horário 12:00 evita virada de dia no fuso). */
const future = (days: number) => {
  const d = new Date(Date.now() + days * DAY)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T12:00`
}
const input = (over: Record<string, string> = {}) => ({ name: 'Show', startsAt: future(30), venue: 'Teatro', capacity: '2', price: '100', ...over })

async function isNotFound(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    return String((e as { digest?: string }).digest).includes('404')
  }
  return false
}

beforeAll(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await prisma.session.deleteMany()
  await prisma.user.deleteMany()
  await runSeed(prisma)
  A = await prisma.user.findUniqueOrThrow({ where: { email: 'organizador.a@catraca.local' } })
  B = await prisma.user.findUniqueOrThrow({ where: { email: 'organizador.b@catraca.local' } })
})
afterAll(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await prisma.$disconnect()
})

describe('criação', () => {
  it('cria rascunho do organizador com preço em centavos e início em UTC (fuso de São Paulo)', async () => {
    const r = await createEvent(A, input({ startsAt: future(30), price: '100,50' }))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.event).toMatchObject({ organizerId: A.id, status: 'DRAFT', priceCents: 10050, capacity: 2, publishedAt: null })
    expect(r.event.startsAt.getUTCHours()).toBe(15) // 12:00 em UTC-3
  })
  it('ignora organizerId/status vindos na entrada (vêm da sessão e do serviço)', async () => {
    const r = await createEvent(A, { ...input(), organizerId: B.id, status: 'PUBLISHED' } as never)
    expect(r.ok && r.event.organizerId === A.id && r.event.status === 'DRAFT').toBe(true)
  })
  it('rejeita início ontem, lotação 0/fracionária, preço 0/negativo sem gravar nada', async () => {
    const antes = await prisma.event.count()
    const casos: [string, Record<string, string>][] = [
      ['startsAt', { startsAt: future(-1) }],
      ['capacity', { capacity: '0' }],
      ['capacity', { capacity: '1.5' }],
      ['price', { price: '0' }],
      ['price', { price: '-1' }],
      ['name', { name: '  ' }],
      ['venue', { venue: '' }],
    ]
    for (const [campo, over] of casos) {
      const r = await createEvent(A, input(over))
      expect(r.ok, campo).toBe(false)
      if (!r.ok) expect(r.fieldErrors?.[campo as 'name']).toBeTruthy()
    }
    expect(await prisma.event.count()).toBe(antes)
  })
})

describe('propriedade', () => {
  it('A acessa o próprio evento; B e inexistente recebem not found', async () => {
    const r = await createEvent(A, input({ name: 'Do A' }))
    if (!r.ok) throw new Error('falhou')
    expect((await getOwnedEvent(r.event.id, A)).name).toBe('Do A')
    expect(await isNotFound(getOwnedEvent(r.event.id, B))).toBe(true)
    expect(await isNotFound(getOwnedEvent('inexistente', A))).toBe(true)
  })
  it('lista de gestão traz só os eventos do organizador', async () => {
    const rb = await createEvent(B, input({ name: 'Do B' }))
    if (!rb.ok) throw new Error('falhou')
    const a = await listOwnedEvents(A)
    const b = await listOwnedEvents(B)
    expect(a.every((e) => e.organizerId === A.id)).toBe(true)
    expect(a.map((e) => e.name)).not.toContain('Do B')
    expect(b.map((e) => e.name)).toEqual(['Do B'])
  })
  it('B não edita nem publica o evento de A (evento permanece inalterado)', async () => {
    const r = await createEvent(A, input({ name: 'Protegido' }))
    if (!r.ok) throw new Error('falhou')
    expect(await isNotFound(updateEvent(B, r.event.id, input({ name: 'Invadido' })))).toBe(true)
    expect(await isNotFound(publishEvent(B, r.event.id))).toBe(true)
    const depois = await prisma.event.findUniqueOrThrow({ where: { id: r.event.id } })
    expect(depois).toMatchObject({ name: 'Protegido', status: 'DRAFT', updatedAt: r.event.updatedAt })
  })
})

describe('edição', () => {
  it('edição válida altera os dados', async () => {
    const r = await createEvent(A, input())
    if (!r.ok) throw new Error('falhou')
    const u = await updateEvent(A, r.event.id, input({ name: 'Novo nome', price: '25,90', capacity: '10' }))
    expect(u.ok && u.event).toMatchObject({ name: 'Novo nome', priceCents: 2590, capacity: 10 })
  })
  it('edição inválida é rejeitada e os dados anteriores permanecem', async () => {
    const r = await createEvent(A, input({ name: 'Original' }))
    if (!r.ok) throw new Error('falhou')
    const u = await updateEvent(A, r.event.id, input({ name: 'Mudou', startsAt: future(-1) }))
    expect(u.ok).toBe(false)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: r.event.id } })).name).toBe('Original')
  })
  it('evento cancelado não pode ser editado', async () => {
    const r = await createEvent(A, input({ name: 'Cancelado' }))
    if (!r.ok) throw new Error('falhou')
    await prisma.event.update({ where: { id: r.event.id }, data: { status: 'CANCELLED', cancelledAt: new Date() } })
    const u = await updateEvent(A, r.event.id, input({ name: 'Tentativa' }))
    expect(u.ok).toBe(false)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: r.event.id } })).name).toBe('Cancelado')
  })
})

describe('publicação e vitrine', () => {
  it('rascunho fora da vitrine; publicado dentro, ordenado por início; cancelado fora', async () => {
    await prisma.ticket.deleteMany()
    await prisma.event.deleteMany()
    const tarde = await createEvent(A, input({ name: 'Tarde', startsAt: future(60) }))
    const cedo = await createEvent(B, input({ name: 'Cedo', startsAt: future(20) }))
    const rascunho = await createEvent(A, input({ name: 'Rascunho', startsAt: future(10) }))
    const cancelado = await createEvent(A, input({ name: 'Cancelado', startsAt: future(15) }))
    if (!tarde.ok || !cedo.ok || !rascunho.ok || !cancelado.ok) throw new Error('falhou')

    expect(await listEventsForSale()).toEqual([])
    expect(await getEventForSale(tarde.event.id)).toBeNull()

    expect((await publishEvent(A, tarde.event.id)).ok).toBe(true)
    expect((await publishEvent(B, cedo.event.id)).ok).toBe(true)
    expect((await publishEvent(A, cancelado.event.id)).ok).toBe(true)
    expect((await listEventsForSale()).map((e) => e.name)).toEqual(['Cancelado', 'Cedo', 'Tarde']) // por início (+15, +20, +60 dias)

    await prisma.event.update({ where: { id: cancelado.event.id }, data: { status: 'CANCELLED', cancelledAt: new Date() } })
    expect((await listEventsForSale()).map((e) => e.name)).toEqual(['Cedo', 'Tarde'])
    expect(await getEventForSale(cancelado.event.id)).toBeNull()
    expect(await getEventForSale(rascunho.event.id)).toBeNull()
    expect((await getEventForSale(tarde.event.id))?.name).toBe('Tarde')
  })
  it('publicar grava publishedAt; republicar e publicar cancelado são rejeitados', async () => {
    const r = await createEvent(A, input())
    if (!r.ok) throw new Error('falhou')
    const p = await publishEvent(A, r.event.id)
    expect(p.ok && p.event.status === 'PUBLISHED' && p.event.publishedAt instanceof Date).toBe(true)
    expect((await publishEvent(A, r.event.id)).ok).toBe(false)

    const c = await createEvent(A, input())
    if (!c.ok) throw new Error('falhou')
    await prisma.event.update({ where: { id: c.event.id }, data: { status: 'CANCELLED' } })
    const rej = await publishEvent(A, c.event.id)
    expect(rej.ok).toBe(false)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: c.event.id } })).status).toBe('CANCELLED')
  })
})

describe('eventos já iniciados', () => {
  const rawEvent = (over: Record<string, unknown>) => ({
    organizerId: A.id, name: 'Passado', venue: 'Teatro', capacity: 2, priceCents: 1000, startsAt: new Date(Date.now() - 3600_000), ...over,
  })
  it('rascunho com início passado não pode ser publicado', async () => {
    const e = await prisma.event.create({ data: rawEvent({ name: 'Rascunho passado' }) as never })
    const r = await publishEvent(A, e.id)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toBe('Não é possível publicar um evento cujo início já passou')
    expect((await prisma.event.findUniqueOrThrow({ where: { id: e.id } })).status).toBe('DRAFT')
  })
  it('publicar aceita now injetável', async () => {
    const c = await createEvent(A, input({ startsAt: future(5) }))
    if (!c.ok) throw new Error('falhou')
    const depois = new Date(c.event.startsAt.getTime() + 1000)
    expect((await publishEvent(A, c.event.id, depois)).ok).toBe(false)
    expect((await publishEvent(A, c.event.id)).ok).toBe(true)
  })
  it('publicado com início passado some da vitrine e de getEventForSale', async () => {
    const e = await prisma.event.create({ data: rawEvent({ name: 'Publicado passado', status: 'PUBLISHED', publishedAt: new Date() }) as never })
    expect((await listEventsForSale()).some((x) => x.id === e.id)).toBe(false)
    expect(await getEventForSale(e.id)).toBeNull()
    // com now anterior ao início, aparece
    const antes = new Date(e.startsAt.getTime() - 1000)
    expect(await getEventForSale(e.id, antes)).not.toBeNull()
    expect((await listEventsForSale(antes)).some((x) => x.id === e.id)).toBe(true)
  })
})

describe('hook de lotação', () => {
  it('CapacityChangeError vira fieldErrors.capacity; outros erros propagam', async () => {
    const c = await createEvent(A, input({ name: 'Lotação' }))
    if (!c.ok) throw new Error('falhou')
    const spy = vi.spyOn(capacity, 'assertCapacityChange')
    try {
      spy.mockRejectedValueOnce(new capacity.CapacityChangeError('Lotação menor que a ocupação atual'))
      const r = await updateEvent(A, c.event.id, input({ name: 'Mudou', capacity: '1' }))
      expect(r).toEqual({ ok: false, fieldErrors: { capacity: 'Lotação menor que a ocupação atual' } })
      expect((await prisma.event.findUniqueOrThrow({ where: { id: c.event.id } })).name).toBe('Lotação')

      spy.mockRejectedValueOnce(new Error('falha inesperada'))
      await expect(updateEvent(A, c.event.id, input({ name: 'Mudou' }))).rejects.toThrow('falha inesperada')
    } finally {
      spy.mockRestore()
    }
  })
})
