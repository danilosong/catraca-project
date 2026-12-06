import { describe, expect, it } from 'vitest'
import { formatCents, parsePriceToCents } from '@/server/events/money'
import { parseEventInput } from '@/server/events/schema'

const now = new Date('2027-01-10T12:00:00Z') // 09:00 em São Paulo
const opts = { now, timeZone: 'America/Sao_Paulo' }
const valid = { name: 'Show', startsAt: '2027-02-10T20:00', venue: 'Teatro', capacity: '2', price: '100' }

describe('parsePriceToCents', () => {
  it.each([
    ['100', 10000],
    ['100,50', 10050],
    ['100.50', 10050],
    ['100,5', 10050],
    ['1.234,56', 123456],
    ['1.234.567', 123456700],
    ['0,99', 99],
    ['R$ 12,30', 1230],
    ['19,99', 1999],
    ['0,10', 10],
  ])('%s → %i centavos', (txt, cents) => expect(parsePriceToCents(txt)).toBe(cents))
  it.each(['', 'abc', '-5', '100,555', '100.555', '1,2,3', '10,', ',50', '99999999999'])('rejeita %j', (txt) =>
    expect(parsePriceToCents(txt)).toBeNull(),
  )
  it('0 é aceito pelo parser (a regra "> 0" fica no schema)', () => expect(parsePriceToCents('0')).toBe(0))
  it('formata em reais pt-BR', () => expect(formatCents(10050)).toMatch(/^R\$\s?100,50$/))
})

describe('parseEventInput', () => {
  it('aceita entrada válida e converte preço e data', () => {
    const r = parseEventInput({ ...valid, price: '100,50' }, opts)
    expect(r).toMatchObject({ ok: true, data: { name: 'Show', venue: 'Teatro', capacity: 2, priceCents: 10050 } })
    if (r.ok) expect(r.data.startsAt.toISOString()).toBe('2027-02-10T23:00:00.000Z')
  })
  it('apara espaços de nome e local', () => {
    const r = parseEventInput({ ...valid, name: '  Show  ', venue: ' Teatro ' }, opts)
    expect(r).toMatchObject({ ok: true, data: { name: 'Show', venue: 'Teatro' } })
  })
  it.each([
    ['startsAt', '2027-01-09T20:00', 'início ontem'],
    ['startsAt', '2027-01-10T09:00', 'início exatamente agora'],
    ['startsAt', '', 'início vazio'],
    ['startsAt', 'lixo', 'início inválido'],
    ['name', '   ', 'nome vazio'],
    ['venue', '   ', 'local vazio'],
    ['capacity', '0', 'lotação 0'],
    ['capacity', '1.5', 'lotação fracionária'],
    ['capacity', '1,5', 'lotação fracionária (vírgula)'],
    ['capacity', '-3', 'lotação negativa'],
    ['capacity', '', 'lotação vazia'],
    ['capacity', '99999999999', 'lotação absurda'],
    ['price', '0', 'preço 0'],
    ['price', '0,00', 'preço 0,00'],
    ['price', '-10', 'preço negativo'],
    ['price', '10,555', 'preço com 3 casas'],
    ['price', '', 'preço vazio'],
  ])('rejeita %s=%j (%s) apontando o campo', (field, value) => {
    const r = parseEventInput({ ...valid, [field]: value }, opts)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.fieldErrors)).toEqual([field])
  })
  it('início 1 minuto no futuro é aceito', () => {
    expect(parseEventInput({ ...valid, startsAt: '2027-01-10T09:01' }, opts).ok).toBe(true)
  })
  it('campos ausentes ou não textuais viram erros de campo', () => {
    const r = parseEventInput({ name: 5 }, opts)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.fieldErrors).sort()).toEqual(['capacity', 'name', 'price', 'startsAt', 'venue'])
  })
})
