# Fluxo integrado NF-e (Python) — execução manual

Utilitário Python independente do pacote Google Apps Script. O script foi fornecido para consultar a distribuição DFe por NSU, manifestar Ciência da Operação, obter XML completo, renomear por emissão/fornecedor/número e gerar relatórios incrementais Excel, evitando repetir chaves de acesso.

## Estado atual: manual, Google em TESTE

- **SEFAZ bloqueada por padrão:** sem argumentos, o script NÃO consulta, manifesta ou baixa documentos. O comando `--atualizar-nfe` é a única entrada que autoriza temporariamente o fluxo fiscal anterior, com opt-in explícito e validação dos históricos antes da conexão. O histórico existente pertence ao ambiente **fiscal de produção**; não confundir com o projeto comercial/Google em testes.
- **Google Drive com envio opcional:** `drive_upload.py` envia XMLs completos de NF-e para a pasta solicitada **somente** com `GOOGLE_DRIVE_UPLOAD_HABILITADO=1`, credenciais OAuth configuradas e execução explícita. Sem a variável, não ocorre autenticação nem upload. A V3 não recebe XMLs automaticamente; o fluxo de importação manual permanece inalterado.
- **Google Sheets incremental opcional:** `sheets_sync.py` mantém uma planilha acumulada com abas `NFs`, `Pagamentos` e `Produtos`. Exige `GOOGLE_SHEETS_SYNC_HABILITADO=1` e OAuth; nunca publica saldos ou altera o financeiro da Consolidadora.
- **Consolidadora V3 isolada:** não acessa o Apps Script, estoque, saldos nem financeiro. As escritas externas independentes são o envio de XMLs ao Drive e o registro no Google Sheets **de testes**, cada uma com opt-in explícito.
- É um script Python independente do Apps Script. A consulta SEFAZ é **sempre manual**, com comando explícito; não existe agendamento automático ativo.

## Configuração prevista (não necessária para os testes offline)

| Variável de ambiente | Finalidade |
| --- | --- |
| `CERTIFICADO_PFX` | Caminho local do certificado A1 |
| `SENHA_CERTIFICADO` | Senha do certificado; nunca versionar |
| `CNPJ_DESTINATARIO` | CNPJ do destinatário |
| `UF_DESTINATARIO` | Unidade federativa (padrão: RS) |
| `SEFAZ_CONSULTA_MANUAL_HABILITADA` | `1` libera o fluxo fiscal **somente** quando executado com `--atualizar-nfe` |
| `SEFAZ_AMBIENTE` | Exige `producao` para os históricos reais da instalação antiga; homologação precisaria de pasta de estado própria |
| `SEFAZ_CA_BUNDLE` | Opcional: caminho para arquivo PEM com autoridades certificadoras confiáveis para validar o servidor HTTPS da SEFAZ; vazio usa a cadeia padrão do Python/Requests. **Não** informe o arquivo PFX aqui. |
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
4. Antes de enviar, consulta o Drive pela **chave da NF-e e pelo nome**. Arquivos criados pelo importador são reconhecidos por chave e SHA-256 nos metadados. **Arquivos antigos ou enviados/movidos manualmente, sem esses metadados, são reconhecidos se tiverem o mesmo nome, tamanho e SHA-256 dos bytes baixados do Drive**, com limite de comparação de 20 MiB. Essa verificação faz download **somente para comparação local**, sem alterar o remoto. Metadados contraditórios, documentos de conteúdo diferente ou múltiplos candidatos continuam sendo conflitos; nada é sobrescrito. XMLs locais permanecem intactos. Um bloqueio local previne duas sincronizações simultâneas na mesma máquina.
5. Para sincronizar somente XMLs locais, habilitar `GOOGLE_DRIVE_UPLOAD_HABILITADO=1` e executar `python integracoes/sefaz/fluxo_nfe_integrado.py --sincronizar-drive`. Essa opção **não consulta SEFAZ, não manifesta notas e não gera novos relatórios**. Sem o opt-in, encerra com status `BLOQUEADO`.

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

**Limitações conhecidas:** a busca encontra arquivos gerados pelo módulo via `appProperties` ou por nome exato na pasta configurada. Arquivos enviados manualmente com outro nome e sem metadados ainda podem não ser encontrados. O fallback SHA-256 baixa apenas um candidato de mesmo nome ou chave, limitado a 20 MiB; se a rede falhar ou não houver comprovação inequívoca de igualdade, o script não publica no Sheets e preserva os arquivos. Execuções em máquinas diferentes ainda precisam de controle de concorrência compartilhado; o bloqueio implementado é apenas local.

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

