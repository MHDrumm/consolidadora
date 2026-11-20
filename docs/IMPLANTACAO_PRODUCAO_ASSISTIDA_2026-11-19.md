# Consolidadora V3 — implantação gradual em PRODUÇÃO ASSISTIDA

**Decisão atualizada:** 19/11/2026. Implantação gradual diretamente em produção, sem fase formal de pré-produção. O saldo pendente já conhecido **será lançado como pedido novo na montagem do fornecedor**, para percorrer o mesmo fluxo de todos os demais pedidos. **Não haverá cadastro, aba, processamento ou script de abertura de saldos separado.** Nenhum dado de teste anterior será migrado como registro real.

## Arquivos

| Papel | Identificador |
| --- | --- |
| Consolidadora V3 — PRODUÇÃO ASSISTIDA | `1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA` |
| Pasta da instalação | `1qiAIJdZmX6Eaa8kB7cTT9doO0NXAUraB` |
| Entrada de XMLs original (subpasta de XML Recebidos) | `1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF` |
| Backup de antes da conversão | `1b81y5-oL6LTnxrGJsi6VR8nzgNyzJZPmetVaBlxdzPw` |
| LAB original (preservar como teste) | `15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0` |

A planilha conserva **14 abas operacionais necessárias** ao fluxo V3, após a exclusão da aba vazia `Destinos - Saldos LAB` (usada apenas no laboratório). A aba adicional `Abertura - Saldos Pendentes` foi excluída (estava vazia). Em `Fornecedores`, EuroRoma e Círculo têm os pares reais de montagem/histórico, mas permanecem `Ativo=Não` e `Fonte Pedidos Ativa=NÃO` até configurar e conferir a instalação central.

## Revisão das 15 abas anteriores — decisão sobre cada uma

O código central carrega **13 tabelas obrigatórias** ao montar o contexto por `ceContexto_()`. Além delas, a projeção `NF - Em Trânsito` é atualizada e consultada pelo painel. **Uma aba era exclusiva da rotina de saldos LAB e não é necessária em produção.**

| Aba | Uso no fluxo | Decisão |
| --- | --- | --- |
| `Fornecedores` | Cadastro e autorização das fontes | **Manter** |
| `Pedidos Fonte - Lotes` | Lotes do histórico importado | **Manter** |
| `Pedidos Fonte - Itens` | Itens brutos e conferência do histórico | **Manter** |
| `Homologação - Pedidos` | Revisão e aprovação antes de gerar pedidos gerenciados | **Manter** |
| `Pedidos` | Itens de pedidos homologados | **Manter** |
| `NF - Financeiro XML` | Identidade, totais e metadados fiscais das NFs | **Manter** |
| `Itens NF` | Produtos e quantidades de cada XML | **Manter** |
| `NF - Parcelas XML` | Vencimentos e valores da NF | **Manter** |
| `Conferência` | Vínculo de cada item NF com item de pedido | **Manter** |
| `Movimentações` | Movimentos de faturamento e recebimento (FAT/REC) | **Manter** |
| `Recebimentos NF - Lotes` | Confirmações físicas de recebimento, inclusive parciais | **Manter** |
| `Saldo Fábrica` | Projeção do saldo por item de pedido | **Manter** |
| `NF - Em Trânsito` | Projeção dos itens faturados ainda não recebidos | **Manter** |
| `Financeiro - Fila` | Registro de conciliação interno disponível para leitura por outro sistema; a Consolidadora não envia | **Manter** |
| `Destinos - Saldos LAB` | Autorizar gravação de F/G nas montagens do laboratório | **Removida**, vazia, sem uso na produção |

Os controles de sincronização LAB foram ocultados no painel quando `AMBIENTE='PRODUCAO'`. A rotina LAB segue com trava no servidor, de modo que excluir a aba de destinos não ativa nem permite gravação externa. Manter as outras 14 evita redesenhar o fluxo e perder trilha de auditoria só para reduzir o número de abas.

## Pasta de entrada de XML e testes já existentes

A pasta original `XML Recebidos` tem ID `19bTKlyYiWpedZvyq4ufA4Ou1-BZpNPck`, com a subpasta **Entrada** `1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF`. O importador V3 lê **somente arquivos .xml diretamente dentro da Entrada**, não suas subpastas. A branch de produção assistida voltou a usar exatamente esse ID.

