# Relatórios de avaliação independente

Cada execução de avaliação cria **um novo arquivo** aqui. Após o commit que o criou, o relatório não é editado nunca: falhas corrigidas geram nova avaliação e novo relatório.

## Convenção de nome

`F01-YYYYMMDD-HHMM-<ferramenta>.md` (ex.: `F01-20260612-1430-codex.md`). O mais recente de cada feature é o referenciado em `docs/tracking.md`.

## Formato

- **Data** e hora da avaliação
- **Commit** avaliado (hash completo; o relatório atesta apenas esse commit)
- **Ferramenta** e **modelo** do avaliador (agente diferente do implementador, com contexto vazio)
- **Veredito por item** do contrato (`docs/contracts/<ID>.md`): APROVADO / REPROVADO, um por verificação
- **Evidência** de cada item: saída de comando, resposta HTTP ou screenshot
- **Veredito geral** da feature
