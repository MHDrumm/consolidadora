# Painel Central V3.1.3 — botões, homologação e saldos para montagens

Data: 2026-11-20. Instalação-alvo: PRODUCAO_ASSISTIDA, mas todos os registros atuais são dados de TESTE.

## 1. O que mudou

- Homologação: o campo `Vínculo Nº Pedido` em `Pedidos Fonte - Lotes` e o campo `Decisão da revisão` em `Homologação - Pedidos` passam a exibir `HOMOLOGADO · CEV3` depois que o registro `[CEV3]` do lote tem `estado=CONCLUIDO`. Se a operação ficou `PREPARADO`, mantém `SOLICITAR HOMOLOGAÇÃO`.
- `Pedidos > Atualizar situação das homologações` invoca a triagem e corrige os registros já homologados, de modo idempotente, sem recriar pedidos.
- `Pedidos > Conferir / enviar saldos aos Pedidos` navega até `Saldos`.
- `Saldos > Recalcular saldos internos por pedido` atualiza a projeção interna a partir dos pedidos homologados e movimentos FAT/REC.
- `Saldos > 1. Gerar prévia de envio F/G` verifica os cadastros das montagens de fornecedores autorizados, apresenta diferenças por linha e gera token.
- `Saldos > 2. Atualizar F/G nas montagens de Pedidos` revalida a prévia dentro do lock e exige confirmação explícita, token atual, layout íntegro e fornecedores configurados.
- `Diagnósticos > Diagnosticar gatilhos F13.5 (somente leitura)` é novo.

A função de envio F/G grava **somente F — SALDO FÁBRICA e G — EM TRANSPORTE da aba Pedido** nas montagens explicitamente autorizadas. Não altera QTD PEDIR (I), Cadastro, histórico, PDF, NF, movimentações FAT/REC, fila financeira nem configura os gatilhos.

O grupo de fornecedores pode ser `TODOS`, `EUROROMA` ou `CIRCULO`. Os IDs de montagem e histórico são verificados contra `CE_ISOLAMENTO.FONTES_PRODUCAO`, as Configurações locais e a aba Fornecedores. Um destino bloqueado impede a escrita em toda a seleção. Valores anteriormente editados manualmente ou notas que pertencem a outro perfil bloqueiam a sobrescrita. Campos não cobertos por pedido homologado **não recebem zero** e não são modificados se não forem gerenciados por esta rotina.

### Limites de segurança

- Instalação: somente `PERFIL_INSTALACAO=PRODUCAO_ASSISTIDA`, `AMBIENTE=PRODUCAO` e flag manual `GRAVAR_SALDOS_MONTAGENS_ASSISTIDO=true`.
- `PUBLICAR_SALDOS=false` continua; rotinas comerciais genéricas permanecem bloqueadas.
- `AUTORIZAR_GATILHO=false`, `GRAVAR_SALDOS_LAB=false`, `SINCRONIZAR_SALDOS_LAB_AUTOMATICO=false` continuam.
- Não há publicação automática ou processamento em segundo plano.
- Marcadores de propriedade das células `CEV3|SALDOS_ASSISTIDA|V1` são distintos dos do laboratório `CEV3|SALDOS_LAB|V1`.
- Operação manual pode produzir execução parcial se ocorrer falha de escrita depois de iniciada; o retorno indica bloqueios. Antes de repetir, conferir F/G e gerar uma nova prévia.
- Todos os dados permanecem **TESTE** até o início explícito da operação real.

## 2. Inventário de todos os botões do Painel Central

A navegação lateral tem **7 botões**: `Resumo`, `Pedidos`, `Notas e recebimentos`, `Operações` (em PRODUCAO_ASSISTIDA) ou `Simulações` (em LAB), `Saldos`, `Financeiro` e `Diagnósticos`. A seguir estão os botões de ação, além da navegação:

| Seção | Botão | O que faz | Disponibilidade |
|---|---|---|---|
| Resumo | Sincronizar pedidos | Importa novos históricos e não homologa automaticamente | Ambos |
| Resumo | Importar XMLs | Importa XMLs selecionáveis da pasta configurada e prepara financeiro | Ambos |
| Resumo | Retomar operações | Retoma transações incompletas e concilia dados internos | Ambos |
| Pedidos | Atualizar situação das homologações | Recalcula triagem e corrige marcações concluídas | Ambos, novo |
| Pedidos | Conferir / enviar saldos aos Pedidos | Navega até Saldos | Ambos, novo |
| Pedidos (pendente) | 1. Gerar prévia | Simula homologação e entrega token | Ambos |
| Pedidos (pendente) | 2. Confirmar operação (de teste no LAB) | Homologa pedido com token e confirmação | Ambos |
| Notas e recebimentos | Dividir | Acrescenta vínculo de item de NF a pedido | Ambos, por linha |
| Notas e recebimentos | Remover | Remove vínculo ainda não confirmado | Ambos, por linha |
| Notas e recebimentos | 1. Gerar prévia | Simula FAT/REC/FLUXO_NF de acordo com o caso | Ambos |
| Notas e recebimentos | 2. Confirmar operação (de teste no LAB) | Grava movimentação fiscal/recebimento após aprovação | Ambos |
| Saldos | Prévia da publicação nas montagens (sem gravar) | Consulta cobertura e bloqueios sem escrita | Ambos |
| Saldos | Recalcular saldos internos por pedido | Atualiza Saldo Fábrica central | Ambos, novo |
| Saldos | 1. Gerar prévia de envio F/G | Inspeciona mudanças F/G por fornecedor e gera token | PRODUCAO_ASSISTIDA, novo |
| Saldos | 2. Atualizar F/G nas montagens de Pedidos | Grava somente F/G, com prévia válida | PRODUCAO_ASSISTIDA, novo |
| Saldos | Prévia de saldos — fornecedores autorizados (TESTE) | Prévia de destinos LAB | LAB |
| Saldos | Sincronizar saldos LAB (F/G) — TESTE | Escreve F/G apenas se LAB explicitamente configurado | LAB |
| Saldos | Copiar último JSON da prévia | Copia retorno da consulta/atualização | Ambos |
| Operações / Simulações | Sincronizar pedidos do histórico | A mesma importação manual do Resumo | Ambos |
| Operações / Simulações | 1. Gerar prévia | Para HOMOLOGAR, FAT, REC ou FLUXO_NF (conforme seletor) | Ambos |
| Operações / Simulações | 2. Confirmar operação | Confirma após conferência, token e operador | Ambos |
| Simulações — Conferir saldos | Consultar prévia multifornecedor sem gravar | Prévia de F/G no laboratório | LAB |
| Diagnósticos | Verificar integridade | Auditoria de consistência de todos os registros | Ambos |
| Diagnósticos | Executar testes internos | Testes em memória | Ambos |
| Diagnósticos | Diagnosticar gatilhos F13.5 (somente leitura) | Mostra gatilhos encontrados sem modificar o projeto | Ambos, novo |
| Diagnósticos | Atualizar triagem F12 | Atualiza situação de lotes e aprovações | Ambos |
| Diagnósticos | Atualizar visão de trânsito NF | Reconstrói visão somente-leitura da aba NF - Em Trânsito | Ambos |
| Diagnósticos | Recalcular saldos locais | Mesmo recálculo interno disponível em Saldos | Ambos |
| Diagnósticos | Retomar operações | Mesmo recurso presente em Resumo | Ambos |

