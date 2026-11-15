/**
 * Fase 13.3 — Camada de emissão segura SEM alterar o gerador existente.
 * Instalar como arquivo NOVO no projeto Apps Script da planilha Pedido Euroroma.
 * Dependências existentes no MESMO projeto:
 *   gerarPDF(), salvarPedido(), validarNumeroAntesDoPDFF13_2(),
 *   conciliarReservasSalvasF13_2().
 *
 * Ações separadas: nenhuma função chama gerarPDF() e salvarPedido()
 * na mesma execução, porque a implementação atual pode já encadear ambas.
 * O módulo nunca registra pedido na Consolidadora, libera saldo ou financeiro.
 */
var F133_CFG = Object.freeze({
  MONTAGEM: '1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU',
  HISTORICO: '1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY',
  ABA_PEDIDO: 'Pedido',
  ABA_PDF: 'Pedido PDF',
  ABA_INDICE: 'Índice',
  ABA_CONTROLE: 'Controle - Numeração',
  MENU: 'Emissão segura F13'
});

function f133ValidarPreEmissao_() {
  if (typeof validarNumeroAntesDoPDFF13_2 !== 'function') {
    throw new Error('Fase 13.2 não instalada. Nenhuma emissão permitida.');
  }
  var r = validarNumeroAntesDoPDFF13_2();
  if (!r || r.status !== 'NUMERO_RESERVADO_VALIDADO' || !/^ER-\d{8}-\d{3}$/.test(r.numero)) {
    throw new Error('Reserva inválida antes da emissão.');
  }
  var montagem = SpreadsheetApp.openById(F133_CFG.MONTAGEM);
  var pedido = montagem.getSheetByName(F133_CFG.ABA_PEDIDO);
  var pdf = montagem.getSheetByName(F133_CFG.ABA_PDF);
  if (!pedido || !pdf) throw new Error('Aba Pedido ou Pedido PDF não encontrada.');
  if (pedido.getRange('B5').getDisplayValue() !== r.numero) {
    throw new Error('O número no cabeçalho da montagem diverge da reserva.');
  }
  if (pdf.getRange('A1').getDisplayValue().indexOf(r.numero) < 0) {
    throw new Error('Cabeçalho Pedido PDF não contém o número reservado.');
  }
  return {numero:r.numero,itens:r.itens,qtd:r.qtd};
}

/** Confere evidências após salvamento; leitura apenas. */
function f133AuditarSalvamento_(numero) {
  var historico = SpreadsheetApp.openById(F133_CFG.HISTORICO);
  var indice = historico.getSheetByName(F133_CFG.ABA_INDICE);
  var controle = historico.getSheetByName(F133_CFG.ABA_CONTROLE);
  if (!indice || !controle) throw new Error('Índice ou Controle - Numeração ausente.');
  var linhas = Math.max(0,indice.getLastRow()-3);
  var ids = linhas ? indice.getRange(4,1,linhas,1).getDisplayValues().map(function(x){return String(x[0]||'').trim();}) : [];
  var nIndice = ids.filter(function(x){return x===numero;}).length;
  var abas = historico.getSheets().filter(function(s){return /^Pedido_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/.test(s.getName()) && s.getRange('M1').getDisplayValue()===numero;}).map(function(s){return s.getName();});
  var nControle = 0, status = '';
  if (controle.getLastRow()>1) {
    var res = controle.getRange(2,1,controle.getLastRow()-1,6).getDisplayValues();
    res.forEach(function(x){if(String(x[0]||'').trim()===numero){nControle++;status=String(x[4]||'').trim();}});
  }
  if (nControle!==1) throw new Error('Número não único na aba Controle - Numeração: '+numero);
  if (nIndice>1 || abas.length>1) throw new Error('Número duplicado no índice ou histórico: '+numero);
  if ((nIndice===0)!==(abas.length===0)) throw new Error('Salvamento parcial (índice/histórico divergentes) de '+numero+'. Não repetir a gravação automaticamente.');
  return {numero:numero,indice:nIndice,historicos:abas.length,abaHistorica:abas[0]||'',reservaStatus:status,salvo:nIndice===1&&abas.length===1};
}

