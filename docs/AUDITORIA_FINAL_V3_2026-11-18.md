# Auditoria final da Consolidadora V3 — 18/11/2026

**Versão examinada:** V3.0.5 de `main`, com os seis módulos de `pacote/`.  
**Status:** **LAB validado no fluxo principal; PRODUÇÃO AINDA NÃO LIBERADA**.  
**Escopo desta revisão:** leitura de código e evidências existentes, execução de testes simulados isolados e preparação de critérios de liberação. Não houve mudanças em Apps Script, planilhas, gatilhos nem dados.

> Todos os pedidos, XMLs, saldos, recebimentos e filas já registrados pertencem ao ambiente **TESTE**. Não se deve migrar os registros fictícios para produção.

## 1. Decisões do processo preservadas

- O pedido nasce na planilha do fornecedor e é importado do histórico pela Consolidadora.
- O pedido exige homologação explícita.
- XMLs da pasta autorizada são importados automaticamente pelo mesmo `f135SincronizacaoAgendada`.
- A interface **Notas e recebimentos** reúne a conferência/vínculo da NF e o recebimento; **não existe, nem deverá ser acrescentada, uma etapa manual separada de faturamento para o operador**.
- A contabilização interna `FAT` é um detalhe técnico da operação de vínculo/recebimento, não uma tarefa independente do usuário.
- Recebimentos físicos parciais ou integrais são confirmados; a fila financeira é apenas preparada no LAB e não é enviada externamente.
- A regra atual que pode deixar F/G em branco diante de NF sem vínculo permanece **inalterada por decisão do usuário**. A pendência é exibida na visão de NF em trânsito.

## 2. Evidências disponíveis — não repetir os ensaios já concluídos

| Componente | Evidência disponível | Classificação |
| --- | --- | --- |
| Importação de históricos EuroRoma/Círculo | Logs V3.0.4/V3.0.5 com duas fontes, idempotência e lotes importados | Demonstrado em LAB |
| Homologação | Confirmações de pedido e saldo em fábrica resultante | Demonstrado em LAB |
| XML automático | Círculo NF fictícia `990001017` importada; 11 arquivos reconhecidos como existentes, sem duplicatas | Demonstrado em LAB para Círculo |
| Recebimento | NF fictícia `990001017` integralmente recebida; outros ensaios parciais, integrais e duas NFs para um pedido | Demonstrado em LAB |
| F/G automático | `GATILHO_F135` e configuração da montagem atualizados depois do recebimento; resultados conferidos nas planilhas | Demonstrado em LAB |
| Financeiro | Fila da `990001017` em `SIMULAÇÃO - NÃO ENVIAR · CEV3` | Demonstrado em LAB |
| Testes internos | `testarRegrasConsolidadoraV3()` = 36/36 aprovados em 18/11/2026; 0 dados alterados | Teste em memória |
| Verificações negativas adicionais | 8 casos de vínculo (incluindo caso positivo) e rejeição do lock ocupado = **9/9** | Simulação isolada nesta auditoria; não é execução Apps Script real |

As nove verificações isoladas cobriram: vínculo normal; fornecedor divergente; código divergente; unidade divergente; NF anterior ao pedido; vínculo repetido; quantidade parcial incompatível; capacidade excedida do pedido; bloqueio de concorrência recusando a segunda operação. Nenhuma produziu escrita no Google Sheets.

**Distinção importante:** simulação de exceções em memória comprova lógica de guarda; não comprova tolerância a interrupção física no meio de uma gravação real.

## 3. Conferência estática de segurança

