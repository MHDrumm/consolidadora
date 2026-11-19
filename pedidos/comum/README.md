# Pedidos Unificados V1 — EuroRoma e Círculo

**Perfil preparado no GitHub:** `PRODUCAO_ASSISTIDA` em 19/11/2026. Código pronto para instalação, **ainda não implantado nos projetos Apps Script vinculados às montagens**. Apenas arquivos do repositório e os campos de configuração das planilhas foram editados. Nenhum pedido real, reserva, PDF, gatilho ou movimento foi criado.

## Arquivos do pacote a instalar em cada montagem

| Arquivo | Papel |
| --- | --- |
| `01_Config_Nucleo.gs` | Configuração dos fornecedores, validação de IDs, perfil, exportações e pastas |
| `02_Numeracao_F132.gs` | Numeração F13.2 e `f132AoEditarPedido` (gatilho existente) |
| `03_Pedido_PDF_Historico.gs` | PDF SHA-256 e salvamento no histórico A:J, L:M, N:S |
| `04_Menu_Diagnosticos.gs` | Um único `onOpen` e diagnósticos sem escrita |
| `05_Exportacao_XLSX.gs` | XLSX comercial individual e combinado com PDF |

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

## Procedimento para atualizar os Apps Scripts

1. Abrir **Extensões → Apps Script** na montagem da EuroRoma ou Círculo e fazer backup/cópia de seu código instalado. Conferir o nome da função atualmente associada ao `onEdit` em **Acionadores**.
2. Substituir os scripts legados pelos cinco arquivos desta pasta, sem alterar a lógica da função de reserva `f132AoEditarPedido`. Manter **somente um** `onOpen`, fornecido por `04_Menu_Diagnosticos.gs`.
3. Verificar que o **único acionador instalável** continua sendo `f132AoEditarPedido` em cada montagem. Se a função associada ao acionador existente for diferente, não criar acionador duplicado: revisar a associação antes de habilitar o salvamento.
4. Executar `diagnosticarGatilhosPedidosUnificados()` e `diagnosticarMultifornecedorF13_7()`; ambos são somente leitura. Fornecedor da Consolidadora intencionalmente inativo durante implantação é **pendência**, não erro crítico de identidade.
5. Confirmar menu `📦 Pedidos EUROROMA/CIRCULO`, opções PDF/XLSX e salvamento. Não criar pedido fictício para testar em produção; o primeiro pedido de saldos pendentes conhecido percorrerá o fluxo real.
6. Depois da instalação central, importar o pedido pela Consolidadora a partir do **histórico** do fornecedor. Sem gatilho `f135` ativo e sem envio financeiro externo.

A numeração dos pedidos, históricos e XMLs foi homologada em LAB. Arquivos PDF e XLSX de teste de ambos os fornecedores já existem na pasta anterior, mas a implementação unificada revisada **precisa ser instalada** para mudar o comportamento atual dos Apps Scripts de origem. Em caso de incompatibilidade entre o projeto instalado e esta versão, parar e revisar antes de emitir o primeiro pedido comercial.

## Testes e verificação

Executar `node pedidos/comum/testes_unificados.cjs` em checkout do repositório; o arquivo não pertence ao Apps Script. Esta suíte verifica em memória o núcleo, o perfil de produção, os vínculos de fontes, as opções do menu e a exigência de PDF anterior ao salvamento. **Não** substitui execução no Apps Script real, permissões do Drive, PDF renderizado e integridade dos gatilhos.

**Nenhum dado do LAB anterior deve ser tratado como pedido comercial real.**
