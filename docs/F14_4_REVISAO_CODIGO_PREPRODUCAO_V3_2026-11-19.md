# Fase 14.4 — Revisão inicial de scripts para pré-produção V3

> Registro histórico. O perfil `PRE_PRODUCAO` foi aposentado, pois compartilhava o ID da planilha de produção. Para testes, use a instalação `LAB`. O [guia do painel](PAINEL_CENTRAL_V313_BOTOES_E_SALDOS.md) descreve os fluxos vigentes.
**Data:** 19/11/2026. **Escopo:** GitHub, branch `revisao/f14-segregacao-preproducao-v3`. **Situação:** engenharia inicial; não instalar, não integrar à main sem avaliação e testes.

## Escopo efetivamente examinado

Foram relidos os **seis módulos obrigatórios** de `pacote/`, o **sétimo opcional** de arquivamento e os **cinco módulos compartilhados** de `pedidos/comum/`, além de `README.md` e dos testes locais relevantes. Esta auditoria é de **código do GitHub**, não dos scripts efetivamente instalados no Google Apps Script. Os fontes instalados nas duas montagens ainda não foram exportados nem comparados.

**Arquitetura comprovada nos fontes:**

1. `f132AoEditarPedido` reserva número no histórico do fornecedor.
2. `salvarPedido()` grava a aba `Pedido_...`, índice e marcador `CEV3|HISTORICO|CONCLUIDO` no histórico.
3. `ceSincronizar_()` lê as abas dos históricos habilitados, confere catálogo/código/unidade e importa lotes **sem homologar automaticamente**.
4. A Consolidadora tem fluxo reverso **separado** que em LAB escrevia F/G nas montagens autorizadas; a montagem não transmite pedidos diretamente à Consolidadora.
5. `f135SincronizacaoAgendada` unificava pedido, XML e sincronização LAB no gatilho do laboratório. O responsável informou ter removido esse gatilho em 19/11/2026.

## Achados — risco e tratamento

| Prioridade | Arquivo e comportamento confirmado | Risco para uma nova instalação | Tratamento da revisão |
| --- | --- | --- | --- |
| Alta | `01_Configuracoes_Nucleo.gs`: ID da Consolidadora LAB, pasta XML LAB e `AMBIENTE='TESTE'` fixos | A simples troca de ID sem isolamento de pastas/fontes é insegura | Introduzido contrato `PERFIL_INSTALACAO` que valida LAB x PRE_PRODUCAO; **default segue LAB** |
| Alta | `01`/`04_Saldos_Financeiro.gs`: `GRAVAR_SALDOS_LAB=true`, `SINCRONIZAR_SALDOS_LAB_AUTOMATICO=true` e `CE_SALDOS_LAB.ativo=true` no LAB | Possibilidade de escrever F/G dos quatro arquivos originais quando autorizados | O perfil PRE_PRODUCAO **recusa inicialização** se qualquer flag de escrita/automação permanecer ativa; código de cálculo F/G inalterado |
| Alta | `02_Pedidos.gs` + `05_Painel_Central.gs`: botão SINCRONIZAR invoca `f135`, misturando três rotinas | Acionar em ensaio poderia importar XML e atualizar F/G | No perfil PRE_PRODUCAO, SINCRONIZAR chama **apenas** `ceSincronizarHistoricosManualV3`, sob lock e confirmação |
| Alta | `02_Pedidos.gs`: função de instalação de gatilho disponível | Um gatilho ou gatilho herdado executaria antes do aceite | `ceGatilhoPermitido_` bloqueia tanto **instalar** quanto **executar** `f135` fora do LAB; autorização de gatilho PRE_PRODUCAO deve ficar `false` |
| Alta | `Fornecedores`: pré-produção tem F/G (IDs) vazios, mas parte dos demais campos preenchidos e fonte desativada | Validador antigo veria fonte parcial e impediria diagnóstico inicial | Apenas em PRE_PRODUCAO, entrada com fornecedor/fonte `NAO` e ambos IDs vazios é tratada como placeholder desativado |
| Alta | Histórico/montagens originais estão limpos e destinados à operação futura | Inserir pedidos fictícios na pré-produção contaminaria os históricos definitivos | PRE_PRODUCAO **bloqueia fontes com IDs originais** EuroRoma, Círculo ou histórico EuroRoma alternativo LAB; exigirá cópias novas |
| Média | `06_Diagnosticos.gs` espera exatamente **um** gatilho `f135` | A pré-produção pode acusar falso aviso ao ter 0 gatilhos | Ajustado para esperar **0** na PRE_PRODUCAO e **1** no LAB; exibe perfil e contagem |
| Média | `03_Notas_Recebimentos.gs`: candidato automático por nome e mtime; limite 20/exe e 200 na pasta | Não implementa rastreabilidade durável por ID/SHA no seletor automático; limite de escala | **Pendente de engenharia F14**, não alterado nesta rodada |
| Média | `07_Arquivamento_XML_Mensal_OPCIONAL.gs` ainda verifica ID LAB literal, flag HABILITADO=false, sem gatilho mensal instalado | Não executará na nova cópia e pode divergir do seletor automático | **Intencionalmente não adaptado/ativado**. Rever somente após pasta XML segregada e política de arquivamento |
| Média | `LOTE_LEGADO_BLOQUEADOS` contém lote de ensaio EuroRoma de 2026 | Configuração histórica do LAB carregada junto do núcleo | Revisar na futura versão de instalação, sem limpar nesta primeira rodada |
| Alta | `pedidos/comum/README.md` informa que pacote comum V1 ainda **não foi instalado**; `PED_EXPORTACAO_HABILITADA=false` no GitHub | O código instalado nas montagens pode não corresponder ao GitHub; PDF/XLSX podem estar bloqueados no pacote proposto | Exportar e comparar Apps Scripts instalados/manifesto/gatilhos. **Não substituir automaticamente** os códigos de pedidos |

