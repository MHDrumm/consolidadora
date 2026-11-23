# Fluxo integrado NF-e (Python) — LABORATÓRIO

Utilitário Python independente do pacote Google Apps Script. O script foi fornecido para consultar a distribuição DFe por NSU, manifestar Ciência da Operação, obter XML completo, renomear por emissão/fornecedor/número e gerar relatórios incrementais Excel, evitando repetir chaves de acesso.

## Estado atual: TESTE

- **SEFAZ desativada no código:** `INTEGRACAO_SEFAZ_HABILITADA = False` impede consulta, manifestação e download, inclusive no ambiente fiscal de homologação. A rotina principal termina antes de criar conexão.
- **Google Drive com envio opcional:** `drive_upload.py` envia XMLs completos de NF-e para a pasta solicitada **somente** com `GOOGLE_DRIVE_UPLOAD_HABILITADO=1`, credenciais OAuth configuradas e execução explícita. Sem a variável, não ocorre autenticação nem upload. A V3 não recebe XMLs automaticamente; o fluxo de importação manual permanece inalterado.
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

## Próximas verificações antes de qualquer ativação

Realizar revisão de segurança, permissão do certificado, transações e retomadas de NSU, idempotência de arquivos e controle de duplicidades, validação de XML fiscal, atualização segura dos históricos e desenho de integração **controlada** com a V3. A ativação da SEFAZ exigirá alteração revisada do código. O upload de Drive é apenas para ensaios controlados até iniciar a produção real.

**Segurança:** o código original recebido incluía credencial fixa; a versão versionada usa apenas variáveis de ambiente. Se aquela credencial corresponder à senha real do certificado, troque-a.
