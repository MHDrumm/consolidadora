/**
 * PEDIDOS UNIFICADOS V1 — núcleo de configuração (TESTE).
 * Este mesmo código deve ser usado em todas as montagens de fornecedores.
 * Cada planilha mantém IDs, limites, prefixo e pasta PDF em Configurações!A:B.
 * Não altera saldos F/G, não homologa nem envia ao financeiro.
 * NÃO instalar junto de Codigo.gs/F13.8/F13.2 antigos: funções globais duplicadas.
 */
function pedId_(v){
  var s=String(v===null||v===undefined?'':v).trim();
  var m=s.match(/\/(?:spreadsheets\/d|folders|file\/d)\/([A-Za-z0-9_-]+)/);
  return m?m[1]:s;
}
const PED_EXPORTACAO_HABILITADA = false;
function pedExigirExportacao_() {
  if(!PED_EXPORTACAO_HABILITADA)throw new Error('Exportação de pedidos bloqueada nesta revisão de TESTE.');
}
var PED_CONFIG_CACHE_ = null;
function pedConfiguracao_() {
  if (PED_CONFIG_CACHE_) return PED_CONFIG_CACHE_;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Execute no Apps Script vinculado à planilha de pedido.');
  var aba = ss.getSheetByName('Configurações');
  if (!aba) throw new Error('Aba Configurações não existe.');
  var linhas = aba.getRange(1,1,Math.min(aba.getLastRow(),45),2).getDisplayValues();
  var mapa = Object.create(null);
  linhas.forEach(function(r){
    var nome=String(r[0]||'').trim(), valor=String(r[1]||'').trim();
    if(nome) mapa[nome]=valor;
  });
  function obrigatorio(k){var v=mapa[k];if(!v)throw new Error('Configurações: falta '+k);return v;}
  var c={
    idFornecedor:obrigatorio('ID fornecedor').toUpperCase(),
    nomeFornecedor:obrigatorio('Fornecedor'),
    cnpj:obrigatorio('CNPJ fornecedor').replace(/\D/g,''),
    prefixo:obrigatorio('Prefixo pedido').toUpperCase(),
    idMontagem:pedId_(obrigatorio('ID planilha montagem')),
    idHistorico:pedId_(obrigatorio('ID histórico pedidos')),
    primeiraLinha:Number(obrigatorio('Primeira linha de itens')),
    ultimaLinha:Number(obrigatorio('Última linha de itens')),
    colunaQuantidade:Number(obrigatorio('Coluna quantidade')),
    pastaPdf:mapa['Pasta PDF (ID)']||'',
    idConsolidadoraV3:pedId_(mapa['ID Consolidadora V3']||'')
  };
  if (!/^[A-Z0-9_]{2,20}$/.test(c.idFornecedor)||!/^[A-Z]{2,6}$/.test(c.prefixo)||
      !/^\d{14}$/.test(c.cnpj)||c.idMontagem !== ss.getId() || c.idHistorico===c.idMontagem ||
      !/^[A-Za-z0-9_-]{20,}$/.test(c.idHistorico) ||
      !Number.isInteger(c.primeiraLinha)||!Number.isInteger(c.ultimaLinha)||
      c.primeiraLinha!==11 || c.ultimaLinha<c.primeiraLinha || c.ultimaLinha>10000 ||
      c.colunaQuantidade!==9) {
    throw new Error('Configurações inconsistentes. Verifique IDs, CNPJ, prefixo e layout I11 até limite.');
  }
  PED_CONFIG_CACHE_=Object.freeze(c);
  return PED_CONFIG_CACHE_;
}
const CONFIG = Object.freeze({
 get PLANILHA_PEDIDO_ID(){return pedConfiguracao_().idMontagem;},
 get PLANILHA_HISTORICO_ID(){return pedConfiguracao_().idHistorico;},
 get ID_FORNECEDOR(){return pedConfiguracao_().idFornecedor;},
 get NOME_FORNECEDOR(){return pedConfiguracao_().nomeFornecedor;},
 get PREFIXO(){return pedConfiguracao_().prefixo;},
 get PASTA_PDF(){return pedConfiguracao_().pastaPdf;},
 get CONSOLIDADORA_ID(){return pedConfiguracao_().idConsolidadoraV3;}, SALDOS_LIBERADOS:false,
 ABA_PEDIDO:'Pedido', ABA_PDF:'Pedido PDF', ABA_HISTORICO_INDICE:'Índice',
 get PRIMEIRA_LINHA(){return pedConfiguracao_().primeiraLinha;},
 get ULTIMA_LINHA(){return pedConfiguracao_().ultimaLinha;},
 FUSO:'America/Sao_Paulo'
});
