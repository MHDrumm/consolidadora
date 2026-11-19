# Módulo opcional 07 — Arquivamento mensal dos XMLs

**Estado:** módulo 07 está instalado manualmente em versão anterior para prévias, mas a versão nova no GitHub **não é sincronizada com o Apps Script**. Arquivamento mensal permanece **DESATIVADO** (`HABILITADO: false`) e **SEM GATILHO MENSAL**. Em 19/11/2026, cinco cópias idênticas foram **movidas diretamente pelo conector do Google Drive** para `Duplicados`, com IDs preservados, fora da execução do módulo. [Evidências](G4_MOVIMENTACAO_DUPLICADOS_2026-11-19.md).  
**Arquivo:** `pacote/07_Arquivamento_XML_Mensal_OPCIONAL.gs`.  
**Compatibilidade:** V3.0.5 de TESTE, junto com os módulos centrais da Consolidadora. Não faz parte dos seis módulos obrigatórios.

## Pastas reais verificadas em 18/11/2026

- Raiz correta: **XML Recebidos** — ID `19bTKlyYiWpedZvyq4ufA4Ou1-BZpNPck`.
- Subpasta usada pelo importador atual: **Entrada** — ID `1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF`.
- A renomeação para **Entrada** preservou o ID configurado em `CE_CONFIG.PASTA_XML_ID`.
- Na verificação inicial havia **duas pastas `2026`**; o usuário excluiu uma e uma nova listagem confirmou **uma única `2026`** na raiz. O módulo continua verificando duplicidade de ano/mês antes de mover.
- A função bloqueia destino de ano ou mês ambíguo. Para ano sem pasta, quando ativada, criará `ANO/MM - Mês` na mesma raiz, por exemplo `2027/01 - Janeiro`.

## Funcionamento desejado

1. **Prévia somente leitura:** `previaArquivamentoXmlMensalV3()`. A versão corrigida imprime no **Registro de execução** um resumo (`PREVIA_ARQUIVAMENTO_XML_MENSAL_V3`) com totais por situação, quantidade de aptos, lote planejado, token e confirmação explícita de **0 movimentações**, seguido de uma linha por XML (`arquivo`, `situacao`, `destino` e `motivo`). O Apps Script não exibe automaticamente o `return` de uma função executada no editor.
2. Inspeciona **somente arquivos soltos diretamente em Entrada**. Não percorre pastas antigas e não altera a sincronização de 15 minutos.
3. Analisa o XML pelo mesmo parser `ceLerXml_` da V3 e identifica competência pela **data de emissão da NF**, não por upload nem vencimento.
4. Confere na tabela de NFs se **a mesma chave, arquivo, hash do documento e hash fiscal** já estão importados como `CONCLUIDO` em TESTE.
5. Arquiva apenas **meses encerrados**. Compara os bytes SHA-256 e, em NF-e modelo 55, a **chave fiscal**, em todos os XMLs da pasta de mês histórico, independentemente do nome. Se encontrar cópia idêntica, classifica como `DUPLICADO_IDENTICO` e prevê mover **somente a cópia da Entrada** para `Duplicados/ANO/MM - Mês`. Se houver divergência no mesmo nome/chave, classifica `CONFLITO_CONTEUDO` e **não move**. Nunca exclui nem substitui o original.
6. Cria pastas de ano e mês **somente na execução habilitada**; nunca durante prévia.
7. Reconfere origem, data de modificação, hashes fiscais e **SHA-256 bruto**, além de comparar novamente o destino antes de `moveTo()`. Registra bloqueios individualmente e confere o novo pai.
8. Limites iniciais: examina no máximo **120** arquivos da Entrada, move no máximo **30**, inspeciona no máximo **350 itens por pasta mensal histórica ou de duplicados**. Ao superar limite de destino, bloqueia aquele arquivo; não assume que a comparação foi completa. O relatório sinaliza excedentes.
9. Relatório de fechamento mensal `RELATORIO_ARQUIVAMENTO_XML_MENSAL_V3`: total inspecionado, movidos para pastas canônicas, **duplicados movidos para Duplicados**, conflitos reais, bloqueados, aguardando importação, mês aberto, pendentes entre inspecionados, aptos restantes e `arquivosExcluidos: 0`. Cada XML recebe situação e destino. Reconfere original canônico antes de mover sua cópia.