## Modificações feitas apenas nesta branch

- `pacote/01_Configuracoes_Nucleo.gs`: identificação explícita LAB/PRE_PRODUCAO, validação fail-closed de planilha/pasta/flags, bloqueio de fontes definitivas em pré-produção e aceitação controlada de placeholders inativos. **Não remove** a proteção TESTE nem habilita produção.
- `pacote/02_Pedidos.gs`: impede execução/instalação acidental do `f135` na PRE_PRODUCAO e adiciona sincronização **manual somente de históricos** para a instalação isolada.
- `pacote/05_Painel_Central.gs`: a ação `SINCRONIZAR` usa o caminho manual restrito em PRE_PRODUCAO e o fluxo antigo no LAB.
- `pacote/06_Diagnosticos.gs`: expectativa de gatilho separada por perfil e testes em memória adaptados a ambos os perfis.
- `testes/segregacao-preproducao.test.cjs`: cenários Node para falha fechada de perfil, IDs, flags, fonte de pedidos, gatilho e sincronização manual.

**Estado da branch:** `CE_CONFIG.PERFIL_INSTALACAO='LAB'`, `AMBIENTE='TESTE'`, as flags antigas de automação LAB seguem no padrão histórico **para não modificar o funcionamento do laboratório**. Esta branch **não contém instalação pré-produção pronta**. Não copiar os módulos à planilha nova até existir a pasta XML segregada, cópias de pedidos/históricos e perfil configurado e auditado.

## Pré-condições para habilitar a pré-produção em TESTE

1. Criar pasta `XMLs - Entrada - PRE_PRODUCAO` **fora da pasta XML do LAB**, com política própria de arquivo/quarentena; anotar ID.
2. Criar **quatro cópias de ensaio** (EuroRoma montagem/histórico e Círculo montagem/histórico), com IDs distintos dos quatro arquivos definitivos. Conferir scripts/gatilhos vinculados às cópias; não presumir que Drive Copy segrega Apps Script.
3. Em uma revisão específica **para a pré-produção**, configurar `PERFIL_INSTALACAO='PRE_PRODUCAO'`, `PLANILHA_ID='1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA'`, `PASTA_XML_ID=<ID_NOVO>`, `AMBIENTE='TESTE'`, `GRAVAR_SALDOS_LAB=false`, `SINCRONIZAR_SALDOS_LAB_AUTOMATICO=false`, `IMPORTAR_XMLS_AUTOMATICO=false`, `AUTORIZAR_GATILHO=false`, `PUBLICAR_SALDOS=false`, `ENVIAR_FINANCEIRO=false`.
4. Configurar `Fornecedores` somente com **IDs das cópias**, mantendo fontes desligadas até após verificação de integridade. A checagem recusa os IDs originais.
5. Rodar `node --test testes/*.cjs pedidos/comum/testes_unificados.cjs` em ambiente Node e registrar saídas; na cópia Apps Script, rodar diagnósticos **sem escrita**, então testes manuais isolados. A suite adicionada foi **escrita mas ainda não executada em um runner Node nesta conversa**; não declarar aprovação sem log.
6. Comparar código instalado nos pedidos e seus gatilhos com `pedidos/comum/`; resolver PDF/XLSX, exportações e menu sem perder a numeração já aprovada.
7. Retomar importação automática de XML, saldos/arquivamento e eventual gatilho **somente depois de uma nova rodada de aceite**. G2/G3 têm risco residual documentado; G6 e G7 permanecem observações de implantação.

## O que não foi modificado

Nenhum módulo da `main`, Apps Script vinculado, aba, pedido, histórico, NF, XML, saldo, gatilho, importador fiscal, contas financeiras, publicação de saldos ou integração externa foi alterado. Nenhuma autorização de PRODUCAO foi dada.

**Critério de conclusão desta primeira revisão:** branch isolada, diagnóstico técnico e salvaguardas propostas, com testes adicionados e execução real ainda pendente.
