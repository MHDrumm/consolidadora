# Consolidadora V3 — seis módulos

> Registro de etapa anterior. O procedimento vigente está na [revisão V3.0.2 em TESTE](REVISAO_V3_TESTE.md).

Entrega de 10/11/2026 para homologação em **TESTE**. Reescreve os motores da Consolidadora V2; a planilha de montagem/PDF do fornecedor continua em seu projeto separado.

## O que mudou

| Arquivo | Responsabilidade |
|---|---|
| 01_Configuracoes_Nucleo.gs | IDs, ambiente, layout comum, fornecedores, validações, leitura/escrita e registros duráveis |
| 02_Pedidos.gs | Históricos por fornecedor, número da loja, sincronização, revisão F12 e aprovação/liberação F14 |
| 03_Notas_Recebimentos.gs | Importação única de XML, cobrança, vínculos, FAT, recebimento parcial/integral e REC |
| 04_Saldos_Financeiro.gs | Saldos derivados dos movimentos, critérios da fila financeira e bloqueios externos |
| 05_Painel_Central.gs | Uma única interface, com prévia e confirmação das operações |
| 06_Diagnosticos.gs | Integridade, rastreabilidade e testes em memória |

As telas antigas, geradores de dados LAB, ensaios com IDs fixos, importadores paralelos e ponte financeira de laboratório foram retirados. O mapa de substituição identifica cada um dos 32 módulos anteriores.

Não se trata apenas de repartir o arquivo anterior: há um único motor para cada operação. Os seis módulos têm 98 funções ao todo, incluindo auxiliares e os poucos nomes de compatibilidade, contra 421 funções na exportação original.

## Fluxo implementado

1. Sincronizar importa históricos salvos e identifica o número da loja. Não aprova o pedido.
2. Em **Pedidos**, conferir todos os itens do lote: código, fornecedor, unidade, quantidade, número oficial, evidência e responsável. A prévia mostra a decisão que será registrada. Confirmar executa a homologação F12/F14 e libera as linhas em `Pedidos` uma única vez.
3. Em **Notas e recebimentos**, importar os XMLs pelo botão do Resumo. O mesmo importador registra itens, totais, fatura e duplicatas. Importação não faz FAT nem REC.
4. Vincular expressamente cada item da NF aos pedidos aprovados. Uma NF pode ser dividida entre vários pedidos; a soma deve cobrir exatamente cada item, sem exceder os pedidos. Código, CNPJ e unidade devem corresponder. Não há conversão automática de unidades nem associação automática por semelhança de nome. NF anterior ao pedido é bloqueada.
5. Confirmar o faturamento registra a conferência e os movimentos FAT. A quantidade passa da fábrica para o transporte.
6. Registrar o recebimento com referência única, evidência, responsável e quantidades. Recebimento parcial gera REC e reduz transporte, sem bloquear a fila financeira criada pelo XML.
7. A importação do XML já prepara uma entrada por NF na fila financeira interna. Duplicatas ausentes ou divergentes aparecem como PENDENTE DE COBRANÇA para conferência, sem inventar parcelas ou vencimentos. O recebimento integral apenas atualiza a referência física da NF.

A aprovação de um documento, a aprovação de um pedido, o faturamento e o recebimento são decisões distintas. A integração remove motores paralelos; não transforma uma decisão em autorização automática para todas as etapas seguintes.

**Origem única dos pedidos e NFs (revisão em 16/11/2026):** pedidos novos são montados e salvos exclusivamente nas planilhas de pedido de cada fornecedor, e a Consolidadora importa os históricos. Notas entram pelo importador de XML de TESTE (inclusive simulações XML explicitamente marcadas, quando aplicável). O painel central **não oferece mais criação direta de pedido fictício nem de NF fictícia**; suas funções de homologação, FAT, REC, saldos e auditoria permanecem. A alteração está somente no GitHub e **não foi instalada no Apps Script da planilha** nesta revisão. Agendar a substituição de `pacote/05_Painel_Central.gs` junto com uma próxima rodada de mudanças relevantes.

## Instalação

**Destino:** projeto Apps Script vinculado à Consolidadora V2, ID `1-9pBa3H7_83azxxPqPssnzkfn3JY-GXLDCtrwME75iU`.

