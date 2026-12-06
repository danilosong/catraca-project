/** Mensagens exatas do check-in (PRD, seção 5). Usadas pela interface e pelos testes (F06 D2). */
export const CHECKIN_MESSAGES = {
  invalid: 'Ingresso inválido para este evento',
  cancelled: 'Evento cancelado',
  notConfirmed: 'Ingresso não confirmado',
  alreadyUsed: 'Ingresso já utilizado',
  released: 'Entrada liberada',
} as const

export type CheckInMessage = (typeof CHECKIN_MESSAGES)[keyof typeof CHECKIN_MESSAGES]
