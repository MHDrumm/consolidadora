# Sincronização de saldos LAB — múltiplos fornecedores (V3)

> Registro de etapa anterior. O procedimento vigente está na [revisão V3.0.2 em TESTE](REVISAO_V3_TESTE.md).

**Ambiente: TESTE. Nenhum fluxo deste projeto está em uso diário.**
Esta alteração usa as mesmas funções de cálculo, conferência e proteção de F/G para EuroRoma, Círculo e futuros fornecedores. Não libera publicação comercial nem envio ao financeiro externo.

## O que mudou

- A sincronização deixou de exigir exatamente um destino EuroRoma.
- O cadastro de destinos é feito na aba `Destinos - Saldos LAB` da **Consolidadora V3**: `15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0`.
- O motor consulta somente linhas `Autorizado LAB = SIM`; os destinos também precisam ser fontes ativas em `Fontes - Pedidos`.
- IDs da montagem, histórico usado pela V3, histórico configurado na montagem e CNPJ precisam conferir literalmente com os cadastros.
- Todos os destinos são pré-validados antes de gravar; se um fornecedor apresentar divergência, **somente ele** fica bloqueado e é listado no resultado. Uma falha durante gravação pode exigir conferência manual das linhas F/G do fornecedor afetado.
- O gatilho existente `f135SincronizacaoAgendada` continua sendo o único gatilho central; **não instalar novos gatilhos**.
- Os botões do Painel Central > Saldos passam a se referir a todos os fornecedores autorizados.
- A seção **Saldos** oferece a prévia e a sincronização F/G do LAB. Veja os botões atuais no [guia do painel](PAINEL_CENTRAL_V313_BOTOES_E_SALDOS.md).

## Cadastro inicial já criado na V3

| ID Fornecedor | CNPJ | ID Montagem | ID Histórico V3 | ID Histórico Montagem | Autorizado LAB |
| --- | --- | --- | --- | --- | --- |
| EUROROMA | 07182774000120 | 1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU | 1XaoaRV8_UvGi9lG20onLyF5i1yxu_DNie0vSR54A35o | 1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY | SIM |
| CIRCULO | 84043009000170 | 17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0 | 1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w | 1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w | SIM |

**Importante:** na EuroRoma, os históricos são diferentes por decisão antiga de LAB; **não** igualá-los automaticamente. A função exige ambos os IDs exatos e só lê saldos derivados de pedidos homologados na V3.

## Como incluir um novo fornecedor (sem alterar código)

1. Preparar montagem de pedidos com abas `Configurações`, `Cadastro`, `Pedido`, `Resumo`, seguindo o layout padrão e com dados apenas de testes.
2. Cadastrar o fornecedor na V3 em `Fornecedores` e `Fontes - Pedidos`, deixando a fonte ativa e apontando aos IDs corretos.
3. Na montagem, informar `CNPJ fornecedor`, `ID planilha montagem`, `ID histórico pedidos`, `ID Consolidadora V3`, `Primeira linha de itens`, `Última linha de itens`; manter `Publicação de saldos = DESATIVADA`.
4. Inserir uma linha em `Destinos - Saldos LAB` com as cinco identidades e `Autorizado LAB = NÃO` até o diagnóstico.
5. Com as informações validadas, mudar explicitamente para `SIM`; executar a prévia e só depois sincronizar manualmente.
6. Verificar as células F/G de um SKU coberto e os indicadores `Configurações`/`Resumo`. SKUs sem cobertura confiável continuam vazios; não presumir zero.

Limite inicial de 30 destinos autorizados/configurados por aba; aumentar conscientemente após teste de desempenho.

## Migração para o Apps Script ativo

**Este branch/PR NÃO instala automaticamente o código nos projetos Apps Script.**

1. Confirmar que o `f135` atual continua ativo, e salvar backup do projeto Apps Script V3.
2. Substituir **apenas** o conteúdo de `04_Saldos_Financeiro.gs` e `05_Painel_Central.gs` pelas versões deste branch. Manter os outros quatro módulos.
3. Executar `cePainelPreviaSincronizacaoSaldosTeste()` no Apps Script. Esperado: dois destinos autorizados, EuroRoma e Círculo, ambos com `PREVIA_OK` ou bloqueios explícitos; **zero alterações**.
4. Se as prévias estiverem corretas, executar `cePainelSincronizarSaldosTeste()` uma vez. A função considera destinos independentemente, e mostra fornecedores sincronizados/bloqueados.
5. Conferir o SKU `CI-00172`, produto `360449.1205`, na planilha Círculo: `Pedido!F1397 = 2`, `G1397 = 0` após o recebimento integral da NF fictícia 990001010; conferir que a EuroRoma permanece intacta e coerente.
6. Verificar que o agendamento `f135SincronizacaoAgendada` continua único e que `PUBLICAR_SALDOS=false`, `ENVIAR_FINANCEIRO=false`.
7. O script de montagem Círculo ainda exibe indicadores textuais antigos como `Automação: PENDENTE DE INSTALAÇÃO`. Eles não ativam/desativam o gatilho e devem ser atualizados em uma revisão própria com confirmação da instalação real.

## Testes e limites

- Sintaxe dos dois arquivos alterados: validada em JavaScript.
- 16 testes locais com dublês da integração: autorização EuroRoma/Círculo/terceiro, duplicatas, CNPJ/histórico divergentes, SIM/NÃO, bloqueios de publicação/financeiro, isolamento de falhas, execução independente e resultado de três fornecedores.
- **Não executado dentro do Apps Script ativo**: ainda falta verificar permissões, tempo de execução e resultados reais de prévia/gravação.
- Todo registro continua **TESTE**. O conteúdo escrito em F/G na montagem é apenas uma projeção de laboratório, não um saldo comercial.

## Arquivos alterados

- `pacote/04_Saldos_Financeiro.gs`
- `pacote/05_Painel_Central.gs`

A aba `Destinos - Saldos LAB` já foi criada diretamente na V3, e por isso não aparece como diff de código no repositório.
