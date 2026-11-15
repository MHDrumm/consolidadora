# Planilha de pedido EuroRoma

Código extraído do backup `Pedido Euroroma.txt` de 9 de novembro de 2026. As rotinas pertencem ao projeto Apps Script vinculado à planilha de montagem de pedidos da EuroRoma.

| Arquivo | Função |
| --- | --- |
| `apps-script/Codigo.gs` | Montagem do pedido, reserva de número, PDF e gravação no histórico. É o principal consolidado da Fase 13.4. |
| `apps-script/MenuSaldosF11.gs` | Menu de diagnóstico de saldos na montagem, com publicação desabilitada na configuração arquivada. |
| `apps-script/AuditoriaFinalF13_6.gs` | Diagnóstico de configuração e gatilhos. |
| `legado/13_2.gs` e `legado/EmissaoSeguraF13_3.gs` | Cópias de referência. Mantenha-as fora do projeto ativo. O principal já inclui a reserva e a emissão consolidadas. |

A pasta de destino do PDF é definida em `CONFIG.PASTA_PDF`. O repositório registra a configuração do backup. Confira os IDs e o código instalado no editor do Apps Script antes de usar esses arquivos para atualizar o projeto.