Foram preservados **10 XMLs de simulação**: estavam diretamente em `Entrada` e foram **movidos** (sem exclusão e sem troca de IDs) para a subpasta já existente `SIMULACOES_XML_CEV3_AGUARDANDO_IMPORTADOR`, ID `1rRcySfM2kWbhDSroSNTxClKheXDMGKm9`. A raiz direta `Entrada` ficou sem .xml e pronta para documentos autorizados futuros. A pasta nova `1ytOZyuA2pvT70YbL0RThT1CE3sthU9XK` está vazia e **não é mais usada pelo código**.

**Importante:** a pasta Entrada original também estava configurada no LAB. O perfil de produção rejeita XMLs de simulação, mas, por compartilhar a mesma pasta, não se deve voltar a colocar XMLs fictícios diretamente nela durante a operação real. O módulo opcional de arquivamento mensal permanece **desabilitado** e não instalamos nenhum gatilho.

## Regra única de entrada de saldos pendentes

1. Preparar **um pedido novo** na planilha de montagem do fornecedor, utilizando as quantidades conhecidas de saldo pendente.
2. Guardar no documento/observação do pedido uma identificação clara de que representa **saldo pendente preexistente informado pelo fornecedor**, para não confundir com solicitação adicional de mercadoria. A numeração é a numeração normal de pedidos, sem identificação fictícia; não se cria segundo processo.
3. Usar a rotina habitual de **salvar pedido no histórico**; a Consolidadora importa **a partir do histórico**, nunca diretamente da montagem.
4. Sincronizar **manualmente** o histórico na Consolidadora, conferir SKU, unidade, fornecedor e quantidades, e homologar o pedido.
5. Quando chegar uma NF do fluxo assistido, colocá-la na pasta de entrada configurada, importar manualmente e conferir sua situação fiscal. Na V3.1.1, a importação já cria a fila financeira interna (ou a marca pendente de cobrança, se faltarem dados). Vincular ao pedido e registrar recebimentos físicos parciais ou integrais separadamente; o envio financeiro externo permanece desativado.
6. O saldo será apurado por pedido e movimentações, sem uma segunda fonte de saldo inicial. Se surgir divergência, corrigir/conferir o pedido e seus vínculos; não duplicar o mesmo saldo.

**Sem outros pedidos ou previsões de faturamento:** o pedido novo de saldo conhecido será o primeiro ciclo real de validação, e as NFs serão verificadas quando chegarem. Não há prazo externo para concluir esse ciclo.

## Configuração e restrições do código

A branch `implantacao/producao-assistida-v3` prepara a instalação central para `PERFIL_INSTALACAO=PRODUCAO_ASSISTIDA`, `AMBIENTE=PRODUCAO`, `VERSAO=3.1.0`, com IDs exatos da planilha e pasta XML.

Permanecem desligados: `AUTORIZAR_GATILHO`, `IMPORTAR_XMLS_AUTOMATICO`, `GRAVAR_SALDOS_LAB`, `SINCRONIZAR_SALDOS_LAB_AUTOMATICO`, `PUBLICAR_SALDOS` .

O comando de sincronização manual importa **somente os históricos** sob lock; a importação de XML é acionada separadamente. Na produção não se aceitam XMLs de simulação CEV3; PDF/XLSX pertencem ao projeto Apps Script das montagens.

## Não repetir a homologação já executada

**Fluxos já demonstrados em TESTE no LAB:**
- Numeração/reserva F13.2 e gravação de pedidos no histórico; exemplo Círculo `CI-20261112-001`, PDF encontrado/reutilizado e histórico salvo.
- Pedido Círculo `CI-20261116-001`: numeração, PDF, histórico, limpeza da montagem, importação pela V3, homologação, faturamento/recebimento e atualização dos saldos em teste.
- Pedidos EuroRoma/Círculo homologados na V3 em 17/11/2026: `ER-20261117-001` e `CI-20261117-002`.
- **Importação de XMLs já exercitada com múltiplos arquivos** no laboratório, inclusive com integração de notas e itens; não será refeita a homologação genérica desse importador.
- O responsável confirmou que, hoje, os **únicos gatilhos ativos são os `onEdit` das planilhas de montagem**. É a configuração informada pelo responsável, não uma leitura independente dos acionadores via conector.

**Verificações ainda específicas da nova instalação — sem refazer tudo:**
- Confrontar apenas as versões realmente instaladas com o pacote revisado no GitHub, preservando os gatilhos `onEdit` existentes nas montagens e os menus. Não recriar gatilhos de sincronização.
- Confirmar se a versão efetivamente instalada habilita a geração PDF; no pacote comum ainda versionado no GitHub a exportação é bloqueada por flag.
- A geração **XLSX nova** tem implementação no repositório, mas não há teste funcional real de exportação registrado; realizar **somente se for usar XLSX já no início**.
- Executar o diagnóstico da nova Consolidadora (sem escrita); conferir 0 gatilhos de sincronização automatizada inicialmente, nenhuma fonte ativa sem liberação.
- O primeiro pedido de saldo pendente servirá como validação prática **da instalação de produção** e da importação manual. Não é necessário criar novos pedidos fictícios de homologação.