- `CE_CONFIG.AMBIENTE='TESTE'` e `PLANILHA_ID` e `PASTA_XML_ID` apontam ao LAB.
- `PUBLICAR_SALDOS=false` e `ENVIAR_FINANCEIRO=false`. A publicação e o envio externo não foram liberados.
- A rotina agendada tem três fases sob **um único `ScriptLock`**: importação de históricos, XMLs e saldos LAB.
- Importação automática: no máximo 20 candidatos por execução e pasta limitada a 200 arquivos; falhas de XML são relatadas individualmente.
- A gravação dos saldos nas montagens exige autorização explícita de destino e confere CNPJ, histórico, SKU, unidade, conteúdo anterior e propriedade das células.
- O importador rejeita DTD/ENTITY e, para NF-e não simulada, exige protocolo de autorização e correspondência básica da chave/documento. **Isso não equivale a consultar o estado fiscal atual na SEFAZ nem comprova ausência de cancelamento posterior.**

## 4. Fechamento dos gates G1–G5 e observações residuais G6–G7

| ID | Pendência | Relevância | Critério de fechamento |
| --- | --- | --- | --- |
| G1 | Importação de XML **autorizado real** em cópia controlada no LAB | **CONCLUÍDO NA IMPORTAÇÃO — 18/11/2026** | Duas NFs Círculo reais (2401213 e 2425043) copiadas para `Entrada`, importadas na V3 como XML autorizado, com 15 itens e trânsito sem recebimento; sem envio externo. Idempotência de execução seguinte ainda a conferir. [Detalhes](ARQUIVAMENTO_XML_MENSAL_OPCIONAL_V3.md) |
| G2 | Recuperação após interrupção no meio de uma operação | **ENCERRADO POR ACEITE DO RESPONSÁVEL — 19/11/2026** | 25 interrupções simuladas aprovadas (10 pedido, 5 XML, 7 REC, 3 projeções/fila); proteção XML PREPARADO confirmada. Ensaio de interrupção real no Apps Script **não realizado**; risco residual aceito nesta fase. [Evidência e ressalvas](G2_RECUPERACAO_INTERRUPCOES_V3.md) |
| G3 | Simultaneidade entre gatilho e confirmação manual | **ENCERRADO POR ACEITE DO RESPONSÁVEL — 19/11/2026** | Botões bloqueiam nova ação enquanto a interface opera; `LockService.getScriptLock()` na V3.0.5, com espera máxima de 30 s; recusa de lock ocupado aprovada em simulação. Execução concorrente real entre gatilho e painel **não realizada**; risco residual aceito nesta fase. |
| G4 | Identidade e ciclo de vida de XML na pasta | **ENCERRADO NA HOMOLOGAÇÃO FUNCIONAL — 19/11/2026 (aceite do responsável)** | 17 testes simulados aprovados; cinco cópias idênticas organizadas no Drive, preservando IDs e históricos. **Prévia atualizada executada no Apps Script às 11h03:** 10 XMLs, todos `MES_ABERTO`, 0 aptos, 0 conflitos, 0 arquivos movidos ou dados alterados. O **gatilho mensal não foi instalado nem testado**, e o módulo permanece `HABILITADO: false`; sua ativação e a robustez de ID/hash/limite 200 ficam na fase de implantação, não foram comprovadas. [Evidência](G4_MOVIMENTACAO_DUPLICADOS_2026-11-19.md) |
| G5 | Diagnóstico final da instalação após último recebimento | **CONCLUÍDO — 18/11/2026, 16h53 (BRT)** | `diagnosticarConsolidadoraV3()`: V3.0.5, `INTEGRIDADE_OK`, 0 erros, 0 avisos, nenhuma operação incompleta, apenas `f135SincronizacaoAgendada`; 0 dados alterados; saídas externas desativadas. Evidência: log fornecido pelo operador após os testes de recebimento. |
| G6 — observação complementar | Falha esporádica de `onOpen` reportada em captura | **A monitorar; não faz parte do fechamento dos gates G1–G5** | Abrir montagem/painel em nova sessão, ler erro exato se reincidir e verificar acesso ao menu |
| G7 — observação complementar | Ensaiar XML novo da EuroRoma pela automação V3.0.5 | **A acompanhar; não faz parte do fechamento dos gates G1–G5** | Conferir log de importação automática e idempotência oportunamente; o fluxo de pedidos/recebimentos da EuroRoma já passou em testes anteriores |

