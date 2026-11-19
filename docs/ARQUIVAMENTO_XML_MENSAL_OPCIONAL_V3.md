# Módulo opcional 07 — Arquivamento mensal dos XMLs

**Estado:** CÓDIGO PREPARADO, **NÃO INSTALADO, NÃO HABILITADO E SEM GATILHO**.  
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
5. Arquiva apenas **meses encerrados** e apenas quando não houver ambiguidade de pasta nem arquivo com mesmo nome no destino. NF com recebimento pendente também pode ser arquivada, pois sua rastreabilidade está na V3.
6. Cria pastas de ano e mês **somente na execução habilitada**; nunca durante prévia.
7. Reconfere origem, data de modificação e hashes antes de `moveTo()`. Registra bloqueios individualmente e confere o novo pai.
8. Limites iniciais: examina no máximo **120** arquivos por execução; move no máximo **30**. Quando houver excedente, há sinalização de restantes e inspeção incompleta; não há garantia de esvaziar Entrada em um único fechamento.

## Atualização do relatório no Apps Script instalado manualmente

Se a prévia apresenta apenas **Execução iniciada / concluída**, o módulo 07 instalado está com a versão anterior, que retornava um objeto sem chamar `Logger.log()`. O arquivo do GitHub **não atualiza sozinho** o Apps Script: substituir somente a função `previaArquivamentoXmlMensalV3()` pelo código mais recente do módulo 07 e executar novamente. Agora o relatório aparece como linhas `Informação` no **Registro de execução**. A prévia continua sem criar pastas ou mover arquivos, mesmo com `HABILITADO: false`.

## Segurança e instalação posterior

A constante `HABILITADO: false` bloqueia toda movimentação. O módulo tem funções independentes e **não cria gatilho ao ser copiado**.

**Somente quando os ensaios restantes forem aprovados, em cópia do LAB e com autorização:**

1. Resolver o destino ambíguo `2026` e conferir as pastas de mês, sem perder ou duplicar XMLs.
2. Instalar o módulo opcional no projeto de TESTE (como **sétimo arquivo**, mantendo os seis originais).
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
| Mesmo nome já presente na pasta destino | `DESTINO_JA_CONTEM_NOME`, não move |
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

O módulo passou em sete ensaios locais simulados: prévia sem escrita, bloqueio desabilitado, bloqueio de ano duplicado, XML não importado, mesmo nome no destino, mês aberto e movimentação controlada para destino único. **Esses ensaios não são execução no Apps Script real.**
