# Consolidadora V3 — módulo 04: conciliação prudente de NF em transporte (TESTE)

> Registro de etapa anterior. O procedimento vigente está na [revisão V3.0.2 em TESTE](REVISAO_V3_TESTE.md).

Todos os dados e fluxos do projeto permanecem em TESTE. Este pacote altera apenas a projeção e a sincronização de saldos; não cria FAT, REC, vínculo persistente, pedido, NF ou evento fiscal.

## Regra de conciliação

O trânsito por NF continua nascendo da importação do XML (`ceTransitoNfs_`), inclusive sem vínculo. Para projetar **SALDO FÁBRICA (F)** e **EM TRANSPORTE (G)** na montagem EuroRoma, o módulo 04 calcula os saldos por pedido homologado e aplica a seguinte distinção:

- **COBERTO**: não há NF pendente de vínculo; usa as quantidades derivadas do livro FAT/REC como antes.
- **COBERTO_PROVISORIO**: há NF(s) em trânsito sem FAT e exatamente **um** pedido com saldo em aberto para o mesmo CNPJ, código e unidade; a data de cada NF é posterior/igual à do pedido e a soma do trânsito pendente cabe no saldo disponível. A projeção transfere temporariamente a soma de F para G, sem gravar FAT ou REC.
- **NF_PENDENTE_CONCILIACAO**: quantidade maior que o saldo disponível, vários pedidos em aberto, data incompatível ou ausência de um pedido elegível. O módulo **não presume** o vínculo. O SKU fica sem valores publicados em F/G quando estas células são gerenciadas; os demais SKUs continuam sincronizando. Não são alteradas células manuais de linhas sem cobertura.
- **SEM_COBERTURA**: sem pedido homologado e sem NF pendente, permanece sem preenchimento presumido.

NFs já vinculadas por FAT são descontadas do conjunto provisório: as quantidades delas já estão nos saldos por pedido, para impedir dupla contagem. Uma NF registrada e depois recebida continua sendo baixada da projeção de trânsito por NF via REC.

## Caso de regressão 15/11/2026

- Pedido `ER-LAB-20261114-005`, item `120/100`: 4 UN em aberto.
- NF fictícia `990001007`: 4 UN sem FAT.
- NF XML simulada `990001008`: 2 UN sem FAT.
- Total sem vínculo: **6 UN** para somente 4 UN no pedido.
- Esperado: `120/100 = NF_PENDENTE_CONCILIACAO`, não escrever `0/6`, nem `-2/6`, nem `4/0` como se os dados estivessem conciliados. A visão `NF - Em Trânsito` continua mostrando as 6 UN, de forma independente.
- O SKU `800/1000` e quaisquer outros SKUs cobertos **não** devem parar de sincronizar por causa dessa NF.

## Etapa de instalação e teste (somente TESTE)

1. Revisar o Pull Request e guardar backup do módulo `04_Saldos_Financeiro.gs` instalado; não substituir o arquivo `03` nem `05` nesta etapa.
2. Após instalar o módulo revisado no Apps Script da Consolidadora V3, executar **Painel Central > Saldos > Prévia da sincronização EuroRoma (TESTE)**. Verificar `pendenciasConciliacao`, `conciliacoesProvisorias`, `pendencias` e `linhasComMudanca`.
3. Esperado com o conjunto atual: uma pendência de conciliação para `120/100`, com 6 UN em transporte sem vínculo. Valores de F/G da linha gerenciada desse SKU devem ser limpos, nunca substituídos por números presumidos. A prévia é somente leitura.
4. Se a prévia estiver correta, executar a sincronização manual TESTE. O gatilho existente `f135SincronizacaoAgendada` continuará funcionando sem criar outro gatilho. Confira F/G e as notas de controle da linha; repita para validar idempotência.
5. Use os testes `node testes/sincronizacao-saldos.cjs` (21 verificações anteriores) e `node testes/conciliacao-transito.cjs` (15 novos cenários), além de **Diagnósticos > Verificar integridade** no Apps Script.

## Limites conhecidos

- A aba operacional `Saldo Fábrica` continua mostrando somente o saldo comprovado pelos movimentos FAT/REC; a projeção provisória existe apenas na sincronização da montagem. Reconciliar a atribuição de uma NF a um pedido exige operação e revisão adicionais no módulo 03/05.
- Uma NF sem vínculo que não cabe integralmente em um único pedido não é distribuída automaticamente entre pedidos.
- O total em transporte do indicador `Resumo` da montagem soma apenas SKUs cobertos/conciliados; mercadoria sem conciliação permanece detalhada em `NF - Em Trânsito` na V3 e não é adicionada ao indicador para evitar dupla contagem.
- Publicação comercial e envio financeiro externo continuam desligados.
