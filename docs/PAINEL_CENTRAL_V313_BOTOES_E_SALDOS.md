# Painel Central da Consolidadora

Abra **Consolidadora > Abrir painel central** no Google Sheets. A navegação reúne **Resumo**, **Pedidos**, **Notas e recebimentos**, **Saldos**, **Financeiro** e **Diagnósticos**.

| Seção | Ação | Resultado |
| --- | --- | --- |
| Resumo | Sincronizar pedidos | Importa históricos concluídos para homologação. Em produção assistida, a ação processa apenas os pedidos. |
| Resumo | Importar XMLs / Importar apenas XMLs novos (agora) | Importa XMLs da pasta configurada e prepara a fila financeira. O segundo botão usa o mesmo filtro e limite do ciclo automático. |
| Resumo | Retomar operações | Retoma gravações incompletas e reconcilia saldos, trânsito, triagem e fila financeira. |
| Pedidos | Atualizar situação das homologações | Recalcula a triagem dos lotes e corrige as marcações dos pedidos já aprovados. |
| Pedidos | Gerar prévia / Confirmar operação | Homologa o lote selecionado. Em pedidos homologados, preencha a coluna **Quantidade a cancelar** e confirme todas as linhas com uma única referência. |
| Pedidos | Conferir / enviar saldos aos Pedidos | Abre a seção Saldos. |
| Notas e recebimentos | Vincular e registrar recebimento / Vincular NF sem recebimento | Gera prévia para vincular uma NF importada, com ou sem a chegada física. Distribua o saldo coberto entre os pedidos e selecione **Excedente sem pedido** para a quantidade enviada a mais. Uma NF já vinculada permite registrar recebimentos complementares. |
| Saldos | Recalcular saldos internos por pedido | Reconstrói a projeção a partir de pedidos homologados e movimentos registrados. |
| Saldos | Gerar prévia de cobertura e envio F/G / Atualizar F/G nas montagens de Pedidos | Em produção, mostra cobertura, bloqueios e alterações propostas por fornecedor. A segunda ação exige prévia válida e confirmação. |
| Saldos | Prévia de saldos — fornecedores autorizados (TESTE) / Sincronizar saldos LAB (F/G) — TESTE | No laboratório, usa os destinos e as permissões de teste. |
| Saldos | Copiar último JSON da prévia | Copia o último resultado da consulta ou do envio. |
| Financeiro | Consulta da fila interna | Exibe NFs, parcelas e vencimentos para conferência. A integração financeira lê a fila na origem. |
| Diagnósticos | Verificar integridade | Confere os registros, os acionadores esperados e encontrados, os acionadores legados e a quantidade de fontes ativas. Disponível também no menu do Sheets. |
| Diagnósticos | Executar testes internos | Valida as regras com dados em memória. |
| Diagnósticos | Atualizar visão de trânsito NF | Reconstrói a aba `NF - Em Trânsito`. |
| Diagnósticos | Controle de automações | Permite executar, instalar e desinstalar o ciclo F135 nos perfis em que ele está habilitado. |
| Diagnósticos | Arquivamento XML | Permite conferir a prévia e confirmar o arquivamento manual, além de administrar o acionador mensal. |

## Sincronização de saldos F/G

Em produção, selecione **Todos os fornecedores ativos** ou um fornecedor e gere a prévia. Confira a cobertura, as pendências e as diferenças antes de confirmar. A rotina escreve apenas nas colunas **F — SALDO FÁBRICA** e **G — EM TRANSPORTE** da aba **Pedido** das montagens autorizadas. A confirmação recalcula o plano sob bloqueio para validar o token. Havendo um destino bloqueado, a escrita da seleção é interrompida antes de começar.

O ciclo `f135SincronizacaoAgendada` sincroniza pedidos, importa XMLs novos e atualiza F/G de acordo com a configuração do perfil. O acionador `arquivarXmlsMensalmenteV3` cuida do arquivamento mensal. Consulte [o README](../README.md) para informações de instalação e perfis.

Quando há saldo calculado para o SKU, a sincronização substitui os valores digitados em F/G pelos totais da Consolidadora, inclusive zero. Se uma linha gerenciada perde a cobertura, os saldos gerenciados são limpos. Fórmulas em F/G continuam bloqueando o envio.