1. Guarde o código atual e a lista de gatilhos. Não é necessário apagar dados de teste para instalar.
2. No código atual, execute `desinstalarSincronizacaoAutomaticaF13_5()`. Aguarde concluir qualquer execução em andamento.
3. Substitua os módulos `.gs` da exportação anterior — ou o arquivo único entregue antes — pelos **seis** arquivos da pasta `pacote`. Não mantenha os antigos junto dos novos. Preserve `appsscript.json` e a configuração do projeto.
4. Os nomes `01_...` a `06_...` ajudam a organização; o código não depende da ordem de carregamento. Não instalar na montagem EuroRoma e não substituir o script de PDF/histórico daquela planilha.
5. Confira os IDs e a pasta de XML no início de `01_Configuracoes_Nucleo.gs`. Todos os IDs operacionais centrais ficam ali. **Fornecedores** é agora a única aba de cadastro e configuração das fontes de pedidos (colunas A:L).
6. Execute `testarRegrasConsolidadoraV3()`. Esperado: 20 aprovados, zero falhas, dadosAlterados = 0.
7. Execute `diagnosticarConsolidadoraV3()`. Avisos de pedidos/NFs legados são esperados. Erros de cabeçalho, duplicidade ou integridade precisam ser resolvidos antes de operar. O diagnóstico informa até 25 exemplos para não truncar o log.
8. Atualize a página da planilha. O menu **Consolidadora > Abrir painel central** abre a interface. Também é possível executar `abrirPainelCentralConsolidadoraV2()` no editor.
9. Execute `instalarSincronizacaoAutomaticaF13_5()` e confira que existe somente um gatilho `f135SincronizacaoAgendada`, a cada 15 minutos. Remova gatilhos diretos antigos de importação/vínculo. Gatilhos de outras contas precisam ser conferidos por seus proprietários.
10. Reaponte botões/atalhos antigos para o painel central. Não restaure módulos antigos para fazer um botão obsoleto voltar a funcionar.

Se houver outros scripts no projeto que não constam da exportação revisada, eles não foram verificados nesta entrega. Não misture esses motores com a V3 sem identificar suas funções e seus gatilhos.

## Primeiro teste no Apps Script

1. Abra o Resumo e sincronize duas vezes: na segunda execução, sem mudanças nas origens, não deve haver novos lotes/itens.
2. Selecione um lote novo ou o lote recente preparado para análise. Os cinco lotes de teste/legado conhecidos continuam bloqueados para homologação.
3. Gere a prévia da aprovação e confirme. Verifique as linhas operacionais e os saldos locais. Repetir a mesma intenção não deve duplicá-los.
4. Importe um XML de teste que corresponda ao pedido e seja posterior a ele. Importe novamente e confira que não duplica itens/parcelas.
5. Vincule a NF aos pedidos aprovados e confirme FAT. Teste um vínculo inválido de código/unidade ou quantidade; deve bloquear antes de gravar movimentos.
6. Confira que a fila financeira já contém uma linha da NF antes de receber. Faça um recebimento parcial e depois integral, com outra referência; a fila deve manter apenas um registro da NF, sem perder os dados financeiros.
7. Use **Diagnósticos > Verificar integridade** ao final. O resultado esperado para registros V3 íntegros é `INTEGRIDADE_OK`.

Todos esses passos são de teste. Os testes locais entregues não substituem esta execução com permissões, serviços e dados do Google Apps Script.

## Adicionar outro fornecedor com a mesma estrutura

1. Na única aba `Fornecedores`, preencha A:D: `ID Fornecedor`, `Nome`, **`CNPJ` como texto com 14 dígitos**, `Ativo` = `Sim`. O cadastro da NF funciona sem fonte de pedidos.
2. Para integrar pedidos do fornecedor, preencha E:K na mesma linha: `ID Fonte Pedidos` (por exemplo, `EUROROMA`), `ID Planilha Montagem`, `ID Planilha Histórico`, `Aba Montagem`, `Prefixo Histórico`, `Modo Integração` = `SOMENTE PREPARAÇÃO` e `Fonte Pedidos Ativa` = `SIM`; observações ficam em L. O ID de fonte aceita apenas letras, números, hífen ou sublinhado. Para fornecedor sem integração, mantenha E:K vazias.
3. A montagem precisa ter `Cadastro` com os cabeçalhos `CÓD FORNECEDOR`, `UNIDADE` e `ATIVO`. A posição dessas colunas é descoberta pelo cabeçalho. A aprovação verifica código/unidade nesse cadastro.
4. Os históricos devem usar o layout comum de dez colunas: COD, COD FORN, PRODUTO, COR, QUANTIDADE, UNIDADE, UN por Pacote, Nome COR, $ UN e $. Quantidades e preços devem ser números; códigos devem ser texto.
5. O nome da aba segue o prefixo configurado mais `AAAA-MM-DD_HH-MM-SS`. O número da loja fica em L1:M1, com o rótulo `Nº PEDIDO`, e precisa ocorrer uma única vez em `Índice!A4:A`.
6. Usar a mesma pasta de XMLs configurada no núcleo, ou alterar a pasta central para um lote de importação. Fornecedores dos XMLs precisam estar cadastrados/ativos; a fonte estruturada é exigida para aprovar seus pedidos.

