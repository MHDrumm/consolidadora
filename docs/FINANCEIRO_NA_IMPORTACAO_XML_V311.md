# V3.1.1 — Fila financeira na importação do XML

> **Registro histórico da V3.1.1.** A V3.1.2 removeu inteiramente a ponte de envio financeiro. Consulte o [contrato atual da fila somente leitura](CONTRATO_FILA_FINANCEIRA_SOMENTE_LEITURA_V312.md).

## Decisão funcional

A importação manual ou automática de um XML concluído cria/atualiza imediatamente **uma linha por chave de NF** na aba interna `Financeiro - Fila`, sem depender de vínculo FAT ou recebimento REC. Os dados financeiros são extraídos exclusivamente do XML (`NF - Financeiro XML` e `NF - Parcelas XML`). Nenhum vencimento ou valor é inventado.

- **Cobrança íntegra**: status `DISPONÍVEL PARA CONFERÊNCIA`; em produção assistida o próprio status explicita `ENVIO EXTERNO BLOQUEADO`.
- **Cobrança incompleta/sem duplicatas/divergente**: a NF também aparece na fila, marcada `PENDENTE DE COBRANÇA`, com seus valores originais, para conferência antes da programação bancária.
- **Recebimento parcial**: não altera a disponibilidade financeira nem cria nova linha.
- **Recebimento integral**: atualiza `Recebimento Completo em` e `ID Lote Gatilho` (identificador REC legado), sem nova entrada financeira.
- **Reimportação**: a mesma chave XML conserva o ID `CEV3|<AMBIENTE>|FIN|<CHAVE>` e não regrava valores se nada mudou.
- **Falha após XML concluído**: `Retomar operações` reconcilia as filas ausentes; o importador automático de LAB também recupera faltantes em lote.
- **Proibição de envio externo**: `ENVIAR_FINANCEIRO=false`, `PUBLICAR_SALDOS=false`, e a função `enviarFinanceiroConsolidadoraV3` continua bloqueando qualquer envio. Nenhuma escrita na planilha financeira externa é realizada por esta entrega.

## Componentes alterados

- `pacote/01_Configuracoes_Nucleo.gs`: marcador de versão 3.1.1, sem alterar IDs, perfil ou flags.
- `pacote/03_Notas_Recebimentos.gs`: reconciliação financeira após concluir XML; recuperação em `ceRetomar_` e no importador automático de LAB.
- `pacote/04_Saldos_Financeiro.gs`: validação financeira independente de FAT/REC; fila sempre criada; status pendente quando necessário; idempotência e rastreio do hash XML.
- `pacote/05_Painel_Central.gs`: texto da aba Financeiro.
- `pacote/06_Diagnosticos.gs`: auditoria da fila de toda NF importada, com detecção de filas faltantes.
- `testes/financeiro-importacao-v311.test.cjs`: casos de regressão em memória.

## Conferência antes de instalar

A alteração de código está no GitHub. **Não atualizar arquivos Apps Script instalados nem dados de planilhas sem executar o rito de implantação.** O perfil `PRODUCAO_ASSISTIDA` permanece configurado, mas toda a validação desta entrega foi feita em memória, sem chamar a planilha.

Depois de instalar os cinco módulos em conjunto no Apps Script vinculado à Consolidadora prevista, conferir:

1. `diagnosticarConsolidadoraV3()` e `testarRegrasConsolidadoraV3()` antes da importação, com especial atenção a filas faltantes.
2. `Retomar operações` se houver XMLs V3 previamente concluídos sem uma linha financeira.
3. Importar **uma NF de ensaio autorizada para o ambiente** com duplicatas e verificar que a fila nasce sem FAT/REC.
4. Reimportar o mesmo XML e confirmar que não houve linha nova nem alteração de valor.
5. Receber parcialmente e integralmente em etapas, confirmando que só mudam os dados de recebimento na linha existente.
6. Simular falta/divergência de duplicatas em ambiente isolado e verificar o status `PENDENTE DE COBRANÇA`.
7. Verificar que `ENVIAR_FINANCEIRO` e `PUBLICAR_SALDOS` continuam falsos, e que nenhuma conta/planilha financeira externa foi modificada.

**Observação**: a fila interna não é a aba `Fila de NF` da planilha financeira externa. A ponte para essa planilha continua desativada e precisará de uma integração específica, com prevenção de duplicidades e revisão da autorização.
