# painel-do-evento Specification

## Purpose
Mostra ao organizador proprietário, na página de gestão de cada evento, os indicadores de vendas e operação definidos no PRD, somando todos os canais e refletindo cancelamento e check-in (PRD F07: AC-07.1 a AC-07.4, CX-11 a CX-14, CX-19).

## Requirements

### Requirement: Painel restrito ao proprietário
A página de gestão SHALL exibir o painel do evento somente ao organizador proprietário. Outro organizador, participante ou visitante MUST NOT ver nenhum número do evento, inclusive pela URL direta.

#### Scenario: Proprietário vê o painel
- **WHEN** o organizador A abre a gestão de seu evento
- **THEN** vê o painel daquele evento com os seis indicadores

#### Scenario: Outro organizador pela URL direta
- **WHEN** o organizador B abre a URL de gestão de um evento de A
- **THEN** recebe "não encontrado" e nenhum número é exibido

### Requirement: Definição dos indicadores
O painel SHALL exibir, considerando ingressos de todos os canais:
- **Confirmados**: ingressos com status confirmado, inclusive os que fizeram check-in;
- **Pendentes**: ingressos com status pendente;
- **Check-ins**: ingressos confirmados com check-in registrado;
- **Vagas disponíveis**: lotação menos pendentes e confirmados, e zero em evento cancelado;
- **Receita**: soma dos preços registrados na compra dos ingressos atualmente confirmados, em reais;
- **Estornados**: ingressos com status estornado.

#### Scenario: Vendas com preços diferentes e canais mistos
- **WHEN** um evento de lotação 3 tem dois ingressos confirmados comprados a R$ 100 (um da vitrine, um da API) e um confirmado comprado pela API a R$ 150
- **THEN** o painel mostra 3 confirmados, 0 pendentes, 0 check-ins, 0 vagas, receita de R$ 350,00 e 0 estornados

#### Scenario: Pendente ocupa vaga sem somar receita
- **WHEN** existe um ingresso pendente
- **THEN** ele conta em pendentes, reduz as vagas disponíveis e não entra na receita

### Requirement: Indicadores após check-in
Um check-in válido SHALL aumentar os check-ins em um sem alterar confirmados, vagas ou receita. Uma tentativa repetida MUST NOT alterar nenhum indicador.

#### Scenario: Primeira entrada e repetição
- **WHEN** no cenário de 3 confirmados é feita a primeira entrada válida e depois a mesma entrada é repetida
- **THEN** o painel mostra 1 check-in e continua com 3 confirmados

### Requirement: Indicadores após cancelamento
Após o cancelamento do evento, o painel SHALL mostrar zero confirmados, pendentes, check-ins, vagas e receita, e o número de estornados igual ao de ingressos confirmados atingidos. Respostas tardias do gateway MUST NOT alterar esses valores.

#### Scenario: Cancelamento com confirmado e pendente
- **WHEN** um evento com um ingresso confirmado e um pendente (final 0003) é cancelado
- **THEN** o painel mostra 0 confirmados, 0 pendentes, 0 check-ins, 0 vagas, R$ 0,00 de receita e 1 estornado, e continua assim 45 segundos após a compra lenta

### Requirement: Consistência com a bateria de concorrência
Depois de cada rodada de 30 compras simultâneas pela API em um evento de lotação 5 com cartão final 0001, o painel SHALL mostrar em até 10 segundos 5 confirmados e 0 vagas disponíveis.

#### Scenario: Rodada de concorrência
- **WHEN** a rodada de 30 compras termina com 5 respostas `202`
- **THEN** em até 10 segundos o painel do evento mostra 5 confirmados e 0 vagas disponíveis
