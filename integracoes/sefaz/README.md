# Fluxo integrado NF-e (Python) — LABORATÓRIO

Utilitário Python independente do pacote Google Apps Script. O script foi fornecido para consultar a distribuição DFe por NSU, manifestar Ciência da Operação, obter XML completo, renomear por emissão/fornecedor/número e gerar relatórios incrementais Excel, evitando repetir chaves de acesso.

## Estado atual: TESTE

- **SEFAZ desativada no código:** `INTEGRACAO_SEFAZ_HABILITADA = False` impede consulta, manifestação e download, inclusive no ambiente fiscal de homologação. A rotina principal termina antes de criar conexão.
- **Google Drive com envio opcional:** `drive_upload.py` envia XMLs completos de NF-e para a pasta solicitada **somente** com `GOOGLE_DRIVE_UPLOAD_HABILITADO=1`, credenciais OAuth configuradas e execução explícita. Sem a variável, não ocorre autenticação nem upload. A V3 não recebe XMLs automaticamente; o fluxo de importação manual permanece inalterado.
- **Google Sheets incremental opcional:** `sheets_sync.py` mantém uma planilha acumulada com abas `NFs`, `Pagamentos` e `Produtos`. Exige `GOOGLE_SHEETS_SYNC_HABILITADO=1` e OAuth; nunca publica saldos ou altera o financeiro da Consolidadora.
- **Consolidadora V3 isolada:** não acessa planilhas, Apps Script, estoque ou saldos da Consolidadora. A única escrita externa possível é o envio de XMLs à pasta Drive, com opt-in explícito.
- É um script Python independente do Apps Script. O envio local ao Drive pode ser ativado para ensaio controlado; **a conexão SEFAZ segue bloqueada**.

## Configuração prevista (não necessária para os testes offline)

