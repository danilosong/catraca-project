# vitrine Specification

## Purpose
Mostra a qualquer visitante, sem login, os eventos disponíveis para venda, com os dados necessários para decidir a compra (PRD F02: AC-02.2).

## Requirements

### Requirement: Listagem pública de eventos à venda
A vitrine SHALL ser acessível sem login e SHALL listar apenas eventos publicados, não cancelados e cujo início ainda não chegou, exibindo nome, data e hora de início, local e preço em reais, ordenados pela data de início.

#### Scenario: Rascunho fora da vitrine
- **WHEN** existe um evento em rascunho e um visitante abre a vitrine
- **THEN** o evento em rascunho não é listado

#### Scenario: Evento publicado na vitrine
- **WHEN** o proprietário publica o evento
- **THEN** o evento passa a aparecer na vitrine com nome, início, local e preço

#### Scenario: Evento já iniciado fora da vitrine
- **WHEN** a data de início de um evento publicado chega
- **THEN** ele deixa de aparecer na vitrine e seu detalhe público responde como não encontrado

#### Scenario: Evento cancelado fora da vitrine
- **WHEN** um evento está cancelado
- **THEN** ele não aparece na vitrine

### Requirement: Detalhe do evento na vitrine
Cada evento à venda SHALL ter uma página pública de detalhe. Eventos em rascunho, cancelados, já iniciados ou inexistentes MUST responder como não encontrados.

#### Scenario: Detalhe de evento publicado
- **WHEN** um visitante abre o detalhe de um evento publicado
- **THEN** vê nome, início, local, preço e a área de compra

#### Scenario: Detalhe de rascunho
- **WHEN** um visitante abre a URL pública de um evento em rascunho
- **THEN** recebe "evento não encontrado" (HTTP 404)
