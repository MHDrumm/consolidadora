# Consolidadora V3

Projeto Google Apps Script de controle de pedidos, notas fiscais, recebimentos e saldos por fornecedor. A versão **V3.0.4** opera exclusivamente em **TESTE**.

| Pasta | Conteúdo |
| --- | --- |
| `pacote/` | Seis módulos da Consolidadora |
| `pedidos/comum/` | Cinco módulos compartilhados pelas montagens EuroRoma e Círculo |
| `testes/` | Verificações locais com dados simulados |
| `docs/` | Roteiro da revisão e registros das etapas anteriores |

## Funcionamento do gatilho único

O pedido nasce na montagem do fornecedor e é salvo no histórico correspondente. A Consolidadora V3 usa **um único gatilho**, `f135SincronizacaoAgendada`, configurado para executar a cada **15 minutos**:

1. Importa novos pedidos dos históricos ativos (EuroRoma e Círculo).
2. Mantém os pedidos novos aguardando homologação explícita; importar não significa homologar.
3. Recalcula os saldos dos pedidos homologados e sincroniza as colunas **F/G** nas montagens de laboratório autorizadas na aba `Destinos - Saldos LAB`.
4. Quando não há mudanças em F/G, não grava novamente indicadores nem configurações.
5. Se um destino estiver bloqueado na verificação prévia, **nenhum destino** recebe gravação automática; o resultado é registrado como `BLOQUEADO`. Os pedidos já importados permanecem disponíveis.

O gatilho **não importa XMLs**, não executa faturamento, não registra recebimentos e não envia dados ao financeiro externo.

### XMLs, saldos e bloqueios

- Os XMLs são importados manualmente pelo botão **Importar XMLs** no painel central. A importação é separada da decisão de FAT/REC.
- Após homologação, FAT ou REC registrados, a próxima execução do gatilho atualiza F/G, desde que os destinos passem nas validações.
- A sincronização manual **Saldos → Prévia de saldos — fornecedores autorizados (TESTE) → Sincronizar saldos LAB (F/G) — TESTE** permanece disponível para conferência e recuperação.
- `AMBIENTE='TESTE'`, `PUBLICAR_SALDOS=false` e `ENVIAR_FINANCEIRO=false` continuam obrigatórios.
- O mecanismo de escrita LAB só pode atuar em montagens autorizadas e valida CNPJ, histórico, SKU, unidade, marcadores de propriedade, fórmulas e alterações manuais.
- Nenhuma planilha da Consolidadora V2 é utilizada como destino ou fonte deste gatilho.

## Testes locais

Execute na raiz, com Node.js:

```sh
node --test testes/*.cjs pedidos/comum/testes_unificados.cjs
```

Também há testes em memória do Apps Script, disponíveis pela função `testarRegrasConsolidadoraV3()`.

## Atualização dos scripts instalados

Alterações no GitHub **não são sincronizadas automaticamente** com os projetos Apps Script instalados. Para ativar a V3.0.4, atualizar os módulos modificados na Consolidadora V3 e verificar a execução do gatilho `f135SincronizacaoAgendada` já existente. **Não instalar outro gatilho.**

Use o [roteiro consolidado da revisão](docs/REVISAO_V3_TESTE.md) como referência; alguns guias em `docs/` registram configurações e testes de etapas anteriores.