O fluxo fiscal manual `--atualizar-nfe` utiliza o mesmo pipeline coordenado após a consulta/manifestação/Excel quando **ambas** as flags Google estiverem ativas. Não existe agendamento instalado; cada sincronização do Sheets acrescenta, no máximo, 50 NFs novas por padrão.

## Pipeline único de Google Drive + Sheets (sem SEFAZ)

Após validar separadamente o envio ao Drive e a escrita da planilha, a execução dos **dois** serviços pode ser feita em um só comando:

```bash
python fluxo_nfe_integrado.py --sincronizar-google
```

Esse modo usa somente os XMLs já existentes em `PASTA_PROJETO_NFE/xmls_nfe/`, executando:

1. Pré-validação do diretório local: chave fiscal de 44 dígitos e recusa de XMLs com a mesma chave mas conteúdos divergentes.
2. Upload idempotente de XMLs completos no Drive configurado (sem alterar arquivos locais).
3. Se não houver conflito de upload, atualização idempotente de `NFs`, `Pagamentos` e `Produtos` no Sheets.

**As duas flags são obrigatórias:** `GOOGLE_DRIVE_UPLOAD_HABILITADO=1` **e** `GOOGLE_SHEETS_SYNC_HABILITADO=1`. Se qualquer uma estiver desativada, o comando integrado não autentica nem escreve em nenhum serviço. Os comandos individuais antigos continuam disponíveis.

Resultado de cada execução:

| Status | Significado |
| --- | --- |
| `SINCRONIZADO` | Drive e Sheets executados, com ao menos uma mudança |
| `SEM_NOVIDADES` | Nenhuma inclusão nova nos dois destinos |
| `PARCIAL` | Lote foi processado, mas existem notas acima do limite incremental do Sheets (padrão 50) |
| `BLOQUEADO` | Flags necessárias desligadas |
| `SEM_XMLS_COMPLETOS` | Nenhum XML de NF-e completa encontrado no diretório |
| `CONFLITOS_DRIVE` / `CONFLITOS_PLANILHA` | Divergência a investigar antes de prosseguir |
| `PENDENCIA_SHEETS` / `BLOQUEADO_DRIVE` | Etapa não pôde ser concluída |

Se o Drive gravar com sucesso, mas o Sheets falhar, **não há transação global entre os serviços**. Por isso, a próxima execução retoma a partir dos registros remotos: o Drive compara chave e hash; o Sheets verifica a chave antes de acrescentar. Não é necessário apagar os registros que já foram gravados. A sincronização é controlada por uma trava local e pressupõe um único executor para a mesma pasta/planilha.

**Importante:** `--sincronizar-google` **não** executa NSU, manifestação, downloads, Excel, Apps Script ou movimento de estoque. Os comandos antigos `--sincronizar-drive` e `--sincronizar-planilha` permanecem independentes.

### Fluxo fiscal diário manual (sem agendamento)

O script anterior fornecido pelo operador já consultava a **SEFAZ de produção**, manifestava Ciência da Operação, obtinha XML completo e gerava Excel. A consulta em produção permanece bloqueada por padrão e só é liberada durante **uma execução manual** com condições explícitas:

1. Configurar `SEFAZ_CONSULTA_MANUAL_HABILITADA=1` e `SEFAZ_AMBIENTE=producao` nas variáveis da **Run Configuration** do PyCharm, além das variáveis existentes `CERTIFICADO_PFX`, `SENHA_CERTIFICADO`, `CNPJ_DESTINATARIO`, `UF_DESTINATARIO` e `PASTA_PROJETO_NFE`. **Não guardar a senha no código**.
2. Verificar que `PASTA_PROJETO_NFE` é a pasta com os mesmos arquivos históricos da operação anterior: `ultimo_nsu.json`, `chaves_manifestadas.json`, `chaves_planilhadas.json` e a subpasta `xmls_nfe/`. Se tiver alterado a pasta recentemente, copiar os históricos para a pasta configurada **somente quando necessário**, preservando originais e backups. NÃO inicializar `ultimo_nsu` em zero.
3. Executar, quando desejar atualização diária, **um único comando** no PyCharm:

```bash
python fluxo_nfe_integrado.py --atualizar-nfe
```

O comando valida o CNPJ do certificado, presença e formato dos históricos e eventual intervalo de segurança antes de autorizar a conexão. A seguir executa **SEFAZ por NSU → Ciência da Operação (para resumos pendentes) → XML completo → Excel incremental → Drive + Sheets**, quando habilitados. Finalizada a execução, o bloqueio fiscal volta a ficar ativo.