**Fechamento da homologação em 19/11/2026:** os gates **G1–G5 estão encerrados para o LAB**. G2 e G3 foram concluídos por aceite de riscos residuais, sem ensaios reais de falha/concorrência. G4 foi encerrado por aceite da validação funcional: SHA-256, organização dos duplicados e prévia real do módulo 07 confirmadas, **mas não a operação pelo gatilho mensal**. A habilitação do arquivamento, monitoramento de limites e rastreabilidade por ID/hash pertencem à implantação. **G6 (eventual falha `onOpen`) e G7 (XML EuroRoma novo pela automação) são observações adicionais ainda não resolvidas, e não devem ser declaradas testadas.** A segregação do ambiente e a aprovação para uso real permanecem pendentes.

**Sem alteração funcional nesta auditoria.** Esses pontos não autorizam abrir novas etapas manuais nem alterar F/G.

## 5. Cuidados de produção derivados diretamente do código

1. O núcleo atual **não roda em produção**: `AMBIENTE='TESTE'`, IDs de LAB, configurações e proteções específicas. Não basta trocar um único texto/flag para liberar o uso real.
2. Importação automática descarta arquivos já concluídos pela combinação de **nome + data da última modificação** comparada ao registro da NF. Substituições que preservem esses metadados podem exigir conferência/reimportação manual; não confundir com rastreabilidade por ID + hash do arquivo.
3. `ceLock_` usa um bloqueio por **projeto Apps Script**; não coordena necessariamente outros scripts, outras montagens ou edição manual direta. Deve existir apenas um gravador autorizado para cada fluxo.
4. A importação de um lote de XML não é transação atômica de banco de dados: falhas após alguma escrita exigem conferência de estados `PREPARADO/CONCLUIDO` e retomada.
5. O diagnóstico de gatilhos do Apps Script pode depender da conta proprietária; conferir agendamentos também no painel administrativo/conta de cada responsável.
6. O fluxo de XML/recebimento requer distinguir importação documental, vínculo do pedido e chegada física. `FAT` permanece interno; nunca acrescentar um botão de faturamento isolado.


### Fechamento do gate G5 — 18/11/2026, 16h53 (BRT)

A execução real, solicitada após os últimos recebimentos do LAB, retornou:

```json
{
  "versao": "3.0.5",
  "ambiente": "TESTE",
  "status": "INTEGRIDADE_OK",
  "totalErros": 0,
  "erros": [],
  "operacoesIncompletas": [],
  "totalAvisos": 0,
  "avisos": [],
  "gatilhos": ["f135SincronizacaoAgendada"],
  "publicacaoExterna": false,
  "envioFinanceiroExterno": false,
  "dadosAlterados": 0
}
```

Totais conferidos pelo relatório: 2 fornecedores; 18 lotes; 101 itens de pedidos; 18 revisões; 13 pedidos; 36 itens NF; 17 conferências; 40 movimentos; 13 saldos; 22 recebimentos; 16 filas; 19 NFs; 24 parcelas. **G5 encerrado no LAB**. Não é evidência de preparação da instalação PROD, nem substitui G1–G4.

## 6. Decisão da auditoria

- **GO para continuar testes controlados:** sim.
- **GO para preparar infraestrutura de produção sem ativá-la:** sim.
- **GO para operar com dados reais:** **não ainda**.

Os critérios e a sequência de implantação estão em [PLANO_IMPLANTACAO_PRODUCAO_V3.md](PLANO_IMPLANTACAO_PRODUCAO_V3.md). Não usar [REVISAO_V3_TESTE.md](REVISAO_V3_TESTE.md) como descrição do comportamento atual: esse arquivo documenta a revisão histórica V3.0.2, anterior ao XML automático e à atualização F/G pelo gatilho.
