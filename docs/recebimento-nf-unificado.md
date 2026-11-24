# V3 / TESTE — recebimento de NF importada com vínculo ao pedido

> Registro histórico dos primeiros testes de recebimento. O fluxo atual está em **Notas e recebimentos** no [guia do painel](PAINEL_CENTRAL_V313_BOTOES_E_SALDOS.md).

**Escopo: ambiente de laboratório apenas. Nenhum fluxo está em produção.**

## Revisão antes de alterar

A melhoria de 13/11 já introduziu `FLUXO_NF`, com os modos `EM_TRANSITO` e `RECEBIDO_JUNTO`. O módulo 03 já executa `FAT` e `REC` na mesma confirmação de `RECEBIDO_JUNTO`, inclusive com recebimento parcial; o módulo 05 já expõe esse caminho em **Notas e recebimentos**. Não foi criado motor paralelo.

A atualização do módulo 04 (PR #2) preserva o trânsito automático a partir da importação e impede suposições quando o pedido é ambíguo/insuficiente. O movimento `FAT` do livro de movimentos ainda é necessário **internamente** para alocar NF ao pedido e calcular a projeção operacional. Ele não é um segundo trânsito e não precisa de confirmação manual isolada antes do recebimento físico.

## Mudanças desta revisão

- **03_Notas_Recebimentos.gs:** preflight antes de qualquer escrita em `ceAplicarFluxoNf_`: verifica modo, existência do plano de recebimento e eventual reutilização conflitante da referência. Mantém as funções FAT/REC e os protocolos anteriores intactos.
- **05_Painel_Central.gs:** o gerador legado de NF fictícia sem XML agora também atualiza imediatamente `NF - Em Trânsito` e deixa de orientar FAT manual; o atalho **Simulações > Receber NF importada / complementar** agora aceita uma NF simulada importada ainda sem FAT, com um único item e um único pedido compatível, e usa `FLUXO_NF` com `RECEBIDO_JUNTO`. O operador informa quantidade física recebida, referência, documento e conferência fiscal. Uma confirmação registra internamente FAT total vinculado + REC apenas das unidades recebidas.
- Se a NF já tiver FAT confirmado, o atalho continua executando apenas `RECEBIMENTO`/REC, sem recriar FAT.
- Pedidos sugeridos são obtidos pelo motor existente `ceSugerirVinculosNf_` (desconta reservas de outros FAT). Sem capacidade compatível, não aparece o botão de confirmação.
- Vários itens, divisão entre pedidos e outras situações complexas permanecem na aba **Notas e recebimentos**, que já suporta múltiplos vínculos.
- Na aba **Saldos**, o último resultado de sincronização permanece visível ao recarregar o painel e oferece botão de copiar JSON; ao fechar o painel, esse registro visual se perde (o histórico permanente é o das planilhas e execuções Apps Script).
- A opção de vincular sem receber continua disponível no laboratório como recurso opcional, agora com explicação de que o trânsito por NF já existe desde a importação.

## Caso de teste já existente

Na V3, o pedido homologado `ER-LAB-20261114-005` tem 4 UN de EuroRoma `120/100`. A NF **990001007** tem 4 UN (simulação interna sem XML) e a **990001008** tem 2 UN (XML CEV3Simulacao); ambas constam no trânsito e ainda estavam sem vínculo antes desta revisão. A NF da Círculo **990001009** tem 1 UN, também sem vínculo.

**Teste sugerido após a instalação** (não executado remotamente nesta entrega):

1. Na instalação LAB, abra **Painel Central > Notas e recebimentos**, selecione a **990001008** (XML da EuroRoma) e escolha **Vincular e registrar recebimento**.
2. Selecione o pedido compatível `ER-LAB-20261114-005`, informe **1 UN recebida**, com referência exclusiva `REC-LAB-990001008-01`, documento de evidência e confirmação de situação fiscal de simulação.
3. Gere a prévia. Ela deve mostrar o vínculo integral da NF (**2 UN**) ao pedido e o primeiro recebimento **1 UN**; confirme **uma vez**.
4. Verifique a linha da NF na aba `NF - Em Trânsito`: 2 UN faturadas/vinculadas, 1 UN recebida, **1 UN em trânsito**. Verifique em `Movimentações` um FAT de 2 UN e REC de 1 UN. O pedido deve ficar com **2 UN na fábrica, 1 UN em transporte e 1 UN recebida**.
5. A NF 990001007 (4 UN) continuará sem vínculo e em trânsito, porque excederá o saldo disponível de 2 UN após o vínculo da 990001008. A conciliação do SKU ainda deve apontar pendência, sem publicar saldo presumido na montagem. Não forçar o vínculo.
6. Reabra o atalho da NF 990001008, agora para receber a **1 UN restante**; ele deve usar apenas `RECEBIMENTO`/REC. Confira que não criou um segundo FAT e que a fila financeira externa permanece bloqueada.
7. Execute **Diagnósticos > Verificar integridade** e **Saldos > Prévia de saldos — fornecedores autorizados (TESTE)**.

Para simular dois pedidos possíveis, produto divergente ou NF com vários itens, use a aba **Notas e recebimentos**. Não rode simultaneamente duas prévias como se ambas reservassem a mesma quantidade: o servidor verifica novamente o saldo dentro do lock na confirmação.

## Testes locais

Execute `node testes/recebimento-unificado.cjs` na raiz do repositório. Foram aprovadas 18 verificações locais cobrindo montagem da prévia, atalho sem FAT, recebimento parcial, caminho de REC já vinculado, bloqueios de vínculo, proteção contra segundo FAT, consistência do resultado e persistência visual do JSON. Esses testes em `vm` usam mocks e não substituem execução real no Apps Script.

## Implantação

Substituir somente os módulos **03 e 05** do Apps Script da V3 após revisar o PR. Preservar os módulos **01, 02, 04 e 06**, incluindo a conciliação do PR #2, e o gatilho existente `f135SincronizacaoAgendada`. Não habilitar publicação comercial nem envio financeiro. Executar a prévia antes de qualquer confirmação de recebimento.
