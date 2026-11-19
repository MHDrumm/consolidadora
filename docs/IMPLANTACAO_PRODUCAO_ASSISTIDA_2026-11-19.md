# Consolidadora V3 — implantação gradual em PRODUÇÃO ASSISTIDA

**Decisão:** 19/11/2026. O usuário optou por abandonar a pré-produção formal e iniciar a operação real gradualmente, sem prazo dependente de novos pedidos/NFs. **Nenhum dos registros históricos do laboratório deve ser migrado como registro real.**

## Arquivos e segregação

| Papel | Identificador |
| --- | --- |
| Consolidadora V3 — PRODUÇÃO ASSISTIDA | `1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA` |
| Pasta da instalação | `1qiAIJdZmX6Eaa8kB7cTT9doO0NXAUraB` |
| Nova pasta de entrada XML, inicialmente vazia | `1ytOZyuA2pvT70YbL0RThT1CE3sthU9XK` |
| Backup imediatamente anterior à conversão | `1b81y5-oL6LTnxrGJsi6VR8nzgNyzJZPmetVaBlxdzPw` |
| LAB original (NÃO alterar nem importar) | `15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0` |

A planilha de produção foi renomeada **sem trocar seu ID** e conserva as 15 abas operacionais limpas. A aba adicional `Abertura - Saldos Pendentes` é apenas um **registro manual de informações iniciais a conciliar**. **NÃO** alimenta `Pedidos`, `Saldo Fábrica`, `Movimentações`, NFs ou histórico automaticamente. Não inserir números/datas de pedidos inexistentes nem tratar o saldo inicial como novo pedido comercial emitido.

Em `Fornecedores`, Círculo e EuroRoma estão com os **pares reais de montagem e histórico** previamente usados, mas continuam `Ativo=Não`, `Fonte Pedidos Ativa=NÃO`, `Modo Integração=SOMENTE PREPARAÇÃO`. Nenhuma fonte está liberada para processamento.

## Configuração de código nesta branch

A branch `implantacao/producao-assistida-v3`, criada a partir de `revisao/f14-segregacao-preproducao-v3`, prepara a instalação central para:
- `PERFIL_INSTALACAO=PRODUCAO_ASSISTIDA`, `AMBIENTE=PRODUCAO`, `VERSAO=3.1.0`; IDs fixos da Consolidadora e da nova entrada XML;
- `AUTORIZAR_GATILHO=false`, `IMPORTAR_XMLS_AUTOMATICO=false`, `GRAVAR_SALDOS_LAB=false`, `SINCRONIZAR_SALDOS_LAB_AUTOMATICO=false`, `PUBLICAR_SALDOS=false`, `ENVIAR_FINANCEIRO=false`;
- importação **manual somente de históricos**, sob lock, sem XMLs ou F/G na mesma operação;
- apenas os pares autorizados de montagem/histórico de EuroRoma e Círculo; bloqueio de mistura de arquivos;
- registros com rótulos distintos para produção e TESTE; XMLs internos de simulação **não são aceitos em produção**;
- fila financeira exclusivamente interna e **sem envio**; gatilhos inesperados considerados erro de integridade no perfil de produção;
- painel com `Operações` manuais em produção em vez de simulações LAB; campos de evidência/responsável não são preenchidos com textos fictícios.

**Atenção:** as rotinas comerciais de expedição PDF/XLSX pertencem aos **Apps Scripts instalados nas montagens**, não à Consolidadora. O pacote de pedidos disponível no repositório ainda requer comparação com o código realmente instalado; neste trabalho **nenhum script instalado foi substituído**.

## Como começar sem novos faturamentos

1. Preencher `Abertura - Saldos Pendentes` com fornecedor, SKU, quantidade, unidade, data-base, referência (quando conhecida) e fonte da informação. Marcar `PENDENTE CONFERÊNCIA` enquanto faltar comprovação. **O registro não integra os cálculos operacionais**.
2. Conciliar essas posições com histórico, pedidos já enviados, confirmações de fornecedor, itens efetivamente faturados e documentos de origem. Separar quantidade pendente em fábrica da já faturada/em trânsito e da recebida.
3. Quando houver **pedido/posição de origem comprovada**, definir o tratamento de abertura no histórico do fornecedor. Não inventar um novo pedido comercial para representar um saldo antigo. Se a origem não existir, primeiro projetar/documentar uma rotina explícita de **saldo de abertura**, com justificativa, e testar a conciliação antes de contabilizar.
4. Auditar os gatilhos, o código Apps Script instalado e a numeração dos dois arquivos de montagem; conferir PDF/XLSX. Configurar `Configurações!B17` das montagens para a nova Consolidadora somente quando o código instalado estiver pronto; essa célula é referência **diagnóstica** e não envia o pedido.
5. Instalar a versão central revisada **apenas** na Consolidadora de produção; executar diagnóstico sem escrita, confirmar 0 gatilhos e 0 fontes ativas inicialmente. Não instalar `f135`.
6. Ativar manualmente um fornecedor quando existir pedido/posição conciliada; importação de pedido ocorre **montagem → histórico → Consolidadora**. Homologar com documentação real.
7. Quando houver NF autorizada, copiar o XML para a nova pasta e executar importação **manual**; verificar situação fiscal externa, código/unidade, vínculo com o pedido e, separadamente, o recebimento físico. Registrar recebimento parcial quando aplicável.
8. Liberar automações e sincronização para montagens somente por **revisão futura específica**, com logs e idempotência conferidos.

## Verificações executadas nesta rodada

- Planilha: alterações de conteúdo na cópia de produção, sem registros de pedidos/NFs e sem modificar as montagens e históricos originais.
- Código: os **seis módulos** passaram por verificação sintática com o parser JavaScript; contrato de perfil validado no ambiente JavaScript e casos de bloqueio de pasta LAB, gatilhos, fonte cruzada, XML simulado, F/G, publicação/financeiro e sincronização manual foram executados com **dublês em memória**.
- A suíte Node `node --test` **não foi executada** em runner Node; nem os gatilhos de outros proprietários, nem a revisão do Apps Script **efetivamente instalado** foram verificados.

**Status:** planilha **preparada para cadastro de abertura**, configuração do código versionada **em revisão**, **operação real ainda NÃO ativada**. Manter fornecedores inativos até comparar instalação e executar ensaio manual controlado.
