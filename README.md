# Consolidadora — V3.1.4 (produção assistida)

O ciclo F135 sincroniza os históricos concluídos, importa novos XMLs fiscais autorizados e atualiza Saldo Fábrica e Em Transporte (F/G) nas montagens das fontes ativas cadastradas em Fornecedores. Homologação de pedidos, vínculos de NF e recebimento físico exigem confirmação no painel. Itens de NF sem SKU ativo ficam em trânsito para conferência e aparecem no diagnóstico de F/G.

Use **Pedidos** para homologar. Em **Notas e recebimentos**, selecione a NF e escolha entre **Vincular e registrar recebimento** e **Vincular NF sem recebimento**. Em **Saldos**, a **Prévia de cobertura e envio F/G** mostra a cobertura por fornecedor, as pendências e as alterações propostas. A gravação manual é confirmada no passo seguinte. Consulte o [guia do painel](docs/PAINEL_CENTRAL_V313_BOTOES_E_SALDOS.md) para localizar os controles.

| Rotina | Instalação no Apps Script vinculado | Frequência |
| --- | --- | --- |
| Ciclo F135 | `instalarSincronizacaoAutomaticaF13_5()` | A cada 15 minutos |
| Arquivamento fiscal, módulo 07 | `instalarGatilhoArquivamentoXmlMensalV3()` | Dia 1, a partir das 3h, horário de Brasília |

Execute `diagnosticarConsolidadoraV3()` e `testarRegrasConsolidadoraV3()` na Consolidadora. Gere `previaArquivamentoXmlMensalV3()` antes de instalar o acionador mensal. Essa rotina verifica importação oficial concluída, mês fechado, integridade e colisões no destino. A instalação dos módulos preserva os dados existentes e requer a atualização do projeto vinculado no Apps Script.

`MODO_TESTES_LIVRES`, `PERMITIR_XML_FICTICIO`, as rotinas de escrita LAB e a publicação comercial de saldos ficam desligados. As três etapas do F135 têm controles próprios no módulo 01. O [Financeiro](financeiro/laboratorio/README.md) importa a fila elegível com acionador próprio. A [importação fiscal em Python](integracoes/sefaz/README.md) usa a Entrada do Drive e a planilha incremental de produção quando o operador ativa as integrações. O [guia de modo de testes livres](docs/MODO_TESTES_LIVRES_V314.md) documenta a configuração anterior.

### Cancelar saldo de um pedido homologado

No painel **Pedidos**, selecione o pedido homologado. Preencha a coluna **Quantidade a cancelar** nas linhas desejadas. Informe o responsável, o motivo e a referência da confirmação do fornecedor uma vez para o lote inteiro. Confira a prévia e confirme. Use uma nova referência para outro cancelamento no mesmo pedido.

O cancelamento desconta apenas o saldo disponível para faturar, considerando as reservas de NFs com vínculo em preparação. Cada item recebe um movimento `CAN` sob a mesma referência, preservando o pedido original e as quantidades faturadas e recebidas. A redução aparece em **Saldo Fábrica** após a sincronização F/G.

---

## Histórico de desenvolvimento — V3.1.2 / V3.0.5 LAB e implantação inicial

_O texto abaixo foi preservado como registro histórico e não substitui o estado atual V3.1.4._

> **Branch de implantação assistida:** o pacote nesta branch é a **V3.1.2**. A fila financeira nasce na importação do XML e só é lida por outro sistema, sem envio pela Consolidadora. Consulte [contrato da fila financeira](docs/CONTRATO_FILA_FINANCEIRA_SOMENTE_LEITURA_V312.md). A descrição histórica V3.0.5 abaixo refere-se ao ambiente LAB e à branch `main`; nenhum Apps Script instalado foi atualizado por esta alteração.\n\n# Consolidadora V3

Projeto Google Apps Script de controle de pedidos, notas fiscais, recebimentos e saldos por fornecedor. A versão **V3.0.5** opera exclusivamente em **TESTE**.