## Verificações desta revisão

A planilha foi editada preservando as 14 abas operacionais em uso; foram removidas a aba vazia de abertura e a aba vazia `Destinos - Saldos LAB`. As observações da aba `Fornecedores` foram atualizadas. O painel do código foi alterado para documentar o **pedido novo como único caminho**. As verificações em memória anteriores de sintaxe e segurança não substituem execução dos scripts instalados.

**Estado:** estrutura de produção preparada e branch em revisão; **nenhum pedido real, NF, saldo ou gatilho foi criado/ativado pelo assistente**. Manter fornecedores inativos até instalar a versão correta e conferir rapidamente os gatilhos.

## Adequação dos scripts de pedidos — EuroRoma e Círculo

Em 19/11/2026 os **cinco arquivos** de `pedidos/comum/` foram preparados para o perfil `PRODUCAO_ASSISTIDA` na branch `implantacao/producao-assistida-v3`.

- PDF e XLSX comerciais **habilitados no código versionado**. A emissão preserva a reserva F13.2 e a assinatura SHA-256; `salvarPedido()` **exige PDF já emitido e validado** em produção.
- A configuração do pacote valida fornecedor, CNPJ, montagem, histórico oficial, pasta comercial e o ID desta Consolidadora, bloqueando o LAB e pares cruzados.
- Os menus/diagnósticos agora refletem `PRODUCAO`. Inatividade deliberada de fornecedores durante implantação é pendência, não erro crítico. **Gatilho `f132AoEditarPedido` mantido**, sem alteração de rotina nem instalação de outro acionador.
- `Configurações!B17` das duas montagens aponta para a Consolidadora de produção; `B14` aponta para pastas de saída exclusivas (criadas vazias). `B16` continua `DESATIVADA`, `B20=NÃO`, `B21=DESATIVADA`; as configurações não disparam qualquer importação ou publicação.
- Pastas comerciais: EuroRoma `1M5y3UQKO8eGF9IfO-7qwrTzOsMch9Dr9`; Círculo `1Ah36Uhgsxl4BK_hDLkSVEy4nIfrJ1qEz`. PDFs e XLSX antigos de **teste** continuam no diretório anterior.
- A referência de **histórico V3 alternativo LAB** em `Configurações!B22` da EuroRoma foi limpa; os históricos oficiais em `B7` foram preservados.
- Antes da produção, foram encontrados arquivos PDF e XLSX dos dois fornecedores (testes de novembro) na pasta anterior. Novos testes gerais de exportação não são necessários somente para repetir o que já foi comprovado.
- O pacote de pedidos passou em **14/14 verificações isoladas com dublês JS** e os cinco arquivos passaram em verificação sintática. O teste integral Node ainda não foi executado em runner Node nesta rodada.

**Limite da execução:** apenas GitHub + configurações das planilhas foram alterados. Os projetos Apps Script **instalados nas montagens não foram editados por conector** e precisam receber os cinco arquivos, conforme `pedidos/comum/README.md`, antes de usar as novas funções de exportação/salvamento.



## Atualização V3.1.1 — fila financeira na entrada do XML

A V3.1.1 introduziu a fila na importação; a V3.1.2 retirou o mecanismo de envio. O [contrato atual de leitura da fila](CONTRATO_FILA_FINANCEIRA_SOMENTE_LEITURA_V312.md) substitui o desenho de conexão externa. Nenhuma das mudanças foi aplicada aos Apps Scripts instalados nesta revisão.


## Atualização V3.1.2 — consumidor lê a própria fila

Nenhuma configuração ou função de envio financeiro permanece no pacote. A aba `Financeiro - Fila` é a origem consultada pelo outro sistema, com apoio das parcelas estruturadas em `NF - Parcelas XML`. Os cabeçalhos históricos `ID Envio`, `Status Envio`, `Destino` e `ID Lote Gatilho` são preservados exclusivamente por compatibilidade com a aba já criada; não configuram integração ou gatilho. Consulte o [contrato de leitura V3.1.2](CONTRATO_FILA_FINANCEIRA_SOMENTE_LEITURA_V312.md).
