# Consolidadora V3.1 — Simulações integradas ao Painel Central

> Registro histórico da antiga aba **Simulações**. Para operar hoje, use **Pedidos**, **Notas e recebimentos** e **Saldos** conforme o [guia do painel](PAINEL_CENTRAL_V313_BOTOES_E_SALDOS.md). As instruções e os arquivos de instalação abaixo pertencem à versão histórica.

**Objetivo:** substituir a criação recorrente de scripts avulsos por uma área permanente de **Simulações** no Painel Central, sem mudar a arquitetura de seis módulos nem criar acionadores.

**Ambiente:** exclusivamente `TESTE`. Todas as planilhas, pedidos, NFs, movimentações e históricos deste projeto continuam sendo de teste. Nenhuma ação deste pacote autoriza operação real, publicação comercial ou envio financeiro externo.

## O que instalar

1. Faça um backup do código atual do projeto Apps Script da Consolidadora V3.1.
2. Substitua **somente o conteúdo do arquivo existente `05_Painel_Central.gs`** pelo arquivo de mesmo nome deste pacote. **Não crie outra cópia do 05**: o Apps Script não permite funções globais duplicadas.
3. Se você alterou o módulo 05 depois do pacote da Etapa 1.2, use `ALTERACOES_PAINEL_SIMULACOES.patch` para mesclar em vez de substituir cegamente.
4. **Não** altere `01_Configuracoes_Nucleo.gs`, `02_Pedidos.gs`, `03_Notas_Recebimentos.gs`, `04_Saldos_Financeiro.gs` ou `06_Diagnosticos.gs`. Preserve o ajuste do f135 que já está funcionando.
5. Salve, recarregue a planilha da Consolidadora e abra **Consolidadora > Abrir painel central > Simulações**.
6. Não instale os arquivos auxiliares `.txt` ou `.js` no Apps Script. Eles são apenas para conferência e testes locais.

## Ações disponíveis

| Ação no painel | O que faz | Rotinas usadas |
| --- | --- | --- |
| Criar pedido fictício | Escolhe fornecedor/SKU, grava no histórico configurado, indexa, sincroniza e homologa em TESTE | `ceSincronizar_`, `cePlanejarPedido_`, `ceAplicarPedido_` |
| Homologar pedido do histórico | Aprova por prévia um pedido de teste que já foi importado e não foi homologado | `cePreviaOperacao`, `ceConfirmarOperacao` (`PEDIDO`) |
| Criar NF fictícia | Prepara uma NF de teste com item/parcela e hash verificável, **sem FAT/REC** | `cePut_`, `ceRegistroNf_` |
| Faturar sem receber | Executa FAT e deixa o item em trânsito; não cria REC | `cePreviaOperacao`, `ceConfirmarOperacao` (`FATURAMENTO`) |
| Registrar recebimento | Permite receber parcialmente ou integralmente, com referência única | `cePreviaOperacao`, `ceConfirmarOperacao` (`RECEBIMENTO`) |
| Conferir saldos | Lê a posição dos pedidos homologados e consulta a prévia da sincronização EuroRoma | `ceSaldoPedido_`, `cePainelPreviaSincronizacaoSaldosTeste` |

**Limitação visual proposital:** os atalhos de FAT/REC do painel de simulações atendem **NFs fictícias com um único item e um único vínculo**. Para dividir entre vários pedidos ou múltiplos itens, continue usando a aba **Notas e recebimentos** do Painel Central. O núcleo de validação permanece o mesmo.

## Teste que já está preparado

O pedido fictício abaixo já existe no histórico de TESTES da EuroRoma e foi importado pela V3, mas ainda não foi homologado:

- Número do pedido: `ER-LAB-20261114-005`
- Lote V3: `EUROROMA|Pedido_2026-11-14_17-45-00`
- Produto: `120/100` — Natural Cru
- Quantidade: **4 UN**
- Histórico configurado na V3: `1XaoaRV8_UvGi9lG20onLyF5i1yxu_DNie0vSR54A35o`
- Montagem original EuroRoma: `1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU`

### Como concluir o teste de trânsito

1. **Simulações > Homologar pedido do histórico**: selecione `ER-LAB-20261114-005`, gere a prévia e confirme. Se ele não aparecer, clique antes em **Sincronizar pedidos do histórico**.
2. **Simulações > Criar NF fictícia**: escolha o novo pedido, quantidade `4`, preço unitário `12.50`, faça a prévia e confirme. A próxima NF fictícia deverá ser **990001007**, desde que nenhuma outra simulação tenha sido criada nesse intervalo. Registre o número gerado.
3. **Simulações > Faturar sem receber**: selecione essa NF, vincule ao pedido de 4 UN, marque a confirmação de documento fictício, gere a prévia e confirme. O resultado esperado é **fábrica 0 / transporte 4**.
4. Confira os saldos em **Simulações > Conferir saldos** e na planilha de montagem, depois da sincronização `f135`. Use também o botão manual de sincronização da aba Saldos se quiser verificar imediatamente.
5. **Simulações > Registrar recebimento**: selecione a NF, quantidade `4` para receber integralmente (ou menor para parcial), gere a prévia e confirme. Resultado final esperado: **fábrica 0 / transporte 0**.
6. Confira **Diagnósticos > Verificar integridade** e **Executar testes internos**.

## Segurança e manutenção

- O servidor verifica `CE_CONFIG.AMBIENTE === 'TESTE'`, `CE_CONFIG.PUBLICAR_SALDOS === false` e `CE_CONFIG.ENVIAR_FINANCEIRO === false` antes de permitir uma simulação.
- Pedido e NF passam por prévia/confirmação, verificação de código, unidade, CNPJ, saldo, datas e operador. O faturamento e o recebimento passam pelas **funções já homologadas** da V3.
- A rotina de simulação **não cria gatilhos** nem envia mensagens ou documentos fiscais.
- A criação da NF usa identificadores fictícios e registra ausência de autorização SEFAZ. Não é documento fiscal.
- Retentativas da criação de NF com a mesma prévia são tratadas para evitar duplicidade. A aprovação e os movimentos FAT/REC mantêm a proteção/idempotência do núcleo V3.
- Caso ocorra operação interrompida, use a opção **Retomar operações** e confira o diagnóstico antes de tentar uma nova operação.
- Depois da validação dessa área, é possível retirar arquivos temporários antigos `TESTE_NF_*.gs`, desde que não estejam mais sendo usados e um backup dos testes tenha sido feito.
- Para desfazer, restaure o backup do **05**. Nenhum outro módulo é substituído por este pacote.

## Validação realizada aqui

- Arquivo completo e JavaScript interno do painel validados sintaticamente via Node.
- **20/20 verificações locais** aprovadas, incluindo bloqueios de ambiente/quantidade, chave de NF com dígito verificador correto, hash de NF, persistência em mock, não duplicação por reexecução e token de confirmação.
- **Atenção:** os testes locais usam mocks. Eles não comprovam que o novo módulo foi executado no Apps Script remoto. A validação no seu projeto ocorre após a instalação e execução dos testes do painel.
