/** PEDIDOS UNIFICADOS V1 — numeração F13.2.
 * Um gatilho instalável f132AoEditarPedido por planilha, nunca duplicar.
 * Não executa nenhuma atualização de saldo.
 */
// ===== FASE 13.2 — RESERVA, PRESERVADA E INCORPORADA AO ARQUIVO PRINCIPAL =====

/**
 * FASE 13.2 — Reserva única do número de pedido por fornecedor.
 * INCORPORADA ao script principal consolidado na fase 13.4.
 * Não reinstalar o arquivo antigo F13.2: preservar apenas o gatilho existente.
 *
 * Uma edição humana na coluna I (QTD PEDIR) reserva um identificador no
 * histórico, depois fixa Pedido!H2 (data) e Pedido!D5 (sequência).
 * Pedido!B5 CONTINUA fórmula: PREFIXO-AAAAMMDD-SEQ. Pedido PDF usa esse B5.
 *
 * Registros reservados não são pedidos efetivados, saldos nem recebimentos.
 * O número NÃO será reutilizado nem se um rascunho for abandonado.
 */
var F132_NUMERACAO = {
  get ID_MONTAGEM(){return CONFIG.PLANILHA_PEDIDO_ID;},
  get ID_HISTORICO(){return CONFIG.PLANILHA_HISTORICO_ID;},
  ABA_PEDIDO:'Pedido', ABA_INDICE:'Índice', ABA_CONTROLE:'Controle - Numeração',
  get PREFIXO(){return CONFIG.PREFIXO;},
  get ID_FORNECEDOR(){return CONFIG.ID_FORNECEDOR;},
  get LINHA_INICIAL_QTD(){return CONFIG.PRIMEIRA_LINHA;},
  get LINHA_FINAL_QTD(){return CONFIG.ULTIMA_LINHA;},
  COLUNA_QTD:9,
  CELULA_DATA:'H2', CELULA_SEQUENCIA:'D5', CELULA_NUMERO:'B5',
  STATUS_RESERVADO:'RESERVADO', STATUS_SALVO:'SALVO', STATUS_CANCELADO:'CANCELADO',
  VERSAO:'13.8'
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
    fase:'13.8', modo:'SOMENTE_DIAGNOSTICO',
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
    throw new Error('Instale no projeto Apps Script vinculado à planilha declarada em Configurações.');
  var d = f132Contexto_();
  f132Modelo_(d.pedido);
  var existentes = ScriptApp.getProjectTriggers().filter(function(t){
    return t.getHandlerFunction() === 'f132AoEditarPedido';
  });
  if (existentes.length>1) throw new Error('Há mais de um gatilho f132AoEditarPedido; corrigir manualmente.');
  if (!existentes.length) {
    ScriptApp.newTrigger('f132AoEditarPedido').forSpreadsheet(d.montagem).onEdit().create();
  }
  var rel = {fase:'13.2', status:'GATILHO_INSTALADO', existente:existentes.length>0,
    mensagem:'Próxima edição manual em Pedido!I'+CONFIG.PRIMEIRA_LINHA+':I'+CONFIG.ULTIMA_LINHA+' com QTD>0 fará a reserva. Nenhuma reserva criada agora.'};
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
    SpreadsheetApp.flush();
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