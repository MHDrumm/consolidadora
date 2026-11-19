# Fase 14.1 — Inventário, cópias LAB e pré-produção bloqueada

**Execução:** 19/11/2026. **Status:** cópias de segurança e Consolidadora estrutural concluídas; **migração dos quatro arquivos atuais ainda bloqueada pela verificação dos gatilhos instalados**. Produção **NÃO** liberada.

## Decisão do responsável

Reaproveitar **os IDs e a estrutura** dos dois arquivos de pedidos e seus históricos. Não reconstruir as quatro planilhas. Arquivar cópias completas do laboratório, separar os registros fictícios e preparar uma Consolidadora V3 nova e limpa. **Nenhum registro de teste deve migrar como dado real.**

## Cópias completas de laboratório verificadas no Google Drive

Pasta criada `LAB V3 — Congelamento 2026-11-19`:
`1-732Gn_bGcm13eQBc3kivDHqQuZggvP3`, dentro da pasta cedida pelo usuário `HistoricoDesenvolvimentoConsolidadora` (`1Hzlt5S4UjmkLg9KBP_9A8qUxfrfCUEJs`).

| Arquivo de origem | ID origem | ID cópia preservada |
| --- | --- | --- |
| Consolidadora V3 LAB | `15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0` | `1jV2EVTdKaclod2dm_MeQOoPzyL_q-JVL4Wa-4omkDh8` |
| Pedido EuroRoma | `1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU` | `1H0mUi1rIqS6LjSLyHMQAljX52EbvkcbJKlnCU4y9RNM` |
| Pedido Círculo | `17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0` | `1I0g_yYuxnJ7eRMqwOGnfWC43YLge_EGCaNMnztNR394` |
| Histórico EuroRoma | `1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY` | `1BGC1ym0B3NaloeNiZJ-KvdACRw785J57Ya6mLVnWbxk` |
| Histórico Círculo | `1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w` | `1IhhxBndNEyc9ZZfHoELfv8MEbXg8m82F5LdLthOTias` |
| Histórico EuroRoma alternativo da V3 F14, legado | `1XaoaRV8_UvGi9lG20onLyF5i1yxu_DNie0vSR54A35o` | `17ShktmbstRvUWL7L9Evi7FGoP3RMNmwgQ9dlnIVYUGY` |

O Drive confirmou as **seis cópias nativas** dentro da pasta. Os originais permaneceram com os mesmos IDs e nos diretórios anteriores. As cópias representam um **snapshot de conteúdo das planilhas**; scripts vinculados, versões efetivamente instaladas, acionadores e permissões operacionais ainda exigem inventário separado, pois a cópia do Drive não prova que esses objetos tenham sido capturados ou desativados.

## Consolidadora de pré-produção — estrutura limpa e sem conexões

Pasta criada: `PRE-PRODUÇÃO V3 — NÃO ATIVAR`, ID `1qiAIJdZmX6Eaa8kB7cTT9doO0NXAUraB`.

Arquivo copiado do LAB, **não o mesmo arquivo**, ID `1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA`, título `Consolidadora V3 — PRÉ-PRODUÇÃO ESTRUTURAL — BLOQUEADA`.

Foram preservadas as **15 abas** e suas linhas de cabeçalho, configurações visuais e validações da cópia. Foram apagados **somente na cópia de pré-produção** os conteúdos abaixo da primeira linha das 14 abas operacionais: `Conferência`, `Movimentações`, `Pedidos`, `Itens NF`, `Saldo Fábrica`, `Pedidos Fonte - Lotes`, `Pedidos Fonte - Itens`, `Recebimentos NF - Lotes`, `Financeiro - Fila`, `NF - Financeiro XML`, `NF - Parcelas XML`, `Homologação - Pedidos`, `NF - Em Trânsito`, `Destinos - Saldos LAB`. Verificação por leitura das linhas 1 a 3 confirmou cabeçalhos intactos e ausência de registros nessas 14 abas.

Na aba `Fornecedores`, permanecem as duas fichas básicas de Círculo e EuroRoma (nomes, CNPJ, identificadores e prefixos), mas ambas foram **desativadas**: `Ativo=Não`, `Fonte Pedidos Ativa=NÃO`; IDs de montagem e histórico (F/G) zerados; observação `PRÉ-PRODUÇÃO BLOQUEADA`. Não há destinos LAB autorizados na nova cópia.

**O arquivo NÃO pode ser executado como aplicativo**: a V3.0.5 no GitHub contém `CE_CONFIG.PLANILHA_ID` fixo no LAB, configurações e guardas `AMBIENTE='TESTE'` e referências de XMLs. É necessário criar uma instalação segregada de scripts e configurar os IDs de produção, sem ativar integrações externas. A presença e os gatilhos de um eventual script vinculado à cópia **não foram verificados**, portanto não abrir menus de operação nem executar funções nesse arquivo antes da revisão técnica.

## Arquivos de pedidos/históricos originais — preservados, NÃO limpos ainda

