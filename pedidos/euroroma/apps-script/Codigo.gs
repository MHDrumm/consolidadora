/**
 * PEDIDOS EUROROMA — PRINCIPAL CONSOLIDADO (Fase 13.4, 06/11/2026)
 * SUBSTITUIR APENAS o código do script principal de pedidos já instalado.
 * Este arquivo também inclui o módulo de reserva F13.2 no fim.
 * Após instalar, remover os arquivos antigos F13.2 e F13.3 do editor,
 * preservando o gatilho f132AoEditarPedido no MESMO projeto Apps Script.
 * Manter scripts de saldos F11 e scripts da Consolidadora separados.
 *
 * Fluxo: Pedido (montagem) -> Histórico (snapshot imutável) -> Consolidadora.
 * O histórico mantém o formato A:J que o importador já conhece; dados
 * comerciais complementares são gravados em L:M da aba de histórico.
 *
 * ATENÇÃO: a Consolidadora V2 contém registros de TESTE. Os saldos F/G
 * permanecem bloqueados (CONFIG.SALDOS_LIBERADOS=false).
 * As rotinas de pedido NÃO homologam, não recebem e não liberam financeiro.
 */
const CONFIG = Object.freeze({
  PLANILHA_PEDIDO_ID: '1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU',
  PLANILHA_HISTORICO_ID: '1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY',
  PASTA_PDF: '', // Cole aqui o ID ou URL da pasta. Vazio: pasta da planilha.
  CONSOLIDADORA_ID: '', // Em produção: ID da CONSOLIDADORA LIMPA, NUNCA da V2 LAB.
  SALDOS_LIBERADOS: false, // Somente true após validar os saldos iniciais reais.
  ABA_PEDIDO: 'Pedido',
  ABA_PDF: 'Pedido PDF',
  ABA_HISTORICO_INDICE: 'Índice',
  PRIMEIRA_LINHA: 11,
  ULTIMA_LINHA: 310,
  FUSO: 'America/Sao_Paulo'
});

function onOpen() {
  SpreadsheetApp.getUi().createMenu('📦 Pedidos EuroRoma')
    .addItem('Ver pedido', 'verPedido')
    .addItem('Conferir numeração (sem gravar)', 'diagnosticarNumeracaoPedidoF13_2')
    .addSeparator()
    .addItem('Gerar PDF seguro', 'gerarPDF')
    .addItem('Salvar pedido no histórico', 'salvarPedido')
    .addSeparator()
    .addItem('Atualizar fábrica + transporte (bloqueado)', 'atualizarSaldosFabricaTransporte')
    .addToUi();
}

function eurSs_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss || ss.getId() !== CONFIG.PLANILHA_PEDIDO_ID) {
    throw new Error('Script instalado na planilha errada. Use o Pedido Euroroma NOVO.');
  }
  return ss;
}
function eurAba_(ss, nome) {
  const aba = ss.getSheetByName(nome);
  if (!aba) throw new Error('Aba ausente: ' + nome);
  return aba;
}
function eurStr_(x) { return String(x == null ? '' : x).trim(); }
function eurNum_(x) { return typeof x === 'number' && Number.isFinite(x) ? x : NaN; }
function eurEmitir_(payload) {
  Logger.log(JSON.stringify(payload, null, 2));
  return payload;
}
function eurPedido_() {
  const ss = eurSs_();
  const pedido = eurAba_(ss, CONFIG.ABA_PEDIDO);
  const cab = pedido.getRange('A10:R10').getDisplayValues()[0];
  if (cab[0] !== 'COD FORN' || cab[5] !== 'SALDO FÁBRICA' ||
      cab[6] !== 'EM TRANSPORTE' || cab[7] !== 'SUGERIDO' ||
      cab[8] !== 'QTD PEDIR' || cab[9] !== 'UNIDADE' ||
      cab[14] !== 'TOTAL (R$)' || cab[16] !== 'SKU') {
    throw new Error('Layout da aba Pedido incompatível (esperado A:R com QTD PEDIR em I).');
  }
  return {ss, pedido};
}
function eurNumero_(pedido) {
  const atual = eurStr_(pedido.getRange('B5').getDisplayValue());
  if (!/^ER-\d{8}-\d{3}$/.test(atual)) throw new Error('Número comercial inválido: ' + atual);
  return atual;
}
function eurQtdPedida_(pedido) {
  const qtd = pedido.getRange(CONFIG.PRIMEIRA_LINHA,9,
    CONFIG.ULTIMA_LINHA-CONFIG.PRIMEIRA_LINHA+1,1).getValues();
  const erros = [];
  let itens = 0, total = 0;
  qtd.forEach((row,i) => {
    const v = row[0]; if (v === '' || v === null) return;
    const n = eurNum_(v);
    if (!(n >= 0)) erros.push('I' + (CONFIG.PRIMEIRA_LINHA+i) + ': quantidade inválida');
    else if (n > 0) {itens++; total += n;}
  });
  if (erros.length) throw new Error(erros.join(' | '));
  return {itens, quantidade:total};
}

/** Rota legada mantida para impedir execução perigosa por menus antigos. */
function atualizarNumeroPedidoEuroRoma() {
  throw new Error('Comando legado desativado. A sequência é reservada automaticamente pela F13.2 na primeira quantidade da coluna I. Nunca ajuste D5 manualmente.');
}

