# G4 — Movimentação controlada dos XMLs duplicados

**Data:** 19/11/2026. **Ambiente:** TESTE. **Operador:** execução por conector Google Drive mediante autorização do usuário.

**Importante:** os cinco arquivos abaixo foram movidos **diretamente pelo Google Drive**, e NÃO pela função `confirmarArquivamentoXmlMensalV3()`. O módulo opcional 07 continua com `HABILITADO: false`, e o gatilho mensal ainda não foi instalado.

## Verificação antes de movimentar

- Pasta canônica raiz: `19bTKlyYiWpedZvyq4ufA4Ou1-BZpNPck` (XML Recebidos).
- Pasta de importação: `1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF` (Entrada).
- Comprovou-se igualdade **exata dos bytes** dos cinco arquivos da Entrada com cópias existentes nas pastas históricas; um deles estava salvo com **nome diferente**.
- As quatro notas anteriormente classificadas `DUPLICADO_IDENTICO` foram reconfirmadas; a quinta (Ecofibras NF 509068), antes `APTO` por nome diferente, era também cópia idêntica.
- Nenhum arquivo original foi excluído, substituído ou renomeado.

## Pastas criadas

| Pasta | ID |
| --- | --- |
| `XML Recebidos/Duplicados` | `1j6TkddHEu6Ate8GQbf1TV8AwkVjOCAaG` |
| `Duplicados/2026` | `1jbrMy3sMnG2Jk3MXhYsia5XDIDan_5kv` |
| `Duplicados/2026/09 - Setembro` | `1E7IKf0go7cP1MRwrL_doIgcwSoppbmlv` |
| `Duplicados/2026/10 - Outubro` | `1OkoFOrOQ3Jp0SN3br5e7jnvFy1ErEoK9` |

## Movimentações realizadas

| NF | Nome na Entrada | ID preservado | Novo destino |
| --- | --- | --- | --- |
| 2401213 | `2026-09-28_CIRCULO LTDA_2401213.xml` | `16K5QNgc6E59dt8sKLT_GmgiHGunGTHId` | `Duplicados/2026/09 - Setembro` |
| 507641 | `2026-10-22_ECOFIBRAS INDUSTRIA TEXTIL LTDA_507641.xml` | `1KWkOfp0M1s6zO2WLU-SSGOxujlgNCD_z` | `Duplicados/2026/10 - Outubro` |
| 2422806 | `2026-10-25_CIRCULO LTDA_2422806.xml` | `12jSW4Lkc630TgG0YMQNnDA2hY2EhXbNj` | `Duplicados/2026/10 - Outubro` |
| 2425043 | `2026-10-28_CIRCULO LTDA_2425043.xml` | `18cVZj6qwzlXCvVZm75xwnGSz8qirK6v8` | `Duplicados/2026/10 - Outubro` |
| 509068 | `TESTE_V3_2026-10-28_ECOFIBRAS_509068.xml` | `1qYOLrk6CgmzAuNN7JWVGJ8CDShtjC_Pq` | `Duplicados/2026/10 - Outubro` |

O original da NF 509068 permanece em `2026/10 - Outubro` com nome `2026-10-28_ECOFIBRAS INDUSTRIA TEXTIL LTDA_509068.xml` e ID `12fwb8z4HI2OFG-Ij7Ng_XBp7EhEQ2pit`.

## Conferência posterior no Google Drive

- `Duplicados/2026/09`: **1 XML**.
- `Duplicados/2026/10`: **4 XMLs**.
- `Entrada`: **10 XMLs de novembro** e **1 subpasta de simulações**; não restou nenhum dos cinco arquivos movimentados.
- Arquivos originais nas pastas históricas: **5/5 preservados**, inclusive a NF 509068 de nome diferente.
- Todos os **5 IDs das cópias** permaneceram inalterados; `update_file` alterou somente os pais de cada arquivo, sem reupload, alteração de bytes ou exclusões.

## Código e alcance da validação

- O módulo 07 foi aprimorado para detectar arquivos de SHA-256 idêntico **independentemente do nome** e comparar a chave NF-e modelo 55, identificar conflitos de conteúdo, criar `Duplicados/ANO/MM - Mês` se faltar, não sobrescrever, e gerar relatório com duplicados efetivamente movidos.
- **17 testes simulados** com dublês passaram (inclusive mesma NF renomeada e chave igual com bytes diferentes).
- O código novo foi registrado no GitHub; **não foi instalado automaticamente no Apps Script**. A movimentação real acima **não comprova uma execução real do módulo 07**.
- `MAX_INSPECIONAR` 120, `MAX_MOVER` 30 e limite adicional de **350 arquivos por pasta de mês histórico** (bloqueio quando excedido). Monitorar os limites antes de ativar o agendamento.
- O importador automático principal permanece na V3.0.5 usando nome e horário de modificação; auditoria por ID de arquivo + hash no importador segue como evolução separada.

## Etapas restantes

1. Atualizar **todo o módulo 07** no Apps Script de TESTE, mantendo `HABILITADO: false`.
2. Executar a prévia novamente; espera-se o registro dos **10 XMLs de novembro** como `MES_ABERTO`, caso o Drive e o livro fiscal permaneçam inalterados.
3. Antes de ativar o gatilho mensal, ajustar o diagnóstico de gatilhos permitidos; habilitar apenas depois de autorização explícita e verificar uma execução mensal controlada.
4. Definir a política de rastreabilidade/escala de importação antes da separação definitiva de produção.

**Status G4:** limpeza controlada no Drive concluída; testes simulados do módulo concluídos; automatização mensal ainda **não habilitada** e gate G4 permanece em preparação.
