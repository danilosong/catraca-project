# ingressos Specification

## Purpose
Vende ingressos sem ultrapassar a lotação, compartilhando a mesma reserva de vagas entre todos os canais, e permite ao participante consultar as próprias compras (PRD F03: AC-03.1, AC-03.2, AC-03.4, AC-03.5, CX-02, CX-03).

## Requirements

### Requirement: Compra de um ingresso na vitrine
Um participante autenticado SHALL poder comprar exatamente um ingresso por solicitação em evento publicado e não cancelado, informando um número de cartão. O cartão MUST ter exatamente 16 dígitos e é validado antes de qualquer ingresso ser criado. A compra MUST retornar antes da resposta do gateway, com o ingresso no status pendente e o check-in não registrado.

#### Scenario: Compra aceita
- **WHEN** um participante compra um ingresso de um evento publicado com vaga usando `4000000000000001`
- **THEN** um ingresso pendente é criado para a conta dele, uma vaga passa a estar ocupada e a resposta chega sem esperar o gateway

#### Scenario: Cartão inválido
- **WHEN** o cartão informado não tem exatamente 16 dígitos
- **THEN** a compra é rejeitada com mensagem de cartão inválido e nenhum ingresso é criado

#### Scenario: Evento em rascunho
- **WHEN** alguém tenta comprar um ingresso de evento em rascunho
- **THEN** a compra é rejeitada e nenhum ingresso é criado

#### Scenario: Visitante tenta comprar
- **WHEN** um visitante sem sessão aciona a compra
- **THEN** é redirecionado para o login e nenhum ingresso é criado

### Requirement: Contagem de vagas
Vagas ocupadas SHALL ser a soma de ingressos pendentes e confirmados do evento, de todos os canais. Vagas disponíveis SHALL ser a lotação menos as ocupadas, e zero se o evento estiver cancelado.

#### Scenario: Pendente ocupa vaga
- **WHEN** um evento de lotação 2 tem um ingresso pendente
- **THEN** a disponibilidade é 1

#### Scenario: Recusa libera vaga
- **WHEN** um ingresso pendente é recusado pelo gateway
- **THEN** a disponibilidade aumenta em 1

### Requirement: Esgotamento sem overbooking
A ocupação MUST NOT ultrapassar a lotação, inclusive com solicitações simultâneas de qualquer canal. Quando não houver vaga, a vitrine SHALL exibir "Ingressos esgotados" na ação de compra e como resposta a uma tentativa de compra.

#### Scenario: Compras simultâneas
- **WHEN** 30 compras simultâneas são enviadas para um evento com 5 vagas
- **THEN** exatamente 5 ingressos são criados e as demais tentativas recebem esgotado

#### Scenario: Vitrine com evento lotado
- **WHEN** um evento publicado está com todas as vagas ocupadas
- **THEN** a página do evento mostra "Ingressos esgotados" no lugar da ação de compra

#### Scenario: Tentativa com página desatualizada
- **WHEN** um participante envia a compra depois que a última vaga foi ocupada
- **THEN** a resposta exibe "Ingressos esgotados" e nenhum ingresso é criado

### Requirement: Código único e preço da compra
Cada ingresso SHALL ter um código alfanumérico único de 8 caracteres e SHALL guardar o preço do evento no momento da compra, que não muda com edições posteriores.

#### Scenario: Preço preservado
- **WHEN** um ingresso é comprado a R$ 100,00 e depois o preço do evento muda para R$ 150,00
- **THEN** o ingresso continua registrando R$ 100,00

#### Scenario: Preço vigente após publicação
- **WHEN** um evento em rascunho é publicado e então recebe uma compra
- **THEN** o ingresso registra o preço vigente no momento da compra

### Requirement: Meus ingressos
Um participante autenticado SHALL ver em "Meus ingressos" o evento, o status e o código de cada ingresso comprado pela própria conta na vitrine. Ingressos de outras contas e compras feitas pela API MUST NOT aparecer, mesmo com o mesmo e-mail. Recarregar a página SHALL mostrar o estado atual.

#### Scenario: Isolamento entre contas
- **WHEN** dois participantes compram ingressos
- **THEN** cada um vê em "Meus ingressos" apenas os próprios

#### Scenario: Atualização por recarga
- **WHEN** um ingresso pendente com cartão final 0001 é confirmado pelo gateway
- **THEN** recarregar "Meus ingressos" em até 5 segundos da compra mostra o status confirmado

#### Scenario: Compra da API com o mesmo e-mail
- **WHEN** um parceiro compra pela API usando o e-mail de um participante
- **THEN** esse ingresso não aparece em "Meus ingressos" do participante