function verPedido() {
  const {ss,pedido}=eurPedido_();
  const situacao=eurQtdPedida_(pedido);
  ss.setActiveSheet(eurAba_(ss,CONFIG.ABA_PDF));
  ss.toast('Visualização do pedido comercial. Itens selecionados: '+situacao.itens, 'EuroRoma', 6);
  return eurEmitir_({status:'VISUALIZACAO',itens:situacao.itens,aba:CONFIG.ABA_PDF});
}
function eurPastaPDF_(ss) {
  const v = eurStr_(CONFIG.PASTA_PDF);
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
function eurValidarReservaF13_4_(pedido, abaPDF) {
  if (typeof validarNumeroAntesDoPDFF13_2 !== 'function')
    throw new Error('A reserva F13.2 não está instalada. Emissão bloqueada.');
  var r = validarNumeroAntesDoPDFF13_2();
  var numero = eurNumero_(pedido);
  if (!r || r.status !== 'NUMERO_RESERVADO_VALIDADO' || r.numero !== numero)
    throw new Error('A numeração da montagem diverge da reserva. Emissão bloqueada.');
  if (abaPDF.getRange('A1').getDisplayValue().indexOf(numero) < 0)
    throw new Error('O cabeçalho do PDF não contém o número reservado.');
  return r;
}

/** Conteúdo comercial que precisa ser igual na geração e no salvamento. */
function eurAssinaturaPedidoF13_4_(pedido, numero) {
  var itens = eurSnapshot_(pedido);
  var campos = ['H2','B3','E3','I3','L3','P3','B4'];
  var cabecalho = campos.map(function(ref){return pedido.getRange(ref).getDisplayValue();});
  var payload = JSON.stringify({numero:numero,cabecalho:cabecalho,itens:itens});
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    payload, Utilities.Charset.UTF_8);
  var hash = bytes.map(function(b){return ('0'+(b&255).toString(16)).slice(-2);}).join('');
  return {hash:hash,itens:itens.length};
}
function eurNomeArquivoPDF_(numero) {return 'Pedido_EuroRoma_'+numero+'.pdf';}
function eurMarcaPDF_(numero,hash) {return 'EURO_ROMA_F13_4|'+numero+'|SHA256='+hash;}
/** Localiza exatamente zero ou um PDF com este número na pasta configurada. */
function eurPDFNaPasta_(pasta, numero) {
  var files=pasta.getFilesByName(eurNomeArquivoPDF_(numero)), found=null;
  while (files.hasNext()) {
    if (found) throw new Error('Há mais de um PDF com este número na pasta. Conferir antes de prosseguir: '+numero);
    found=files.next();
  }
  return found;
}
/** Confere identidade e conteúdo do PDF antes de salvar o histórico. */
function eurPDFConferido_(pasta, numero, hash) {
  var file=eurPDFNaPasta_(pasta,numero);
  if (!file) throw new Error('Gere o PDF primeiro, pelo menu Pedidos EuroRoma, antes de salvar no histórico.');
  if (eurStr_(file.getDescription()) !== eurMarcaPDF_(numero,hash)) {
    throw new Error('O PDF existente não foi validado ou o pedido mudou depois da emissão. Não salvar. Confira quantidades e campos comerciais.');
  }
  return file;
}

