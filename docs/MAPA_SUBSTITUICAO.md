# Mapa de substituição dos módulos V2

> Registro de etapa anterior. O procedimento vigente está na [revisão V3.0.2 em TESTE](REVISAO_V3_TESTE.md).

Os seis arquivos V3 substituem o conjunto anterior. Os dados das abas antigas são preservados; os motores e as telas antigos não são carregados.

| Arquivo anterior | Destino / decisão |
|---|---|
| Importar XML | Removido; um único importador XML integrado. |
| ImportadorSeguro | Substituído pelo importador do módulo 03. |
| ValidadorConferencia | Validações comuns e de vínculo, módulos 01/03. |
| RegrasMovimentacao | Substituído pelo livro de movimentos e regras 03/04. |
| RegistroRecebimento | Ensaio fixo removido. |
| RegistroGeralSimulado | Rotina simulada antiga removida. |
| PainelMovimentacoes | Painel antigo removido. |
| abrirPainelConferenciaV2 | Painel antigo removido. |
| LaboratorioAprovacaoParcial | Laboratório fixo removido. |
| PainelAprovacaoParcialLAB | Painel antigo removido. |
| PainelIntegradoOperacional | Painel antigo removido. |
| LiberacaoPedidosFabrica | Liberação isolada substituída pela aprovação F12/F14 no módulo 02. |
| FaturamentoParcialXMLLab | Faturamento fixo LAB removido; vínculos no módulo 03. |
| RecebimentoFisicoXmlLab | Ensaio fixo removido; recebimentos no módulo 03. |
| PainelRecebimentoNF | Interface substituída pelo painel único 05. |
| PreparacaoFinanceiraXML | Cobrança integrada à importação XML 03 e elegibilidade 04. |
| PreviaFinanceiraRecebimento | Painel antigo removido; regra financeira unificada em 04. |
| PainelUnificadoRecebimento | Painel antigo removido. |
| PonteOperacionalFinanceira | Ponte LAB removida; não há motores financeiros paralelos. |
| CicloOperacionalLimpo | Gerador de dados fixos removido; testes agora em memória. |
| PainelOperacionalGeralV2 | Motor LAB removido; único motor em 02/03/04. |
| HomologacaoPedidosXmlV2 | Pareceres LAB antigos não autorizam o fluxo novo. Rotinas antigas removidas. |
| IntegracaoHistoricoPedidos | Sincronização genérica no módulo 02. |
| PainelCentralConsolidadoraV2 | Uma única interface reescrita em 05; nome de abertura preservado. |
| AuditoriaSaldosMultifornecedorV2 | Auditoria de integridade em 06; saldos em 04. |
| RetornoSaldosFase11 | Prévia consolidada por CNPJ/código/unidade em 04; publicação externa bloqueada. |
| EnsaioF11NasOriginais | Ensaio com escrita nas origens removido. |
| HomologacaoPedidosF12 | Triagem e decisão ligadas à aprovação/liberação F14 em 02. |
| EnsaioHomologacaoF12_2 | Ensaio fixo removido. |
| VinculosPedidosF13 | Número da loja integrado à sincronização 02. |
| SincronizacaoAutomaticaF13_5 | Único agendamento mantido em 02; sem aprovar/faturar/receber automaticamente. |
| AuditoriaFinalF13_6 | Diagnóstico único em 06. |

Os únicos nomes antigos mantidos são os de abertura do painel central, sincronização, instalação/remoção do gatilho e dois diagnósticos de compatibilidade. As demais funções antigas deixam de existir. Botões e atalhos antigos devem ser apontados para `abrirPainelCentralConsolidadoraV2`. Não adicionar os módulos antigos ao lado dos novos para recuperar uma tela removida.