A aba Financeiro é somente leitura e **não tem botões de transferência externa**, de propósito. O menu do Google Sheets também possui `Abrir painel central` e `Verificar integridade`.

## 3. Funções públicas sem botão dedicado

| Função do Apps Script | Situação | Motivo |
|---|---|---|
| `onOpen` | Sem botão dentro do painel | Gatilho simples cria o menu na abertura da planilha |
| `abrirPainelCentralConsolidadoraV3` | Somente menu Sheets | O próprio painel não precisa de botão para abrir a si mesmo |
| `f135SincronizacaoAgendada` | Sem botão, bloqueado em produção assistida | É ponto de entrada de gatilho automático; perfil exige zero gatilhos |
| `instalarSincronizacaoAutomaticaF13_5` | Sem botão | Alteração de instalação/gatilho deve continuar deliberadamente fora do painel |
| `desinstalarSincronizacaoAutomaticaF13_5` | Sem botão | Administração de gatilhos por Apps Script, não operação de pedido |
| `publicarSaldosConsolidadoraV3` | Sem botão, sempre lança erro | Publicação antiga/genérica desativada |
| `cePublicarSaldosComerciaisV3` | Sem botão, sempre lança erro | Bloqueio de publicação comercial genérica |
| `diagnosticarSincronizacaoAutomaticaF13_5` | **Agora possui botão** | Diagnósticos > Diagnosticar gatilhos |
| `cePainelDados`, `cePainelDetalhe`, `cePainelSaldos`, `ceSimulacaoDados` | Sem botão individual | Chamadas automaticamente ao abrir página/selecionar registros |
| `cePreviaOperacao`, `ceConfirmarOperacao`, `ceManutencao` | **Já têm botões indiretos** | São pontos de entrada compartilhados pelos controles descritos acima |
| `cePainelPreviaPublicacaoSaldos`, `cePainelPreviaSincronizacaoSaldosTeste`, `cePainelSincronizarSaldosTeste` | **Já têm botões no perfil correto** | Prévia geral e botões LAB |
| `cePainelPreviaSaldosMontagensAssistida`, `cePainelSincronizarSaldosMontagensAssistida` | **Agora têm botões** | Envio manual F/G em produção assistida |

As funções com sufixo `_` são internas: leitura de tabelas, regras de validação, cálculos de saldos, planejamento, travamento e escrita rastreável. Não devem receber botões diretos que contornem prévia, confirmação, validação e lock. As rotinas automáticas de XML e os processadores por gatilho também permanecem fora da interface de operação manual.

## 4. Testes e instalação

- Sintaxe dos 6 módulos: conferida.
- Sintaxe do JS embutido no painel: conferida.
- Simulações locais com stubs do Apps Script: **44/44 testes aprovados, 0 alterações de dados**. Isso não substitui rodar o teste no Apps Script da Consolidadora.
- Inspeção somente leitura nas montagens: EuroRoma com 300 SKUs ativos e correspondência de todos na aba Pedido; Círculo com 1884 SKUs ativos e todos com correspondência na aba Pedido; sem códigos/unidades duplicados ativos detectados. EuroRoma tinha 20 itens com saldo registrado; Círculo ainda não tinha pedidos homologados nesta inspeção.
- **Nenhum arquivo F/G foi gravado durante esta implementação.**
- Atualizar os módulos `pacote/01_Configuracoes_Nucleo.gs`, `pacote/02_Pedidos.gs`, `pacote/04_Saldos_Financeiro.gs`, `pacote/05_Painel_Central.gs` e `pacote/06_Diagnosticos.gs` no Apps Script central a partir da main. `pacote/03_Notas_Recebimentos.gs` não mudou.
- No Apps Script: executar `diagnosticarConsolidadoraV3()` e `testarRegrasConsolidadoraV3()`; conferir V3.1.3, integridade OK e 44/44.
- Depois, usar `Pedidos > Atualizar situação das homologações`. Em `Saldos`, começar com EuroRoma, gerar prévia, verificar F/G por SKU e confirmar apenas após conferir o relatório. A operação não ocorre automaticamente ao instalar o script.