/** Só leitura. Não gera PDF, não salva e não altera a reserva. */
function diagnosticarEmissaoSeguraF13_3() {
  var pre=f133ValidarPreEmissao_(), h=f133AuditarSalvamento_(pre.numero);
  var out={fase:'13.3',modo:'SOMENTE_DIAGNOSTICO',numero:pre.numero,itens:pre.itens,quantidade:pre.qtd,
    status:h.salvo?'INCONSISTENCIA_NUMERO_JA_SALVO':'PRONTO_PARA_EMISSAO',
    reservaStatus:h.reservaStatus,
    funcaoPDFExiste:typeof gerarPDF==='function',funcaoSalvarExiste:typeof salvarPedido==='function',
    historicoAlterado:false,operacionalAlterado:false,financeiroAlterado:false};
  Logger.log(JSON.stringify(out,null,2));return out;
}

/** Gera PDF uma única vez através da função já instalada. */
function gerarPDFValidadoF13_3() {
  if(typeof gerarPDF!=='function')throw new Error('Função original gerarPDF() não encontrada.');
  var pre=f133ValidarPreEmissao_();
  var resultado=gerarPDF(); // NÃO chamar novamente: essa função pode salvar também.
  var verificacao=f133AuditarSalvamento_(pre.numero);
  if(verificacao.salvo){
    if(typeof conciliarReservasSalvasF13_2!=='function')throw new Error('Conciliação F13.2 ausente.');
    conciliarReservasSalvasF13_2();
  }
  var out={fase:'13.3',acao:'GERAR_PDF_VALIDADO',numero:pre.numero,
    situacao:verificacao.salvo?'PDF_E_HISTORICO_DETECTADOS':'PDF_GERADO_HISTORICO_AINDA_NAO_SALVO',
    quantidade:pre.qtd,abaHistorica:verificacao.abaHistorica};
  Logger.log(JSON.stringify(out,null,2));return out;
}

/** Salva no histórico através da função original uma única vez. */
function salvarPedidoValidadoF13_3() {
  if(typeof salvarPedido!=='function')throw new Error('Função original salvarPedido() não encontrada.');
  var pre=f133ValidarPreEmissao_();
  salvarPedido(); // Nunca tentar salvar novamente automaticamente se falhar.
  var verificacao=f133AuditarSalvamento_(pre.numero);
  if(!verificacao.salvo)throw new Error('A função original terminou sem índice e histórico completos para '+pre.numero+'. Verifique antes de repetir.');
  if(typeof conciliarReservasSalvasF13_2!=='function')throw new Error('Conciliação F13.2 ausente.');
  conciliarReservasSalvasF13_2();
  verificacao=f133AuditarSalvamento_(pre.numero);
  if(verificacao.reservaStatus!=='SALVO')throw new Error('Histórico salvo mas controle de numeração não foi conciliado.');
  var out={fase:'13.3',acao:'SALVAR_VALIDADO',numero:pre.numero,
    status:'SALVO_E_CONCILIADO',abaHistorica:verificacao.abaHistorica,
    numeroIndice:verificacao.indice,operacionalAlterado:false,financeiroAlterado:false};
  Logger.log(JSON.stringify(out,null,2));return out;
}

/** Menu separado; não altera as funções originais. */
function f133ConstruirMenu_(){
  SpreadsheetApp.getUi().createMenu(F133_CFG.MENU)
    .addItem('Conferir emissão (sem gravar)','diagnosticarEmissaoSeguraF13_3')
    .addSeparator()
    .addItem('Gerar PDF com reserva validada','gerarPDFValidadoF13_3')
    .addItem('Salvar pedido com reserva validada','salvarPedidoValidadoF13_3')
    .addToUi();
}

function instalarMenuEmissaoSeguraF13_3(){
  var ativa=SpreadsheetApp.getActiveSpreadsheet();
  if(!ativa||ativa.getId()!==F133_CFG.MONTAGEM)throw new Error('Instale no Apps Script da planilha Pedido Euroroma.');
  var anteriores=ScriptApp.getProjectTriggers().filter(function(t){return t.getHandlerFunction()==='f133ConstruirMenu_';});
  if(!anteriores.length)ScriptApp.newTrigger('f133ConstruirMenu_').forSpreadsheet(ativa).onOpen().create();
  f133ConstruirMenu_();
  var out={fase:'13.3',status:'MENU_INSTALADO',gatilhoJaExistia:anteriores.length>0,acaoNoPedido:0};
  Logger.log(JSON.stringify(out,null,2));return out;
}
