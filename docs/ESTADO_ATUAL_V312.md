# Estado de referência — Consolidadora V3.1.2

Atualizado em 20/11/2026. Documento de referência para a integração da candidata `integracao/candidata-main-20261120` à branch `main`.

## Situação dos dados

**TODOS os dados continuam sendo TESTES.** `AMBIENTE='PRODUCAO'` e `PERFIL_INSTALACAO='PRODUCAO_ASSISTIDA'` são perfis técnicos de segurança do software; não significam que os fluxos já estejam operando comercialmente. O GitHub não atualiza scripts vinculados às planilhas.

## Quatro instalações separadas

| Destino | Código-fonte nesta árvore | Instalação |
|---|---|---|
| Consolidadora V3.1.2 | `pacote/01_...` até `pacote/06_...` | Planilha central; sem acionadores instaláveis previstos |
| Montagem EuroRoma | `pedidos/comum/01_...` até `pedidos/comum/06_...` | Projeto vinculado à montagem EuroRoma |
| Montagem Círculo | `pedidos/comum/01_...` até `pedidos/comum/06_...` | Projeto vinculado à montagem Círculo |
| Financeiro de TESTE | `financeiro/laboratorio/01_...` até `04_...` | Projeto financeiro independente, com seus próprios gatilhos controlados |

Não misturar arquivos de projetos diferentes. O módulo opcional `pacote/07_Arquivamento_XML_Mensal_OPCIONAL.gs` não deve ser instalado na central assistida sem revisão própria.

## Contratos atuais

- Pedidos nascem **na montagem**, geram PDF comercial e, após validação, são salvos no histórico; a central **importa do histórico**, exige homologação explícita e não considera importar = homologar.
- O módulo `pedidos/comum/06_Estrutura_Multifornecedor.gs` reconstrói contagens e montagem a partir de `Cadastro!A:M` com SKU e família; rejeita layouts antigos sem SKU ou com contagens incompatíveis, sem apagar contagens preenchidas.
- A exportação XLSX preserva o logotipo **como imagem sobre as células**. A rotina de salvamento do pedido continua dependente do PDF e da reserva de número.
- A importação de XML de NF autorizada prepara a `Financeiro - Fila` imediatamente, sem aguardar recebimento físico; o sistema financeiro externo **consulta** a fila. A central não envia dados a outro sistema.
- A Consolidadora assistida mantém desabilitados gatilhos de importação automática, publicação de saldos nas montagens, envio financeiro externo e atualização automática F/G.
- O financeiro de TESTE contém módulos de fila, importação diária, transferências/arquivamento e provisões. Conciliação bancária real está fora do escopo.

## Testes de regressão

A GitHub Action em `.github/workflows/regressao-v3.yml` executa verificação de sintaxe dos arquivos Apps Script, testes offline Node V3.1.2 e testes Python isolados de SEFAZ/Drive com objetos falsos.

Os seguintes testes são **históricos de LAB V3.0.5**; dependem de gatilhos LAB e publicação F/G que estão intencionalmente bloqueados no perfil assistido, portanto não fazem parte do gate atual:
`testes/conciliacao-transito.cjs`, `testes/revisao-v3.cjs`, `testes/sincronizacao-saldos.cjs`, `testes/status-parcial.cjs` e `testes/teste_saldos_lab_multifornecedor.cjs`.
Eles foram preservados para consulta e eventual adaptação para um checkout LAB isolado. A execução indiscriminada de `node --test testes/*.cjs` *não* é o critério de aceite da V3.1.2.

A aprovação do CI não substitui conferir cada Apps Script vinculado, acionadores, abas existentes e dados já registrados. **Nenhuma migração, gatilho, XML ou planilha deve ser alterada apenas por esta promoção da main.**

## Próximo passo de desenvolvimento

Após promover a candidata, novas alterações devem sair de `main`, entrar por PR pequeno e passar pela mesma suíte. Não usar os branches antigos de LAB e financeiro como novas bases de desenvolvimento.