| Variável de ambiente | Finalidade |
| --- | --- |
| `CERTIFICADO_PFX` | Caminho local do certificado A1 |
| `SENHA_CERTIFICADO` | Senha do certificado; nunca versionar |
| `CNPJ_DESTINATARIO` | CNPJ do destinatário |
| `UF_DESTINATARIO` | Unidade federativa (padrão: RS) |
| `PASTA_PROJETO_NFE` | Pasta local dos XMLs, controles e logs |
| `PASTA_SAIDA_NFE` | Pasta dos relatórios Excel |
| `GOOGLE_DRIVE_FOLDER_ID` | ID opcional para substituir o destino padrão `1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF` |
| `GOOGLE_DRIVE_UPLOAD_HABILITADO` | Defina `1` para autorizar o envio via Drive (padrão: desativado). Aceita também `true` ou `sim` |
| `GOOGLE_DRIVE_CLIENT_SECRET_JSON` | Caminho local do arquivo OAuth do tipo **Aplicativo para computador** criado no Google Cloud |
| `GOOGLE_DRIVE_TOKEN_JSON` | Caminho para token OAuth local (opcional; arquivo confidencial) |
| `GOOGLE_SHEETS_SYNC_HABILITADO` | `1` autoriza escrita incremental no Sheets; por padrão desativado |
| `GOOGLE_SHEETS_SPREADSHEET_ID` | Destino opcional, padrão: nova [cópia de TESTE](https://docs.google.com/spreadsheets/d/1uV-q7QC68hNtILrL189iZ8bmbCguOmKkTt6ircYuQfs/edit) |
| `GOOGLE_SHEETS_CLIENT_SECRET_JSON` | Caminho OAuth local, se diferente do JSON do Drive |
| `GOOGLE_SHEETS_TOKEN_JSON` | Token OAuth próprio do Sheets, armazenado localmente, diferente do token Drive |
| `GOOGLE_SHEETS_MAX_NFS_POR_EXECUCAO` | Máximo de novas NFs por execução, padrão 50, intervalo 1–500 |

Instalação futura das bibliotecas: `pip install pynfe lxml signxml cryptography requests openpyxl`.

Para o módulo Google Drive, após autorização e **somente em um laboratório**:
`pip install google-api-python-client google-auth-httplib2 google-auth-oauthlib`.

### Sincronização com Google Drive — ativação explícita

Pasta de destino padrão solicitada: **[XMLs de NF-e](https://drive.google.com/drive/folders/1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF)** (`1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF`). O ID não é uma credencial; o acesso de escrita do OAuth à pasta ainda precisa ser validado pelo usuário.

1. Ativar a API do Google Drive no Google Cloud, criar credenciais OAuth de **aplicativo para computador** e entrar com uma conta que tenha acesso à pasta.
2. O código aponta por padrão para a pasta acima; `GOOGLE_DRIVE_FOLDER_ID` pode substituí-la. Indicar o JSON OAuth local em `GOOGLE_DRIVE_CLIENT_SECRET_JSON`. **Nunca incluir JSON, token, certificado ou senha no GitHub**.
3. O script encontra somente XMLs completos (`NFe` ou `nfeProc`) já salvos em `PASTA_DOWNLOAD` e envia cada NF-e para a pasta indicada. Resumos (`resNFe`), eventos e respostas DFe são ignorados.
4. Antes de enviar, consulta o Drive pela **chave da NF-e e pelo nome**. Se já houver a mesma chave com SHA-256 igual, não repete. Se houver conflito, não sobrescreve e registra no log. XMLs locais permanecem intactos. Um bloqueio local previne duas sincronizações simultâneas na mesma máquina.
5. Para testar a sincronização de XMLs locais, habilitar `GOOGLE_DRIVE_UPLOAD_HABILITADO=1` e executar `python integracoes/sefaz/fluxo_nfe_integrado.py --sincronizar-drive`. Essa opção **não consulta SEFAZ, não manifesta notas e não gera novos relatórios**. Sem o opt-in, encerra com status `BLOQUEADO`. A execução principal continua bloqueada na SEFAZ.

Exemplo Linux/macOS (substituir os caminhos pelos arquivos **locais** de credenciais e, se necessário, a pasta de origem):

```sh
export GOOGLE_DRIVE_UPLOAD_HABILITADO=1
export GOOGLE_DRIVE_FOLDER_ID="1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF"
export GOOGLE_DRIVE_CLIENT_SECRET_JSON="/caminho/local/oauth_client.json"
export PASTA_PROJETO_NFE="/caminho/local/dados_nfe"
python integracoes/sefaz/fluxo_nfe_integrado.py --sincronizar-drive
```

Os XMLs devem estar em `PASTA_PROJETO_NFE/xmls_nfe/`. Em PyCharm, configure as mesmas variáveis na Run Configuration. A autorização OAuth pode abrir o navegador na primeira execução. O envio usa os XMLs completos locais, preservando os originais. Quando o fluxo SEFAZ for liberado em outra revisão, a etapa de Drive também poderá operar após o download.

**Permissões:** o módulo usa OAuth com escopo `https://www.googleapis.com/auth/drive` para enviar à pasta. Esse escopo é **amplo**. Use conta de testes com acesso restrito e considere migrar para escopo mais limitado futuramente. **Nenhuma autorização OAuth ou escrita real foi executada nesta alteração do GitHub.**

**Limitações conhecidas:** esta deduplicação identifica arquivos gerados pelo módulo via `appProperties`, e nomes que coincidam. XMLs enviados manualmente com outro nome podem não ser identificados. Execuções em máquinas diferentes ainda precisam de controle de concorrência compartilhado; o bloqueio implementado é apenas local.

Para validar **sem acesso à SEFAZ**, na raiz do repositório:

```sh
python -m unittest discover -s integracoes/sefaz/testes -p 'test_*.py' -v
python integracoes/sefaz/fluxo_nfe_integrado.py
```

O segundo comando mostra somente um aviso de bloqueio da SEFAZ e não efetua consulta. Os testes utilizam XMLs fictícios e **um cliente Google Drive simulado, sem rede**. O comando `--sincronizar-drive` só envia dados de fato quando o usuário configura o opt-in e o OAuth.

### Relatório incremental no Google Sheets — novo destino de TESTE

Planilha preparada e **separada do exemplo histórico**: [Importação SEFAZ - NF-e incremental (TESTE)](https://docs.google.com/spreadsheets/d/1uV-q7QC68hNtILrL189iZ8bmbCguOmKkTt6ircYuQfs/edit). A cópia mantém cabeçalhos, abas e formatos do modelo original; os registros históricos foram apagados **somente na cópia**, sem tocar na origem.

- **NFs (10 colunas):** uma linha por chave de acesso, com emissão, número, fornecedor, CNPJ, total, parcelas, chave, dados adicionais, nome do XML e origem.
- **Pagamentos (9 colunas):** uma linha por duplicata efetivamente informada em `cobr/dup`, incluindo vencimento, número da parcela e valor. Não inventa vencimento quando a NF-e não inclui duplicatas.
- **Produtos (21 colunas):** uma linha por `det`, incluindo código original do fornecedor (como texto), quantidade, preço comercial unitário (`vUnCom`), tributos, `nItem` e identificador `chave:nItem`.
- A chave fiscal tem sempre 44 dígitos e é gravada como texto; CNPJ, número da NF, código e NCM também preservam zeros à esquerda. Datas e valores são gravados como tipos numéricos formatados em pt-BR (não como texto).
- **Idempotência:** o script verifica as chaves já existentes na aba NFs; acrescenta somente chaves novas. NFs, parcelas e produtos entram em **uma única requisição `spreadsheets.batchUpdate`**, evitando parcialidade entre abas. Se a resposta se perder após uma gravação concluída, a próxima execução detecta a chave e não duplica.
- A própria pasta local impede duas sincronizações na mesma máquina; **instâncias em computadores diferentes podem concorrer** e não possuem trava distribuída. É necessário usar apenas um executor.
- Arquivos XML completos são reprocessados localmente a cada execução para localizar novidades, mas nenhum histórico do Excel é excluído. XMLs de resumos/eventos são ignorados; mesma chave com conteúdos locais diferentes gera conflito e não é gravada.
- O script valida os três cabeçalhos antes de escrever. Se alguém mudar o esquema do destino, falha sem modificar o arquivo.

**Preparação no PyCharm:** instalar `pip install google-api-python-client google-auth-httplib2 google-auth-oauthlib`. Na Run Configuration do script Python, inserir as variáveis de ambiente a seguir. O acesso à nova planilha deve ser permitido à conta OAuth autorizada.

```text
GOOGLE_SHEETS_SYNC_HABILITADO=1
GOOGLE_SHEETS_SPREADSHEET_ID=1uV-q7QC68hNtILrL189iZ8bmbCguOmKkTt6ircYuQfs
GOOGLE_SHEETS_CLIENT_SECRET_JSON=C:\\caminho\\local\\oauth_client.json
PASTA_PROJETO_NFE=C:\\caminho\\local\\dados_nfe
GOOGLE_SHEETS_MAX_NFS_POR_EXECUCAO=50
```

Os XMLs devem estar em `PASTA_PROJETO_NFE/xmls_nfe/`. Execute:

```sh
python integracoes/sefaz/fluxo_nfe_integrado.py --sincronizar-planilha
```

Esse comando **não consulta, manifesta ou baixa nada da SEFAZ**: somente examina XMLs locais. Sem opt-in, retorna `BLOQUEADO` e não autentica. O primeiro acesso via OAuth pode abrir navegador. Use uma conta de testes, pois o escopo `spreadsheets` autoriza edição das planilhas acessíveis pela conta. O token é salvo localmente e não deve ser enviado ao GitHub.

Quando a conexão à SEFAZ for habilitada numa revisão separada, o fluxo principal também executará essa etapa após o relatório Excel e envio Drive, **mas só quando a flag do Sheets estiver ativa**. Não existe agendamento instalado aqui: cada execução do script acrescenta, no máximo, 50 NFs novas por padrão.

## Próximas verificações antes de qualquer ativação

Realizar revisão de segurança, permissão do certificado, transações e retomadas de NSU, idempotência de arquivos e controle de duplicidades, validação de XML fiscal, atualização segura dos históricos e desenho de integração **controlada** com a V3. A ativação da SEFAZ exigirá alteração revisada do código. O upload de Drive é apenas para ensaios controlados até iniciar a produção real.

**Segurança:** o código original recebido incluía credencial fixa; a versão versionada usa apenas variáveis de ambiente. Se aquela credencial corresponder à senha real do certificado, troque-a.
