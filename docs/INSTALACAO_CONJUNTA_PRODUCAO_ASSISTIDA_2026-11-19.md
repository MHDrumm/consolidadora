# Instalação conjunta — Consolidadora V3 + Montagens EuroRoma e Círculo

Data da revisão: **19/11/2026**.
Branch de referência: [`implantacao/producao-assistida-v3`](https://github.com/MHDrumm/consolidadora/tree/implantacao/producao-assistida-v3).
PR: [#30](https://github.com/MHDrumm/consolidadora/pull/30) — **rascunho**; não copiar arquivos da `main` antiga por engano.

> **Não realizar instalações parciais misturando arquivos novos e antigos.** Há três projetos Apps Script **separados**: um vinculado à Consolidadora, um à montagem EuroRoma e um à montagem Círculo. Todos os dados e os testes anteriores permanecem classificados como testes até o início efetivo da operação. Nenhuma automação foi ativada por esta revisão.

## Inventário do pacote

### Projeto Apps Script da Consolidadora V3 (6 arquivos `.gs`)

Planilha: `1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA`.

Instalar os seis arquivos da pasta `pacote/` **no mesmo projeto Apps Script vinculado a essa planilha**:

1. `01_Configuracoes_Nucleo.gs`
2. `02_Pedidos.gs`
3. `03_Notas_Recebimentos.gs`
4. `04_Saldos_Financeiro.gs`
5. `05_Painel_Central.gs`
6. `06_Diagnosticos.gs`

**Não instalar** `07_Arquivamento_XML_Mensal_OPCIONAL.gs`: rotina antiga exclusiva de LAB, desativada; também não instalar os scripts de pedidos no projeto da Consolidadora.

Identidade da instalação:
- `CE_CONFIG.AMBIENTE='PRODUCAO'`, `PERFIL_INSTALACAO='PRODUCAO_ASSISTIDA'`.
- `CE_CONFIG.PLANILHA_ID='1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA'`.
- `CE_CONFIG.PASTA_XML_ID='1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF'` (a **Entrada original**, filha de `XML Recebidos`).
- Total: **14 abas**, com 13 tabelas e a projeção `NF - Em Trânsito`. `Destinos - Saldos LAB` e `Abertura - Saldos Pendentes` não existem nesta instalação.
- `AUTORIZAR_GATILHO`, `IMPORTAR_XMLS_AUTOMATICO`, `GRAVAR_SALDOS_LAB`, `SINCRONIZAR_SALDOS_LAB_AUTOMATICO`, `PUBLICAR_SALDOS` e `ENVIAR_FINANCEIRO` permanecem **false**. A Consolidadora **não** deverá ter gatilhos instaláveis.

### Cada projeto Apps Script de montagem (mesmos 5 arquivos `.gs`)

Instalar todos os cinco arquivos da pasta `pedidos/comum/` em **cada um** dos projetos de montagem:

1. `01_Config_Nucleo.gs`
2. `02_Numeracao_F132.gs`
3. `03_Pedido_PDF_Historico.gs`
4. `04_Menu_Diagnosticos.gs`
5. `05_Exportacao_XLSX.gs`

| Parâmetro | EuroRoma | Círculo |
| --- | --- | --- |
| Montagem | `1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU` | `17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0` |
| Histórico de pedidos | `1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY` | `1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w` |
| Prefixo de numeração | `ER` | `CI` |
| Pasta PDF/XLSX | `1M5y3UQKO8eGF9IfO-7qwrTzOsMch9Dr9` | `1Ah36Uhgsxl4BK_hDLkSVEy4nIfrJ1qEz` |
| Faixa `Pedido!I` | linhas 11 a 310 | linhas 11 a 2294 |
| Central em `Configurações!B17` | `1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA` | Idêntico |

**As duas abas `Configurações` já estão apontadas para estes destinos.** Os nomes comerciais dos fornecedores, históricos e catálogo de produtos não foram alterados.

Preservar os gatilhos **`onEdit` já instalados** nas montagens. A função esperada pelo pacote é `f132AoEditarPedido`; **um único acionador dessa função por projeto**, após verificar o nome efetivamente instalado. `onOpen` é simples e não precisa de um novo acionador instalável. Não executar `instalarReservaAutomaticaF13_2()` se o acionador correto já existe. Não instalar `f135SincronizacaoAgendada` na Consolidadora.

## Ordem recomendada de instalação (sem dados reais)

1. **Backup dos três projetos Apps Script instalados**, anotando os nomes das funções e a lista atual de acionadores. Não alterar planilhas de pedidos e históricos durante a atualização.
2. **Consolidadora primeiro:** substituir **todos** os módulos do projeto central pelos seis módulos da branch. Excluir/arquivar arquivos legados que dupliquem símbolos globais `CE_CONFIG`, `onOpen` ou `ce...`. Salvar e recarregar a planilha.
3. Executar no editor central **somente** `diagnosticarConsolidadoraV3()` e `testarRegrasConsolidadoraV3()`. Referência esperada: **38/38 testes internos em memória**, 0 gatilhos da central, fontes inativas e nenhuma alteração de dados. Não rodar `f135` ou comandos de importação durante a instalação.
4. **EuroRoma:** substituir o motor antigo pelos cinco módulos de `pedidos/comum`; não deixar segundo `onOpen`, `gerarPDF`, `salvarPedido` ou `f132AoEditarPedido`. Não reinstalar gatilho sem constatar necessidade.
5. Executar **somente leitura** `diagnosticarGatilhosPedidosUnificados()`, `diagnosticarNumeracaoPedidoF13_2()` e `diagnosticarMultifornecedorF13_7()`. O diagnóstico pode retornar fonte central **inativa por opção**, classificada como pendência durante a preparação.
6. Repetir os passos 4–5 na **Círculo**. Conferir que cada menu mostra `Exportar PDF`, `Exportar Excel (XLSX)`, `Exportar PDF + Excel` e `Salvar pedido no histórico`.
7. **Somente quando decidir iniciar o uso real**, habilitar o fornecedor escolhido na aba `Fornecedores` da central: **coluna D (`Ativo`) = `Sim`** e **coluna K (`Fonte Pedidos Ativa`) = `SIM`**. O modo permanece `SOMENTE PREPARAÇÃO`; não há outro acionador. Habilitar um fornecedor por vez.
8. O primeiro saldo pendente conhecido será registrado como **pedido novo na montagem** e salvo no histórico oficial, com **PDF interno emitido e conferido**, sem enviá-lo como uma segunda compra ao fornecedor. Depois, **sincronizar manualmente** os históricos pelo painel central, homologar explicitamente e verificar os saldos. Quando chegar a NF autorizada verdadeira (`tpAmb=1`), importá-la da Entrada original e registrar os recebimentos físicos.

## Contratos revisados entre os dois motores

- `salvarPedido()` escreve em histórico `Pedido_YYYY-MM-DD_HH-mm-ss`, cabeçalho `A:J`, metadados do número em `L1:M1`, índice do pedido e marcador `U1=CEV3|HISTORICO|CONCLUIDO`. A Consolidadora **não importa** histórico em preparação nem, em produção, histórico sem esse marcador.
- `salvarPedido()` na produção exige arquivo PDF com nome/número e hash do conteúdo comercial iguais ao pedido; não há atalho de salvamento em modo de teste. XLSX não substitui o PDF obrigatório.
- `ceSincronizar_` lê unicamente o histórico da fonte autorizada, valida o código, a unidade e a referência no Índice; **não lê a montagem como fonte direta de pedidos**.
- `cePlanejarPedido_` exige homologação humana. `ceLerXml_` exige NF-e fiscal aprovada; na produção rejeita XML CEV3 e XML de **homologação SEFAZ (`tpAmb=2`)**.
- Recalcular o saldo na central não publica F/G nas montagens nem envia valores ao financeiro externo.
- XMLs simulados antigos foram preservados em subpasta; a Entrada direta não é usada para dados de teste quando houver operação real.

## Testes e limitações

- Seis módulos centrais + cinco módulos dos pedidos: **11/11 verificações de sintaxe JS aprovadas**.
- Suite central `testarRegrasConsolidadoraV3()`: **38/38 em memória**, sem escrever dados, utilizando serviços simulados.
- Validações isoladas já executadas nos pedidos: **14/14**.
- Novo teste integrado de contrato: `node --test testes/contrato-integrado-pedidos-v3-producao.test.cjs`, disponibilizado no repositório para executar em checkout local.
- Cabeçalhos e configurações das três planilhas foram conferidos no Google Sheets.
- **Não foram executadas instalações, exportações de novos pedidos, NFs reais nem gatilhos nesta revisão.** A suíte integrada Node precisa ser executada em um checkout antes da instalação ou como diagnóstico adicional. As verificações não substituem a execução dentro do Apps Script.

**Condição de prontidão:** após os scripts serem instalados, os diagnósticos estarem corretos, os acionadores preservados e o fornecedor ser habilitado deliberadamente, a primeira operação conhecida deverá validar o conjunto. Evitar repetir os testes antigos com pedidos fictícios dentro da estrutura de produção.