| Pasta | Conteúdo |
| --- | --- |
| `pacote/` | Seis módulos obrigatórios da Consolidadora e um **sétimo opcional** de arquivamento mensal de XMLs, desativado por padrão |
| `pedidos/comum/` | Cinco módulos compartilhados pelas montagens EuroRoma e Círculo |
| `testes/` | Verificações locais com dados simulados |
| `docs/` | Roteiro da revisão e registros das etapas anteriores |

## Funcionamento do gatilho único

O pedido nasce na montagem do fornecedor e é salvo no histórico correspondente. A Consolidadora V3 usa **um único gatilho**, `f135SincronizacaoAgendada`, configurado para executar a cada **15 minutos**:

1. Importa pedidos dos históricos ativos (EuroRoma e Círculo).
2. Mantém os pedidos aguardando homologação explícita; importar não significa homologar.
3. Identifica e importa novos XMLs da pasta LAB, até **20 candidatos por execução**. Arquivos já importados e inalterados são ignorados.
4. Atualiza os saldos dos pedidos homologados e sincroniza F/G das montagens autorizadas em `Destinos - Saldos LAB`.
5. XML inválido ou duplicado é relatado individualmente; os demais documentos seguem. Se um destino de saldos falhar na prévia, nenhum destino recebe gravação automática.
6. Não atualiza indicadores de saldos quando F/G não mudaram.

O gatilho **importa XMLs**, mas **não homologa faturamentos, não confirma vínculos NF/pedido, não registra recebimentos e não envia dados ao financeiro externo**.

### XMLs, saldos e bloqueios

- Os XMLs são importados automaticamente pelo gatilho ou manualmente pelo botão **Importar XMLs** no painel central, mantendo as validações fiscais já existentes. FAT/REC continuam dependendo de conferência manual.
- O gatilho lê **somente** a pasta configurada em `PASTA_XML_ID` e não consulta a SEFAZ. Os documentos fictícios CEV3 devem manter os marcadores de simulação e ausência de autorização fiscal.
- A seleção utiliza nome do arquivo e horário de última modificação comparados com o registro da NF. Arquivos alterados após a importação são revalidados; uma substituição que preserve nome e data anterior pode exigir reimportação manual para auditoria.
- Dois arquivos com o mesmo nome são bloqueados, e a causa aparece em `xmlsAuto.bloqueados`. Documentos fiscais com mesma chave e conteúdo divergente são rejeitados pelo importador.
- Limites: **20** candidatos por execução e **200** arquivos XML na pasta. Pastas maiores precisam de arquivamento planejado. Se houver mais candidatos, o restante segue pendente para outra execução.
- O retorno do gatilho contém `xmlsAuto`, `xmlsImportadosPeloGatilho` e `saldosFG` (`saldosLab` também é retornado por compatibilidade). Se a projeção de trânsito falhar após um XML ser gravado, use a manutenção **Recalcular trânsito NF** e confira os logs.
- Após homologação, FAT ou REC registrados, a próxima execução do gatilho atualiza F/G, desde que os destinos passem nas validações.
- A sincronização manual **Saldos → Prévia de saldos — fornecedores autorizados (TESTE) → Sincronizar saldos LAB (F/G) — TESTE** permanece disponível para conferência e recuperação.
- `AMBIENTE='TESTE'`, `PUBLICAR_SALDOS=false` e `ENVIAR_FINANCEIRO=false` continuam obrigatórios.
- O mecanismo de escrita LAB só pode atuar em montagens autorizadas e valida CNPJ, histórico, SKU, unidade, marcadores de propriedade, fórmulas e alterações manuais.
- Nenhuma planilha da Consolidadora V2 é utilizada como destino ou fonte deste gatilho.

## Arquivamento opcional de XMLs — ainda não instalar

