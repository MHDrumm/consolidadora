/** PEDIDOS UNIFICADOS V1 — PDF e histórico A:J / L:M / N:S.
 * Somente salva pedidos depois de confirmar reserva e PDF com assinatura.
 * Após arquivar, limpa as contagens reconhecidas e preserva os saldos F/G.
 */
function pedSs_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss || ss.getId() !== CONFIG.PLANILHA_PEDIDO_ID) {
    throw new Error('Este Apps Script não está vinculado à planilha de montagem declarada em Configurações.');
  }
  return ss;
}
function pedAba_(ss, nome) {
  const aba = ss.getSheetByName(nome);
  if (!aba) throw new Error('Aba ausente: ' + nome);
  return aba;
}
function pedStr_(x) { return String(x == null ? '' : x).trim(); }
function pedNum_(x) { return typeof x === 'number' && Number.isFinite(x) ? x : NaN; }
function pedEmitir_(payload) {
  Logger.log(JSON.stringify(payload, null, 2));
  return payload;
}
function pedPedido_() {
  const ss = pedSs_();
  const pedido = pedAba_(ss, CONFIG.ABA_PEDIDO);
  const cab = pedido.getRange('A10:R10').getDisplayValues()[0];
  if (cab[0] !== 'COD FORN' || cab[5] !== 'SALDO FÁBRICA' ||
      cab[6] !== 'EM TRANSPORTE' || cab[7] !== 'SUGERIDO' ||
      cab[8] !== 'QTD PEDIR' || cab[9] !== 'UNIDADE' ||
      cab[14] !== 'TOTAL (R$)' || cab[16] !== 'SKU') {
    throw new Error('Layout da aba Pedido incompatível (esperado A:R com QTD PEDIR em I).');
  }
  if(CONFIG.ULTIMA_LINHA>pedido.getMaxRows())throw new Error('Última linha de itens excede a aba Pedido; ajuste Configurações.');
  return {ss, pedido};
}
function pedNumero_(pedido) {
  const atual = pedStr_(pedido.getRange('B5').getDisplayValue());
  if (!new RegExp('^'+CONFIG.PREFIXO+'-\\d{8}-\\d{3}$').test(atual)) throw new Error('Número comercial inválido: ' + atual);
  return atual;
}
function pedQtdPedida_(pedido) {
  const qtd = pedido.getRange(CONFIG.PRIMEIRA_LINHA,9,
    CONFIG.ULTIMA_LINHA-CONFIG.PRIMEIRA_LINHA+1,1).getValues();
  const erros = [];
  let itens = 0, total = 0;
  qtd.forEach((row,i) => {
    const v = row[0]; if (v === '' || v === null) return;
    const n = pedNum_(v);
    if (!(n >= 0)) erros.push('I' + (CONFIG.PRIMEIRA_LINHA+i) + ': quantidade inválida');
    else if (n > 0) {itens++; total += n;}
  });
  if (erros.length) throw new Error(erros.join(' | '));
  return {itens, quantidade:total};
}

/** Rota legada mantida para impedir execução perigosa por menus antigos. */
function atualizarNumeroPedidoLegado() {
  throw new Error('Comando legado desativado. A sequência é reservada automaticamente pela F13.2 na primeira quantidade da coluna I. Nunca ajuste D5 manualmente.');
}

function verPedido() {
  const {ss,pedido}=pedPedido_();
  const situacao=pedQtdPedida_(pedido);
  ss.setActiveSheet(pedAba_(ss,CONFIG.ABA_PDF));
  ss.toast('Visualização do pedido comercial. Itens selecionados: '+situacao.itens, CONFIG.NOME_FORNECEDOR, 6);
  return pedEmitir_({status:'VISUALIZACAO',itens:situacao.itens,aba:CONFIG.ABA_PDF});
}
function pedPastaPDF_(ss) {
  const v = pedStr_(CONFIG.PASTA_PDF);
  if (v) {
    const m = v.match(/\/folders\/([\w-]+)/);
    const id = m ? m[1] : v;
    if (!/^[\w-]{10,}$/.test(id)) throw new Error('CONFIG.PASTA_PDF: ID ou URL inválido.');
    return DriveApp.getFolderById(id);
  }
  const arquivo = DriveApp.getFileById(ss.getId());
  const pais = arquivo.getParents();
  if (!pais.hasNext()) throw new Error('Planilha sem pasta de origem: preencha CONFIG.PASTA_PDF.');
  return pais.next();
}
/**
 * Comprova que a reserva se refere ao pedido exibido no PDF.
 * Utilizada DENTRO das funções antigas, não somente no menu.
 */
