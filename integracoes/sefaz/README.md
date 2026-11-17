# Fluxo integrado NF-e (Python) — LABORATÓRIO

Utilitário Python independente do pacote Google Apps Script. O script foi fornecido para consultar a distribuição DFe por NSU, manifestar Ciência da Operação, obter XML completo, renomear por emissão/fornecedor/número e gerar relatórios incrementais Excel, evitando repetir chaves de acesso.

## Estado atual: TESTE

- **SEFAZ desativada no código:** `INTEGRACAO_SEFAZ_HABILITADA = False` impede consulta, manifestação e download, inclusive no ambiente fiscal de homologação. A rotina principal termina antes de criar conexão.
- **Google Drive preparado, mas bloqueado:** o novo módulo `drive_upload.py` pode sincronizar XMLs completos de NF-e com uma pasta configurada, porém `INTEGRACAO_DRIVE_HABILITADA = False` impede autenticação e upload. A V3 não recebe XMLs automaticamente; o fluxo atual de importação manual permanece inalterado.
- **Sem escrita nos dados da Consolidadora V3:** não acessa planilhas, Apps Script ou arquivos do Drive neste estágio.
- Não é um script Google Apps Script; deve ser executado em Python. O código foi adicionado para futura avaliação, **não está ativado**.

## Configuração prevista (não necessária para os testes offline)

| Variável de ambiente | Finalidade |
| --- | --- |
| `CERTIFICADO_PFX` | Caminho local do certificado A1 |
| `SENHA_CERTIFICADO` | Senha do certificado; nunca versionar |
| `CNPJ_DESTINATARIO` | CNPJ do destinatário |
| `UF_DESTINATARIO` | Unidade federativa (padrão: RS) |
| `PASTA_PROJETO_NFE` | Pasta local dos XMLs, controles e logs |
| `PASTA_SAIDA_NFE` | Pasta dos relatórios Excel |
| `GOOGLE_DRIVE_FOLDER_ID` | ID opcional para substituir a pasta padrão `XML Recebidos` (`19bTKlyYiWpedZvyq4ufA4Ou1-BZpNPck`) |
| `GOOGLE_DRIVE_CLIENT_SECRET_JSON` | Caminho local do arquivo OAuth do tipo **Aplicativo para computador** criado no Google Cloud |
| `GOOGLE_DRIVE_TOKEN_JSON` | Caminho para token OAuth local (opcional; arquivo confidencial) |

Instalação futura das bibliotecas: `pip install pynfe lxml signxml cryptography requests openpyxl`.

Para o módulo Google Drive, após autorização e **somente em um laboratório**:
`pip install google-api-python-client google-auth-httplib2 google-auth-oauthlib`.

### Sincronização com Google Drive — ainda não ativada

Pasta de destino padrão confirmada no Google Drive: **[XML Recebidos](https://drive.google.com/drive/folders/19bTKlyYiWpedZvyq4ufA4Ou1-BZpNPck)** (`19bTKlyYiWpedZvyq4ufA4Ou1-BZpNPck`). O ID não é uma credencial; a capacidade de escrita pela futura conta OAuth ainda não foi testada.

1. Configurar a API do Google Drive no Google Cloud e criar credenciais OAuth de **aplicativo para computador**, com autorização da conta Google proprietária da pasta.
2. Por padrão, o código aponta para `XML Recebidos`; `GOOGLE_DRIVE_FOLDER_ID` poderá substituí-la quando necessário. Informar o caminho local do JSON OAuth em `GOOGLE_DRIVE_CLIENT_SECRET_JSON`. **Nunca incluir esse JSON, o token ou certificados no GitHub**.
3. O script encontra somente XMLs completos (`NFe` ou `nfeProc`) já salvos em `PASTA_DOWNLOAD` e envia cada NF-e para a pasta indicada. Resumos (`resNFe`), eventos e respostas DFe são ignorados.
4. Antes de enviar, consulta o Drive pela **chave da NF-e e pelo nome**. Se já houver a mesma chave com SHA-256 igual, não repete. Se houver conflito, não sobrescreve e registra no log. XMLs locais permanecem intactos. Um bloqueio local previne duas sincronizações simultâneas na mesma máquina.
5. Sem ativação explícita em revisão futura, `INTEGRACAO_DRIVE_HABILITADA = False` **impede toda autenticação e upload**. Alterar somente variáveis de ambiente não ativa a funcionalidade. A execução principal também continua bloqueada na SEFAZ.

**Permissões:** o protótipo usa OAuth com escopo `https://www.googleapis.com/auth/drive` para enviar a uma pasta existente informada pelo usuário. Esse escopo é **amplo**: permite acesso aos arquivos do Drive autorizados pela conta. Antes de liberar, avaliar conta separada de testes e um desenho com permissões menores (por exemplo, `drive.file` com acesso por Picker). Nenhuma autorização OAuth foi executada nesta etapa.

**Limitações conhecidas:** esta deduplicação identifica arquivos gerados pelo módulo via `appProperties`, e nomes que coincidam. XMLs enviados manualmente com outro nome podem não ser identificados. Execuções em máquinas diferentes ainda precisam de controle de concorrência compartilhado; o bloqueio implementado é apenas local.

Para validar **sem acesso à SEFAZ**, na raiz do repositório:

```sh
python -m unittest discover -s integracoes/sefaz/testes -p 'test_*.py' -v
python integracoes/sefaz/fluxo_nfe_integrado.py
```

O segundo comando mostra somente um aviso de bloqueio e não efetua consulta. Os testes utilizam XMLs fictícios e **um cliente Google Drive simulado, sem rede**.

## Próximas verificações antes de qualquer ativação

Realizar revisão de segurança, permissão do certificado, transações e retomadas de NSU, idempotência de arquivos e controle de duplicidades, validação de XML fiscal, atualização segura dos históricos e desenho de integração **controlada** com a V3. A ativação da SEFAZ exigirá alteração revisada do código. Não usar em produção nesta fase.

**Segurança:** o código original recebido incluía credencial fixa; a versão versionada usa apenas variáveis de ambiente. Se aquela credencial corresponder à senha real do certificado, troque-a.
