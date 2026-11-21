# Pedidos Unificados V1 — motor multifornecedor (montagem e contagem)

**Perfil do GitHub:** `PRODUCAO_ASSISTIDA` preparado em 19/11/2026. Em 20/11/2026 a exportação XLSX da EuroRoma foi executada no Apps Script vinculado à montagem, com a imagem preservada (1 imagem na origem e na cópia, pedido ER-20261120-001, 20 itens, 426 unidades). Isso não comprova por si só a implantação completa dos demais módulos ou do fornecedor Círculo; conferir individualmente.

## Arquivos do pacote a instalar em cada montagem

| Arquivo | Papel |
| --- | --- |
| `01_Config_Nucleo.gs` | Configuração dos fornecedores, validação de IDs, perfil, exportações e pastas |
| `02_Numeracao_F132.gs` | Numeração F13.2 e `f132AoEditarPedido` (gatilho existente) |
| `03_Pedido_PDF_Historico.gs` | PDF SHA-256 e salvamento no histórico A:J, L:M, N:S |
| `04_Menu_Diagnosticos.gs` | Um único `onOpen` e diagnósticos sem escrita |
| `05_Exportacao_XLSX.gs` | XLSX comercial individual e combinado com PDF |
| `06_Estrutura_Multifornecedor.gs` | Atualiza contagens padronizadas por família e reconstrói a montagem por SKU, sem exceções por fornecedor |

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
| Última linha | `360` | `2294` |
| Pasta PDF/XLSX | `1M5y3UQKO8eGF9IfO-7qwrTzOsMch9Dr9` | `1Ah36Uhgsxl4BK_hDLkSVEy4nIfrJ1qEz` |

Ao salvar um pedido, após gravar a aba de histórico e o Índice, o script limpa `Pedido!I` e as contagens digitadas dos SKUs reconhecidos nas abas padronizadas da montagem, inclusive zero. A rotina usa a família do Cadastro e o mapa `Familias - Contagem` quando presente. Abas ocultas, ausentes ou legadas, fórmulas e células sem SKU confirmado ficam preservadas e são sinalizadas no retorno. O histórico conserva a foto dos itens pedidos e os saldos F/G permanecem na montagem.

## Estrutura padronizada de cadastro, contagens e montagem (módulo 06)

**Regra única, independente do fornecedor:**

| Fonte | Contrato |
| --- | --- |
| Cadastro (A:M) | SKU A, código interno B, código fornecedor C, produto D, família E, código de cor F, nome da cor G, unidades/pacote H, unidade I, mínimo J, máximo K, preço L, ativo M |
| Aba de contagem por família | Linha 1 título, linha 2 cabeçalho: A Código fornecedor, B Produto, C Cor/variante, D Nome da cor, E Contagem, F SKU; dados a partir da linha 3 |
| Pedido | Cabeçalho em A10:R10; itens da primeira à última linha configurada, SKU na coluna Q, família na R, contagem na E, quantidade pedida na I |
| Mapeamento opcional | Aba "Familias - Contagem": colunas A FAMÍLIA e B ABA CONTAGEM. Na ausência de mapa, o nome da aba é o nome da família. A primeira atualização das contagens cria/popula esse mapa com as famílias faltantes. |

**Menu:**

1. **Atualizar abas de contagem**: somente as contagens; pode ser executada mesmo que exista um pedido em montagem com quantidades.
2. **Atualizar montagem com ativos**: somente Pedido; exige contagens com todos os SKUs ativos e nenhuma quantidade de pedido preenchida.
3. **Atualizar estrutura completa**: atualiza contagens e montagem, nessa ordem; exige Pedido livre de quantidades e F/G vazias.