A inspeção do conteúdo e das configurações confirmou:

- Montagem **EuroRoma**: `Configurações!B17` ainda aponta ao ID da V3 LAB; `B21` indica `AUTORIZADA TESTE`, `B22` guarda referência ao histórico alternativo da V3; a montagem tem catálogo e fórmulas de contagem/saldo/pedido que não devem ser eliminados.
- Montagem **Círculo**: `Configurações!B17` ainda aponta à V3 LAB; `B21` indica `AUTORIZADA TESTE`; catálogo grande e abas auxiliares, inclusive algumas ocultas, precisam ser preservadas.
- Histórico **EuroRoma**: `Índice` com 3 registros fictícios, 3 abas `Pedido_...`, além de `Controle - Numeração` com reservas de teste.
- Histórico **Círculo**: `Índice` com 6 registros fictícios, 6 abas `Pedido_...`, além de `Controle - Numeração` com reservas de teste.
- O LAB principal permanece com registros reais usados como **fixtures** e simulados, e há evidência anterior de um gatilho `f135SincronizacaoAgendada` de 15 minutos. Não é possível confirmar ou desligar os gatilhos instalados diretamente com as ferramentas aqui conectadas. **Não apagar o histórico original enquanto houver uma integração que possa repovoá-lo ou tentar reimportá-lo.**

## Atualização da Fase 14.2 — limpeza dos dois históricos de pedidos em 19/11/2026

O responsável informou ter **excluído o gatilho de 15 minutos da Consolidadora** e confirmado que os arquivos de pedidos possuem apenas gatilho interno por edição. A exclusão foi **informada pelo responsável, não validada diretamente no painel Apps Script** (sem acesso a acionadores por esta integração).

Após verificar os dois backups previamente realizados em `LAB V3 — Congelamento 2026-11-19` e confirmar a correspondência de conteúdo com os arquivos originais, executou-se em cada histórico original uma operação única de Sheets `batchUpdate`: limpar somente `userEnteredValue` do `Índice` a partir da linha 4 e do `Controle - Numeração` a partir da linha 2, e **excluir as abas `Pedido_...` fictícias**. Nenhuma aba de pedidos das montagens, nenhum script, gatilho, planilha LAB ou de pré-produção foi modificado.

| Histórico original (ID mantido) | Abas fictícias removidas | Abas mantidas | Backup com pedidos preservados |
| --- | ---: | --- | --- |
| EuroRoma `1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY` | **3** | `Índice`, `Controle - Numeração` | `1BGC1ym0B3NaloeNiZJ-KvdACRw785J57Ya6mLVnWbxk` |
| Círculo `1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w` | **6** | `Índice`, `Controle - Numeração` | `1IhhxBndNEyc9ZZfHoELfv8MEbXg8m82F5LdLthOTias` |

**Verificação posterior:** ambos os históricos ficaram com duas abas; os cabeçalhos de `Índice` (linhas 1–3) e de `Controle - Numeração` (linha 1), incluindo 6 e 12 colunas respectivamente, foram preservados, bem como a validação de status examinada no histórico EuroRoma. As linhas de dados conferidas ficaram vazias; os backups mantiveram 3 e 6 abas `Pedido_...`, respectivamente. A numeração está sem reservas, mas é necessário revisar sua política antes de emissão **real** para evitar reutilizar indevidamente números de documentos comerciais.

## Próximas ações obrigatórias para as montagens e a implantação

1. **Conferir os acionadores** no Apps Script: o proprietário informou que removeu `f135SincronizacaoAgendada` e que os arquivos de montagem só têm edição interna; verificar a ausência de outros acionadores e exportar sua configuração antes de preparar a virada. O assistente não alterou os acionadores.
2. Exportar o código **efetivamente instalado** e o manifesto de cada projeto, comparar com o GitHub e guardar o snapshot; copiar uma planilha não comprova o backup da instalação Apps Script.
3. **Concluído:** revalidados os backups; ambos os históricos originais foram limpos, com 9 abas `Pedido_...` removidas e reservas zeradas, mantendo cabeçalhos e validações. **Pendente:** política de numeração para a primeira emissão real.
4. **Fluxo confirmado no GitHub:** `f132AoEditarPedido` reserva no histórico; `salvarPedido()` grava no histórico; `ceSincronizar_()` da V3 importa **a partir do histórico**. A montagem **não envia o pedido diretamente à Consolidadora**. O campo `Configurações!B17` é usado no pacote comum de pedidos para diagnóstico F13.7 (leitura da V3), não para envio; `B21='AUTORIZADA TESTE'` é indicador textual, não habilitação de gatilho. Existe caminho reverso **separado** de saldos LAB, controlado na V3 por `CE_CONFIG` e pela aba `Destinos - Saldos LAB`: ele escrevia em `Pedido!F/G` e nos indicadores. Não remover `B17` indiscriminadamente nem alterar os IDs de histórico das montagens.
5. **Diagnóstico sem escrita em 19/11/2026:** as faixas `Pedido!I11:I310` (EuroRoma) e `Pedido!I11:I2294` (Círculo) estão sem quantidades preenchidas. Na EuroRoma, `Pedido!F/G` têm valores **apenas nas linhas 11, 45, 203** (3 pares); na Círculo, **1395, 1397, 1405** (3 pares). São registros com notas da sincronização LAB. A limpeza posterior deve eliminar somente esses seis pares e **suas notas de laboratório**, após checagem de valores/fórmulas; preservar a formatação e as validações de F/G. As colunas E/H, J:R e os cadastros contêm fórmulas/referências que não devem ser apagadas em bloco. Rever contagens nas abas por família antes de limpá-las.
6. Os indicadores de testes persistem em `Configurações!B18:B21` e `Resumo!B20:C25` em ambas as montagens. `Pedido!H2` tem data fixa de teste e `Pedido!D5` sequência 2; revisar e conciliar a política de numeração **antes** de modificar a data/seq. Ao preparar a instalação real, apontar a referência de diagnóstico B17 à nova V3 somente quando a configuração e os scripts da instalação segregada estiverem validados; os IDs das montagens e históricos podem ser mantidos, conforme decisão do responsável.
7. Estabelecer cadastros, pedidos abertos, NFs em trânsito e estoques físicos **reais** mediante conciliação. Executar a versão de pré-produção em isolamento antes da autorização formal para produção.

