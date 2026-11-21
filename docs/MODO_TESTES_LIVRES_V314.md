# Consolidadora V3.1.4 — Modo TESTES LIVRES (21/11/2026)

## Decisão e escopo

O usuário autorizou trabalhar com liberdade sobre os **dados de ensaio** e, se necessário, reinicializar os registros. Esta liberação foi implementada na **main** e **não inicia produção comercial**. O nome técnico `AMBIENTE='PRODUCAO'` é mantido por compatibilidade com os dados já criados; o cabeçalho do Painel passa a indicar **TESTES LIVRES**.

A liberação não significa remover validação de CNPJ, conciliação de saldos, prevenção de duplicatas, confirmação de quantidades, rastreabilidade de NF/pedido, travas de concorrência, limites de escrita ou controles de origem. Esses controles tornam os testes verificáveis, inclusive quando erram.

## Recursos habilitados

| Recurso | Após instalar o código | O que inicia a operação |
|---|---|---|
| Sincronização manual dos históricos | Disponível | Resumo > Sincronizar pedidos |
| Homologação de pedidos e atualização da triagem | Disponível | Pedidos/Operações > Gerar prévia > Confirmar |
| XML autorizado e XML **fictício CEV3** | Disponível | Resumo > Importar XMLs ou ciclo |
| Importação automática de **novos XMLs** | Disponível | Resumo > Importar apenas XMLs novos ou gatilho F135 |
| Recalcular saldo de fábrica, trânsito e recebimento | Disponível | Saldos/Diagnósticos > Recalcular |
| Enviar F/G às montagens de EuroRoma e Círculo | Disponível | Saldos > Gerar prévia > Confirmar; ou ciclo F135 |
| Faturar, vincular NF a pedido, receber parcialmente/integralmente | Disponível | Notas e recebimentos/Operações > Prévia > Confirmar |
| Gatilho único F135 (15 minutos) | **Permitido, mas não instalado por esta atualização** | Diagnósticos > Instalar gatilho automático F135 |
| Executar ciclo único sem gatilho | Disponível | Diagnósticos > Executar ciclo completo F135 agora |
| Desinstalar gatilho F135 | Disponível | Diagnósticos > Desinstalar gatilho F135 |
| Arquivamento mensal/duplicados XML (módulo 07) | Disponível **se o módulo opcional for instalado** | Diagnósticos > Prévia > Confirmar; ou instalar gatilho mensal |
| Instalar/remover gatilho mensal do arquivamento | Disponível com módulo 07 | Diagnósticos > botões específicos |
| Compatibilidade: `publicarSaldosConsolidadoraV3(req)` e `cePublicarSaldosComerciaisV3(req)` | Desbloqueadas como aliases | Exigem exatamente o mesmo token e confirmação de `cePainelSincronizarSaldosMontagensAssistida(req)` |

Para importar XML fictício, o arquivo precisa do envelope `CEV3Simulacao`, marcadores `ambiente=TESTE`, `autorizacaoSEFAZ=NAO_EXISTE`, série 999, número fictício e declaração expressa de ausência de validade fiscal. **Não** se permite retirar a validação de autorização de XMLs fiscais convencionais. Os XMLs simulados são identificados no registro e na fila financeira como dados de teste.

A transferência de F/G mantém reconciliação de códigos/unidades, verificação dos IDs de montagem/histórico, prévia, bloqueios de divergência, detecção de edição manual e marcadores de propriedade. A automação F135 usa o mesmo mecanismo de leitura/validação. **Não** escreve QTD PEDIR, não cria pedidos, não altera notas de origem e não confirma faturamento ou recebimento automaticamente.

## Configuração em `pacote/01_Configuracoes_Nucleo.gs`

- `MODO_TESTES_LIVRES: true`;
- `AUTORIZAR_GATILHO: true` — permite instalar, não instala;
- `PERMITIR_XML_FICTICIO: true` — somente formato CEV3 explícito;
- `IMPORTAR_XMLS_AUTOMATICO: true` — funciona no ciclo;
- `SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO: true` — funciona no ciclo;
- `GRAVAR_SALDOS_MONTAGENS_ASSISTIDO: true` — permite F/G manual/automático;
- `PUBLICAR_SALDOS: false` — publicação comercial genérica não é um caminho alternativo inseguro; os aliases chamam a função F/G validada;
- `GRAVAR_SALDOS_LAB: false` e `SINCRONIZAR_SALDOS_LAB_AUTOMATICO: false` — rotina antiga do LAB não roda sobre montagens assistidas.

Não há mecanismo de envio financeiro externo, conforme decisão anterior do projeto: a fila continua acessível por leitura na origem.

## Instalação

1. Atualizar os **seis** arquivos `pacote/01` a `pacote/06` do GitHub no Apps Script da Consolidadora, sem duplicar funções em arquivos antigos.
2. Para testar arquivamento, instalar também **`pacote/07_Arquivamento_XML_Mensal_OPCIONAL.gs`**, que está habilitado para uso MANUAL em TESTES LIVRES. O código do módulo não cria gatilho ou move arquivos ao ser salvo.
3. Executar `diagnosticarConsolidadoraV3()` e `testarRegrasConsolidadoraV3()`. Esperado: V3.1.4 e **46/46 testes em memória**. Esse resultado não substitui os testes de integração nas planilhas.
4. No Painel, executar primeiro **Diagnósticos > Executar ciclo completo F135 agora**, se quiser testar importação + saldos sem criar gatilho; conferir retorno e F/G.
5. Instalar gatilho automático F135 se desejar ciclos recorrentes de 15 minutos. Para interromper, usar **Desinstalar gatilho F135**.
6. Para arquivar XMLs: sempre gerar prévia, conferir os destinos e confirmar a movimentação. O gatilho mensal também é **opt-in**.

**Atenção:** as IDs das planilhas/pastas configuradas correspondem às instalações atuais, não a cópias isoladas. Se houver documentos reais nessas mesmas pastas, um gatilho instalado os processará. A importação de NF autorizada pode gerar registros financeiros consultáveis por outro sistema. O arquivamento realmente move arquivos no Drive. A decisão de que os registros ainda são testes deve continuar válida antes de executar operações.

## Testes executados ao preparar a main

- Sintaxe JavaScript dos 7 módulos: OK.
- Sintaxe do JavaScript embutido no Painel Central: OK.
- Suíte em memória com simulações das funções Apps Script: **46 testes, 46 aprovados, 0 falhas, 0 dados alterados**.
- Não houve gravação nas planilhas, instalação/desinstalação de gatilhos, importação, alteração F/G ou movimentação de XMLs nesta alteração.

## Se precisar recomeçar

Desinstalar primeiro os gatilhos F135 e mensal (se instalados). Repor a versão do código pelo histórico de commits do GitHub e limpar apenas as tabelas de teste que fizerem parte do reinício planejado, respeitando as abas de cadastro, as configurações e os históricos do fornecedor. **Reinstalar os scripts não limpa dados automaticamente** e recuperar arquivos do Drive pode exigir procedimentos próprios.