A atualização completa também reconstrói os totais de Pedido no Resumo (B5:B12) e a lista de famílias (E:H). Os totais de Pedido, Pedido PDF e Resumo nas montagens padronizadas leem a linha final em `Configurações → Última linha de itens`. A capacidade da planilha comporta o catálogo, e a Consolidadora homologa até 350 linhas por pedido. Os nomes levam às abas de contagem atuais, inclusive quando foram recriadas com outro ID. Os indicadores de saldos e os demais blocos do Resumo ficam preservados. O Resumo deve manter o cabeçalho de famílias em E4:H4.

Cada ação tem prévia interna, exibe resumo e pede confirmação. Funções explícitas somente leitura: pedPreviaAbasContagem() e pedPreviaEstruturaMultifornecedor().

**Proteções e semântica:**

- A **contagem acompanha o SKU**, inclusive a quantidade zero. Reordenação ou inserção não perde quantidades por posição de linha.
- Se um item deixa de estar ativo ou muda de família **mas possui contagem preenchida** na aba antiga, a atualização é bloqueada para conferência/arquivamento; não existe descarte automático dessas contagens.
- Abas legadas cujo cabeçalho não tenha o contrato posicional A:F são recusadas, sem adivinhar a variante de cada SKU. Variações de título como CÓD COR, TAMANHO (MM) e CONTAGEM (UN AVULSAS) são aceitas quando a contagem está em E e o SKU em F. A migração das abas antigas é uma etapa separada, com backup e conferência.
- A atualização reconstrói A:D, E, H, J:R do Pedido a partir do Cadastro, contagem por família/SKU e fórmulas ligadas ao próprio SKU. **F/G (saldos externos) e I (pedido manual) não são tocadas**; qualquer F/G preenchida bloqueia reorganizar o Pedido.
- Nas linhas de reserva sem SKU, a reconstrução limpa E, H, J:N e O com `clearContent()` (não envia fórmulas vazias a `setFormulasR1C1`); isso impede `#ERROR!` no pedido e totais do Resumo. A limpeza é restrita às colunas controladas pelo reconstrutor.
- As colunas J:N consultam o Cadastro por SKU para atualizar unidade, embalagem, mínimo, máximo e preço. A coluna H usa a mesma unidade em contagem, fábrica, transporte e limites quando a compra é em PT. Nessa unidade, o campo UN/PACOTE é informativo e o resultado já indica quantos pacotes pedir. Para outras unidades, a montagem conserva a fórmula existente por SKU e usa o fator de embalagem da regra padrão em itens novos.
- As colunas de descrição/preço da montagem e das contagens passam a ser **valores atualizados na sincronização manual**, não necessariamente fórmulas permanentes de busca ao Cadastro. Executar a atualização novamente depois de alterar o Cadastro.
- Se os produtos ativos excederem a capacidade do Pedido configurada no fornecedor, a atualização é bloqueada. Ajustar capacidade e layout PDF mediante revisão separada.
- Não altera histórico, PDF, numeração, acionadores, Consolidadora, movimentação, financeiro nem publicação de saldos.
- O Google Apps Script **não oferece transação atômica entre várias abas**. Há validação antes de gravar e verificação depois; uma falha de conexão durante a escrita exige inspeção do resultado antes de repetir.

**Migração e situação dos exemplos em 20/11/2026:**

- **Círculo:** as 26 famílias verificadas usam a mesma posição de colunas A:F (contagem em E e SKU em F). Duas famílias têm títulos próprios em C/D/E (Naturais e Olho Amigurumi), aceitos pela validação sem exceções por família. Havia 1.884 SKUs ativos e 15 faltantes em "Mais Bebe"; a atualização incluirá essas linhas com contagem vazia.
- **EuroRoma:** o catálogo contém 300 SKUs ativos, porém algumas contagens estão em blocos A:C/E:G e em layouts por cor sem SKU, como "NATURAL" e "Barbante N6". O módulo novo **bloqueia a atualização** dessas abas até serem convertidas para A:F com SKU explícito e histórico de contagens preservado.
- **Novos fornecedores:** o módulo 06 não contém CNPJ, prefixo, nome de produto nem exceções de marca. O núcleo de autorização 01_Config_Nucleo.gs ainda verifica uma lista fechada de montagens no perfil PRODUCAO_ASSISTIDA; para adicionar fornecedores novos, essa autorização deve evoluir para conferência dinâmica do cadastro Fornecedores da Consolidadora, em alteração separada e testada.
- PRODUCAO_ASSISTIDA designa o perfil técnico do pacote. **Todos os registros continuam sendo dados de testes** enquanto a operação real não for formalmente iniciada.

