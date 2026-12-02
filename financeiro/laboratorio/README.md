# Controle Financeiro — Laboratório, Apps Script

## Produção assistida

Os quatro módulos atendem o Controle Financeiro com `Configurações!B16=PRODUÇÃO`. A prévia de importação também está disponível em `PREPARAÇÃO`. A importação confere a origem oficial e mantém dados de ensaio fora da Fila de NFs.

| Rotina | Instalar | Diagnosticar | Desativar |
| --- | --- | --- | --- |
| Importação de NFs, diária às 6h | `financeiroInstalarImportacaoDiariaProducao()` | `financeiroDiagnosticoImportacaoDiariaProducao()` | `financeiroDesativarImportacaoDiariaProducao()` |
| Agenda de provisões, diária às 7h | `financeiroInstalarAgendaProvisoesProducao()` | `financeiroDiagnosticoAgendaProvisoesProducao()` | `financeiroDesativarAgendaProvisoesProducao()` |
| Edição da planilha | `financeiroInstalarGatilhoNfProducao()` | `financeiroDiagnosticoGatilhoNfProducao()` | `financeiroDesativarGatilhoNfProducao()` |

Os horários seguem Brasília. O acionador de edição define `Configurações!B17=ATIVA_PRODUCAO` durante a instalação. Na **Fila de NFs**, preencha conta e data e marque uma única parcela como **Programado**. Uma parcela válida gera um lançamento **Programado**. O menu **Financeiro → Transferir parcela programada** permite retomar uma parcela já programada. O mesmo acionador atualiza situações de transferências e provisões. A agenda diária gera previsões e sincroniza vínculos existentes. A confirmação bancária e a programação de provisões são ações do operador.

## Laboratório

As instruções abaixo descrevem o perfil anterior de TESTE.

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
| `03_Menu_Arquivamento_Transferencias_TESTE.gs` | Menu **Financeiro TESTE**, diagnóstico, geração manual de par **Programado ou Efetivado**, sincronização do estado real dos dois lados e arquivamento seguro **A:G somente Efetivado**. Usa um jornal para detectar e recuperar arquivamento interrompido. |
| `04_Provisoes_Agenda_TESTE.gs` | Agenda recorrente por competência, geração de 12 meses, programação manual segura, prevenção de duplicidade com NF, sincronização de pagos, suspensão e alertas. Reutiliza os acionadores dos outros módulos. |
| `05_Recebiveis_Cartao.gs` | Programa e confirma parcelas da aba Recebíveis de Cartão e consulta o histórico pelo identificador da parcela. |
| `testes/*.test.cjs` | Testes simulados de lógica, sem acesso a planilhas reais (17 importação + 21 operações + 18 provisões). |

As abas **Resumo Anual, Fluxo Diário, Linha Tempo 2.0, Saldos por Conta, Conciliação Bancária, Provisões, Painel de Conferência e Auditoria do Arquivo** utilizam fórmulas. Não precisam de gatilhos próprios. A conciliação com extrato e a confirmação `Efetivado` continuam manuais. A programação de provisões é feita exclusivamente por comando explícito no menu, e não por simples alteração da célula.

## Instalação — apenas na cópia de laboratório