## Atualização do relatório no Apps Script instalado manualmente

Se a prévia apresenta apenas **Execução iniciada / concluída**, o módulo 07 instalado está com a versão anterior, que retornava um objeto sem chamar `Logger.log()`. O arquivo do GitHub **não atualiza sozinho** o Apps Script: substituir somente a função `previaArquivamentoXmlMensalV3()` pelo código mais recente do módulo 07 e executar novamente. Agora o relatório aparece como linhas `Informação` no **Registro de execução**. A prévia continua sem criar pastas ou mover arquivos, mesmo com `HABILITADO: false`.

## Segurança e instalação posterior

A constante `HABILITADO: false` bloqueia toda movimentação. O módulo tem funções independentes e **não cria gatilho ao ser copiado**.

**Somente quando os ensaios restantes forem aprovados, em cópia do LAB e com autorização:**

1. Confirmar a árvore `2026` única (a duplicidade foi resolvida pelo usuário) e conferir as pastas de mês, sem perder XMLs.
2. **Atualizar o módulo 07 inteiro** no Apps Script quando for verificar a nova prévia com `Duplicados`: as mudanças afetam funções auxiliares, análise, confirmação e execução, não apenas a função de prévia. Manter os seis módulos originais e **`HABILITADO: false`**.
3. Executar `previaArquivamentoXmlMensalV3()`; validar candidatos e bloqueios. Essa função não altera Drive nem dados.
4. Testar em **cópia** usando `HABILITADO: true` e `confirmarArquivamentoXmlMensalV3({confirmado:true,token:...})`. O token deve ser obtido da prévia imediatamente anterior.
5. Conferir a criação de pastas, arquivos movidos, política de nome duplicado, retomada e execução concorrente do importador antes de ativar a rotina mensal.
6. Instalar explicitamente o gatilho separado via `instalarGatilhoArquivamentoXmlMensalV3()`. Função `arquivarXmlsMensalmenteV3`: dia 1 de cada mês, cerca das 3h no fuso `America/Sao_Paulo`.
7. **Atualizar o diagnóstico da V3 antes de adicionar esse gatilho**: `diagnosticarConsolidadoraV3()` atualmente considera qualquer gatilho diferente de `f135SincronizacaoAgendada` como aviso. Essa atualização será planejada na instalação; não foi feita agora.
8. Confirmar que gatilhos ativos sejam somente os permitidos e que nenhum fluxo externo tenha sido aberto.

**Importante:** o módulo ficou propositalmente restrito ao **ID do LAB** e ao `AMBIENTE='TESTE'`. Para produção será necessário desenvolvimento/revisão da configuração de ambiente. Não se deve substituir flags e IDs casualmente.

## Critérios de bloqueio

| Situação | Resultado |
| --- | --- |
| Não consta como NF importada e concluída | `AGUARDANDO_IMPORTACAO`, não move |
| NF do mês aberto | `MES_ABERTO`, não move |
| Ano ou mês com pastas duplicadas | `BLOQUEADO`, não move |
| Mesmo nome **ou bytes idênticos sob outro nome** no arquivo histórico | `DUPLICADO_IDENTICO`; cópia da Entrada é candidata a `Duplicados/ANO/MM - Mês` |
| Mesmo nome ou chave NF-e com conteúdo diferente no destino | `CONFLITO_CONTEUDO`; não move e exige conferência manual |
| Mesmo XML já registrado em `Duplicados` | `BLOQUEADO_DUPLICADOS`; não move nem sobrescreve |
| XML divergente, inválido ou modificado | `BLOQUEADO`, não move |
| Arquivamento desabilitado | Confirmação rejeitada, não move |
| Arquivo apto, pasta única e mês encerrado | Move na execução habilitada, mantendo o ID do Drive |

