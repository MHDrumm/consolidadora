# Fluxo integrado NF-e (Python) — LABORATÓRIO

Utilitário Python independente do pacote Google Apps Script. O script foi fornecido para consultar a distribuição DFe por NSU, manifestar Ciência da Operação, obter XML completo, renomear por emissão/fornecedor/número e gerar relatórios incrementais Excel, evitando repetir chaves de acesso.

## Estado atual: TESTE

- **SEFAZ desativada no código:** `INTEGRACAO_SEFAZ_HABILITADA = False` impede consulta, manifestação e download, inclusive no ambiente fiscal de homologação. A rotina principal termina antes de criar conexão.
- **Sem integração com a Consolidadora V3:** este utilitário não escreve no Apps Script, Drive ou Sheets. A importação de XML pela V3 permanece manual.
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

Instalação futura das bibliotecas: `pip install pynfe lxml signxml cryptography requests openpyxl`.

Para validar **sem acesso à SEFAZ**, na raiz do repositório:

```sh
python -m unittest discover -s integracoes/sefaz/testes -p 'test_*.py' -v
python integracoes/sefaz/fluxo_nfe_integrado.py
```

O segundo comando mostra somente um aviso de bloqueio e não efetua consulta. Os testes utilizam XMLs fictícios.

## Próximas verificações antes de qualquer ativação

Realizar revisão de segurança, permissão do certificado, transações e retomadas de NSU, idempotência de arquivos e controle de duplicidades, validação de XML fiscal, atualização segura dos históricos e desenho de integração **controlada** com a V3. A ativação da SEFAZ exigirá alteração revisada do código. Não usar em produção nesta fase.

**Segurança:** o código original recebido incluía credencial fixa; a versão versionada usa apenas variáveis de ambiente. Se aquela credencial corresponder à senha real do certificado, troque-a.
