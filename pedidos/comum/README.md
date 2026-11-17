# Pedidos Unificados V1 — EuroRoma, Círculo e próximos fornecedores

**Estado:** proposta técnica para revisão e instalação **somente em TESTE**. Os cinco arquivos `.gs` constituem **um único pacote**: instale o mesmo conteúdo em cada projeto Apps Script vinculado a uma montagem. As diferenças entre fornecedores devem existir em `Configurações!A:B` e na disposição dos produtos, nunca em cópias divergentes do motor.

**Não instalado:** esta entrega não altera os Apps Scripts vinculados, gatilhos, dados de pedidos, PDFs ou a Consolidadora. O pacote pode ser testado localmente com `node testes_unificados.cjs`, mas o teste em Apps Script/Drive ainda é necessário.

## 1. Comparação das fontes verificadas

| Aspecto | EuroRoma no GitHub — `Codigo.gs` F13.4 | Círculo — F13.8 enviado | Unificado V1 |
|---|---|---|---|
| Fonte das configurações | IDs/limite/código `ER` fixos | Lê `Configurações!A:B` | Lê `Configurações!A:B` em ambos |
| Limite de itens | `Pedido!I11:I310` | `Pedido!I11:I2294` | Dinâmico (valida contra o grid, teto 10.000) |
| Numeração | Reserva F13.2, `f132AoEditarPedido` | Mesmo fluxo F13.2 | Preservado, um único gatilho em cada projeto |
| PDF | Reserva + hash + PDF antes de histórico | Mesmo, marcado `PEDIDO_F13_8` | Usa F13.8 para os dois; PDF anterior com marca diferente deve ser tratado antes de migrar |
| Histórico | A:J; planejamento N:S; comercial L:M | Igual, com validação mais forte de SKU/código/unidade/ativo | Igual para preservar o importador da V3 |
| Código interno ausente | Bloqueia item | Usa SKU como fallback **identificado** | Mantém fallback de teste, com diagnóstico |
| Contagens por família | Limpa vários intervalos fixos da EuroRoma | Preserva contagens | Preserva contagens em todos; só limpa I após salvar |
| Saldos | Atualização legada bloqueada e menu F11 ancorados na V2 | Não publica saldos | **Não altera F/G**; atualização exclusivamente na V3 |
| Diagnóstico F13.7 | Fonte V2 fixa | Fonte V2 fixa | Origem **V3 lida de Configurações**, identifica divergência de histórico |
| Menus | `onOpen` da Euro + F11 instalável | `onOpen` Círculo | Um `onOpen` por projeto, sem menu V2 |

**Demais scripts identificados na EuroRoma:** `MenuSaldosF11.gs` (V2, não incorporar), `AuditoriaFinalF13_6.gs` (diagnóstico V2, não incorporar), `diagnosticarMultifornecedorF13_7.gs` (substituído), cópias antigas F13.2/F13.3 no legado (não instalar). `Codigo.gs` é substituído pelos quatro módulos somente **após validação**.

## 2. Conjunto único a instalar em cada montagem

1. `01_Config_Nucleo.gs` — Configurações!A:B, IDs, fornecedor, prefixo, limites, pasta PDF, bloqueio de saldos comerciais.
2. `02_Numeracao_F132.gs` — reserva única, conferência do número e `f132AoEditarPedido`; conserva o nome do gatilho existente.
3. `03_Pedido_PDF_Historico.gs` — snapshot do pedido, PDF com assinatura SHA256 e gravação no histórico no formato da V3.
4. `04_Menu_Diagnosticos.gs` — único menu de pedidos e auditorias F13.7/F13.8 em leitura; verifica histórico, cabeçalho, códigos, lote e gatilhos.
5. `05_Exportacao_XLSX.gs` — exportação do pedido comercial em Excel, individual ou junto ao PDF, com proteção de número e assinatura.

`testes_unificados.cjs` e `manifesto.json` **não** são arquivos do Apps Script. Não instale o script antigo ao lado desses arquivos, pois `CONFIG`, `onOpen`, `gerarPDF`, `salvarPedido` e `f132...` ficariam duplicados.

### Funções públicas preservadas