function pedValidarReservaF13_4_(pedido, abaPDF) {
  if (typeof validarNumeroAntesDoPDFF13_2 !== 'function')
    throw new Error('A reserva F13.2 não está instalada. Emissão bloqueada.');
  var r = validarNumeroAntesDoPDFF13_2();
  var numero = pedNumero_(pedido);
  if (!r || r.status !== 'NUMERO_RESERVADO_VALIDADO' || r.numero !== numero)
    throw new Error('A numeração da montagem diverge da reserva. Emissão bloqueada.');
  if (abaPDF.getRange('A1').getDisplayValue().indexOf(numero) < 0)
    throw new Error('O cabeçalho do PDF não contém o número reservado.');
  return r;
}

/** Conteúdo comercial que precisa ser igual na geração e no salvamento. */
function pedAssinaturaPedidoF13_4_(pedido, numero) {
  var itens = pedSnapshot_(pedido);
  var campos = ['H2','B3','E3','I3','L3','P3','B4'];
  var cabecalho = campos.map(function(ref){return pedido.getRange(ref).getDisplayValue();});
  var payload = JSON.stringify({numero:numero,cabecalho:cabecalho,itens:itens});
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    payload, Utilities.Charset.UTF_8);
  var hash = bytes.map(function(b){return ('0'+(b&255).toString(16)).slice(-2);}).join('');
  return {hash:hash,itens:itens.length};
}
function pedNomeArquivoPDF_(numero) {return 'Pedido_'+CONFIG.ID_FORNECEDOR+'_'+numero+'.pdf';}
function pedMarcaPDF_(numero,hash) {return 'PEDIDO_F13_8|'+CONFIG.ID_FORNECEDOR+'|'+numero+'|SHA256='+hash;}
/** Localiza exatamente zero ou um PDF com este número na pasta configurada. */
function pedPDFNaPasta_(pasta, numero) {
  var files=pasta.getFilesByName(pedNomeArquivoPDF_(numero)), found=null;
  while (files.hasNext()) {
    if (found) throw new Error('Há mais de um PDF com este número na pasta. Conferir antes de prosseguir: '+numero);
    found=files.next();
  }
  return found;
}
/** Confere identidade e conteúdo do PDF antes de salvar o histórico. */
function pedPDFConferido_(pasta, numero, hash) {
  var file=pedPDFNaPasta_(pasta,numero);
  if (!file) throw new Error('Gere o PDF primeiro, pelo menu de pedidos, antes de salvar no histórico.');
  if (pedStr_(file.getDescription()) !== pedMarcaPDF_(numero,hash)) {
    throw new Error('O PDF existente não foi validado ou o pedido mudou depois da emissão. Não salvar. Confira quantidades e campos comerciais.');
  }
  return file;
}

/** Gera no máximo um PDF por número; alterações posteriores não passam em silêncio. */
function gerarPDF(semAlerta) {
  pedExigirExportacao_('PDF');
  var lock=LockService.getScriptLock();
  if(!lock.tryLock(30000))throw new Error('Outro pedido está sendo emitido. Tente novamente.');
  var saida;
  try {
    const {ss,pedido}=pedPedido_();
    const situa=pedQtdPedida_(pedido);
    if (!situa.itens) throw new Error('Nenhum produto com quantidade maior que zero em Pedido!I.');
    const numero=pedNumero_(pedido);
    const aba=pedAba_(ss,CONFIG.ABA_PDF);
    pedValidarReservaF13_4_(pedido,aba);
    const prova=pedAssinaturaPedidoF13_4_(pedido,numero);
    if (prova.itens!==situa.itens)throw new Error('Itens do snapshot divergem das quantidades.');
    const pasta=pedPastaPDF_(ss), existente=pedPDFNaPasta_(pasta,numero);
    if (existente) {
      if(pedStr_(existente.getDescription()) !== pedMarcaPDF_(numero,prova.hash))
        throw new Error('Já existe um PDF com este número, mas o conteúdo não confere com a montagem. Não foi criado outro arquivo.');
      SpreadsheetApp.flush();
    saida=pedEmitir_({status:'PDF_JA_EXISTENTE',numero:numero,
        arquivo:existente.getName(),url:existente.getUrl(),itens:situa.itens,
        aviso:'PDF reaproveitado; nenhum arquivo novo criado.'});
    } else {
      SpreadsheetApp.flush();
      const last=11+situa.itens;
      const params=[
        'format=pdf','gid='+aba.getSheetId(),'size=A4','portrait=true',
        'scale=4','fitw=true','sheetnames=false','printtitle=false',
        'pagenumbers=false','gridlines=false','fzr=false',
        'r1=0','c1=0','r2='+last,'c2=6',
        'top_margin=0.45','bottom_margin=0.45','left_margin=0.35','right_margin=0.35'
      ].join('&');
      const url='https://docs.google.com/spreadsheets/d/'+ss.getId()+'/export?'+params;
      const resposta=UrlFetchApp.fetch(url,{
        headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},
        muteHttpExceptions:true
      });
      if (resposta.getResponseCode()!==200)
        throw new Error('Falha ao exportar PDF ('+resposta.getResponseCode()+'): '+resposta.getContentText().slice(0,200));
      // Se a montagem mudou enquanto o PDF estava sendo exportado, abortar.
      const provaDepois=pedAssinaturaPedidoF13_4_(pedido,numero);
      if (provaDepois.hash!==prova.hash)throw new Error('Pedido alterado durante a exportação. PDF não foi salvo.');
      const arquivo=pasta.createFile(resposta.getBlob().setName(pedNomeArquivoPDF_(numero)));
      arquivo.setDescription(pedMarcaPDF_(numero,prova.hash));
      SpreadsheetApp.flush();
    saida=pedEmitir_({status:'PDF_GERADO',numero:numero,
        arquivo:arquivo.getName(),url:arquivo.getUrl(),itens:situa.itens,pasta:pasta.getName()});
    }
  } finally {lock.releaseLock();}
  if (!semAlerta) SpreadsheetApp.getUi().alert(
    saida.status==='PDF_JA_EXISTENTE'?'PDF já disponível':'PDF gerado',
    saida.arquivo+'\n'+saida.url,SpreadsheetApp.getUi().ButtonSet.OK);
  return saida;
}

