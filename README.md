# Consolidadora — referência V3.1.4 (TESTES LIVRES)

**Todos os dados e fluxos permanecem TESTES até o início explícito da operação real.** O nome técnico `PRODUCAO_ASSISTIDA` é mantido por compatibilidade com os registros e com as planilhas de fornecedores já configuradas.

**[Guia do modo TESTES LIVRES, gatilhos, XML fictício, sincronização F/G e arquivamento](docs/MODO_TESTES_LIVRES_V314.md)** — descrição completa das liberações e testes.

O código da main agora permite importar pedidos e XMLs, homologar, faturar, receber e transmitir os saldos F/G para as montagens. O ciclo único F135 pode ser executado ou instalado pelo Painel; o **gatilho não é instalado automaticamente ao atualizar os scripts**. O arquivamento mensal de XMLs está preparado no módulo opcional 07, que precisa ser instalado separadamente para ter botões próprios.

A importação de documentos fictícios exige marcadores explícitos CEV3 sem validade fiscal; o código mantém validação de origem, quantidades, confirmação, idempotência e prevenção de duplicação. **Nenhuma integração de envio financeiro externo foi reintroduzida.** A fila é apenas consultada na origem pela planilha financeira.

Os [botões e caminhos da V3.1.3](docs/PAINEL_CENTRAL_V313_BOTOES_E_SALDOS.md) permanecem e receberam controles de automação/arquivamento adicionais na V3.1.4.

A atualização no GitHub **não substitui automaticamente** os projetos Apps Script nem altera dados da Consolidadora. Instalar os seis módulos centrais e, se desejado, o opcional 07; então executar `diagnosticarConsolidadoraV3()` e `testarRegrasConsolidadoraV3()`. O resultado esperado é V3.1.4 e 46/46 testes em memória.


---

## Histórico de desenvolvimento — V3.1.2 / V3.0.5 LAB e implantação inicial

_O texto abaixo foi preservado como registro histórico e não substitui o estado atual V3.1.2._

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
- O retorno do gatilho contém `xmlsAuto`, `xmlsImportadosPeloGatilho` e `saldosLab`. Se a projeção de trânsito falhar após um XML ser gravado, use a manutenção **Recalcular trânsito NF** e confira os logs.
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