`onOpen`, `verPedido`, `gerarPDF`, `gerarXLSX`, `gerarPDFeXLSX`, `salvarPedido`, `instalarReservaAutomaticaF13_2`, `f132AoEditarPedido`, `reservarNumeroPedidoF13_2`, `validarNumeroAntesDoPDFF13_2`, `conciliarReservasSalvasF13_2`, `diagnosticarNumeracaoPedidoF13_2`, `diagnosticarConsolidacaoPedidosF13_8`, `diagnosticarMultifornecedorF13_7`. O alias desabilitado `atualizarNumeroPedidoEuroRoma()` permanece para bloquear comandos de numeração antigos.

## 3. Parâmetros reais já presentes em Configurações

| Parâmetro | EuroRoma | Círculo |
|---|---|---|
| ID fornecedor | `EUROROMA` | `CIRCULO` |
| Prefixo pedido | `ER` | `CI` |
| CNPJ | `07182774000120` | `84043009000170` |
| Primeira linha | 11 | 11 |
| Última linha | 310 | 2294 |
| Coluna quantidade | 9 (`I`) | 9 (`I`) |
| ID montagem | `1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU` | `17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0` |
| Histórico da montagem | `1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY` | `1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w` |
| Consolidadora V3 | `15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0` | mesmo ID |
| Pasta PDF (ID) | vazia | vazia |

**Histórico EuroRoma conciliado (16/11/2026):** a V3 foi reconfigurada para o histórico da montagem `1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY`. O antigo histórico LAB `1XaoaRV8_UvGi9lG20onLyF5i1yxu_DNie0vSR54A35o` fica preservado apenas para auditoria dos testes anteriores. O código da V3 agora lê as fontes de pedidos na própria aba `Fornecedores` (E:L), sem duplicar cadastro; a aba legada `Fontes - Pedidos` foi excluída da V3 de laboratório em 16/11/2026 após testes 20/20, diagnóstico `INTEGRIDADE_OK` e comparação dos cadastros; resta validar os fluxos funcionais após a exclusão.

**Pasta PDF vazia:** por compatibilidade, o pacote utiliza a primeira pasta da planilha quando não informada. É recomendável preencher `Pasta PDF (ID)` com uma pasta de laboratório explícita antes de testar a criação de PDF. Não precisa modificar o código para trocar o destino.

## 4. Migração segura, sem duplicações

1. Fazer backup do **projeto Apps Script de cada planilha**, com todos os arquivos e lista de gatilhos atuais. Fazer o teste primeiro na Círculo, sem migrar a EuroRoma no mesmo momento.
2. Antes de substituir qualquer projeto, conferir se não existe pedido **RESERVADO** ou PDF já emitido aguardando salvamento. PDFs antigos `PEDIDO_F13_4` podem não ser aceitos pelo validador F13.8: não repetir ou reemitir um pedido antigo sem revisão.
3. Remover/substituir os scripts principais antigos, mantendo **somente os cinco módulos comuns**. `MenuSaldosF11.gs`, `AuditoriaFinalF13_6.gs` e F13.7 com ID V2 não devem coexistir com o pacote.
4. Em **Gatilhos** do projeto da montagem, remover somente os gatilhos obsoletos `f11MenuAoAbrirPedido` e `f133ConstruirMenu_` se existirem. Preservar `f132AoEditarPedido` **uma única vez**. Não tocar nos gatilhos `f135` da Consolidadora V3, que pertencem a outro projeto.
5. Executar `diagnosticarGatilhosPedidosUnificados()` e `diagnosticarMultifornecedorF13_7()` **sem gravação**. Conferir divergências, especialmente histórico/ID do fornecedor. Se não houver gatilho de reserva, executar **uma vez** `instalarReservaAutomaticaF13_2()`.
6. Atualizar a página da montagem e confirmar que aparece um único menu `📦 Pedidos <ID_FORNECEDOR>`.
7. Fazer o teste completo: quantidade na coluna I → reserva → PDF → salvar histórico → importar/homologar na V3 → NF fictícia → recebimento → saldos/financeiro LAB.
8. Somente após a Círculo passar, reavaliar migração da EuroRoma e normalizar a fonte de histórico V3, sob diagnóstico.

