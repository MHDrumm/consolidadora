# Consolidadora V3.1.2 — contrato de leitura da fila financeira

## Decisão

A Consolidadora **não se conecta a nenhum destino financeiro**: não existe função de envio, flag de envio, gatilho de envio, webhook, API ou configuração de planilha de destino. O outro sistema é responsável por **ler** os dados na própria Consolidadora e tratar a programação bancária em sua planilha. Esta decisão **não altera** a entrada de XMLs, os históricos dos fornecedores, os recebimentos físicos nem as rotinas independentes de saldos.

O XML importado e concluído prepara imediatamente o registro em **`Financeiro - Fila`**, sem depender do vínculo ao pedido ou do recebimento físico. Cada chave de NF gera uma linha estável, com identificação lógica:

`CEV3|<AMBIENTE>|FIN|<CHAVE_NF>`

A chave de NF (coluna B, `chave`) deve ser usada como identidade de integração; o ID lógico (coluna A, `id`) é útil para conferir idempotência. Dados de ambientes de TESTE e PRODUCAO **não devem ser misturados**.

## Fonte de dados para o leitor

| Aba | Informação | Identificador |
| --- | --- | --- |
| `Financeiro - Fila` | Identidade da NF, totais, número de parcelas, resumo de vencimentos e status | `Chave NF` (B) |
| `NF - Parcelas XML` | **Uma linha por duplicata**: número, vencimento e valor em campos próprios | `Chave NF` (B); `ID Parcela` (A) |
| `NF - Financeiro XML` | Emissão, valor líquido, situação da cobrança, arquivo e hash original | `Chave NF` (A) |

**Recomendação de consumo:** use `Financeiro - Fila` para selecionar as NFs e `NF - Parcelas XML` para obter cada vencimento estruturado. Não dependa de separar o texto resumido de `Vencimentos` por caracteres. Não invente parcelas ou datas para documentos sem duplicatas no XML.

### Campos da fila interna (estrutura preservada)

| Coluna | Nome existente | Significado atual |
| --- | --- | --- |
| A | ID Envio | ID lógico **interno** da fila; nenhuma operação de envio |
| B | Chave NF | Identidade única fiscal (NF) |
| C | Número NF | Número do documento |
| D | CNPJ Fornecedor | Emitente |
| E | Recebimento Completo em | Preenchido somente após recebimento integral |
| F–G | Itens NF / Quantidade | Quantidades nominais; atenção a unidades mistas |
| H–I | Valor Produtos / Valor Total NF | Valores originados do XML |
| J | Parcelas | Quantidade de parcelas do XML |
| K | Vencimentos | Resumo textual, não o formato estruturado |
| L | Status Envio | **Situação da fila interna**, não de envio |
| M | Destino | Sempre `LEITURA NA ORIGEM` (campo histórico; não configura destino) |
| N | ID Lote Gatilho | Identificador de recebimento físico quando houver (campo histórico) |
| O | Observações | JSON técnico com hash do XML e origem de importação |
| P | Registrado em | Instante da criação da entrada na fila |

Os cabeçalhos antigos foram **mantidos intencionalmente**: as abas já criadas usam esses nomes e o motor rejeita mudanças nos cabeçalhos sem migração explícita. A coluna M não define um endereço de destino e a coluna N não cria gatilho algum.

## Situação da cobrança

- **`DISPONÍVEL PARA CONFERÊNCIA`**: XML íntegro quanto às duplicatas; disponível para leitura e conferência pelo fluxo financeiro. Em TESTE aparece o sufixo `· TESTE`.
- **`PENDENTE DE COBRANÇA`**: XML sem duplicatas suficientes, sem valor líquido ou com divergência de valores. O registro permanece visível; não usar para programar parcelas automaticamente. Em TESTE aparece o sufixo `· TESTE`.
- **`SIMULAÇÃO · DADOS DE TESTE · NÃO PROCESSAR`**: origem fictícia de laboratório; nunca levar ao banco.

O sistema leitor deve preservar separadamente sua **própria** situação de programação bancária, sem escrever de volta na Consolidadora. Cada coleta deve atualizar/conciliar pela **chave da NF e identificador da parcela**, sem adicionar duplicatas no destino.

## Ciclo de vida

1. **XML importado** → linha financeira pronta imediatamente ou pendente, conforme cobrança, mesmo com mercadoria em trânsito.
2. **Reimportação** → valida o mesmo hash e mantém uma única linha; sem duplicação.
3. **Recebimento parcial** → não altera a elegibilidade financeira.
4. **Recebimento integral** → atualiza apenas os campos internos de referência física.
5. **Retomar operações** → recupera linhas faltantes e converte marcadores legados `NENHUM (BLOQUEADO)` e estados antigos para os novos, sem reescrever os valores fiscais.

## Limites e instalação

- Atualização feita **apenas no repositório GitHub**. Nenhum código Apps Script instalado, planilha ou dado foi modificado.
- Preserva o bloqueio `PUBLICAR_SALDOS=false` e demais restrições do perfil de implantação; não instala gatilhos novos.
- `ENVIAR_FINANCEIRO` e `enviarFinanceiroConsolidadoraV3` foram retirados. A integração passiva fica por conta do outro sistema, que precisa ter autorização de leitura na planilha.
- Para instalar, atualizar **em conjunto** os módulos alterados, revisar o diagnóstico e depois usar `Retomar operações` se existirem NFs antigas. A instalação real e o fluxo de leitura da planilha externa exigem testes próprios.

**Segurança:** o status `DISPONÍVEL PARA CONFERÊNCIA` sinaliza integridade das duplicatas no XML, não validação de autenticidade/cancelamento na SEFAZ nem autorização de pagamento. O sistema leitor deve manter sua própria conferência financeira e fiscal.