1. Faça uma cópia de segurança e abra a planilha financeira de TESTE acima. No menu **Extensões → Apps Script**, confira que o projeto pertence a **essa cópia**.
2. **Retire/substitua o módulo antigo** `Controle_Financeiro_Arquivamento_Revisado.gs` e outras versões antigas de arquivamento (`onOpen`, `arquivarLancamentos`, `ciclar30Lancamentos`). O código antigo arquivava apenas **A:F** e usava listas de configurações antigas. **Nunca mantenha dois `onOpen()` concorrentes nem versões duplicadas das mesmas funções.**
3. Crie quatro arquivos `.gs` no projeto e cole **apenas** os conteúdos completos dos quatro arquivos acima. Não deixe a versão `...Consolidadora_TESTE.gs` anterior à revisão V3.1.2 junto à nova versão; ela tem os mesmos nomes de funções.
4. Salve e atualize a página da planilha. O menu **Financeiro TESTE** deverá aparecer. **Nenhum gatilho foi instalado pelo simples ato de colar ou atualizar.**
5. Execute `financeiroDiagnosticoGeralTeste()` (ou pelo menu), depois `financeiroPreviaImportacaoDiariaTeste()` e `financeiroPreviaArquivamentoTeste()`. Confira o log do Apps Script **antes de qualquer gravação**.
6. Se a prévia estiver coerente, execute manualmente `financeiroExecutarImportacaoDiariaTeste()`. A Fila contém parcelas de TESTE pré-existentes e a importação precisa preservar esses registros.
7. Para habilitar **a importação diária**, execute **explicitamente** `financeiroInstalarImportacaoDiariaTeste()`. O agendamento diário do Apps Script é aproximado, não um horário fixo de minuto.
8. Para habilitar **Fila → Lançamentos**, execute **explicitamente** `financeiroInstalarGatilhoNfTeste()` (autorize o gatilho de edição). A instalação muda `Configurações!B17` para `ATIVA_TESTE`; até lá, o campo permanece `INATIVA` e alterar `Fila!H` não transfere nada.
9. Para uma transferência entre contas, preencha `Transferências!A:F`, escolhendo `Programado` **ou** `Efetivado`, selecione uma célula da linha e use **Financeiro TESTE → Gerar par da transferência selecionada**. São gerados os dois lados, `Saida` e `Entrada`, com o mesmo ID e a mesma situação. `Efetivado` significa **confirmação manual já conferida** no contexto de TESTE; o script nunca consulta bancos. `A programar` e `Cancelado` não geram lançamentos novos. Alterar apenas `Transferências!F` numa operação já criada **não** modifica os movimentos de Lançamentos.
10. Depois que os **dois movimentos** forem alterados manualmente para `Efetivado` em `Lançamentos!G` (e houver o gatilho de edição do módulo 01 instalado), `Transferências!F` é sincronizada para `Efetivado` automaticamente. Isso também funciona para movimentos arquivados. Para regularizar pares anteriores, use **Financeiro TESTE → Sincronizar situação das transferências** ou `financeiroSincronizarTransferenciasTeste()`; a rotina não efetiva nenhum lançamento.
11. Para arquivar, execute `financeiroPreviaArquivamentoTeste()` e confira. Depois, no menu, **Arquivar somente efetivados**. A rotina arquiva **A:G** dos movimentos Efetivados; Programados e Cancelados ficam em A10:G89. O histórico começa na linha 2 da aba **Histórico de Lançamentos**. O arquivamento também tenta sincronizar os pares já efetivados, inclusive no histórico.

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
node testes/provisoes.test.cjs
```

**Resultado esperado**: 17 testes do importador, **21 do módulo de operações** e **18 do módulo de provisões** aprovados. Além disso, 10 cenários integrados de transferência foram conferidos com dados simulados e serviços Apps Script substituídos por mocks. Testes locais não substituem a execução real no Google Sheets. Os testes são mocks locais e **não** representam execução do Apps Script, autorização de gatilhos, concorrência real ou movimentação de planilhas do Google.

## Atualização v1.1 — transferências diretas (20/11/2026)

**Na atualização de transferências v1.1, os arquivos 01 e 03 mudaram; a implementação posterior de provisões também atualizou o 02 e acrescentou o 04. Instale agora a versão dos quatro módulos deste branch no Apps Script de TESTE.** O gatilho `financeiroAoEditarFilaNfTeste` já instalado continua sendo usado: não instale um segundo `onEdit`. Para conferir se ele está instalado, execute `financeiroDiagnosticoGatilhoNfTeste()`.

Primeiro execute `financeiroSincronizarTransferenciasTeste()` para reconciliar pares antigos, como `TRF-TESTE-001`, se ainda estiverem `Programado` no cadastro e já `Efetivado` nos dois lados. Verifique que as fórmulas G:K mostrem `PARES OK`. Depois crie um **novo** ID de teste (não reutilize outro). `Efetivado` em F gera ambos os movimentos já efetivados; `Programado` gera ambos programados. A edição de somente um lado não é suficiente para promover o cadastro a `Efetivado`.

Por segurança, uma transferência Programada existente não pode ser efetivada simplesmente trocando a célula F e executando novamente o gerador. Confirme a situação dos dois movimentos em Lançamentos. O script atualiza F quando ambos estão consistentes. Não há automação bancária e nenhum gatilho é instalado durante a atualização do código.

## Histórico ampliado no laboratório (20/11/2026)

- `Lançamentos!A10:G89` permanece como área ativa (80 linhas por ciclo); os efetivados arquivados ficam em **Histórico de Lançamentos!A2:G4902**. A aba oculta **Base dos Relatórios** reúne os dados para as fórmulas.
- Fórmulas com limites antigos `999` referentes a Lançamentos foram estendidas até `5000`, assim como as buscas de IDs dos módulos 01 e 03.
- Quando a linha 5000 estiver ocupada, o arquivamento deve bloquear por capacidade, sem substituir registros. Antes de esgotar essa faixa, revisar o desempenho e ampliar novamente os limites.
- NFs com estado `Transferido` permanecem na Fila para evitar reimportação; use filtros para ocultá-las, não exclua registros.
- Para o histórico ampliado e as provisões, atualizar **01, 02 e 03** e adicionar o módulo **04** no Apps Script financeiro LAB. Não instalar um segundo gatilho; os **dois gatilhos existentes** continuam iguais.
- Todos os dados são de TESTE; mudanças manuais de situação no histórico não são, por si, evidência de falha do script. Uma futura política de retificação e proteção só será necessária antes do uso definitivo.

## Agenda de provisões (20/11/2026) — exclusivamente LAB

### Planilha existente, já reestruturada

- Aba **Provisões**: cadastro único, colunas A:L. `L` contém um ID estável `PRV-0007`, etc. Em `J`, o estado da **recorrência** é `A definir`, `Ativo` ou `Suspenso`. Isso NÃO significa pago.
- Aba **Agenda de Provisões**: criada, com 12 competências iniciais da despesa fictícia **Luz (R$ 500; vencimento dia 25)**, novembro/2026 a outubro/2027. Cada competência tem ID `PRV-0007-202611`, ... . As 12 linhas de teste já existem; **não é necessário criá-las novamente**.
- Colunas da Agenda A:Q: ID da competência, ID do cadastro, competência, descrição, vencimento, grupo, conta, previsto, situação, realizado, variação, ID do lançamento, quantidade de vínculos, conferência, alerta, observações e atualizado em.
- A Agenda mostra previsões **30, 60, 90 dias**. `Provisões!B3`, `Fluxo Diário!H7` e `Linha Tempo 2.0!H7` usam somente competências **Previsto**, evitando dupla contagem com valores já `Programado` em Lançamentos.
- **Nunca copiar as 12 previsões para Lançamentos**. Elas não representam 12 pagamentos bancários.

### Apps Script, atualização necessária

**Substituir os módulos 01, 02, 03 e adicionar o módulo 04 no Apps Script financeiro do LAB.** Os commits no GitHub NÃO atualizam o script vinculado. Atualizar e salvar o código não instala gatilhos. Não remover nem reinstalar os dois gatilhos existentes: `financeiroAoEditarFilaNfTeste` e `financeiroExecutarImportacaoDiariaTeste`.

No menu Financeiro TESTE, após atualizar a página, ficam disponíveis:

- `financeiroPreviaAgendaProvisoesTeste()`: prévia somente leitura.
- `financeiroAtualizarAgendaProvisoesTeste()`: gerar/atualizar competências dos próximos 12 meses, sem criar lançamentos.
- `financeiroProgramarProvisaoSelecionadaTeste()`: selecionar **uma linha da Agenda** em `Previsto` para criar **uma saída Programado** em `Lançamentos!A10:G89` com `[ID da competência]` na descrição. Repetir retorna `JA_PROGRAMADO`; a rotina bloqueia inconsistências e NFs com nome, valor e vencimento semelhantes.
- `financeiroSincronizarProvisoesTeste()`: procurar a situação real na área ativa e no Histórico de Lançamentos; `Efetivado` gera `Pago` e recupera o valor realizado. A diferença `Previsto - Realizado` fica em Agenda K.
- `financeiroDiagnosticoProvisoesTeste()`: leitura das contagens, estados e alertas.

A edição do cadastro A:L do grupo Provisões regenerará apenas competências futuras. `Suspenso` deixa de gerar futuras competências e marca as futuras ainda não lançadas como Suspenso; **não modifica pagamentos existentes**. `Ativo` retorna essas ocorrências a Previsto. O gatilho diário já instalado atualizará a agenda ao concluir a importação fiscal; falha na agenda será apenas aviso, sem desfazer NFs importadas. Não há ativação bancária.

### Recorrência

- **Mensal:** gera uma competência por mês na janela móvel de 12 meses, a partir da data inicial F (ou do mês atual). D define o dia regular; se D vazio, usa o dia de F. Para 29–31, limita ao último dia do mês.
- **Anual:** uma competência por ano dentro da janela, usando D + mês E, ou data inicial F.
- **Sob demanda / A confirmar:** uma única competência quando houver uma data F válida.
- Sem valor, conta, grupo ou recorrência `Ativo`, não programa automaticamente. `A definir` mantém o compromisso apenas no cadastro.
- O cadastro não é um histórico de pagamentos. Não apague competências anteriores; a agenda cresce até 1.000 linhas. Ampliar capacidade mediante revisão dos limites de fórmula e script.
- A programação exige uma ação explícita. A simples mudança manual de `Agenda!I` para Programado **não** cria um lançamento: a coluna N indica vínculos inconsistentes.
- NFs de fornecedores mantêm-se na Fila; o módulo de provisões é destinado a outras despesas. A checagem semântica de duplicidade com NF é conservadora; não substitui conferência humana.

### Teste recomendado

1. Prévia da agenda: **0 novos** (Luz já semeada).
2. Selecione a Agenda linha 7 e use **Programar provisão selecionada**.
3. Confira que o lançamento único contém `[PRV-0007-202611]`, Banri, Saída, R$ 500, `Programado`, e que a Agenda linha 7 passa a Programado. `Agenda!B3` diminui, pois o compromisso já entra em Fluxo Diário por Lançamentos.
4. Repita a mesma ação; espere `JA_PROGRAMADO`.
5. Para simular quitação, altere `Lançamentos!G` desse ID para `Efetivado` (valor real pode ser diferente, por ex. R$ 478,50); a Agenda vira Pago, preenche o valor real e calcula a variação.
6. Prévia/arquivamento A:G se desejado, conferindo que o vínculo sobrevive.
7. Mude `Provisões!J7` para Suspenso (os meses futuros não programados são suspensos), depois volte para Ativo para retomar as previsões.

**Conciliação bancária permanece adiada, conforme solicitação.** Todos esses registros são somente de TESTE; não correspondem a desembolsos reais.