## Procedimento para atualizar os Apps Scripts

1. Abrir **Extensões → Apps Script** na montagem da EuroRoma ou Círculo e fazer backup/cópia de seu código instalado. Conferir o nome da função atualmente associada ao `onEdit` em **Acionadores**.
2. Substituir os scripts legados pelos seis arquivos desta pasta, sem alterar a lógica da função de reserva `f132AoEditarPedido`. Manter **somente um** `onOpen`, fornecido por `04_Menu_Diagnosticos.gs`.
3. Verificar que o **único acionador instalável** continua sendo `f132AoEditarPedido` em cada montagem. Se a função associada ao acionador existente for diferente, não criar acionador duplicado: revisar a associação antes de habilitar o salvamento.
4. Executar `diagnosticarGatilhosPedidosUnificados()` e `diagnosticarMultifornecedorF13_7()`; ambos são somente leitura. Fornecedor da Consolidadora intencionalmente inativo durante implantação é **pendência**, não erro crítico de identidade.
5. Confirmar menu `📦 Pedidos EUROROMA/CIRCULO`, opções PDF/XLSX e salvamento. Todas as operações desta fase permanecem testes; não classificar pedidos simulados como comerciais até o início formal da operação.
6. Depois da instalação central, importar o pedido pela Consolidadora a partir do **histórico** do fornecedor. Sem gatilho `f135` ativo e sem envio financeiro externo.

A numeração dos pedidos, históricos e XMLs foi homologada em LAB. A exportação XLSX da EuroRoma foi exercitada com sucesso em 20/11/2026; conferir separadamente o restante do pacote instalado e a montagem Círculo. Em caso de incompatibilidade entre o projeto instalado e esta versão, parar e revisar antes de emitir o primeiro pedido comercial.

## Cabeçalho com logotipo no XLSX

- Inserir a imagem **sobre as células**, não como desenho nem dentro da célula, na aba `Pedido PDF` de cada fornecedor. Assim, `getImages()` identifica o logotipo.
- O exportador copia **a planilha inteira para um temporário**, preservando a imagem e o layout; em seguida fixa os valores linha a linha, restaura mesclagens, remove abas internas e limita o Excel a `A:F` e às linhas comerciais.
- Se a cópia perder imagens sobre as células, o XLSX falha com diagnóstico em vez de gerar silenciosamente sem elas. Log `Imagens no original: N | Imagens na cópia: N`.
- Arquivos XLSX já existentes são reutilizados conforme número e assinatura comercial: alterações apenas visuais no cabeçalho não os substituem automaticamente. Conferir ou renomear manualmente o arquivo antigo antes de reexportar, evitando duplicações.

## Testes e verificação

Executar `node pedidos/comum/testes_unificados.cjs` em checkout do repositório; o arquivo não pertence ao Apps Script. Esta suíte verifica em memória o núcleo, o perfil de produção, os vínculos de fontes, as opções do menu e a exigência de PDF anterior ao salvamento. Para o módulo 06, execute também `node --test pedidos/comum/testes_estrutura_familias.cjs` para os casos de catálogo ativo, mapeamento opcional, proteção de contagens e fórmulas genéricas por SKU. **Não** substitui execução no Apps Script real, permissões do Drive, PDF renderizado e integridade dos gatilhos.

**Nenhum dado do LAB anterior deve ser tratado como pedido comercial real.**
