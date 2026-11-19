# Plano de implantação da Consolidadora V3 em produção

**Preparado:** 18/11/2026. **Situação:** planejamento; **produção não criada nem ativada** nesta etapa.  
**Referência:** [Auditoria final da V3.0.5](AUDITORIA_FINAL_V3_2026-11-18.md).

## Princípio de segurança

O ambiente atual da Consolidadora e das montagens **é laboratório**. Nenhum pedido, XML fictício, lote, movimento, recebimento, saldo ou fila financeira de teste deve se tornar movimentação real por simples mudança de configuração. A V2 não deve ser alterada ou reaproveitada inadvertidamente.

**Fluxo de operação a preservar:**

`Planilha do fornecedor → Histórico → Pedido importado → Homologação → XML importado automaticamente → Conferência/vínculo + recebimento na mesma interface → Saldos e fila financeira`.

O registro técnico FAT pode continuar existindo como parte do vínculo da NF; **não adicionar etapa manual separada de faturamento**. A regra F/G de NF pendente de conciliação permanece como está.

## Fase A — congelar e documentar o LAB

- [x] Rodar `diagnosticarConsolidadoraV3()` após os últimos recebimentos. **Aprovado em 18/11/2026 às 16h53 (BRT)**: V3.0.5, `INTEGRIDADE_OK`, 0 erros, 0 avisos, 0 operações incompletas, único gatilho `f135SincronizacaoAgendada`, externas desligadas, 0 dados alterados. Registro e totais em [Auditoria final](AUDITORIA_FINAL_V3_2026-11-18.md#fechamento-do-gate-g5--18112026-16h53-brt).
- [ ] Registrar versão GitHub, versões dos seis módulos da Consolidadora e dos cinco módulos comuns das montagens; guardar exportação do projeto Apps Script + manifesto.
- [ ] Inventariar, por conta proprietária, gatilhos, responsáveis, permissões e destinos de escrita; revisar ocorrência de falha `onOpen`.
- [ ] **Acionadores e montagens pendentes:** o responsável informou ter excluído `f135SincronizacaoAgendada` e que as montagens somente usam gatilhos de edição interna. Os **dois históricos já foram limpos** em 19/11/2026, após backup. `Configurações!B17/B21` das montagens ainda apontam/autorizam saldos do LAB; confirmar os acionadores no Apps Script e preparar isolamento antes de limpar ou reconfigurar as duas montagens. [Evidências F14.1](F14_1_INVENTARIO_E_PREPARACAO_SEGREGADA_2026-11-19.md).
- [x] Criadas e verificadas **seis cópias LAB** em `HistoricoDesenvolvimentoConsolidadora/LAB V3 — Congelamento 2026-11-19`, incluindo os dois pedidos, os dois históricos, o histórico EuroRoma alternativo e a Consolidadora V3. **Ainda pendentes:** inventário de outros recursos auxiliares, exportação dos códigos efetivamente instalados/manifestos, acionadores por conta e preservação formal da pasta XML. [Inventário F14.1](F14_1_INVENTARIO_E_PREPARACAO_SEGREGADA_2026-11-19.md).
- [x] G1 validado no LAB; G2 e G3 encerrados por aceite expresso do responsável em 19/11/2026, com riscos residuais documentados (sem ensaios práticos adicionais).
- [x] **G4 encerrado na homologação funcional por aceite do responsável em 19/11/2026:** 17 testes simulados, cinco cópias movidas diretamente no Drive, e prévia atualizada do Apps Script às 11h03 com 10 XMLs classificados `MES_ABERTO`, 0 movimentações ou alterações. **Não é validação da execução do gatilho mensal**, que permanece para a implantação. [Evidência](G4_MOVIMENTACAO_DUPLICADOS_2026-11-19.md).

## Fase B — preparar objetos exclusivos de produção (sem ativação)

Os IDs **ainda não foram definidos**. Os campos abaixo são placeholders; não usar IDs existentes de laboratório:

| Objeto | ID de PRODUÇÃO | Regra |
| --- | --- | --- |
| Consolidadora V3 | PENDENTE | Arquivo novo; tabelas vazias de movimentos de teste |
| Montagem EuroRoma | PENDENTE | Cadastro e layout conferidos; sem pedidos fictícios |
| Histórico EuroRoma | **HISTÓRICO LIMPO** | 3 abas fictícias removidas; índice e reservas limpos; ID e cabeçalhos preservados; validar numeração futura |
| Montagem Círculo | PENDENTE | Cadastro e layout conferidos; sem pedidos fictícios |
| Histórico Círculo | **HISTÓRICO LIMPO** | 6 abas fictícias removidas; índice e reservas limpos; ID e cabeçalhos preservados; validar numeração futura |
| Pasta XML de entrada | PENDENTE | Somente XMLs destinados à operação real |
| Destino de XMLs processados/arquivo | PENDENTE | Política para não ultrapassar 200 arquivos ativos |
| Destino de erro/quarentena | PENDENTE | Evitar reprocessamento infinito sem diagnóstico |
| Destino financeiro externo, caso aprovado | PENDENTE | **Inativo** até autorização específica |

- [x] Criada uma **pré-produção estrutural separada e bloqueada** (Consolidadora V3 com 15 abas, registros zerados, fontes desativadas, destinos LAB zerados). **Não é instalação PROD funcional**; IDs/scripts, permissões e gatilhos ainda precisam ser isolados. [Inventário F14.1](F14_1_INVENTARIO_E_PREPARACAO_SEGREGADA_2026-11-19.md).
- [ ] Implantar **ambiente PROD realmente separado**, com proprietário, permissões e IDs próprios e verificação explícita da ausência de gatilhos LAB.
- [ ] Definir como os cadastros serão transportados **sem movimentos fictícios**; validar fornecedor, CNPJ, SKU, código, unidade e equivalências.
- [ ] Estabelecer posição inicial: pedidos reais ainda abertos na fábrica, NFs reais em trânsito, mercadorias já recebidas e saldos físicos. Uma V3 nova **não deve assumir zero** sem reconciliação e assinatura do responsável.
- [ ] Definir a numeração e a forma de separar pedido de TESTE e pedido REAL no histórico e na impressão PDF/XLSX.
- [ ] Definir a retenção e auditoria de XMLs por **ID de arquivo/chave/hash** e verificar limite atual de 200 itens; o algoritmo atual de nome/mtime precisa de decisão de robustez antes do uso contínuo.
- [ ] Definir ativação do módulo 07 e gatilho mensal independente (com diagnóstico de gatilhos ajustado), e validar o primeiro fechamento automático em ambiente separado. **Não fazem parte do aceite funcional já concedido ao G4.**

## Fase C — engenharia da versão de produção

**Não liberar o código do LAB por simples troca de `AMBIENTE`, `PLANILHA_ID` ou das flags.** A atual V3.0.5 contém verificações explícitas de ambiente, destinos e bloqueios.

- [ ] Criar uma branch de preparação de produção, revisada e testada; preservar `main` como referência do LAB até o aceite.
- [ ] Criar configurações explícitas por ambiente e validação de IDs, fontes, montagens, pastas, usuários autorizados e limites.
- [ ] Tratar concorrência, retomada e rastreabilidade dos XMLs no cenário real; não habilitar outro gravador para as mesmas tabelas.
- [ ] Avaliar exigências fiscais: o parser valida protocolo/campos presentes no arquivo, **não consulta a SEFAZ para cancelamento**. Definir a conferência fiscal apropriada **na interface já existente**, sem novo fluxo de faturamento.
- [ ] Definir trilha de auditoria e alertas para `BLOQUEADO`, XML inválido, falha de sincronização e limite da pasta.
- [ ] Conferir geração de PDF/XLSX e destino de exportações necessários ao fluxo real de pedido, sem alterar rotinas LAB.
- [ ] Manter publicação comercial e integração financeira externa desativadas até aprovação expressa e teste independente.

## Fase D — homologação técnica da instalação nova

- [ ] Validar em **pré-produção separada** pelo menos um XML modelo 55 autorizado (cópia de teste, sem lançar efeitos reais) e duplicata/erro.
- [x] G2: 25 cenários de interrupção simulada aprovados; o responsável dispensou ensaio de interrupção real nesta fase, aceitando o risco residual em 19/11/2026.
- [x] G3: proteções de interface e `LockService` validadas no nível disponível; o responsável dispensou ensaio de concorrência real nesta fase, aceitando o risco residual em 19/11/2026.
- [ ] *Opcional recomendado antes de aumento de escala:* ensaios reais de falha/concorrência em cópia isolada, sem reabrir G2 e G3 automaticamente.
- [ ] Em cada fornecedor, criar um pedido fictício **somente na pré-produção**, homologar, importar XML de teste e receber pela interface única. Confirmar F/G e estado de fila.
- [ ] Rodar `testarRegrasConsolidadoraV3()`, diagnósticos e comparar totais de fonte, saldo, NF e recebimentos com expectativa assinada.
- [ ] Conferir que gatilhos e pastas da nova instalação não apontem para o LAB ou a V2.

## Fase E — entrada em produção controlada

- [ ] Fazer backup/snapshot final da instalação real e registrar o ponto de reversão.
- [ ] Configurar o gatilho único no projeto de produção e responsáveis autorizados; validar primeira execução de cada fonte e importação de XML.
- [ ] Começar com lote real controlado e conferir pessoalmente pedido, quantidade, NF, saldo F/G e vínculo do recebimento. Nenhum dado fictício nessa fase.
- [ ] Monitorar falhas, duplicatas, XMLs pendentes e tempos de execução durante a implantação. Definir quem decide pausar a automação.
- [ ] Formalizar aprovação do responsável após conferência de dados e diagnósticos.

## Reversão e contingência

1. Pausar o gatilho da **instalação de produção** e bloquear novas gravações; preservar o erro e logs.
2. Registrar cópia do estado após o incidente, antes de qualquer correção.
3. Restaurar a partir de snapshot **de dados e scripts coerentes**, ou recuperar operação incompleta via mecanismo de retomada aprovado.
4. Verificar saldos, pedidos, documentos e recebimentos antes de retomar. **Restaurar só o código não desfaz movimentos já gravados.**
5. Nunca reencaminhar automaticamente fila financeira sem controle de duplicidade e autorização externa.

## Critério formal GO / NO-GO

**GO** somente quando: gates G1–G5 encerrados (G2/G3 mediante aceite documentado dos riscos residuais, sem equivaler a ensaio real); dados iniciais reconciliados; objetos e scripts de produção separados; integração externa explicitamente autorizada ou mantida bloqueada; teste integrado em pré-produção aprovado; backup e reversão definidos e conferidos; responsável assinou liberação.

**NO-GO** se houver qualquer divergência de fornecedor/código/UM, uma NF com origem ambígua que contamine saldo, operação incompleta sem plano de retomada, gatilho desconhecido, falta de permissões, publicação externa não autorizada ou XML de produção sem política de retenção.

**Estado atualizado em 19/11/2026: G1–G5 concluídos para a homologação do LAB; G2/G3 por aceite de riscos simulados, G4 por aceite funcional sem ativação mensal. NO-GO para dados reais.** Permanecem na implantação: rastreabilidade e escala dos XMLs, gatilho mensal separado, eventual idempotência complementar do G1, segregação PROD, cadastros e saldos reais iniciais, integrações, backup e aceitação formal de operação. G6 (`onOpen`) e G7 (novo XML EuroRoma) permanecem como observações técnicas não executadas. [Auditoria](AUDITORIA_FINAL_V3_2026-11-18.md).