## G1 — XMLs autorizados da Círculo copiados para Entrada

Em 18/11/2026 foram **copiados** (sem remover os originais) dois XMLs fiscais modelo 55, `tpAmb=1`, `cStat=100`, com `infProt` e `nProt`, ambos emitidos pela Círculo, CNPJ `84043009000170`:

- **NF 2425043**, emissão **28/10/2026**, seis itens. Arquivo de origem: `2026-10-28_CIRCULO LTDA_2425043.xml`, na árvore histórica `2026 / 10 - Outubro`.
- **NF 2401213**, emissão **28/09/2026**, nove itens. Arquivo de origem: `2026-09-28_CIRCULO LTDA_2401213.xml`, na árvore histórica `2026 / 09 - Setembro`.

Antes das cópias, as chaves dessas NFs não constavam na aba `NF - Financeiro XML` da Consolidadora V3. Os XMLs tinham correspondência entre soma dos itens e `vProd`, e identificadores de autorização registrados. **O status 100 no XML comprova o conteúdo do documento arquivado, não a situação fiscal atual na SEFAZ.**

As cópias foram verificadas na **Entrada**, com IDs de Drive:
- NF 2425043: `18cVZj6qwzlXCvVZm75xwnGSz8qirK6v8`.
- NF 2401213: `16K5QNgc6E59dt8sKLT_GmgiHGunGTHId`.

**G1 — VALIDAÇÃO DE LEITURA E IMPORTAÇÃO APROVADA NO LAB.** Após as cópias, a V3 apresentou as duas NFs em `NF - Financeiro XML`, respectivamente com 9 e 6 itens (15 no total) em `Itens NF`. Os protocolos de autorização foram preservados; ambas ficaram com `PARCELAS CONFERIDAS` e os 15 itens em `NF - Em Trânsito`, recebidos 0, sem vínculo/recebimento automático. **Não foram executadas operações de homologação ou recebimento.** A prova de idempotência depende de uma execução posterior sem nova cópia, confirmando que os contadores não aumentaram; não foi reivindicada como concluída nesta data.

Esses são documentos fiscais reais **usados apenas como entrada de teste na Consolidadora LAB**. Não homologar automaticamente pedidos, não criar recebimento nem enviar à área financeira.

**Observação:** as cópias têm exatamente os mesmos nomes dos arquivos históricos. Quando o módulo mensal for futuramente habilitado, ele bloqueará arquivá-las sobre os arquivos originais já existentes; isso é intencional e evita duplicação.

## Validações de código

O módulo atualizado passou em **17 testes de lógica com dublês**, incluindo detecção de XML idêntico com nome diferente, conflito de chave com conteúdo divergente, criação de `Duplicados/ano/mês`, preservação de originais, relatório de movimentação, bloqueios e ausência de exclusões. **A execução do módulo novo dentro do Apps Script ainda não foi realizada.**

## Prévia registrada em 19/11/2026 (versão anterior)

O usuário executou duas prévias: a primeira identificou **4 colisões de nome, 10 arquivos no mês aberto e 1 apto**. A segunda, após atualização do SHA-256, confirmou **4 `DUPLICADO_IDENTICO`, 10 `MES_ABERTO`, 1 `APTO` e 0 conflitos**. Uma inspeção posterior dos bytes no Drive identificou que o arquivo `APTO` da Ecofibras já tinha original idêntico **com outro nome**. Assim, as **cinco cópias** foram verificadas e movidas manualmente pelo conector Drive para a árvore Duplicados em 19/11/2026. A nova versão do módulo também passou pela prévia real em **19/11/2026 às 11h03**: 10 XMLs de novembro classificados como `MES_ABERTO`, 0 aptos, 0 planejados, 0 conflitos, 0 movimentações e 0 alterações. A operação mensal pelo próprio módulo **não foi testada**. [Relatório](G4_MOVIMENTACAO_DUPLICADOS_2026-11-19.md).