**HTTPS com verificação de servidor:** a PyNFe distribuída possui `verify=False` na implementação de `ComunicacaoSefaz._post`. O adaptador local `sefaz_tls.py` substitui **apenas o transporte HTTP dessa classe**, sem editar a biblioteca, manter `verify=False` ou ocultar avisos do urllib3. O certificado A1 continua sendo usado para autenticação do cliente (mTLS); `requests` valida também o certificado apresentado pelo **servidor**.

Por padrão, a requisição usa `verify=True` e o conjunto padrão de ACs confiáveis do Requests. Se a SEFAZ falhar por cadeia de certificação desconhecida, obtenha a cadeia PEM oficial/confiável e configure `SEFAZ_CA_BUNDLE=/caminho/seguro/cadeia-sefaz.pem` no PyCharm; **não** desabilite a verificação nem utilize `certificado_2026.pfx` como arquivo de ACs. Se a validação falhar, a execução para com erro, **não avança o NSU e não envia manifestações novas**. A correção foi testada com simulações offline; a compatibilidade da cadeia do servidor real precisa ser observada na primeira execução local.

**Checkpoint NSU:** durante respostas `cStat=138`, cada página salva o checkpoint após persistir os XMLs. Ao finalizar, o processo só grava o NSU novamente se um retorno terminal o tiver avançado sem gravação prévia; isso remove a duplicação de gravação observada. Nenhum histórico é reiniciado. Caso a comunicação falhe, o processo para sem concluir outras etapas fiscais, e a execução manual retornará erro.

O histórico de manifestações aceita os registros antigos com valores de data em texto e os registros mais recentes em dicionário; a deduplicação utiliza as chaves, não o formato do valor. A ausência ou corrupção de um dos três arquivos históricos impede a execução fiscal, em vez de reiniciar o NSU ou refazer silenciosamente manifestações. **Os arquivos de histórico, XMLs, certificado, tokens e log são locais e não devem ser versionados no GitHub.**

O agendamento não é necessário para a rotina atual. A consulta uma vez ao dia também respeita folgadamente a espera mínima de uma hora após fim dos documentos (`cStat=137` ou `ultNSU=maxNSU`), quando não houver outro sistema consultando o mesmo CNPJ. Se outro sistema consultar no intervalo, devem ser coordenados para evitar consumo indevido.

Para auditar o NSU **sem consultar a SEFAZ**, execute:

```bash
python fluxo_nfe_integrado.py --diagnosticar-nsu
```

O diagnóstico lê apenas os arquivos locais de checkpoint e restrição e não exibe senha ou conteúdo do certificado. `nsu_guard.py` mantém 65 minutos de pausa após cStat 137, 656 ou fim do backlog (ultNSU=maxNSU), checkpoint por página, detecção de NSU sem avanço e limite de 50 páginas. A API fiscal permanece desligada quando não for solicitado `--atualizar-nfe`. O bloqueio local não coordena outros sistemas que consultem o mesmo CNPJ.

### Exemplo legado de agendamento Google (não necessário à operação atual)

Existe um exemplo Linux `integracoes/sefaz/exemplos/sincronizar_google_agendado.sh` que usa `flock` para impedir sobreposição e chama somente `--sincronizar-google`. **Nenhum cron ou serviço de fundo foi instalado ou habilitado** pelo projeto.

O PyCharm não compartilha as suas variáveis com `cron`. Para usar o exemplo no futuro, crie um arquivo **local e privado**, fora do Git, com `chmod 600`, contendo caminhos absolutos como:

```sh
GOOGLE_DRIVE_UPLOAD_HABILITADO=1
GOOGLE_SHEETS_SYNC_HABILITADO=1
GOOGLE_DRIVE_CLIENT_SECRET_JSON=/caminho/cliente_oauth.json
GOOGLE_SHEETS_CLIENT_SECRET_JSON=/caminho/cliente_oauth.json
PASTA_PROJETO_NFE=/caminho/dados_nfe
PYTHON_BIN=/caminho/projeto/.venv/bin/python
```

Esse exemplo permanece apenas como referência. **O usuário escolheu manter execução manual uma vez ao dia, sem cron ou serviço de fundo**. O exemplo diz respeito somente aos XMLs locais no Google e não consulta a SEFAZ.

## Revisão e execução

As verificações do fluxo fiscal antigo foram confirmadas pelos históricos e logs locais disponibilizados pelo operador, não por uma nova conexão real nesta revisão. Testes unitários usam respostas simuladas. A rotina diária manual permanece separada de qualquer publicação comercial da Consolidadora. O upload de Drive e o Sheets seguem nos destinos de testes até decisão explícita de iniciar a produção comercial.

**Segurança:** o código original recebido incluía credencial fixa; a versão versionada usa apenas variáveis de ambiente. Se aquela credencial corresponder à senha real do certificado, troque-a.
