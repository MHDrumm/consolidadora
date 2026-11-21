# Auditoria dos branches — 20/11/2026

**Estado: CANDIDATA EM REVISÃO — NÃO MESCLAR AINDA.** Todos os registros e fluxos operacionais continuam sendo de TESTE; o perfil técnico `PRODUCAO_ASSISTIDA` não equivale a uso real.

## Diagnóstico do repositório

- Branch padrão: `main`, commit `5fdaf263ee8adff9adfa45084b6fdce574abf4df`, versão V3.0.5/LAB. Não protegido em 20/11/2026.
- 35 branches identificados antes da criação deste branch de integração.
- 32 PRs fechados e mesclados, mas nem todos tinham a `main` como destino. O PR #30 foi mesclado na branch `revisao/f14-segregacao-preproducao-v3` depois da integração de #29 na main; a implantação seguiu fora da main.
- Nenhum workflow `.github/workflows` ou status CI foi encontrado nos cabeçalhos analisados. Não há evidência de execução automática dos testes Node da candidata.

## Estratégia de candidata única

**Base:** `feat/atualizar-montagem-cadastro-ativos` @ `df0da8bac73d69246100978dcda0e0508e1aedc4`, descendente de `implantacao/producao-assistida-v3` e contendo o módulo 06 de estrutura multifornecedor, menus, validações e versão XLSX atualizada.

**Componente incorporado:** somente os oito arquivos atuais de `financeiro/laboratorio/` vindos de `feat/financeiro-laboratorio-v312` @ `18892f6aeb82bea425ddd6f1e870582f355ae0fb`. Os sete módulos da Consolidadora `pacote/` são idênticos (mesmo SHA de blob) entre as duas fontes. Não substituir módulos `pedidos/comum` pelos antigos do branch financeiro: ali faltam as rotinas novas de montagem e existe XLSX anterior.

**Sem mudanças automáticas** na `main`, planilhas, Apps Scripts instalados, acionadores, NFs, saldos ou integrações externas. Financeiro permanece LAB/TESTE; a Consolidadora publica a fila internamente para leitura, não envia dados.

## Classificação dos outros branches

1. **Fonte candidata funcional:** `feat/atualizar-montagem-cadastro-ativos`; preservá-la como origem até aceitar a integração.
2. **Fonte isolada financeira:** `feat/financeiro-laboratorio-v312`; preservar até comparação e aceite dos testes de laboratório.
3. **Referência histórica de implantação:** `implantacao/producao-assistida-v3`; não promover sozinha, pois não contém a estrutura multifornecedor nem o laboratório financeiro.
4. **Intermediários já superados:** `refactor/financeiro-somente-leitura-v312`, `fix/financeiro-imediato-v310`, `fix/financeiro-na-importacao-xml-v3`, `revisao/f14-segregacao-preproducao-v3`.
5. **Históricos de docs, testes, saldos LAB e correções já tratadas nos PRs antigos:** conservar temporariamente; depois da promoção, revisar a lista e excluir apenas branches comprovadamente redundantes e sem commits exclusivos necessários.

## Gates de promoção (pendentes)

- [ ] Conferir `git diff main...integracao/candidata-main-20261120` e a resolução de merge; não usar force push.
- [ ] Rodar Node na raiz: `node --test testes/*.cjs pedidos/comum/testes_unificados.cjs pedidos/comum/testes_estrutura_familias.cjs financeiro/laboratorio/testes/*.cjs`.
- [ ] Conferir sintaxe e dependências dos `.gs` nos três projetos separados: Consolidadora, Pedido EuroRoma, Pedido Círculo; o financeiro é outro Apps Script TESTE.
- [ ] Testar em cópias: montagem por SKU e contagens sem perda de valores, bloqueio de layouts legados EuroRoma, exportação PDF/XLSX com imagem, criação/salvamento de pedido, importação/homologação e fila financeira assim que entrar XML.
- [ ] Confirmar zero gatilhos esperados na Consolidadora assistida, nenhum envio financeiro externo, publicação de saldos desabilitada e fonte/histórico corretamente vinculados.
- [ ] Registrar resultado dos diagnósticos e decidir promoção por PR. Os dados do projeto ainda são testes.

## Política pós-consolidação

Manter `main` como fonte de verdade após aceitar PR; proteger o branch, exigir PR/testes, usar branches curtos por funcionalidade e excluir os de trabalho somente depois de confirmar que a mudança foi absorvida. Nunca assumir que um PR `merged` em outro branch esteja na `main`.