function pedSnapshot_(pedido) {
  const n=CONFIG.ULTIMA_LINHA-CONFIG.PRIMEIRA_LINHA+1;
  const dados=pedido.getRange(CONFIG.PRIMEIRA_LINHA,1,n,18).getValues();
  const textos=pedido.getRange(CONFIG.PRIMEIRA_LINHA,1,n,18).getDisplayValues();
  const itens=[];const faltas=[];
  const cadastroAba=pedAba_(pedSs_(),'Cadastro');
  const cadDados=cadastroAba.getLastRow()>1?
    cadastroAba.getRange(2,1,cadastroAba.getLastRow()-1,13).getDisplayValues():[];
  const catalogo=Object.create(null);
  cadDados.forEach(function(r){if(r[0]){
    if(catalogo[r[0]]) throw new Error('SKU duplicado no Cadastro: '+r[0]);
    catalogo[r[0]]={codigo:pedStr_(r[2]),unidade:pedStr_(r[8]),ativo:pedStr_(r[12]).toUpperCase()==='SIM'};
  }});
  for (let i=0;i<n;i++){
    const r=dados[i],t=textos[i],linha=CONFIG.PRIMEIRA_LINHA+i;
    const raw=r[8];if(raw===''||raw===null)continue;
    const q=pedNum_(raw);
    if(!Number.isFinite(q)||q<0){faltas.push('I'+linha+': quantidade inválida');continue;}
    if(q===0)continue;
    const codigo=pedStr_(t[0]);const sku=pedStr_(t[16]);
    const codigoInterno=pedStr_(t[15]) || sku;
    const produtoCadastrado=catalogo[sku];
    const produto=pedStr_(t[1]);const cor=pedStr_(t[2]);const nomeCor=pedStr_(t[3]);
    const unidade=pedStr_(t[9]);const unPacote=r[10];
    if(!sku||!codigo||!codigoInterno||!produto||!unidade || !produtoCadastrado ||
       !produtoCadastrado.ativo || produtoCadastrado.codigo!==codigo ||
       produtoCadastrado.unidade!==unidade) {
      faltas.push('Linha '+linha+': SKU, código, unidade ou situação ativa divergente do Cadastro');continue;
    }
    const preco=pedNum_(r[13]);
    const valor=Number.isFinite(preco) && preco>=0 ? Math.round(q*preco*100)/100 : '';
    itens.push([
      codigoInterno,codigo,produto,cor,q,unidade,
      typeof unPacote==='number'&&Number.isFinite(unPacote)?unPacote:'',
      nomeCor,Number.isFinite(preco)?preco:'',valor
    ]);
  }
  if(faltas.length)throw new Error('Pedido incompleto: '+faltas.slice(0,10).join(' | '));
  if(!itens.length)throw new Error('Nenhuma quantidade > 0 na coluna I.');
  return itens;
}