O arquivo [`pacote/07_Arquivamento_XML_Mensal_OPCIONAL.gs`](pacote/07_Arquivamento_XML_Mensal_OPCIONAL.gs) prepara o fechamento mensal por ano/mês, com pasta `Entrada` e raiz `XML Recebidos`. O usuário copiou uma versão anterior para executar prévias no Apps Script, mas **o arquivamento permanece desativado e sem gatilho mensal**. A árvore `2026` já foi conciliada. A versão atual verifica SHA-256 e chave NF-e **mesmo se os nomes forem diferentes**, permite arquivar cópias idênticas em `Duplicados/ANO/MM - Mês` e emite relatório detalhado, sem apagar arquivos. Em 19/11/2026 foram movidas **cinco cópias idênticas pelo Google Drive**, com os originais intactos. [Conferência da movimentação](docs/G4_MOVIMENTACAO_DUPLICADOS_2026-11-19.md). Consulte [as instruções e evidências do G1](docs/ARQUIVAMENTO_XML_MENSAL_OPCIONAL_V3.md).

## Testes locais

Execute na raiz, com Node.js:

```sh
node --test testes/*.cjs pedidos/comum/testes_unificados.cjs
```

Também há testes em memória do Apps Script, disponíveis pela função `testarRegrasConsolidadoraV3()`.

O teste de recuperação de falhas **G2**, com 25 pontos de interrupção injetada e retomada idempotente em dublês, está em [`testes/g2_recuperacao_interrupcao.test.cjs`](testes/g2_recuperacao_interrupcao.test.cjs). Consulte [os resultados e a pendência no Apps Script real](docs/G2_RECUPERACAO_INTERRUPCOES_V3.md).

## Atualização dos scripts instalados

Alterações no GitHub **não são sincronizadas automaticamente** com os projetos Apps Script instalados. Para ativar a V3.0.5, atualizar os módulos modificados na Consolidadora V3 e verificar a execução do gatilho `f135SincronizacaoAgendada` já existente. **Não instalar outro gatilho.**

Para o estado atual, consulte a [auditoria final da V3.0.5](docs/AUDITORIA_FINAL_V3_2026-11-18.md) e o [plano de implantação em produção](docs/PLANO_IMPLANTACAO_PRODUCAO_V3.md). O guia [REVISAO_V3_TESTE.md](docs/REVISAO_V3_TESTE.md) é um documento **histórico da V3.0.2** e não descreve a rotina automática atual.

## Teste de ponta a ponta após instalar a V3.0.5

1. Executar `testarRegrasConsolidadoraV3()` e `diagnosticarConsolidadoraV3()`.
2. Executar `f135SincronizacaoAgendada()` sem novos arquivos: esperar `xmlsAuto.resultado='SEM_ALTERACOES'` (ou documentos antigos a revalidar) e saldos `SEM_ALTERACOES`.
3. Criar **dois pedidos fictícios**, um por montagem (EuroRoma e Círculo); conferir importação automática para a V3. Homologar os pedidos manualmente.
4. Gerar **dois XMLs CEV3 sem validade fiscal**, um por fornecedor, e colocá-los na pasta LAB. Executar o mesmo gatilho; confirmar `xmlsAuto.nfsNovas=2` e ausência de bloqueios.
5. Conferir a NF e registrar o recebimento pela interface única **Notas e recebimentos**; o vínculo técnico FAT é feito internamente nessa mesma operação, **sem etapa manual separada de faturamento**. Validar F/G e reexecutar para confirmar idempotência (`nfsNovas=0`).
6. Testar XML inválido e arquivo duplicado em lote separado, sem alterar NFs já homologadas; remover os fixtures inválidos ao final.

**Não** criar segundo gatilho nem movimentar arquivos da V2.

## Antes de qualquer uso em produção

Esta V3.0.5 permanece **exclusivamente em TESTE**, com os destinos externos bloqueados. Os fluxos principais já foram demonstrados, mas o ambiente real exige **instalação segregada, dados iniciais reconciliados, limites/arquivamento de XMLs e aprovação dos gates de segurança**. Não ativar produção por simples troca das flags ou IDs do laboratório. Ver o [plano formal de implantação](docs/PLANO_IMPLANTACAO_PRODUCAO_V3.md).
