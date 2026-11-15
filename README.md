# Consolidadora V3

Projeto Google Apps Script para consolidar pedidos, notas fiscais, recebimentos e saldos por fornecedor. Esta versão reúne os arquivos do ambiente de teste.

| Pasta | Conteúdo |
| --- | --- |
| `pacote/` | Seis módulos instalados no projeto Apps Script da Consolidadora V3 |
| `docs/` | Referências sobre a estrutura, sincronização de saldos e simulações |
| `testes/` | Verificações com dados simulados executáveis via Node.js |

O módulo de pedidos inclui a correção de unidades de históricos legados e a chamada de sincronização de saldos pelo gatilho existente `f135SincronizacaoAgendada`. O módulo de notas inclui o fluxo integrado e o painel inclui a área de simulações.

Os guias em `docs/` registram as entregas de cada etapa. Em caso de instalação, compare os seis módulos com o código instalado no Apps Script e confira os IDs do ambiente antes de substituir arquivos.

## Testes locais

Execute com Node.js na raiz do repositório.

```sh
node testes/sincronizacao-saldos.cjs
node testes/selecao-pedidos.cjs
node testes/status-parcial.cjs
node testes/transito.cjs
node testes/atualizacao-transito.cjs
```

A suíte geral anterior à inclusão da aba de trânsito exige atualização dos mocks para validar a versão integrada. Os testes locais não acessam o Apps Script, as planilhas ou o Drive.
