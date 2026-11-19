# Consolidadora V3 — implantação gradual em PRODUÇÃO ASSISTIDA

**Decisão atualizada:** 19/11/2026. Implantação gradual diretamente em produção, sem fase formal de pré-produção. O saldo pendente já conhecido **será lançado como pedido novo na montagem do fornecedor**, para percorrer o mesmo fluxo de todos os demais pedidos. **Não haverá cadastro, aba, processamento ou script de abertura de saldos separado.** Nenhum dado de teste anterior será migrado como registro real.

## Arquivos

| Papel | Identificador |
| --- | --- |
| Consolidadora V3 — PRODUÇÃO ASSISTIDA | `1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA` |
| Pasta da instalação | `1qiAIJdZmX6Eaa8kB7cTT9doO0NXAUraB` |
| Entrada exclusiva de XMLs da produção | `1ytOZyuA2pvT70YbL0RThT1CE3sthU9XK` |
| Backup de antes da conversão | `1b81y5-oL6LTnxrGJsi6VR8nzgNyzJZPmetVaBlxdzPw` |
| LAB original (preservar como teste) | `15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0` |

A planilha conserva **15 abas operacionais**. A aba adicional `Abertura - Saldos Pendentes` foi excluída (estava vazia). Em `Fornecedores`, EuroRoma e Círculo têm os pares reais de montagem/histórico, mas permanecem `Ativo=Não` e `Fonte Pedidos Ativa=NÃO` até configurar e conferir a instalação central.

## Regra única de entrada de saldos pendentes

1. Preparar **um pedido novo** na planilha de montagem do fornecedor, utilizando as quantidades conhecidas de saldo pendente.
2. Guardar no documento/observação do pedido uma identificação clara de que representa **saldo pendente preexistente informado pelo fornecedor**, para não confundir com solicitação adicional de mercadoria. A numeração é a numeração normal de pedidos, sem identificação fictícia; não se cria segundo processo.
3. Usar a rotina habitual de **salvar pedido no histórico**; a Consolidadora importa **a partir do histórico**, nunca diretamente da montagem.
4. Sincronizar **manualmente** o histórico na Consolidadora, conferir SKU, unidade, fornecedor e quantidades, e homologar o pedido.
5. Quando chegar uma NF real, colocá-la na pasta exclusiva de XMLs, importar manualmente, conferir sua situação fiscal e vincular ao pedido; registrar recebimentos parciais ou integrais conforme a entrega física.
6. O saldo será apurado por pedido e movimentações, sem uma segunda fonte de saldo inicial. Se surgir divergência, corrigir/conferir o pedido e seus vínculos; não duplicar o mesmo saldo.

**Sem outros pedidos ou previsões de faturamento:** o pedido novo de saldo conhecido será o primeiro ciclo real de validação, e as NFs serão verificadas quando chegarem. Não há prazo externo para concluir esse ciclo.

## Configuração e restrições do código

A branch `implantacao/producao-assistida-v3` prepara a instalação central para `PERFIL_INSTALACAO=PRODUCAO_ASSISTIDA`, `AMBIENTE=PRODUCAO`, `VERSAO=3.1.0`, com IDs exatos da planilha e pasta XML.

Permanecem desligados: `AUTORIZAR_GATILHO`, `IMPORTAR_XMLS_AUTOMATICO`, `GRAVAR_SALDOS_LAB`, `SINCRONIZAR_SALDOS_LAB_AUTOMATICO`, `PUBLICAR_SALDOS` e `ENVIAR_FINANCEIRO`.

O comando de sincronização manual importa **somente os históricos** sob lock; a importação de XML é acionada separadamente. Na produção não se aceitam XMLs de simulação CEV3; PDF/XLSX pertencem ao projeto Apps Script das montagens.

## Não repetir a homologação já executada

**Fluxos já demonstrados em TESTE no LAB:**
- Numeração/reserva F13.2 e gravação de pedidos no histórico; exemplo Círculo `CI-20261112-001`, PDF encontrado/reutilizado e histórico salvo.
- Pedido Círculo `CI-20261116-001`: numeração, PDF, histórico, limpeza da montagem, importação pela V3, homologação, faturamento/recebimento e atualização dos saldos em teste.
- Pedidos EuroRoma/Círculo homologados na V3 em 17/11/2026: `ER-20261117-001` e `CI-20261117-002`.
- Gatilhos e diagnósticos do LAB foram observados em execuções anteriores. Os gatilhos e código **atualmente instalados** nas montagens e no novo projeto central não estão auditados nesta implantação.

**Verificações ainda específicas da nova instalação — sem refazer tudo:**
- Comparar o Apps Script instalado em EuroRoma/Círculo com o pacote revisado no GitHub, incluindo o único gatilho interno de reserva/edição e os menus.
- Confirmar se a versão efetivamente instalada habilita a geração PDF; no pacote comum ainda versionado no GitHub a exportação é bloqueada por flag.
- A geração **XLSX nova** tem implementação no repositório, mas não há teste funcional real de exportação registrado; realizar **somente se for usar XLSX já no início**.
- Executar o diagnóstico da nova Consolidadora (sem escrita); conferir 0 gatilhos de sincronização automatizada inicialmente, nenhuma fonte ativa sem liberação.
- O primeiro pedido de saldo pendente servirá como validação prática **da instalação de produção** e da importação manual. Não é necessário criar novos pedidos fictícios de homologação.

## Verificações desta revisão

A planilha foi editada preservando as demais 15 abas; a aba extra de abertura foi removida e as observações da aba `Fornecedores` atualizadas. O painel do código foi alterado para documentar o **pedido novo como único caminho**. As verificações em memória anteriores de sintaxe e segurança não substituem execução dos scripts instalados.

**Estado:** estrutura de produção preparada e branch em revisão; **nenhum pedido real, NF, saldo ou gatilho foi criado/ativado pelo assistente**. Manter fornecedores inativos até instalar a versão correta e conferir rapidamente os gatilhos.
