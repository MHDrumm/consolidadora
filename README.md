# Consolidadora V3

Projeto Google Apps Script de controle de pedidos, notas fiscais, recebimentos e saldos por fornecedor. A revisão V3.0.2 opera exclusivamente em **TESTE**.

| Pasta | Conteúdo |
| --- | --- |
| `pacote/` | Seis módulos da Consolidadora |
| `pedidos/comum/` | Cinco módulos compartilhados pelas montagens EuroRoma e Círculo |
| `testes/` | Verificações locais com dados simulados |
| `docs/` | Roteiro da revisão e registros das etapas anteriores |

O pedido nasce na montagem do fornecedor e é salvo no histórico correspondente. A Consolidadora importa o histórico pelo painel ou pelo gatilho `f135SincronizacaoAgendada`. A homologação continua explícita. O XML entra manualmente pelo painel. Os saldos nas montagens ficam em prévia, a fila financeira fica na V3 e a exportação PDF/XLSX está bloqueada nesta revisão.

## Testes locais

Execute na raiz, com Node.js.

```sh
node --test testes/*.cjs pedidos/comum/testes_unificados.cjs
```

## Atualização

Use o [roteiro consolidado da revisão](docs/REVISAO_V3_TESTE.md) para a instalação futura em cópias de laboratório. Os outros guias em `docs/` registram configurações e testes de etapas anteriores.
