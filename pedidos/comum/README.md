# Pedidos Unificados V1 — EuroRoma e Círculo

**Perfil do GitHub:** `PRODUCAO_ASSISTIDA` preparado em 19/11/2026. Em 20/11/2026 a exportação XLSX da EuroRoma foi executada no Apps Script vinculado à montagem, com a imagem preservada (1 imagem na origem e na cópia, pedido ER-20261120-001, 20 itens, 426 unidades). Isso não comprova por si só a implantação completa dos demais módulos ou do fornecedor Círculo; conferir individualmente.

## Arquivos do pacote a instalar em cada montagem

| Arquivo | Papel |
| --- | --- |
| `01_Config_Nucleo.gs` | Configuração dos fornecedores, validação de IDs, perfil, exportações e pastas |
| `02_Numeracao_F132.gs` | Numeração F13.2 e `f132AoEditarPedido` (gatilho existente) |
| `03_Pedido_PDF_Historico.gs` | PDF SHA-256 e salvamento no histórico A:J, L:M, N:S |
| `04_Menu_Diagnosticos.gs` | Um único `onOpen` e diagnósticos sem escrita |
| `05_Exportacao_XLSX.gs` | XLSX comercial individual e combinado com PDF |
| `06_Atualizar_Montagem_Ativos.gs` | Reconstrói a lista do Pedido com SKUs ativos e religa a coluna E à aba de contagem da família |

Não instalar junto do `Codigo.gs`, F13.2, F13.3, F13.4 ou F13.8 antigos que duplicam funções como `onOpen`, `gerarPDF`, `salvarPedido` ou `f132AoEditarPedido`. O pacote comum substitui o motor antigo, não deve ser anexado lado a lado.

## Configuração de produção

- `PED_PERFIL_INSTALACAO='PRODUCAO_ASSISTIDA'`.
- PDF e XLSX comerciais disponíveis no menu; o histórico **somente pode ser salvo depois de existir o PDF assinado e conferido**.
- O número do pedido é reservado apenas na montagem após edição humana da coluna `Pedido!I`. Preservar **exatamente um gatilho instalável `f132AoEditarPedido`** por projeto; não criar novo se o existente está correto.
- Apenas EuroRoma e Círculo estão autorizadas nesta versão, pelos pares exatos CNPJ + ID montagem + ID histórico + prefixo. Mistura de histórico ou apontamento ao LAB é recusada.
- `Configurações!B17` precisa apontar para `1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA` (Consolidadora V3 PRODUÇÃO ASSISTIDA). É referência de auditoria e **não** instala/sincroniza gatilhos automaticamente.
- `Configurações!B14` contém a pasta comercial exclusiva de PDF/XLSX. Os arquivos antigos de teste ficaram preservados no diretório anterior.
- `PUBLICAR_SALDOS`, `SALDOS_LIBERADOS`, sincronização F/G e envio financeiro externo continuam desligados. Os saldos são calculados na Consolidadora e não são publicados nas montagens nesta etapa.

| Campo | EuroRoma | Círculo |
| --- | --- | --- |
| ID fornecedor | `EUROROMA` | `CIRCULO` |
| CNPJ | `07182774000120` | `84043009000170` |
| Prefixo | `ER` | `CI` |
| Montagem | `1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU` | `17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0` |
| Histórico | `1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY` | `1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w` |
| Última linha | `310` | `2294` |
| Pasta PDF/XLSX | `1M5y3UQKO8eGF9IfO-7qwrTzOsMch9Dr9` | `1Ah36Uhgsxl4BK_hDLkSVEy4nIfrJ1qEz` |

## Atualizar montagem pelos ativos do Cadastro (módulo 06)

No menu **📦 Pedidos EUROROMA/CIRCULO → Atualizar montagem com ativos do Cadastro**:

- O script lê `Cadastro!A:M` e monta somente registros com `ATIVO=SIM`, na ordem cadastrada, dentro de `Pedido!11:últimaLinha`; preserva o cabeçalho, número e a aba `Pedido PDF`.
- A coluna **E (CONTAGEM)** é refeita por **SKU / família**: na Círculo, o vínculo usa `F=SKU` e `E=CONTAGEM` na aba cujo nome coincide com `Cadastro!E`; na EuroRoma, preserva os modelos de fórmula já existentes por SKU e usa modelo de mesma família/produto/código apenas se inequívoco.
- Na EuroRoma, além de `Q=SKU` e `E=CONTAGEM`, recompõe `A:D`, `K` e `P` com dados do cadastro. **A fórmula H (Sugerido) também acompanha cada SKU.** Na Círculo, reconstitui por SKU as fórmulas `A:D`, `H`, `J:P` e `R`, preenchendo linhas intermediárias que estavam sem fórmulas, além de manter a fórmula de contagem da família correta. A fórmula de `H` para compra em pacotes (`ROUNDUP`, como Olho Amigurumi) é preservada por SKU, nunca copiada cegamente da primeira linha.
- **Proteções:** há uma prévia e confirmação antes de qualquer gravação; bloqueia a ação se houver `QTD PEDIR` preenchida, F/G com dados ou fórmulas, SKU duplicado, campos essenciais incompletos ou fórmulas-base H/J/R ausentes. Não muda os valores de contagem das famílias, não altera históricos, não reserva número e não cria gatilho.
- Se um SKU ativo da Círculo ainda **não constar** da coluna F da respectiva família, a ação é permitida mas informa claramente os SKUs pendentes: a fórmula em E fica corretamente apontada à família e retornará vazio até o SKU ser inserido lá. **Não** converte vazio em contagem zero.
- Se um SKU novo da EuroRoma não tiver modelo confiável de contagem, o script recusa toda a atualização e informa quais SKUs precisam de mapeamento, em vez de inventar um vínculo. A atualização também recusa uma lista de ativos maior do que a capacidade configurada da aba Pedido.
- A função somente leitura `pedPreviaAtualizarMontagemAtivos()` está disponível no editor Apps Script. Depois de executar o menu, confira `Pedido!E`, `Q`, a quantidade de produtos e, especialmente, as famílias apontadas como pendentes.

**Diagnóstico do cadastro em 20/11/2026, anterior à instalação do módulo:** EuroRoma 300 ativos; Círculo 1.884 ativos. Na Círculo, **15 SKUs ativos da família Mais Bebe** não aparecem na coluna F da aba de contagem correspondente. Não foram inseridos automaticamente pelo módulo. O cadastro, montagens e contagens não foram editados pelo desenvolvimento deste código.

## Procedimento para atualizar os Apps Scripts

1. Abrir **Extensões → Apps Script** na montagem da EuroRoma ou Círculo e fazer backup/cópia de seu código instalado. Conferir o nome da função atualmente associada ao `onEdit` em **Acionadores**.
2. Substituir os scripts legados pelos seis arquivos desta pasta, sem alterar a lógica da função de reserva `f132AoEditarPedido`. Manter **somente um** `onOpen`, fornecido por `04_Menu_Diagnosticos.gs`.
3. Verificar que o **único acionador instalável** continua sendo `f132AoEditarPedido` em cada montagem. Se a função associada ao acionador existente for diferente, não criar acionador duplicado: revisar a associação antes de habilitar o salvamento.
4. Executar `diagnosticarGatilhosPedidosUnificados()` e `diagnosticarMultifornecedorF13_7()`; ambos são somente leitura. Fornecedor da Consolidadora intencionalmente inativo durante implantação é **pendência**, não erro crítico de identidade.
5. Confirmar menu `📦 Pedidos EUROROMA/CIRCULO`, opções PDF/XLSX e salvamento. Não criar pedido fictício para testar em produção; o primeiro pedido de saldos pendentes conhecido percorrerá o fluxo real.
6. Depois da instalação central, importar o pedido pela Consolidadora a partir do **histórico** do fornecedor. Sem gatilho `f135` ativo e sem envio financeiro externo.

A numeração dos pedidos, históricos e XMLs foi homologada em LAB. A exportação XLSX da EuroRoma foi exercitada com sucesso em 20/11/2026; conferir separadamente o restante do pacote instalado e a montagem Círculo. Em caso de incompatibilidade entre o projeto instalado e esta versão, parar e revisar antes de emitir o primeiro pedido comercial.

## Cabeçalho com logotipo no XLSX

- Inserir a imagem **sobre as células**, não como desenho nem dentro da célula, na aba `Pedido PDF` de cada fornecedor. Assim, `getImages()` identifica o logotipo.
- O exportador copia **a planilha inteira para um temporário**, preservando a imagem e o layout; em seguida fixa os valores linha a linha, restaura mesclagens, remove abas internas e limita o Excel a `A:F` e às linhas comerciais.
- Se a cópia perder imagens sobre as células, o XLSX falha com diagnóstico em vez de gerar silenciosamente sem elas. Log `Imagens no original: N | Imagens na cópia: N`.
- Arquivos XLSX já existentes são reutilizados conforme número e assinatura comercial: alterações apenas visuais no cabeçalho não os substituem automaticamente. Conferir ou renomear manualmente o arquivo antigo antes de reexportar, evitando duplicações.

## Testes e verificação

Executar `node pedidos/comum/testes_unificados.cjs` em checkout do repositório; o arquivo não pertence ao Apps Script. Esta suíte verifica em memória o núcleo, o perfil de produção, os vínculos de fontes, as opções do menu e a exigência de PDF anterior ao salvamento. Para o módulo 06, execute também `node --test pedidos/comum/testes_montagem_ativos.cjs` para os casos de cadastro, fórmulas de famílias e preservação de H por SKU. **Não** substitui execução no Apps Script real, permissões do Drive, PDF renderizado e integridade dos gatilhos.

**Nenhum dado do LAB anterior deve ser tratado como pedido comercial real.**