function salvarPedido() {
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(30000))throw new Error('Outro salvamento de pedido está em andamento.');
  var saida=null;
  try {
    const {ss,pedido}=pedPedido_();
    const numero=pedNumero_(pedido);
    pedValidarReservaF13_4_(pedido,pedAba_(ss,CONFIG.ABA_PDF));
    // Em produção não existe a exceção de TESTE que salvava sem PDF.
    if(PED_PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA' && !PED_EXPORTACAO_PDF_HABILITADA)
      throw new Error('PDF desabilitado: salvamento de pedido real bloqueado.');
    if(PED_PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA' || PED_EXPORTACAO_PDF_HABILITADA){
      const prova=pedAssinaturaPedidoF13_4_(pedido,numero);
      pedPDFConferido_(pedPastaPDF_(ss),numero,prova.hash);
    }
    const historico=SpreadsheetApp.openById(CONFIG.PLANILHA_HISTORICO_ID);
    const indice=pedAba_(historico,CONFIG.ABA_HISTORICO_INDICE);
    const itens=pedSnapshot_(pedido);
    if(indice.getLastRow()>=4){
      const existentes=indice.getRange(4,1,indice.getLastRow()-3,1).getDisplayValues();
      if(existentes.some(r=>pedStr_(r[0])===numero))throw new Error('Pedido já salvo no índice: '+numero);
    }
    // Protege também contra uma aba órfã, caso um salvamento anterior
    // tenha sido interrompido depois da criação da aba e antes do índice.
    for(const abaAntiga of historico.getSheets()){
      if(!/^Pedido_\d{4}-\d\d-\d\d_/.test(abaAntiga.getName()))continue;
      if(pedStr_(abaAntiga.getRange('M1').getDisplayValue())===numero){
        throw new Error('Pedido já possui aba de histórico, mesmo sem índice: '+abaAntiga.getName());
      }
    }
    const dataAgora=new Date();
    const nome='Pedido_'+Utilities.formatDate(dataAgora,CONFIG.FUSO,'yyyy-MM-dd_HH-mm-ss');
    if(historico.getSheetByName(nome))throw new Error('Já existe aba '+nome+'; tente novamente depois de conferir o índice.');
    // Foto adicional da decisão de compra; importador oficial continua lendo A:J.
    const basePedido = pedido.getRange(CONFIG.PRIMEIRA_LINHA,1,
      CONFIG.ULTIMA_LINHA-CONFIG.PRIMEIRA_LINHA+1,18).getValues();
    const planejamento = basePedido.filter(r => typeof r[8]==='number' && r[8]>0)
      .map(r => [r[16]||'',r[17]||'',r[4]??'',r[5]??'',r[6]??'',r[7]??'']);
    if(planejamento.length !== itens.length)throw new Error('Inconsistência na foto da compra. Recarregue a montagem.');
    const titulo=['COD','COD FORN','PRODUTO','COR','QUANTIDADE','UNIDADE','UN por Pacote','Nome COR','$ UN','$'];
    const linha=indice.getLastRow()+1;
    if(linha<4)throw new Error('Índice sem cabeçalho esperado.');
    const aba=historico.insertSheet(nome);
    aba.getRange('U1').setValue('CEV3|HISTORICO|PREPARADO');
    SpreadsheetApp.flush();
    aba.getRange(1,1,1,10).setValues([titulo]);
    // Texto obrigatório: códigos preservam zeros, barras e pontuação.
    aba.getRange(2,1,itens.length,4).setNumberFormat('@');
    aba.getRange(2,6,itens.length,1).setNumberFormat('@');
    aba.getRange(2,8,itens.length,1).setNumberFormat('@');
    aba.getRange(2,1,itens.length,10).setValues(itens);
    aba.getRange(1,14,1,6).setValues([[
      'SKU','FAMÍLIA','CONTAGEM LOJA','SALDO FÁBRICA','EM TRANSPORTE','SUGERIDO'
    ]]);
    aba.getRange(2,14,planejamento.length,6).setValues(planejamento);
    aba.getRange(1,14,1,6).setFontWeight('bold').setBackground('#e9eef5');
    aba.getRange(1,1,1,10).setFontWeight('bold').setBackground('#e9eef5');
    aba.setFrozenRows(1);
    aba.getRange(2,5,itens.length,1).setNumberFormat('#,##0.##');
    aba.getRange(2,9,itens.length,2).setNumberFormat('R$ #,##0.00');
    const comerciais=[
      ['Nº pedido',numero],
      ['Salvo em',Utilities.formatDate(dataAgora,CONFIG.FUSO,'yyyy-MM-dd HH:mm:ss')],
      ['Data do pedido',pedido.getRange('H2').getDisplayValue()],
      ['Pagamento',pedido.getRange('B3').getDisplayValue()],
      ['Frete',pedido.getRange('E3').getDisplayValue()],
      ['Código fornecedor',pedido.getRange('I3').getDisplayValue()],
      ['Fornecedor',pedido.getRange('L3').getDisplayValue()],
      ['Entrega prevista',pedido.getRange('P3').getDisplayValue()],
      ['Observações',pedido.getRange('B4').getDisplayValue()]
    ];
    aba.getRange(1,12,comerciais.length,2).setValues(comerciais);
    aba.getRange(1,12,comerciais.length,1).setFontWeight('bold');
    aba.setColumnWidth(3,220);aba.setColumnWidth(8,145);aba.setColumnWidth(13,220);
    // Índice: o formato A:F já existente continua o mesmo.
    const quantidade=itens.reduce((s,r)=>s+r[4],0);
    const valor=itens.reduce((s,r)=>s+(Number(r[9])||0),0);
    indice.getRange(linha,1,1,6).setValues([[
      numero,Utilities.formatDate(dataAgora,CONFIG.FUSO,'yyyy-MM-dd HH:mm:ss'),'',
      itens.length,quantidade,Math.round(valor*100)/100
    ]]);
    indice.getRange(linha,3).setFormula('=HYPERLINK("#gid='+aba.getSheetId()+'";"Abrir pedido")');
    SpreadsheetApp.flush();
    aba.getRange('U1').setValue('CEV3|HISTORICO|CONCLUIDO');
    SpreadsheetApp.flush();
    // Limpar somente após o histórico e o índice terem sido gravados.
    pedido.getRange(CONFIG.PRIMEIRA_LINHA,9,
      CONFIG.ULTIMA_LINHA-CONFIG.PRIMEIRA_LINHA+1,1).clearContent();
    const limpezaContagens=pedLimparContagens_(ss);
    // F e G nunca são apagadas ao salvar, pois vêm da Consolidadora.
    const seq=Number(pedido.getRange('D5').getValue())||1;
    if(seq<999)pedido.getRange('D5').setValue(seq+1);
    SpreadsheetApp.flush();
    saida=pedEmitir_({status:'SALVO',numero,abaHistorico:nome,linhaIndice:linha,
      itens:itens.length,quantidade,valor:Math.round(valor*100)/100,
      saldosFabricaTransportePreservados:true,limpezaContagens:limpezaContagens,
      nota:'Snapshot de origem; Consolidadora importará exclusivamente do histórico.'});
  } finally {lock.releaseLock();}
  // Conciliação só após liberar o lock: F13.2 utiliza o mesmo LockService.
  // Se falhar, o salvamento JÁ aconteceu. NUNCA salvar novamente para reparar.
  try {
    if (typeof conciliarReservasSalvasF13_2!=='function')
      throw new Error('F13.2 não possui função de conciliação.');
    conciliarReservasSalvasF13_2();
  } catch(err) {
    throw new Error('Pedido '+saida.numero+' JÁ SALVO no histórico. NÃO repetir o salvamento. ' +
      'Execute apenas conciliarReservasSalvasF13_2() depois de verificar o erro: '+String(err.message||err));
  }
  SpreadsheetApp.getUi().alert('Pedido salvo no histórico',
    saida.numero+'\n'+saida.itens+' itens.\n'+saida.abaHistorico+
      '\nContagens limpas: '+saida.limpezaContagens.celulasLimpas+
      (saida.limpezaContagens.avisos.length?'\nContagens para conferir:\n'+
        saida.limpezaContagens.avisos.slice(0,8).join('\n')+
        (saida.limpezaContagens.avisos.length>8?'\nVeja o registro completo da execução.':''):''),
    SpreadsheetApp.getUi().ButtonSet.OK);
  return saida;
}

function pedLimparContagens_(ss){
  try {
    if(typeof pedEstrLimparContagensSalvas_!=='function')
      return {celulasLimpas:0,avisos:['Módulo de contagens indisponível.']};
    return pedEstrLimparContagensSalvas_(ss);
  } catch(erro) {
    // O pedido e o índice já foram gravados. Um problema no mapeamento
    // não deve interromper o fechamento do pedido.
    return {celulasLimpas:0,avisos:[String(erro.message||erro)]};
  }
}

/** Auditoria de leitura: funciona com a montagem vazia depois do último teste. */

/** Nome antigo da EuroRoma: bloqueado para menus/gatilhos residuais. */
function atualizarNumeroPedidoEuroRoma(){ return atualizarNumeroPedidoLegado(); }