/** Gera no máximo um PDF por número; alterações posteriores não passam em silêncio. */
function gerarPDF() {
  var lock=LockService.getScriptLock();
  if(!lock.tryLock(30000))throw new Error('Outro pedido está sendo emitido. Tente novamente.');
  var saida;
  try {
    const {ss,pedido}=eurPedido_();
    const situa=eurQtdPedida_(pedido);
    if (!situa.itens) throw new Error('Nenhum produto com quantidade maior que zero em Pedido!I.');
    const numero=eurNumero_(pedido);
    const aba=eurAba_(ss,CONFIG.ABA_PDF);
    eurValidarReservaF13_4_(pedido,aba);
    const prova=eurAssinaturaPedidoF13_4_(pedido,numero);
    if (prova.itens!==situa.itens)throw new Error('Itens do snapshot divergem das quantidades.');
    const pasta=eurPastaPDF_(ss), existente=eurPDFNaPasta_(pasta,numero);
    if (existente) {
      if(eurStr_(existente.getDescription()) !== eurMarcaPDF_(numero,prova.hash))
        throw new Error('Já existe um PDF com este número, mas o conteúdo não confere com a montagem. Não foi criado outro arquivo.');
      saida=eurEmitir_({status:'PDF_JA_EXISTENTE',numero:numero,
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
      const provaDepois=eurAssinaturaPedidoF13_4_(pedido,numero);
      if (provaDepois.hash!==prova.hash)throw new Error('Pedido alterado durante a exportação. PDF não foi salvo.');
      const arquivo=pasta.createFile(resposta.getBlob().setName(eurNomeArquivoPDF_(numero)));
      arquivo.setDescription(eurMarcaPDF_(numero,prova.hash));
      saida=eurEmitir_({status:'PDF_GERADO',numero:numero,
        arquivo:arquivo.getName(),url:arquivo.getUrl(),itens:situa.itens,pasta:pasta.getName()});
    }
  } finally {lock.releaseLock();}
  SpreadsheetApp.getUi().alert(
    saida.status==='PDF_JA_EXISTENTE'?'PDF já disponível':'PDF gerado',
    saida.arquivo+'\n'+saida.url,SpreadsheetApp.getUi().ButtonSet.OK);
  return saida;
}

function eurSnapshot_(pedido) {
  const n=CONFIG.ULTIMA_LINHA-CONFIG.PRIMEIRA_LINHA+1;
  const dados=pedido.getRange(CONFIG.PRIMEIRA_LINHA,1,n,18).getValues();
  const textos=pedido.getRange(CONFIG.PRIMEIRA_LINHA,1,n,18).getDisplayValues();
  const itens=[];const faltas=[];
  for (let i=0;i<n;i++){
    const r=dados[i],t=textos[i],linha=CONFIG.PRIMEIRA_LINHA+i;
    const raw=r[8];if(raw===''||raw===null)continue;
    const q=eurNum_(raw);
    if(!Number.isFinite(q)||q<0){faltas.push('I'+linha+': quantidade inválida');continue;}
    if(q===0)continue;
    const codigo=eurStr_(t[0]);const codigoInterno=eurStr_(t[15]);
    const produto=eurStr_(t[1]);const cor=eurStr_(t[2]);const nomeCor=eurStr_(t[3]);
    const unidade=eurStr_(t[9]);const unPacote=r[10];
    if(!codigo||!codigoInterno||!produto||!unidade) {
      faltas.push('Linha '+linha+': falta código, código interno, produto ou unidade');continue;
    }
    const preco=eurNum_(r[13]);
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
    const {ss,pedido}=eurPedido_();
    const numero=eurNumero_(pedido);
    eurValidarReservaF13_4_(pedido,eurAba_(ss,CONFIG.ABA_PDF));
    const prova=eurAssinaturaPedidoF13_4_(pedido,numero);
    eurPDFConferido_(eurPastaPDF_(ss),numero,prova.hash);
    const historico=SpreadsheetApp.openById(CONFIG.PLANILHA_HISTORICO_ID);
    const indice=eurAba_(historico,CONFIG.ABA_HISTORICO_INDICE);
    const itens=eurSnapshot_(pedido);
    if(indice.getLastRow()>=4){
      const existentes=indice.getRange(4,1,indice.getLastRow()-3,1).getDisplayValues();
      if(existentes.some(r=>eurStr_(r[0])===numero))throw new Error('Pedido já salvo no índice: '+numero);
    }
    // Protege também contra uma aba órfã, caso um salvamento anterior
    // tenha sido interrompido depois da criação da aba e antes do índice.
    for(const abaAntiga of historico.getSheets()){
      if(!/^Pedido_\d{4}-\d\d-\d\d_/.test(abaAntiga.getName()))continue;
      if(eurStr_(abaAntiga.getRange('M1').getDisplayValue())===numero){
        throw new Error('Pedido já possui aba de histórico, mesmo sem índice: '+abaAntiga.getName());
      }
    }
    const dataAgora=new Date();
    const nome='Pedido_'+Utilities.formatDate(dataAgora,CONFIG.FUSO,'yyyy-MM-dd_HH-mm-ss');
    if(historico.getSheetByName(nome))throw new Error('Já existe aba '+nome+'; tente novamente depois de conferir o índice.');
    const titulo=['COD','COD FORN','PRODUTO','COR','QUANTIDADE','UNIDADE','UN por Pacote','Nome COR','$ UN','$'];
    const aba=historico.insertSheet(nome);
    aba.getRange(1,1,1,10).setValues([titulo]);
    // Texto obrigatório: códigos preservam zeros, barras e pontuação.
    aba.getRange(2,1,itens.length,4).setNumberFormat('@');
    aba.getRange(2,6,itens.length,1).setNumberFormat('@');
    aba.getRange(2,8,itens.length,1).setNumberFormat('@');
    aba.getRange(2,1,itens.length,10).setValues(itens);
    // Foto adicional da decisão de compra; importador oficial continua lendo A:J.
    const basePedido = pedido.getRange(CONFIG.PRIMEIRA_LINHA,1,
      CONFIG.ULTIMA_LINHA-CONFIG.PRIMEIRA_LINHA+1,18).getValues();
    const planejamento = basePedido.filter(r => typeof r[8]==='number' && r[8]>0)
      .map(r => [r[16]||'',r[17]||'',r[4]||'',r[5]||'',r[6]||'',r[7]||'']);
    if(planejamento.length !== itens.length)throw new Error('Inconsistência na foto da compra. Verificar histórico antes de repetir.');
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
    const linha=indice.getLastRow()+1;
    if(linha<4)throw new Error('Índice sem cabeçalho esperado.');
    const quantidade=itens.reduce((s,r)=>s+r[4],0);
    const valor=itens.reduce((s,r)=>s+(Number(r[9])||0),0);
    indice.getRange(linha,1,1,6).setValues([[
      numero,Utilities.formatDate(dataAgora,CONFIG.FUSO,'yyyy-MM-dd HH:mm:ss'),'',
      itens.length,quantidade,Math.round(valor*100)/100
    ]]);
    indice.getRange(linha,3).setFormula('=HYPERLINK("#gid='+aba.getSheetId()+'";"Abrir pedido")');
    SpreadsheetApp.flush();
    // Limpar somente após o histórico e o índice terem sido gravados.
    pedido.getRange(CONFIG.PRIMEIRA_LINHA,9,
      CONFIG.ULTIMA_LINHA-CONFIG.PRIMEIRA_LINHA+1,1).clearContent();
    eurLimparContagens_(eurSs_());
    // F e G nunca são apagadas ao salvar, pois vêm da Consolidadora.
    const seq=Number(pedido.getRange('D5').getValue())||1;
    if(seq<999)pedido.getRange('D5').setValue(seq+1);
    saida=eurEmitir_({status:'SALVO',numero,abaHistorico:nome,linhaIndice:linha,
      itens:itens.length,quantidade,valor:Math.round(valor*100)/100,
      saldosFabricaTransportePreservados:true,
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
    saida.numero+'\n'+saida.itens+' itens.\n'+saida.abaHistorico,
    SpreadsheetApp.getUi().ButtonSet.OK);
  return saida;
}

function eurLimparContagens_(ss){
  const r={
    'NATURAL':['C3:C18'], 'BRILHO':['C3:C20'],
    'FIORE':['C3:C30'], 'SPESSO':['C3:C30'],
    'Barbante N4':['C3:C38'],
    'Barbante N6':['C3:C38','G3:G38'],
    'Barbante N8':['C3:C38','G3:G38'],
    'Diversos':['E3:E9'], 'Milano':['C3:C23']
  };
  for(const nome of Object.keys(r)){
    const aba=eurAba_(ss,nome);
    for(const faixa of r[nome])aba.getRange(faixa).clearContent();
  }
}

/**
 * Lê SOMENTE uma Consolidadora de produção validada.
 * F/G ficam intocados caso o ID/flag estejam ausentes ou apontem à V2 LAB.
 * O fato de um SKU não aparecer na base limpa será tratado como 0 SOMENTE
 * depois da carga inicial integral ter sido validada manualmente.
 */
function atualizarSaldosFabricaTransporte() {
  const {pedido}=eurPedido_();
  if(!CONFIG.SALDOS_LIBERADOS || !CONFIG.CONSOLIDADORA_ID) {
    return eurEmitir_({status:'AGUARDANDO_PRODUCAO',gravacoes:0,
      aviso:'F/G não foram alteradas. Primeiro validar a carga de saldos reais na Consolidadora limpa.'});
  }
  const bloqueada='1-9pBa3H7_83azxxPqPssnzkfn3JY-GXLDCtrwME75iU';
  if(CONFIG.CONSOLIDADORA_ID===bloqueada)throw new Error('BLOQUEADO: V2 contém dados fictícios. Use Consolidadora limpa.');
  const ss=SpreadsheetApp.openById(CONFIG.CONSOLIDADORA_ID);
  const ped=eurAba_(ss,'Pedidos'),saldo=eurAba_(ss,'Saldo Fábrica'),mov=eurAba_(ss,'Movimentações');
  if(ped.getLastRow()<2 || saldo.getLastRow()<2)throw new Error('Consolidadora ainda não tem saldos iniciais reais.');
  const p=ped.getRange(2,1,ped.getLastRow()-1,10).getValues();
  const sa=saldo.getRange(2,1,saldo.getLastRow()-1,11).getValues();
  const mv=mov.getLastRow()<2?[]:mov.getRange(2,1,mov.getLastRow()-1,9).getValues();
  if(p.some(r=>/LAB|TESTE|SIMULA[CÇ]/i.test([r[0],r[1],r[9]].join(' ')))||
     mv.some(r=>/LAB|TESTE|SIMULA[CÇ]/i.test([r[0],r[7]].join(' ')))) {
    throw new Error('BLOQUEADO: Consolidadora possui registros de teste. Nenhum saldo foi atualizado.');
  }
  const pedidos=new Map();p.forEach(r=>{const id=eurStr_(r[0]);if(id)pedidos.set(id,r);});
  const normas=v=>eurStr_(v).toUpperCase().replace(/\s+/g,'');
  const acumulado=new Map();
  for(const r of sa){
    const id=eurStr_(r[0]);if(!id)continue;
    const item=pedidos.get(id);
    if(!item)throw new Error('Saldo sem pedido correspondente: '+id);
    const codigo=normas(r[2]),unidade=normas(item[8]),cnpj=eurStr_(r[1]).replace(/\D/g,'').padStart(14,'0');
    if(cnpj!=='07182774000120')continue; // EuroRoma somente
    if(!codigo||!unidade)throw new Error('Código/UM ausente em '+id);
    const fab=eurNum_(r[8]),trans=eurNum_(r[9]);
    if(!(fab>=0)||!(trans>=0))throw new Error('Saldo negativo/inválido: '+id);
    const chave=codigo+'|'+unidade;
    const x=acumulado.get(chave)||{fab:0,trans:0};
    x.fab+=fab;x.trans+=trans;acumulado.set(chave,x);
  }
  const quant=CONFIG.ULTIMA_LINHA-CONFIG.PRIMEIRA_LINHA+1;
  const itens=pedido.getRange(CONFIG.PRIMEIRA_LINHA,1,quant,10).getDisplayValues();
  const valores=[];let preenchidos=0;
  for(const x of itens){
    const codigo=normas(x[0]),um=normas(x[9]);
    if(!codigo){valores.push(['','']);continue;}
    if(!um){valores.push(['','']);continue;} // não adivinhar unidade
    const saldoItem=acumulado.get(codigo+'|'+um)||{fab:0,trans:0};
    valores.push([saldoItem.fab,saldoItem.trans]);preenchidos++;
  }
  // Gravação única, depois da validação completa — não usar em LAB.
  pedido.getRange(CONFIG.PRIMEIRA_LINHA,6,quant,2).setValues(valores);
  return eurEmitir_({status:'SALDOS_ATUALIZADOS',skusPreenchidos:preenchidos,
    linhasNaConsolidadora:sa.length,origem:CONFIG.CONSOLIDADORA_ID,
    aviso:'Somente após validação do saldo inicial real.'});
}


/**
 * FASE 13.4: limpeza do menu TEMPORÁRIO F13.3; preserva o gatilho de edição
 * f132AoEditarPedido e todos os gatilhos que não pertencem ao módulo F13.3.
 * Execute uma vez após substituir o script principal e remover os arquivos
 * antigos F13.2 / F13.3 do projeto.
 */
function consolidarMenuPedidosEuroRomaF13_4() {
  var ss=eurSs_(), triggers=ScriptApp.getProjectTriggers(), removidos=0;
  triggers.forEach(function(t) {
    if(t.getHandlerFunction()==='f133ConstruirMenu_'){
      ScriptApp.deleteTrigger(t);removidos++;
    }
  });
  var ativos=ScriptApp.getProjectTriggers().filter(function(t){
    return t.getHandlerFunction()==='f132AoEditarPedido';
  });
  if(ativos.length!==1)
    throw new Error('Esperado UM gatilho f132AoEditarPedido; encontrado: '+ativos.length+'. Confira Gatilhos antes de prosseguir.');
  onOpen();
  return eurEmitir_({fase:'13.4',status:'MENU_PRINCIPAL_CONSOLIDADO',
    temporariosRemovidos:removidos,gatilhosReserva:ativos.length,
    pedido:ss.getId(),historicoAlterado:false,financeiroAlterado:false,saldosAlterados:false});
}

/** Auditoria de leitura: funciona com a montagem vazia depois do último teste. */
function diagnosticarConsolidacaoEuroRomaF13_4() {
  var {ss,pedido}=eurPedido_();
  var q=eurQtdPedida_(pedido);
  var n=eurNumero_(pedido);
  var hist=SpreadsheetApp.openById(CONFIG.PLANILHA_HISTORICO_ID);
  var control=eurAba_(hist,'Controle - Numeração');
  var reservas=control.getLastRow()>1?
    control.getRange(2,1,control.getLastRow()-1,5).getDisplayValues():[];
  var indices=eurAba_(hist,CONFIG.ABA_HISTORICO_INDICE);
  var jaSalvos=indices.getLastRow()>3?
    indices.getRange(4,1,indices.getLastRow()-3,1).getDisplayValues():[];
  var gatilhos=ScriptApp.getProjectTriggers();
  var out={fase:'13.4',modo:'SOMENTE_DIAGNOSTICO',
    numeroExibido:n,itensMontagem:q.itens,quantidade:q.quantidade,
    historicosNoIndice:jaSalvos.filter(function(x){return /^ER-/.test(x[0]);}).length,
    reservasRegistradas:reservas.filter(function(x){return x[0];}).length,
    reservasAtivas:reservas.filter(function(x){return x[4]==='RESERVADO';}).map(function(x){return x[0];}),
    gatilhosReserva:gatilhos.filter(function(t){return t.getHandlerFunction()==='f132AoEditarPedido';}).length,
    gatilhosMenuTemporario:gatilhos.filter(function(t){return t.getHandlerFunction()==='f133ConstruirMenu_';}).length,
    validacaoReservaIntegrada:typeof validarNumeroAntesDoPDFF13_2==='function',
    funcaoPDF:typeof gerarPDF==='function',funcaoSalvar:typeof salvarPedido==='function',
    pastaPDFConfigurada:!!eurStr_(CONFIG.PASTA_PDF),
    dadosAlterados:0,operacionalAlterado:false,financeiroAlterado:false};
  Logger.log(JSON.stringify(out,null,2));return out;
}



// ===== FASE 13.2 — RESERVA, PRESERVADA E INCORPORADA AO ARQUIVO PRINCIPAL =====

/**
 * FASE 13.2 — Reserva única do número de pedido EuroRoma.
 * INCORPORADA ao script principal consolidado na fase 13.4.
 * Não reinstalar o arquivo antigo F13.2: preservar apenas o gatilho existente.
 *
 * Uma edição humana na coluna I (QTD PEDIR) reserva um identificador no
 * histórico, depois fixa Pedido!H2 (data) e Pedido!D5 (sequência).
 * Pedido!B5 CONTINUA fórmula: ER-AAAAMMDD-SEQ. Pedido PDF usa esse B5.
 *
 * Registros reservados não são pedidos efetivados, saldos nem recebimentos.
 * O número NÃO será reutilizado nem se um rascunho for abandonado.
 */
var F132_NUMERACAO = {
  ID_MONTAGEM: '1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU',
  ID_HISTORICO: '1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY',
  ABA_PEDIDO: 'Pedido',
  ABA_INDICE: 'Índice',
  ABA_CONTROLE: 'Controle - Numeração',
  PREFIXO: 'ER',
  ID_FORNECEDOR: 'EUROROMA',
  LINHA_INICIAL_QTD: 11,
  LINHA_FINAL_QTD: 310,
  COLUNA_QTD: 9,
  CELULA_DATA: 'H2',
  CELULA_SEQUENCIA: 'D5',
  CELULA_NUMERO: 'B5',
  STATUS_RESERVADO: 'RESERVADO',
  STATUS_SALVO: 'SALVO',
  STATUS_CANCELADO: 'CANCELADO',
  VERSAO: '13.2'
};

/** Diagnóstico completo, sem gravar dados nem criar reserva. */
function diagnosticarNumeracaoPedidoF13_2() {
  var d = f132Contexto_();
  var v = f132Inventario_(d);
  var agora = new Date(), dia = f132Dia_(agora, d.tz);
  var ativos = v.registros.filter(function(x){
    return x.fonte === d.montagem.getId() && x.status === 'RESERVADO' && !v.salvos[x.numero];
  });
  var atual = d.pedido.getRange(F132_NUMERACAO.CELULA_NUMERO).getDisplayValue();
  var r = {
    fase:'13.2', modo:'SOMENTE_DIAGNOSTICO',
    dataHoje:f132DataPadrao_(dia), numeroNaMontagem:atual,
    proximoDisponivel:f132Proximo_(dia,v).numero,
    itensComQuantidade:f132Quantidade_(d.pedido).itens,
    totalUnidades:f132Quantidade_(d.pedido).total,
    pedidosNoIndice:v.numeroIndice,
    historicosComNumero:v.numeroHistorico,
    reservasRegistradas:v.registros.length,
    reservasPendentes:ativos.map(function(x){return x.numero;}),
    numeroNaMontagemJaSalvo:!!v.salvos[atual],
    registrosAlterados:0,
    alerta:'NÃO executar a reserva com pedido vazio. A reserva automática ocorrerá na primeira edição humana de QTD PEDIR após instalar o gatilho.'
  };
  Logger.log(JSON.stringify(r,null,2)); return r;
}

/** Instalar UMA vez. Não altera menus nem adiciona função onOpen(). */
function instalarReservaAutomaticaF13_2() {
  var vinculada = SpreadsheetApp.getActiveSpreadsheet();
  if (!vinculada || vinculada.getId() !== F132_NUMERACAO.ID_MONTAGEM)
    throw new Error('Instale este módulo no projeto Apps Script vinculado à planilha Pedido Euroroma.');
  var d = f132Contexto_();
  f132Modelo_(d.pedido);
  var existentes = ScriptApp.getProjectTriggers().filter(function(t){
    return t.getHandlerFunction() === 'f132AoEditarPedido';
  });
  if (!existentes.length) {
    ScriptApp.newTrigger('f132AoEditarPedido').forSpreadsheet(d.montagem).onEdit().create();
  }
  var rel = {fase:'13.2', status:'GATILHO_INSTALADO', existente:existentes.length>0,
    mensagem:'Próxima edição manual em Pedido!I11:I310 com QTD>0 fará a reserva. Nenhuma reserva criada agora.'};
  Logger.log(JSON.stringify(rel,null,2));
  return rel;
}

/** Executado pelo gatilho instalável ao editar quantidades. */
function f132AoEditarPedido(e) {
  if (!e || !e.range || !e.source) return;
  if (e.source.getId() !== F132_NUMERACAO.ID_MONTAGEM) return;
  var sh=e.range.getSheet();
  if (sh.getName() !== F132_NUMERACAO.ABA_PEDIDO) return;
  var ini=e.range.getRow(), fim=ini+e.range.getNumRows()-1;
  var a=e.range.getColumn(), b=a+e.range.getNumColumns()-1;
  var intersectaQtd=ini<=F132_NUMERACAO.LINHA_FINAL_QTD &&
    fim>=F132_NUMERACAO.LINHA_INICIAL_QTD &&
    a<=F132_NUMERACAO.COLUNA_QTD && b>=F132_NUMERACAO.COLUNA_QTD;
  if (!intersectaQtd) return;
  try {
    var result=f132Reservar_();
    if (result.status === 'RESERVA_CRIADA' || result.status === 'RESERVA_REUTILIZADA')
      e.source.toast('Pedido '+result.numero+' • '+(result.status==='RESERVA_CRIADA'?'número reservado':'reserva mantida'),'Numeração automática',6);
    Logger.log(JSON.stringify(result));
  } catch(err) {
    var msg=String(err&&err.message||err);
    Logger.log('ERRO F13.2: '+msg);
    e.source.toast('Falha na reserva: '+msg.substring(0,170),'Numeração — ATENÇÃO',10);
    throw err;
  }
}

/** Alternativa manual, útil para um pedido preenchido antes da instalação. */
function reservarNumeroPedidoF13_2() {
  var r=f132Reservar_(); Logger.log(JSON.stringify(r,null,2)); return r;
}

/** Confere a reserva antes da emissão.
 *  Já chamada por gerarPDF() e salvarPedido() deste script consolidado.
 */
function validarNumeroAntesDoPDFF13_2() {
  var d=f132Contexto_(), q=f132Quantidade_(d.pedido);
  if (!q.itens) throw new Error('Pedido sem itens para emissão.');
  var v=f132Inventario_(d), numero=d.pedido.getRange(F132_NUMERACAO.CELULA_NUMERO).getDisplayValue();
  var corrente=v.registros.filter(function(x){return x.fonte===d.montagem.getId() && x.status==='RESERVADO' && x.numero===numero;});
  if (corrente.length!==1) throw new Error('O número do pedido ainda não foi reservado ou diverge do controle: '+numero);
  if (v.salvos[numero]) throw new Error('O número do pedido já consta em histórico: '+numero);
  var r={fase:'13.2',status:'NUMERO_RESERVADO_VALIDADO',numero:numero,itens:q.itens,qtd:q.total,celulasAlteradas:0};
  Logger.log(JSON.stringify(r,null,2));return r;
}

/** Confere que números RESERVADOS passaram a SALVO no histórico.
 * Pode ser executada repetidas vezes; não cria nem modifica pedidos.
 */
function conciliarReservasSalvasF13_2() {
  var lock=LockService.getScriptLock();
  if(!lock.tryLock(30000)) throw new Error('Numeração em uso por outra execução.');
  try{
    var d=f132Contexto_(),v=f132Inventario_(d);
    var atualizados=[];
    v.registros.forEach(function(x){
      if(x.status==='RESERVADO' && v.salvos[x.numero]){
        var aba=v.salvos[x.numero].aba||'';
        d.controle.getRange(x.linha,5).setValue('SALVO');
        if(aba)d.controle.getRange(x.linha,8).setValue(aba);
        d.controle.getRange(x.linha,9).setValue(f132Agora_(new Date(),d.tz));
        atualizados.push(x.numero);
      }
    });
    var out={fase:'13.2',status:'CONCILIACAO_CONCLUIDA',reservasMarcadasSalvas:atualizados,registrosAlterados:atualizados.length,operacionalAlterado:false,financeiroAlterado:false};
    Logger.log(JSON.stringify(out,null,2));return out;
  }finally{lock.releaseLock();}
}

function f132Reservar_(){
  var lock=LockService.getScriptLock();
  if(!lock.tryLock(30000)) throw new Error('Numeração em uso por outra execução.');
  try{
    var d=f132Contexto_(); f132Modelo_(d.pedido);
    var q=f132Quantidade_(d.pedido);
    if(!q.itens) return {fase:'13.2',status:'PEDIDO_VAZIO',itens:0,reservasCriadas:0,celulasAlteradas:0};
    var v=f132Inventario_(d);
    var ativos=v.registros.filter(function(x){return x.fonte===d.montagem.getId() && x.status==='RESERVADO' && !v.salvos[x.numero];});
    if(ativos.length>1)throw new Error('Mais de uma reserva ativa para esta planilha. Necessária conferência manual.');
    if(ativos.length){
      f132Aplicar_(d,ativos[0]);
      return {fase:'13.2',status:'RESERVA_REUTILIZADA',numero:ativos[0].numero,itens:q.itens,reservasCriadas:0};
    }
    // Reservas já arquivadas não serão reutilizadas. Marca as salvas como SALVO.
    v.registros.forEach(function(x){
      if(x.status==='RESERVADO' && v.salvos[x.numero]){
        d.controle.getRange(x.linha,5).setValue('SALVO');
        if(v.salvos[x.numero].aba)d.controle.getRange(x.linha,8).setValue(v.salvos[x.numero].aba);
        d.controle.getRange(x.linha,9).setValue(f132Agora_(new Date(),d.tz));
      }
    });
    var instante=new Date(), dia=f132Dia_(instante,d.tz);
    var next=f132Proximo_(dia,v);
    // A reserva é registrada ANTES de alterar as células. Uma falha posterior
    // pode ser recuperada reutilizando a mesma reserva.
    var row=[next.numero,F132_NUMERACAO.ID_FORNECEDOR,f132DataPadrao_(dia),String(next.seq),'RESERVADO',d.montagem.getId(),f132Agora_(instante,d.tz),'','','Reserva automática via edição de QTD PEDIR','COLUNA I',F132_NUMERACAO.VERSAO];
    var target=d.controle.getLastRow()+1;
    if(target>d.controle.getMaxRows())d.controle.insertRowsAfter(d.controle.getMaxRows(),100);
    d.controle.getRange(target,1,1,12).setNumberFormat('@').setValues([row]);
    SpreadsheetApp.flush();
    if(d.controle.getRange(target,1).getDisplayValue()!==next.numero)throw new Error('Reserva não pôde ser confirmada no histórico.');
    f132Aplicar_(d,{numero:next.numero,dia:dia,seq:next.seq});
    return {fase:'13.2',status:'RESERVA_CRIADA',numero:next.numero,itens:q.itens,quantidade:q.total,reservasCriadas:1};
  }finally{lock.releaseLock();}
}

function f132Aplicar_(d,x){
  var prefixo=F132_NUMERACAO.PREFIXO, n=String(x.numero);
  var re=new RegExp('^'+prefixo+'-(\\d{8})-(\\d{3,})$'), m=n.match(re);
  if(!m)throw new Error('Número de reserva inválido: '+n);
  var dia=m[1],seq=parseInt(m[2],10);
  // Se a data já está fixa e B5 coincide, não regravar as células.
  var atualAntes=d.pedido.getRange(F132_NUMERACAO.CELULA_NUMERO).getDisplayValue();
  if(atualAntes===n && !d.pedido.getRange(F132_NUMERACAO.CELULA_DATA).getFormula())return;
  // A data é fixa para preservar o mesmo número após a meia-noite.
  var data=Utilities.parseDate(dia+' 12:00:00',d.tz,'yyyyMMdd HH:mm:ss');
  d.pedido.getRange(F132_NUMERACAO.CELULA_DATA).setValue(data).setNumberFormat('dd/mm/yyyy');
  d.pedido.getRange(F132_NUMERACAO.CELULA_SEQUENCIA).setValue(seq);
  SpreadsheetApp.flush();
  var atual=d.pedido.getRange(F132_NUMERACAO.CELULA_NUMERO).getDisplayValue();
  if(atual!==n)throw new Error('B5 não exibiu o número reservado. Esperado '+n+'; encontrado '+atual+'. Não gerar PDF até corrigir.');
}

function f132Contexto_(){
  var c=F132_NUMERACAO;
  var montagem=SpreadsheetApp.openById(c.ID_MONTAGEM);
  var historico=SpreadsheetApp.openById(c.ID_HISTORICO);
  var pedido=montagem.getSheetByName(c.ABA_PEDIDO);
  var indice=historico.getSheetByName(c.ABA_INDICE);
  var controle=historico.getSheetByName(c.ABA_CONTROLE);
  if(!pedido||!indice||!controle)throw new Error('Aba obrigatória não encontrada. Confira Pedido, Índice e Controle - Numeração.');
  var cab=controle.getRange(1,1,1,12).getDisplayValues()[0];
  if(cab[0]!=='Número Pedido'||cab[4]!=='Status'||cab[5]!=='ID Planilha Montagem')throw new Error('Cabeçalho do controle alterado. Nenhuma reserva permitida.');
  var h=indice.getRange('A3').getDisplayValue();
  if(h!=='Nº PEDIDO')throw new Error('Cabeçalho do Índice inesperado: '+h);
  return {montagem:montagem,historico:historico,pedido:pedido,indice:indice,controle:controle,tz:montagem.getSpreadsheetTimeZone()};
}
function f132Modelo_(sh){
  if(sh.getRange('I10').getDisplayValue()!=='QTD PEDIR')throw new Error('Coluna I do Pedido foi movida. Ajuste a configuração antes de reservar.');
  if(sh.getRange('C5').getDisplayValue()!=='SEQ.:')throw new Error('Cabeçalho C5/seq. inesperado.');
  if(sh.getRange('A5').getDisplayValue()!=='Nº PEDIDO:')throw new Error('Cabeçalho A5 inesperado.');
  if(!sh.getRange('B5').getFormula())throw new Error('Fórmula B5 ausente. Nunca substituir por valor manual.');
}
function f132Inventario_(d){
  var controle=d.controle,indice=d.indice,historico=d.historico;
  var linhas=controle.getLastRow();
  var dados=linhas>=2?controle.getRange(2,1,linhas-1,12).getDisplayValues():[];
  var registros=[],usados=Object.create(null),duplicados=Object.create(null);
  for(var i=0;i<dados.length;i++){
    var r=dados[i],numero=String(r[0]||'').trim();if(!numero)continue;
    if(usados[numero])duplicados[numero]=true;
    usados[numero]=true;
    registros.push({numero:numero,status:String(r[4]||'').trim(),fonte:String(r[5]||'').trim(),linha:i+2,dia:String(r[2]||'').replace(/\D/g,'').slice(0,8),seq:r[3]});
  }
  var salvos=Object.create(null),porAba=Object.create(null),numIndice=0,numHist=0;
  historico.getSheets().filter(function(sh){return /^Pedido_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/.test(sh.getName());}).forEach(function(sh){
    var num=String(sh.getRange('M1').getDisplayValue()||'').trim();
    if(!num)return;
    if(salvos[num]&&salvos[num].aba!==sh.getName())duplicados[num]=true;
    salvos[num]={aba:sh.getName()};porAba[sh.getName()]=num;numHist++;
    usados[num]=true;
  });
  if(indice.getLastRow()>=4){
    var lista=indice.getRange(4,1,indice.getLastRow()-3,1).getDisplayValues();
    var visto=Object.create(null);
    lista.forEach(function(row){
      var num=String(row[0]||'').trim();if(!num)return;
      if(visto[num])duplicados[num]=true;
      visto[num]=true;numIndice++;usados[num]=true;
      if(!salvos[num])salvos[num]={aba:''};
    });
  }
  var duplicadosLista=Object.keys(duplicados);
  if(duplicadosLista.length)throw new Error('Números duplicados no controle/histórico: '+duplicadosLista.join(', '));
  return {registros:registros,usados:usados,salvos:salvos,numeroIndice:numIndice,numeroHistorico:numHist};
}
function f132Proximo_(dia,v){
  var p=F132_NUMERACAO.PREFIXO+'-'+dia+'-', max=0;
  Object.keys(v.usados).forEach(function(num){
    if(num.indexOf(p)!==0)return;
    var tail=num.slice(p.length);
    if(!/^\d+$/.test(tail))return;
    max=Math.max(max,Number(tail));
  });
  var seq=max+1;
  if(seq>999)throw new Error('A sequência diária excedeu 999 pedidos.');
  return {seq:seq,numero:p+('000'+seq).slice(-3)};
}
function f132Quantidade_(sh){
  var c=F132_NUMERACAO;
  var vv=sh.getRange(c.LINHA_INICIAL_QTD,c.COLUNA_QTD,c.LINHA_FINAL_QTD-c.LINHA_INICIAL_QTD+1,1).getValues();
  var itens=0,total=0;
  vv.forEach(function(v){
    var n=v[0];
    if(n===null||n==='')return;
    if(typeof n!=='number'||!Number.isFinite(n)||n<0)throw new Error('QTD PEDIR contém quantidade inválida.');
    if(n>0){itens++;total+=n;}
  });
  return {itens:itens,total:total};
}
function f132Dia_(data,tz){return Utilities.formatDate(data,tz,'yyyyMMdd');}
function f132DataPadrao_(dia){return dia.slice(0,4)+'-'+dia.slice(4,6)+'-'+dia.slice(6,8);}
function f132Agora_(data,tz){return Utilities.formatDate(data,tz,'yyyy-MM-dd HH:mm:ss');}
