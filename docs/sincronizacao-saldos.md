# Consolidadora V3 — Etapa 1.2: sincronização automática de saldos TESTE

> Registro histórico da sincronização de saldos no LAB. Os botões e perfis atuais estão no [guia do painel](PAINEL_CENTRAL_V313_BOTOES_E_SALDOS.md). As instruções de instalação abaixo pertencem à versão histórica.

**Todos os dados, pedidos, notas fiscais e saldos são de TESTES. Não está em produção.**

## Arquivo de destino

- Planilha antiga de montagem da EuroRoma: `1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU`.
- Consolidadora V3 (origem): `15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0`.
- A Círculo não está habilitada nesta etapa.
- A V3 continua a usar o histórico de teste `1XaoaRV8_UvGi9lG20onLyF5i1yxu_DNie0vSR54A35o`, enquanto a montagem tem `1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY`.
- **Ambos são TESTE.** A diferença é aceita apenas para esses dois IDs autorizados.

## Antes de instalar

1. Faça backup do Apps Script V3 atual.
2. Abra o editor Apps Script **vinculado à Consolidadora V3**, e confira que já tem a Etapa 1.1 instalada (botão de prévia da publicação nas montagens).
3. Se seus módulos 04 e 05 ainda correspondem aos arquivos da Etapa 1 anterior, substitua-os pelos `04_Saldos_Financeiro.gs` e `05_Painel_Central.gs` deste pacote.
4. Caso tenham recebido mudanças adicionais, aplique somente as diferenças do arquivo `ALTERACOES_ETAPA_1_2.patch`, preservando suas alterações.
5. No `02_Pedidos.gs`, **NÃO substitua o arquivo todo**. Altere exclusivamente a função `f135SincronizacaoAgendada` conforme `PATCH_PONTUAL_02_Pedidos.txt`. Ela reutiliza o gatilho existente de 15 minutos.
6. **Não altere** os módulos 01, 03 ou 06. Não crie novos gatilhos.
7. Salve e recarregue a Consolidadora V3.

## Teste inicial

No menu Consolidadora > Abrir painel central > Saldos:

1. Clique em **Prévia da sincronização EuroRoma (TESTE)**.
2. Resultado esperado com o conjunto atual: `totalSkus=300`, `cobertura=2`, `semCobertura=298`, `totais.fabrica=3`, `totais.transporte=0` e `alteracoes=0`.
3. Clique em **Sincronizar saldos da EuroRoma (TESTE)**. A primeira execução pode registrar `linhasAtualizadas=2` apenas por adotar notas de controle; `linhasComQuantidadeAlterada=0`, pois as quantidades já foram aplicadas manualmente na fase anterior.
4. Clique novamente para validar idempotência: `linhasAtualizadas=0`, sem nenhuma nova escrita em F/G.
5. No arquivo EuroRoma, confira `Pedido!F11:G11 = 3/0` e `Pedido!F203:G203 = 0/0` e os outros 298 SKUs sem cobertura permanecem vazios. Os indicadores de `Resumo` e `Configurações` passarão a mostrar a última sincronização.
6. O gatilho **já existente** `f135SincronizacaoAgendada` fará o mesmo automaticamente no intervalo já configurado (15 minutos). Consulte Apps Script > Execuções para verificar retorno/log e `Configurações!B18` para última atualização.

## Segurança

- Valida AMBIENTE=TESTE, IDs da origem e destino, CNPJ, códigos, UM, SKU, layout e os dois históricos autorizados.
- `CE_CONFIG.PUBLICAR_SALDOS` e `CE_CONFIG.ENVIAR_FINANCEIRO` devem permanecer `false`.
- Todas as linhas cobertas por um pedido homologado recebem o saldo, inclusive zero calculado; linhas SEM_COBERTURA não recebem zeros artificiais.
- Na primeira execução, adota apenas os dois valores/núcleos já publicados como teste na montagem. A partir daí, marcadores nas notas de F/G identificam células gerenciadas.
- Atualizações idempotentes e detecção de edições manuais posteriores nos valores gerenciados.
- Quando uma linha gerenciada perde cobertura, a rotina limpa somente F/G daquela linha. Demais valores manuais desconhecidos não são sobrescritos.
- Bloqueia todas as escritas se detectar anomalias de código/UM/SKU, histórico inesperado, NF em trânsito sem vínculo relevante, ou fórmulas inseridas em F/G.
- Não importa XML, não movimenta estoque, não grava em histórico, não envia financeiro.
- O botão antigo de `Prévia da publicação nas montagens` continua marcando a publicação **comercial** como bloqueada. **Use a nova `Prévia da sincronização EuroRoma (TESTE)` para essa funcionalidade.**

## Testes internos locais

Execute `node TESTES_LOCAIS.js` em uma máquina com Node.js instalado.
Foram realizados **21 testes de execução em memória**, cobrindo idempotência, mudança de saldo, perda de cobertura, divergência de CNPJ/histórico, proteção contra modificação manual, bloqueio de publicação/financeiro, estado de fórmulas e notas, entre outros.

## Limitação de instalação

O pacote altera o código-fonte local entregue, **não o Apps Script da sua conta**. Não há alteração automática no editor Apps Script; a instalação dos módulos acima é necessária para a função funcionar nas planilhas conectadas. A verificação executada até aqui é local, não uma execução real do gatilho no Google Apps Script.


### Retomada da gravação de F/G

Antes de gravar um bloco, a rotina registra em notas temporárias os valores anterior e planejado por SKU e célula. Se houver interrupção, gere outra prévia e confirme a sincronização. A rotina reconhece qualquer um desses dois valores e grava o saldo da prévia atual. Valores diferentes, fórmulas ou marcadores de outro SKU continuam bloqueados para conferência. Após a gravação, as notas temporárias são substituídas pelas definitivas ou removidas quando não há cobertura.