Não é necessário copiar funções por marca. Layout diferente demanda adaptar o perfil comum; o sistema não interpreta PDF ou pedido informal como histórico estruturado.

**Migração de cadastro único (16/11/2026):** o código do pacote usa exclusivamente `Fornecedores` para configurar fontes; a lista `c.fontes` é calculada em memória. A aba antiga `Fontes - Pedidos` foi **excluída da Consolidadora V3 de laboratório em 16/11/2026** após migração e comparação integral dos registros dos dois fornecedores, atualização do código e execução informada dos testes (20/20 aprovados) e diagnóstico (`INTEGRIDADE_OK`, zero erros/avisos). Repita o diagnóstico após a exclusão e faça os testes funcionais de sincronização e validação de NF antes de considerar essa migração operacionalmente homologada. Os testes registrados, os lotes homologados e seus vínculos não devem ser reimportados ou limpos para esta migração.

## Retomada e rastreabilidade

O Google Sheets não oferece transação atômica entre várias abas. A V3 registra a intenção antes dos efeitos, usa IDs determinísticos e valida o conteúdo ao repetir uma gravação.

- Aprovação: registro técnico em `Pedidos Fonte - Lotes!P` preservando a observação anterior, com o plano, evidência, responsável e hash. Confirmações dos itens ficam em S:W e o número oficial do lote em M.
- NF: registro técnico em `NF - Financeiro XML!O`, preservando o texto anterior. Identifica a importação e a decisão de faturamento.
- Recebimento: protocolo em `Recebimentos NF - Lotes`, com plano e hash em J.
- FAT/REC: registros em `Movimentações`, ligados aos protocolos de conferência física. Saldos são projeções desses movimentos; a fila financeira nasce do XML e recebe o identificador de recebimento integral somente quando ele existir.

Registros maiores são compactados automaticamente para caber na célula; não editar manualmente o trecho `[CEV3]` nem os detalhes JSON. Os hashes detectam alterações acidentais; não são assinatura digital ou barreira contra um editor malicioso com acesso ao código/dados.

Se houver interrupção, use **Retomar operações**. Se ela ocorreu durante a importação de XML, importe primeiro os mesmos arquivos novamente. Planos preparados reservam capacidade, impedindo outra NF ou outro protocolo de consumir a mesma quantidade antes da retomada.

Quando a fonte, o cadastro ou o conteúdo registrado mudam, a retomada pode bloquear por conflito. O sistema não sobrescreve o conflito nem cria uma segunda operação para contorná-lo. Confira o registro e a origem antes de corrigir.

Limites configurados: 300 itens/vínculos por operação, 200 XMLs por lote de pasta e 10.000 linhas por tabela. Um registro lógico pode ter até 2 MB; o registro compactado precisa caber em 45.000 caracteres. Grandes operações podem exigir retomada por limite de execução do Apps Script. Não houve medição de desempenho no serviço Google nesta entrega.

## Dados antigos e limites da entrega

As abas e os registros antigos não são apagados nem promovidos automaticamente. Pedidos operacionais sem a aprovação rastreável V3 permanecem fora do motor novo. NFs antigas precisam ser verificadas pela reimportação do XML antes de entrar no fluxo unificado. Vínculos/movimentos legados incompatíveis bloqueiam a operação, em vez de serem ignorados ou somados de novo.

Conferências documentais, comparações e exceções comerciais antigas — incluindo documentos sem solicitação original estruturada — permanecem arquivadas nas abas. Não são interpretadas como aprovação F14 nem convertidas automaticamente em pedidos V3.

Esta versão está habilitada apenas para **TESTE**. A publicação tem prévia por CNPJ/código/unidade; a escrita nas montagens continua bloqueada. A integração financeira termina na fila interna de teste, sem envio externo. Alterar uma flag não habilita produção: é necessária uma implantação própria, com migração e homologação dos destinos. O bloqueio é deliberado e mantém o escopo de testes do projeto.

Não há consulta de eventos/cancelamentos na SEFAZ, assinatura fiscal, emissão de NF, estorno/cancelamento operacional, regras de devolução ou aprovação de exceções comerciais neste pacote. O faturamento pede atestado humano da situação fiscal. Não usar uma NF cancelada ou uma divergência pendente para concluir o fluxo.

Em caso de retorno ao código antigo após usar a V3, pausar gatilhos e guardar uma cópia das planilhas e dos registros novos. O código antigo não entende os protocolos V3; voltar o código não desfaz FAT, REC ou aprovações já gravadas. A reversão de dados precisa ser conferida, não feita por simples restauração de scripts.