**Não há automação de saldos comerciais ou financeiro externo nesses scripts.** Saldos F/G são lidos como referência e mantidos. O `f135` executado pela V3 permanece responsável pela sincronização homologada de laboratório; a Círculo ainda precisa ser autorizada **separadamente** no módulo 04 da V3.

## 5. Primeiro pedido de validação na Círculo

- Produto `AMIGURUMI / MAGNÓLIA`, código NF `360449.1205`, SKU `CI-00172`, unidade `UN`.
- Quantidade de pedido **4**, preço histórico de referência R$ 9,82 (total R$ 39,28). Não representa cotação real.
- Preencher o produto na **coluna I da aba Pedido**, não criar diretamente pelo painel da V3.
- Conferir a reserva, gerar o PDF, salvar no histórico e verificar importação na V3 antes de criar NF fictícia.
- A NF simulada `990001009` é de `AMIGURUMI / CREME` e **não** deve ser vinculada ao pedido Magnólia.

## 6. Limitações e validação

- Testes locais não reproduzem permissões do Drive, travamentos por gatilho, o editor Apps Script ou renderização real do PDF. A instalação não foi executada.
- O histórico A:J e os metadados complementares foram preservados para compatibilidade; **não** há migração automática de PDFs ou reservas antigos.
- A F13.7 pode apontar problemas no catálogo (itens sem código, duplicados) e não os corrige; não interprete ausência de saldos como zero.
- O envio financeiro externo e a publicação comercial permanecem **desativados**.
- Todos os dados são de **TESTE** até decisão expressa de início de produção.

## 7. Exportação comercial em Excel (.xlsx) — laboratório

O menu da planilha de montagem passa a oferecer **Exportar pedido em PDF**, **Exportar pedido em Excel (.xlsx)** e **Exportar PDF + Excel**. O XLSX utiliza a mesma aba `Pedido PDF` e o mesmo recorte comercial **A:F e 11 + número de itens selecionados**, como o exportador PDF atual. A planilha temporária contém apenas a aba `Pedido comercial`, sem `Cadastro`, `Configurações`, `Pedido` ou demais dados internos. Fórmulas são substituídas pelos valores calculados na origem, com formatação e mesclagens preservadas na medida suportada pela conversão do Google Sheets para XLSX.

- Arquivos: `Pedido_<FORNECEDOR>_<NUMERO>.pdf` e `Pedido_<FORNECEDOR>_<NUMERO>.xlsx`, salvos na pasta já definida em `Pasta PDF (ID)` (ou na pasta da planilha, se a configuração estiver vazia).
- O mesmo número gera **no máximo um arquivo de cada formato** na pasta; a descrição do arquivo guarda assinatura SHA-256 do conteúdo comercial. Se houver divergência, a rotina bloqueia a substituição automática.
- A reserva F13.2, validação de produtos e quantidades são obrigatórias; a exportação não cria pedido no histórico e não homologa. **Para salvar no histórico continua obrigatório um PDF válido**; o XLSX sozinho não libera o salvamento.
- Para converter uma única aba em XLSX, o script cria uma planilha temporária no Drive, faz cópia visual, congela valores e exporta pelo endpoint autorizado. A cópia temporária é enviada à lixeira automaticamente (erro de limpeza fica registrado no log).
- `gerarPDF(true)` suprime somente o aviso do PDF, permitindo que `gerarPDFeXLSX()` mostre **um único aviso** com os links dos dois arquivos.
- A exportação XLSX é **código novo, ainda não executado no ambiente Apps Script real**. Fazer primeiro um pedido fictício da Círculo, conferir o Excel aberto em aplicativo compatível e testar a limpeza do temporário; em seguida testar EuroRoma. O layout de impressão pode ter diferenças entre PDF e Excel.
- Instalar `05_Exportacao_XLSX.gs` junto dos quatro módulos existentes e atualizar `04_Menu_Diagnosticos.gs` e `03_Pedido_PDF_Historico.gs`. Não acrescentar um segundo `onOpen` nem duplicar funções legadas.
