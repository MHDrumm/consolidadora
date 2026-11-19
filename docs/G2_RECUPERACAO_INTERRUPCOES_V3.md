# G2 — Recuperação de interrupções na V3.0.5

**Ensaios:** 18/11/2026. **Decisão:** 19/11/2026. **Situação:** G2 ENCERRADO POR ACEITE EXPRESSO DO RESPONSÁVEL com base nas simulações; interrupção real no Apps Script **não executada** e risco residual aceito nesta fase.

**Nenhuma planilha, XML, pedido, gatilho ou configuração LAB foi alterada.**

## Teste reproduzível

Arquivo: [testes/g2_recuperacao_interrupcao.test.cjs](../testes/g2_recuperacao_interrupcao.test.cjs).

O teste lê os corpos REAIS de `ceAplicarPedido_`, `ceImportarXmlsSelecionados_`, `cePlanejarRecebimento_`, `ceAplicarRecebimento_` e `ceRetomar_` nos módulos 02 e 03. Usa dublês de persistência e falha injetada, nunca o Sheets original.

| Cenário | Falhas injetadas | Resultado |
| --- | ---: | --- |
| Homologação de pedido (marcador, registros, confirmação e conclusão) | 10 | 10/10 |
| Importação de XML (NF, itens, parcela, conclusão) | 5 | 5/5 |
| Recebimento (protocolo, movimentos, status e conclusão) | 7 | 7/7 |
| Falhas após recebimento no recálculo de saldos, trânsito e fila | 3 | 3/3 |
| XML marcado PREPARADO: retomada geral exige reimportação | 1 proteção | Bloqueio esperado |

**Total:** 25 interrupções simuladas e uma validação de bloqueio. Cinco grupos de testes aprovados.

Para cada ponto, a execução foi interrompida artificialmente, repetida e reexecutada pela terceira vez. As simulações chegaram a estado CONCLUÍDO e não duplicaram registros.

Comando para rodar no repositório:

```sh
node --test testes/g2_recuperacao_interrupcao.test.cjs
```

Suíte completa:

```sh
node --test testes/*.cjs pedidos/comum/testes_unificados.cjs
```

## Limitações

- O ensaio NÃO reproduziu falha real de SpreadsheetApp, DriveApp, flush, tempo excedido, cotas, conexão, lock ou projetos concorrentes.
- Os dublês seguem regras determinísticas; não comprovam atomicidade entre abas do Google Sheets.
- O XML sintético de G2 não é o teste fiscal G1 (este já foi feito separadamente com dois XMLs reais).
- A recuperação de XML PREPARADO depende de reimportar o mesmo XML antes da retomada geral.
- As integrações externas continuam desligadas e não há etapa manual separada de faturamento.

## Ensaio prático complementar recomendado, não obrigatório nesta fase

1. Criar uma cópia isolada e coerente da V3.0.5, históricos e pasta XML, com IDs próprios, sem gatilhos operando sobre os arquivos originais.
2. Usar pedido, NF e recebimento fictícios específicos dessa cópia. Não inserir movimentos de teste no LAB principal.
3. Instrumentar temporariamente apenas a cópia para interromper uma gravação após PREPARADO e alguns registros já persistidos.
4. Verificar o estado incompleto, reimportar o mesmo XML quando aplicável e retomar sem correções manuais nas tabelas.
5. Comparar contagens e IDs antes/depois; reexecutar para confirmar ausência de duplicatas.
6. Exigir diagnóstico final INTEGRIDADE_OK, zero erros e zero operações incompletas; preservar logs do erro, da retomada e do diagnóstico.
7. Remover instrumentação e deixar a cópia sem gatilhos após o ensaio.

**Decisão de 19/11/2026:** o responsável pelo projeto considera **G2 concluído** e aceita as limitações de validação acima. O ensaio prático fica **recomendado, mas não será repetido nem exigido como gate nesta fase**. Esse aceite não comprova comportamento de falha real em Apps Script e não libera, por si só, a produção.
