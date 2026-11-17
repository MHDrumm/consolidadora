# Revisão da Consolidadora V3.0.2 em TESTE

## Pacotes ativos e responsabilidades

| Projeto | Instalar em conjunto | Responsabilidade |
| --- | --- | --- |
| Consolidadora | Seis módulos de `pacote/` | Importar históricos, homologar, importar XML, conferir FAT/REC, calcular saldos e preparar a fila financeira interna |
| Montagens EuroRoma e Círculo | Cinco módulos de `pedidos/comum/`, com o mesmo código nas duas | Reservar número, montar o pedido e registrar o histórico do fornecedor |

Os arquivos específicos antigos da EuroRoma foram removidos da árvore ativa e estão no Git anterior a esta revisão. O painel aponta para a V3. Os nomes antigos de sincronização foram retirados do código ativo e ainda são identificados no inventário de gatilhos. Tanto o painel como o agendamento entram pela mesma função de importação dos pedidos. O gatilho deixa de escrever saldos nas montagens. O motor LAB permanece coberto por testes isolados e a interface conserva as prévias. As exportações PDF/XLSX são bloqueadas nesta revisão, inclusive por chamada direta. A montagem valida a reserva e salva o histórico de teste de forma independente do PDF.

## Concorrência e retomada

- A Consolidadora recalcula a operação antes de confirmar, dentro do `ScriptLock`, e confirma o envio das gravações ao Sheets antes de liberar o bloqueio em caso de sucesso.
- O projeto da montagem usa seu próprio `ScriptLock`. Históricos novos sinalizam `PREPARADO` em U1 antes de popular A:J e `CONCLUIDO` após confirmar a gravação do índice. A Consolidadora pula históricos em preparo, conta os pulados e continua lendo históricos anteriores sem marcador. O marcador evita que a importação agendada leia um pedido novo parcialmente preenchido.
- As gravações FAT/REC e XML mantêm os estados e IDs que permitem retomada. A leitura dos metadados aceita tanto registros no início da célula como registros depois de observação humana. Reimportar um XML concluído com o mesmo conteúdo deixa os registros fiscais intactos e confere a projeção de trânsito.
- O bloqueio é por projeto Apps Script. Ele não coordena edições manuais nem outros projetos que apontem para o mesmo arquivo. Mantenha um único projeto gravador por histórico de teste. Se houver interrupção entre a criação da aba e a conclusão do índice, confira A:J, L:M, N:S, U1 e a reserva antes de corrigir a aba em preparo. Repetir o salvamento pode encontrar a reserva ou o número já registrado. Guarde a evidência do erro e use cópia para correções.

## Importação automática de XML

A gravação continua manual. Hoje a rotina enumera a pasta inteira, abre e analisa cada XML sob o bloqueio da Consolidadora e valida todo o lote antes das gravações. O limite atual é 200 XMLs. Um XML divergente ou inválido pode bloquear todos os arquivos daquele lote. Um gatilho recorrente duplicaria leituras, disputaria o mesmo bloqueio com pedidos e recebimentos e repetiria erros persistentes. O parser rejeita DTD e declarações de entidades antes de iniciar a leitura do documento.

Uma etapa futura pode ensaiar a descoberta de arquivos em uma pasta exclusiva de laboratório, com limite por execução, identidade por ID do Drive e hash do conteúdo, e estados por arquivo. Antes de agendar, validar em cópias o isolamento de um XML inválido, reenvio do mesmo conteúdo, mesma chave com conteúdo divergente, recuperação após interrupção e concorrência com a operação manual. A confirmação de faturamento e recebimento continua no painel. A fila financeira permanece interna.

## Testes e riscos

A execução inicial em `main` terminou com 3 de 9 arquivos de teste aprovados. Foram atualizados caminhos, fixtures e expectativas da API de saldos, removidas verificações de um gerador de NF ausente do código atual e incluídos testes de regressão com os módulos carregados juntos.

A suíte local cobre seleção por fornecedor, código, unidade e data, saldos e trânsito com cobertura parcial, simulações de FAT/REC, bloqueio de integrações, preservação de metadados, contenção e ordem de flush, lote de pedido já importado, histórico em preparo e reimportação de um XML fictício após interrupção. O dublê de XmlService recebe uma árvore sintética. Permissões, tempos de execução, fórmulas, comportamento real do parser e estado dos gatilhos instalados ainda precisam de validação no Google Apps Script.

Os ensaios anteriores da V3 orientaram os casos EuroRoma/Círculo, o recebimento parcial e o caso em que apenas SKUs cobertos aparecem nos saldos. Os números e estados anteriores são evidência histórica do projeto. Nenhum resultado desta revisão atesta o estado atual das planilhas ou o processamento do XML Círculo Natural 990001012 no Drive.

## Ordem de atualização futura

1. Criar cópias das planilhas de laboratório, históricos e pasta de XML. Exportar os scripts instalados, o manifesto e o inventário de gatilhos de cada conta proprietária. Pausar gatilhos e aguardar as execuções em curso nas cópias.
2. Ajustar os IDs das cópias no núcleo e nas configurações das montagens e da aba Fornecedores. Conferir particularmente o histórico da EuroRoma, pois a fase inicial de LAB e a configuração posterior usaram IDs distintos. Conferir que U1 está livre para o marcador nos históricos novos e que todas as integrações estão bloqueadas.
3. Atualizar primeiro os seis módulos da V3 juntos, sem misturar os aliases ou painéis antigos. Rodar diagnóstico e testes em memória. Verificar metadados de NF sem observação anterior e operações marcadas como incompletas. Corrigir divergências só após reproduzi-las na cópia.
4. Atualizar cada montagem com os cinco módulos comuns. Conferir o histórico correto e o layout A:J, L:M, N:S e U1. Reservar e salvar um pedido fictício de cada fornecedor. Confirmar PDF/XLSX bloqueados e preservação de F/G.
5. Importar os pedidos manualmente duas vezes e conferir uma única entrada por item. Homologar explicitamente. Importar os XMLs simulados pelo painel, incluindo Círculo Natural 990001012 se disponível na pasta da cópia, conferir trânsito, registrar recebimento parcial e integral e verificar a fila interna. Repetir com fornecedor ativo distinto, vínculo incompatível e tentativa de baixa em duplicidade.
6. Só após aprovação desses ensaios instalar o gatilho único `f135SincronizacaoAgendada` no projeto V3 e o gatilho único de reserva em cada montagem. Conferir em duas execuções que o agendamento importa apenas pedidos e que F/G segue sem alteração pela V3. O intervalo do gatilho é de 15 minutos.
7. Se for necessário reverter, pausar os gatilhos e preservar uma cópia do estado pós-teste. Restaurar os pacotes anteriores e as cópias dos dados em conjunto. Restaurar apenas o código não desfaz aprovações, recebimentos ou alterações nas tabelas.
