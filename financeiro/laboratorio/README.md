# Controle Financeiro — Laboratório, Apps Script

**Status: TESTE · Não instalado automaticamente · Não é produção.**

Pacote independente destinado **exclusivamente** à cópia de laboratório da planilha financeira:

- Destino: `1e1Yj7KmtGwI4x6fgOlupJ-4N99C4gToYghqQcbUcMMI` — [planilha de TESTE](https://docs.google.com/spreadsheets/d/1e1Yj7KmtGwI4x6fgOlupJ-4N99C4gToYghqQcbUcMMI/edit).
- Origem de NFs (somente leitura): `15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0` — Consolidadora de LAB.
- Contrato de dados: **Consolidadora V3.1.2**, na branch `refactor/financeiro-somente-leitura-v312`. Essa branch pode diferir do `main` até uma integração futura; os IDs de LAB **não** devem ser substituídos por IDs de instalações assistidas sem revisão e autorização específicas.
- A Consolidadora **não** recebe nenhuma atualização vinda deste pacote. As rotinas de leitura não alteram arquivos XML, pedidos, recebimentos nem saldos.

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `01_Fila_NF_Para_Lancamentos_TESTE.gs` | Gatilho instalável `onEdit` (opcional) ao marcar **Programado** em `Fila de NFs!H`. Valida conta e data, procura o mesmo ID em `Lançamentos`, cria **um** movimento `Programado` em A:G e marca a parcela **Transferido**. |
| `02_Importacao_Diaria_Consolidadora_V312_TESTE.gs` | Lê `Financeiro - Fila`, `NF - Parcelas XML` e `NF - Financeiro XML`; cria parcelas novas em `Fila de NFs!A:H`. Confere status, total, cobrança, hashes, CNPJ e autorização; ignora simulações internas e duplicatas. Instalação diária **opcional** por volta das 6h (Brasília). |
| `03_Menu_Arquivamento_Transferencias_TESTE.gs` | Menu **Financeiro TESTE**, diagnóstico, geração manual de par de transferência e arquivamento seguro **A:G somente Efetivado**. Usa um jornal para detectar e recuperar arquivamento interrompido. |
| `testes/*.test.cjs` | 32 testes simulados de lógica, sem acesso a planilhas reais (17 importação + 15 operações). |

As abas **Resumo Anual, Fluxo Diário, Linha Tempo 2.0, Saldos por Conta, Conciliação Bancária, Provisões, Painel de Conferência e Auditoria do Arquivo** utilizam fórmulas. Não precisam de gatilhos próprios. A conciliação com extrato, a confirmação `Efetivado` e a programação de provisões continuam manuais.

## Instalação — apenas na cópia de laboratório

1. Faça uma cópia de segurança e abra a planilha financeira de TESTE acima. No menu **Extensões → Apps Script**, confira que o projeto pertence a **essa cópia**.
2. **Retire/substitua o módulo antigo** `Controle_Financeiro_Arquivamento_Revisado.gs` e outras versões antigas de arquivamento (`onOpen`, `arquivarLancamentos`, `ciclar30Lancamentos`). O código antigo arquivava apenas **A:F** e usava listas de configurações antigas. **Nunca mantenha dois `onOpen()` concorrentes nem versões duplicadas das mesmas funções.**
3. Crie três arquivos `.gs` no projeto e cole **apenas** os conteúdos completos dos três arquivos acima. Não deixe a versão `...Consolidadora_TESTE.gs` anterior à revisão V3.1.2 junto à nova versão; ela tem os mesmos nomes de funções.
4. Salve e atualize a página da planilha. O menu **Financeiro TESTE** deverá aparecer. **Nenhum gatilho foi instalado pelo simples ato de colar ou atualizar.**
5. Execute `financeiroDiagnosticoGeralTeste()` (ou pelo menu), depois `financeiroPreviaImportacaoDiariaTeste()` e `financeiroPreviaArquivamentoTeste()`. Confira o log do Apps Script **antes de qualquer gravação**.
6. Se a prévia estiver coerente, execute manualmente `financeiroExecutarImportacaoDiariaTeste()`. A Fila contém parcelas de TESTE pré-existentes e a importação precisa preservar esses registros.
7. Para habilitar **a importação diária**, execute **explicitamente** `financeiroInstalarImportacaoDiariaTeste()`. O agendamento diário do Apps Script é aproximado, não um horário fixo de minuto.
8. Para habilitar **Fila → Lançamentos**, execute **explicitamente** `financeiroInstalarGatilhoNfTeste()` (autorize o gatilho de edição). A instalação muda `Configurações!B17` para `ATIVA_TESTE`; até lá, o campo permanece `INATIVA` e alterar `Fila!H` não transfere nada.
9. Para uma transferência entre contas, preencha `Transferências!A:F`, com situação `Programado`, selecione uma célula na linha preenchida e escolha **Financeiro TESTE → Gerar par da transferência selecionada**. São criadas uma `Saida` e uma `Entrada` com o mesmo ID, ambas ainda `Programado`; a efetivação bancária permanece manual.
10. Para arquivar, execute `financeiroPreviaArquivamentoTeste()` e confira. Depois, no menu, **Arquivar somente efetivados**. A rotina arquiva **A:G** dos movimentos Efetivados; Programados e Cancelados ficam em A10:G89. O histórico começa na linha 100.

**Desativar**: `financeiroDesativarImportacaoDiariaTeste()` remove só o gatilho diário do módulo. `financeiroDesativarGatilhoNfTeste()` remove só o gatilho da Fila e coloca `B17 = INATIVA`. O menu não é um gatilho e não altera o banco.

## Arquivamento interrompido — importante

Se uma execução falhar depois de gravar no histórico, **não repita o arquivamento**. Execute `financeiroDiagnosticoArquivamentoTeste()`; se o diagnóstico mostrar que **todos** os registros de destino correspondem ao jornal, execute `financeiroRecuperarArquivamentoTeste()`, que limpa somente as linhas de origem verificadas. Se **nenhuma** linha tiver sido escrita no destino, use `financeiroDescartarJornalSemDestinoTeste()`. Se houver divergência, **não force a limpeza**: faça análise manual a partir do histórico e journal.

Compatibilidade com botões antigos: `arquivarLancamentos()` e `ciclar30Lancamentos()` redirecionam para o novo arquivamento A:G. **É obrigatório retirar o módulo legado para evitar funções homônimas.**

## Regras de segurança e limitações

- Apenas o **destino de LAB** com `Configurações!B16 = TESTE` é autorizado.
- A rotina de importação **aceita NFs desde a importação do XML**; não exige faturamento ou recebimento físico. Exige cobrança conferida, consistência de parcelas/valores e validação fiscal, e **não importa simulações internas sem autorização fiscal**.
- Não há envio de dados financeiros pela Consolidadora: é o **financeiro que lê** as abas internas da origem, com acesso autorizado pelo operador.
- O script da Fila apenas cria um movimento `Programado` e mantém a parcela para rastreabilidade. **Não marca pagamentos como Efetivados.**
- As transações internas usam o grupo `Transferencia`; não representam receitas nem despesas no Resumo Anual.
- Os gatilhos do Apps Script pertencem ao usuário que os instala. Outros gatilhos antigos ou instalados por outros usuários devem ser auditados manualmente.
- Scripts no GitHub **não** são automaticamente sincronizados ao Apps Script vinculado. Publicar commits não ativa rotinas nem substitui scripts já instalados.
- A proteção por ID, validações e journal não equivalem a um banco de dados transacional. Revalidar após falhas e testar com cópias antes de qualquer futura migração.

## Testes locais

Requer Node.js. No diretório deste README:

```bash
node testes/importacao_v312.test.cjs
node testes/operacoes.test.cjs
```

**Resultado esperado**: 17/17 e 15/15 aprovados, respectivamente. Os testes são mocks locais e **não** representam execução do Apps Script, autorização de gatilhos, concorrência real ou movimentação de planilhas do Google.