**Estado após a higienização:** seis backups originais preservados, mais dois snapshots imediatamente anteriores à limpeza F/G; Consolidadora de pré-produção estrutural limpa e bloqueada; **dois históricos limpos**, dois arquivos de montagem **higienizados exclusivamente nos resíduos de saldos LAB**, mantendo IDs, numeração, fórmulas e famílias. Gatilhos e código instalado não foram alterados nem auditados; produção ainda **NO-GO**. Nenhuma integração externa foi ativada.

## Fase 14.3 — Higienização seletiva das montagens (19/11/2026)

O responsável pediu para **manter a numeração como está** (prefixo, data, sequência e reserva pelo histórico) e **preservar as contagens das abas por família**, sem zerá-las. Conferidos valores e notas `CEV3|SALDOS_LAB|V1` e a ausência de fórmulas em todos os alvos.

**Snapshots adicionais do Google Drive**, dentro de `LAB V3 — Congelamento 2026-11-19`:

| Montagem | Backup imediatamente antes da limpeza |
| --- | --- |
| EuroRoma `1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU` | `1ljxIgggQ_2M1yEYXTh1F7c56CEMHUwphEDXj17lp5Wk` |
| Círculo `17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0` | `13xXKaOjVsc15bMcLj1bEmiQ4fQa4oeYftlzDSgN08XI` |

**Alterações em ambas as montagens, executadas pelo conector Google Sheets:**

- `Pedido!F:G` **somente** nas linhas EuroRoma **11, 45, 203** e Círculo **1395, 1397, 1405**: excluídos os valores numéricos (inclusive zeros de teste) e suas notas `CEV3|SALDOS_LAB|V1`; preservadas validações, formatos, fórmulas das colunas E/H e demais células.
- `Configurações!B18:C19`: apagados horários, cobertura e descrições antigas do LAB; `B20=NÃO` (origem ainda não homologada), `B21=DESATIVADA` (opção **válida do dropdown** existente). Atualizados os textos explicativos em `C16`, `C20` e `C21`.
- `Resumo!B20:C20`: agora indica **AGUARDANDO CONFIGURAÇÃO**; `C21` atualizado para destacar a publicação externa desativada; `B22:C25` (datas e números de laboratório) ficou vazio. Rótulos da coluna A preservados; `B21=DESATIVADA (EXTERNA)` preservado.
- **Não tocados:** `Pedido!B5` (fórmula de numeração), `D5` (sequência 2), `H2` (data existente); `Pedido!I` já sem quantidades; todas as abas por família, contagens, cadastros, fórmulas e layout; `Configurações!B6:B7` (montagem/histórico), `B17` (ID LAB usado como referência diagnóstica provisória) e `B22` (histórico alternativo EuroRoma legado); scripts, triggers e tabelas da Consolidadora.
- **Pós-validação nos dois arquivos:** F/G integralmente vazias e sem notas; validação de números não negativos em F/G preservada, dropdown `B21` mantido, numeração e data intocadas, fórmulas E/H íntegras, `Pedido!I` vazio, `Resumo` sem antigos totais LAB.

**Importante:** `Configurações!B17` ainda contém o ID da Consolidadora LAB para fins diagnósticos; **não vincula automaticamente pedidos**. Revisar quando a nova Consolidadora estiver configurada. A limpeza de F/G não produz saldo inicial real, que deve ser conciliado posteriormente. O usuário informou ter removido o gatilho `f135SincronizacaoAgendada`; essa remoção não foi verificada diretamente via Apps Script.

