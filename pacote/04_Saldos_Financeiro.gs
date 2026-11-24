/** Saldos derivados dos movimentos. Fila financeira interna nasce ao importar XML. */
function ceVerificarMovimento_(c,m) {
  if(m.tipo==='CAN')return ceRegistroCancelamento_(c,m);
  let referencia;try{referencia=JSON.parse(m.obs).operacao;}catch(e){throw new Error('Movimento sem protocolo válido: '+m.id);}
  let reg,linha;
  if(m.tipo==='FAT') {
    const chave=ceTxt_(m.item).split('|')[0],n=ceRegistroNf_(c,chave,false);reg=n.reg.faturamento;
    ceAssert_(reg&&referencia==='FAT|'+chave,'FAT sem decisão de faturamento.');
  }else if(m.tipo==='REC') {
    const r=c.recebimentos.idx.get(referencia);ceAssert_(r,'REC sem protocolo de recebimento.');reg=ceRecRegistro_(r);
  }else throw new Error('Tipo de movimento não suportado em CEV3.');
  linha=reg.plano.linhas.find(l=>l.item===m.item&&l.pedido===m.pedido);ceAssert_(linha,'Movimento fora da decisão original.');
  const esperado=ceMovimento_(c,m.tipo,referencia,linha,reg.data);
  ceMesmos_(CE_TABELAS.movimentos.keys.map(k=>m[k]),CE_TABELAS.movimentos.keys.map(k=>esperado[k]),'Movimento foi alterado: '+m.id);
  return reg;
}
function ceSaldoPedido_(c,id) {
  const p=cePedidoGerenciado_(c,id).pedido,movs=ceMovimentosPedido_(c,id);movs.forEach(m=>ceVerificarMovimento_(c,m));
  const fat=ceSomar_(movs.filter(m=>m.tipo==='FAT'),m=>ceNum_(m.qtd)),rec=ceSomar_(movs.filter(m=>m.tipo==='REC'),m=>ceNum_(m.qtd));
  const cancelado=ceSomar_(movs.filter(m=>m.tipo==='CAN'),m=>ceNum_(m.qtd));
  ceAssert_(rec<=fat&&ceQtd_(fat+cancelado)<=p.qtd,
    'Saldo inconsistente: recebido > faturado ou faturado + cancelado > pedido.');
  return {id:p.id,fornecedor:p.fornecedor,codigo:p.codigo,produto:p.produto,pedido:p.qtd,faturado:fat,recebido:rec,cancelado,
    fabrica:ceQtd_(p.qtd-fat-cancelado),transporte:ceQtd_(fat-rec),total:ceQtd_(p.qtd-rec-cancelado)};
}
function ceGravarSaldoPedido_(c,saldo) {
  const old=c.saldos.idx.get(saldo.id);
  if(!old){cePut_(c.saldos,saldo);return;}
  for(const key of CE_TABELAS.saldos.keys)
    if(ceStable_(old[key])!==ceStable_(saldo[key]))ceCell_(c.saldos,old,key,saldo[key]);
}
function ceAtualizarSaldos_(c) {
  let atualizados=0;
  for(const p of c.pedidos.lista.filter(p=>ceStatus_(p.status))) {
    const item=c.itens.idx.get(p.id),lote=item&&c.lotes.idx.get(item.lote),meta=lote&&ceMeta_(lote.obs).registro;
    if(!meta||meta.estado!=='CONCLUIDO')continue;
    ceGravarSaldoPedido_(c,ceSaldoPedido_(c,p.id));atualizados++;
  }return {atualizados};
}

/** Deduz as reservas de NF, inclusive os faturamentos já gravados. */
function ceSaldoCancelavel_(saldo,reservado) {
  ceAssert_(reservado>=saldo.faturado&&ceQtd_(reservado+saldo.cancelado)<=saldo.pedido,
    'Reservas de NF incompatíveis com o saldo deste item do pedido.');
  return ceQtd_(saldo.pedido-reservado-saldo.cancelado);
}
function ceIdCancelamento_(pedido,documento) {
  return ceMovId_('CAN',ceNorm_(documento),'',pedido);
}
function ceMovimentoCancelamento_(c,plano,data) {
  const {pedido}=cePedidoGerenciado_(c,plano.pedido);
  return {id:ceIdCancelamento_(pedido.id,plano.documento),data,fornecedor:pedido.fornecedor,
    pedido:pedido.id,item:'',tipo:'CAN',qtd:plano.quantidade,
    origem:ceEtiqueta_('TESTE · CEV3','PRODUÇÃO · CEV3'),
    obs:ceJsonTexto_(JSON.stringify({versao:3,operacao:plano.documento,plano,data,hash:ceHash_([plano,data])}))};
}
function ceRegistroCancelamento_(c,m) {
  let reg;try{reg=JSON.parse(m.obs);}catch(e){throw new Error('Movimento de cancelamento sem protocolo válido: '+m.id);}
  const plano=reg&&reg.plano;
  ceAssert_(reg&&reg.versao===3&&plano&&plano.tipo==='CANCELAR_SALDO'&&
    plano.ambiente===CE_CONFIG.AMBIENTE&&reg.hash===ceHash_([plano,reg.data]),
    'Registro de cancelamento alterado: '+m.id);
  ceNum_(plano.quantidade);
  const esperado=ceMovimentoCancelamento_(c,plano,reg.data);
  ceMesmos_(CE_TABELAS.movimentos.keys.map(k=>m[k]),CE_TABELAS.movimentos.keys.map(k=>esperado[k]),
    'Movimento foi alterado: '+m.id);
  return reg;
}
function cePlanejarCancelamentoSaldo_(c,dados) {
  const {pedido,lote}=cePedidoGerenciado_(c,ceTxt_(dados.pedido));
  const op=ceOperador_(dados),quantidade=ceNum_(dados.quantidade),motivo=ceTxt_(dados.motivo);
  ceAssert_(motivo.length>=5,'Informe o motivo comunicado pelo fornecedor.');
  const id=ceIdCancelamento_(pedido.id,op.documento),anterior=c.movimentos.idx.get(id);
  if(anterior){
    const plano=ceRegistroCancelamento_(c,anterior).plano;
    ceAssert_(plano.quantidade===quantidade&&plano.motivo===motivo,
      'Já existe cancelamento para este item com a mesma referência e dados diferentes.');
    return plano;
  }
  const saldo=ceSaldoPedido_(c,pedido.id),reservado=ceReservasFaturamento_(c).get(pedido.id)||0;
  const disponivel=ceSaldoCancelavel_(saldo,reservado);
  ceAssert_(quantidade<=disponivel,'Quantidade a cancelar excede o saldo disponível sem reserva de NF: '+disponivel+' '+pedido.unidade+'.');
  return {tipo:'CANCELAR_SALDO',ambiente:CE_CONFIG.AMBIENTE,pedido:pedido.id,numero:lote.numeroLoja,
    codigo:pedido.codigo,produto:pedido.produto,unidade:pedido.unidade,quantidade,motivo,...op,
    antes:{fabrica:saldo.fabrica,transporte:saldo.transporte,cancelado:saldo.cancelado,disponivel},
    depois:{fabrica:ceQtd_(saldo.fabrica-quantidade),transporte:saldo.transporte,
      cancelado:ceQtd_(saldo.cancelado+quantidade),disponivel:ceQtd_(disponivel-quantidade)}};
}
function ceAplicarCancelamentoSaldo_(c,plano) {
  const id=ceIdCancelamento_(plano.pedido,plano.documento),anterior=c.movimentos.idx.get(id);
  // Um movimento contém todo o protocolo. Se a projeção falhar, a mesma confirmação pode retomá-la.
  if(!anterior)cePut_(c.movimentos,ceMovimentoCancelamento_(c,plano,ceAgora_()));
  const saldo=ceSaldoPedido_(c,plano.pedido);
  ceGravarSaldoPedido_(c,saldo);
  return {status:anterior?'CANCELAMENTO_JA_REGISTRADO':'SALDO_CANCELADO',protocolo:id,
    pedido:plano.numero,codigo:plano.codigo,quantidade:plano.quantidade,unidade:plano.unidade,
    canceladoTotal:saldo.cancelado,fabrica:saldo.fabrica,transporte:saldo.transporte};
}
function ceValorCentavos_(v) {ceAssert_(typeof v==='number'&&Number.isFinite(v)&&v>=0,'Valor monetário ausente/inválido.');ceAssert_(Math.abs(v*100-Math.round(v*100))<0.00001,'Valor não representa centavos inteiros.');return Math.round(v*100);}
function ceConferirFaturamento_(c,n) {
  const fat=n.reg.faturamento;ceAssert_(fat&&fat.estado==='CONCLUIDO','Faturamento ainda não concluído.');
  for(const l of fat.plano.linhas) {
    const m=c.movimentos.idx.get(ceMovId_('FAT','FAT|'+n.nf.chave,l.item,l.pedido));ceAssert_(m,'FAT ausente apesar do estado concluído.');ceVerificarMovimento_(c,m);
    const conf=c.conferencia.idx.get(l.item+'|'+l.pedido);ceAssert_(conf&&conf.qtdVinculada===l.qtd&&conf.status===ceEtiqueta_('CONFERIDO TESTE · CEV3','CONFERIDO · CEV3'),'Conferência ausente/alterada após faturamento.');
  }
}
/** A importação do XML habilita o registro financeiro; recebimento físico é independente.
 * Cobrança incompleta continua visível na fila, porém PENDENTE para conferência.
 */
function ceFinanceiroElegivel_(c,chave) {
  const n=ceRegistroNf_(c,chave,false),motivos=[];
  const parcelas=c.parcelas.lista.filter(p=>p.chave===chave).sort((a,b)=>ceTxt_(a.parcela).localeCompare(ceTxt_(b.parcela)));
  parcelas.forEach(p=>{ceAssert_(p.cnpj===n.nf.cnpj&&p.numero===n.nf.numero&&p.hash===n.nf.hash,'Parcela não corresponde à NF original.');ceData_(p.vencimento);});
  const soma=parcelas.reduce((s,p)=>s+ceValorCentavos_(p.valor),0);
  if(!parcelas.length||parcelas.length!==n.nf.numeroParcelas)motivos.push('SEM COBRANÇA COMPLETA NO XML');
  if(typeof n.nf.liquido!=='number'||soma!==ceValorCentavos_(n.nf.liquido)||soma!==ceValorCentavos_(n.nf.totalDuplicatas))motivos.push('DUPLICATAS DIVERGEM DA FATURA');
  if(n.nf.cobranca!=='PARCELAS CONFERIDAS')motivos.push('COBRANÇA PENDENTE');
  const recalculado=ceHash_([chave,n.nf.numero,n.nf.cnpj,ceValorCentavos_(n.nf.total),ceValorCentavos_(n.nf.produtos),typeof n.nf.liquido==='number'?ceValorCentavos_(n.nf.liquido):null,
    parcelas.map(p=>[p.parcela,p.vencimento,ceValorCentavos_(p.valor)])]);
  ceAssert_(recalculado===n.nf.hash,'Metadados financeiros/parcelas alterados depois do XML.');
  return {n,parcelas,motivos:[...new Set(motivos)],elegivel:motivos.length===0};
}
function ceStatusFilaFinanceira_(e) {
  // Toda simulação deve ficar inequivocamente identificada, mesmo sem duplicatas.
  if(e.n.reg.simulado===true)return 'SIMULAÇÃO · DADOS DE TESTE · NÃO PROCESSAR';
  if(!e.elegivel)return ceEtiqueta_('PENDENTE DE COBRANÇA · TESTE','PENDENTE DE COBRANÇA');
  return ceEtiqueta_('DISPONÍVEL PARA CONFERÊNCIA · TESTE','DISPONÍVEL PARA CONFERÊNCIA');
}
/** Uma linha por chave de NF, criada na importação e atualizada sem duplicar.
 * FAT/REC não são pré-requisitos para os dados financeiros ficarem disponíveis.
 */
function ceConciliarFinanceiro_(c,chave) {
  const e=ceFinanceiroElegivel_(c,chave),id='CEV3|'+CE_CONFIG.AMBIENTE+'|FIN|'+chave,old=c.fila.idx.get(id);
  if(old) {
    let anterior;try{anterior=JSON.parse(old.obs);}catch(err){throw new Error('Metadados da fila financeira inválidos: '+id);}
    ceAssert_(anterior.hashXml===e.n.nf.hash,'Fila financeira vinculada a outro XML: '+id);
  }
  const fat=e.n.reg.faturamento,completo=!!(fat&&fat.estado==='CONCLUIDO'&&ceNotaCompleta_(c,chave));
  const recs=completo?c.recebimentos.lista.filter(r=>r.chave===chave&&ceTxt_(r.id).startsWith('CEV3|')):[];
  const confirmados=recs.filter(r=>ceRecRegistro_(r).estado==='CONCLUIDO')
    .sort((a,b)=>ceTxt_(a.data).localeCompare(ceTxt_(b.data))||a.id.localeCompare(b.id));
  if(completo)ceAssert_(confirmados.length>0,'Recebimento integral sem protocolo.');
  const ultimo=completo?confirmados[confirmados.length-1]:null;
  const unidades=new Set(e.n.itens.map(i=>ceNorm_(i.unidade))),agora=old?old.data:ceAgora_();
  const registro={versao:3,ambiente:CE_CONFIG.AMBIENTE,hashXml:e.n.nf.hash,origem:'IMPORTACAO_XML',cobranca:e.n.nf.cobranca};
  if(CE_CONFIG.AMBIENTE==='PRODUCAO')registro.dadosDeTeste=
    CE_CONFIG.MODO_TESTES_LIVRES===true||e.n.reg.dadosDeTeste!==false;
  const row={id,chave,numero:e.n.nf.numero,cnpj:e.n.nf.cnpj,dataCompleto:ultimo?ultimo.data:'',
    itens:e.n.itens.length,qtd:unidades.size===1?ceSomar_(e.n.itens,i=>i.qtd):'',produtos:e.n.nf.produtos,
    total:e.n.nf.total,parcelas:e.parcelas.length,
    vencimentos:e.parcelas.map(p=>p.parcela+' '+p.vencimento+' R$ '+p.valor.toFixed(2)).join(' | '),
    status:ceStatusFilaFinanceira_(e),destino:'LEITURA NA ORIGEM',recebimento:ultimo?ultimo.id:'',
    obs:ceJson_(registro),data:agora};
  const registroFila=cePut_(c.fila,row,['status','destino','dataCompleto','recebimento','obs']);
  // Compatibilidade com linhas anteriores: migrar marcadores de "envio" no proprio registro.
  if(old)for(const key of ['status','destino','dataCompleto','recebimento','obs'])
    if(ceStable_(registroFila[key])!==ceStable_(row[key]))ceCell_(c.fila,registroFila,key,row[key]);
  if(completo)confirmados.forEach(r=>{
    const pronto=ceEtiqueta_('PREPARADO EM TESTE · CEV3','PREPARADO INTERNAMENTE · CEV3');
    if(r.fila!==pronto)ceCell_(c.recebimentos,r,'fila',pronto);
  });
  return {status:e.elegivel?ceEtiqueta_('FILA_DISPONIVEL_EM_TESTE','FILA_DISPONIVEL_PARA_LEITURA'):'FILA_PENDENTE_CONFERENCIA',id,
    parcelas:e.parcelas.length,motivos:e.motivos,recebimentoCompleto:completo};
}
function cePreviaSaldos_(c) {
  const grupos=new Map();
  for(const p of c.pedidos.lista.filter(p=>ceStatus_(p.status))) {
    const gp=cePedidoGerenciado_(c,p.id),s=ceSaldoPedido_(c,p.id),key=[gp.lote.cnpj,p.codigo,p.unidade].join('|');
    const g=grupos.get(key)||{cnpj:gp.lote.cnpj,codigo:p.codigo,unidade:p.unidade,
      fabrica:0,transporte:0,pedidosAbertos:[]};
    g.fabrica=ceQtd_(g.fabrica+s.fabrica);g.transporte=ceQtd_(g.transporte+s.transporte);
    if(s.fabrica>0)g.pedidosAbertos.push({id:p.id,data:ceTxt_(p.data).slice(0,10),qtd:s.fabrica});
    grupos.set(key,g);
  }
  return {ambiente:CE_CONFIG.AMBIENTE,publicacaoPermitida:false,motivo:ceEtiqueta_('Pedidos desta versão são de teste; nenhuma montagem é alterada.',
  'Saldos internos calculados. F/G é sincronizado nas montagens autorizadas pelo painel ou pelo ciclo F135 habilitado.'),saldos:[...grupos.values()]};
}
function publicarSaldosConsolidadoraV3(req) {
  // Compatibilidade: somente via protocolo manual da rotina assistida com token.
  return cePainelSincronizarSaldosMontagensAssistida(req);
}


/** V3 — trânsito nasce do item de NF IMPORTADO, não de pedido homologado.
 * Uma NF pode estar em trânsito sem ter pedido associado. A projeção jamais
 * cria FAT ou REC; após recebimento, REC diminui o saldo da mesma NF.
 * NÃO somar este relatório ao trânsito por pedido: são duas visões da mesma carga.
 */
function ceTransitoNfs_(c,somenteProducao=false) {
  const lista=[];
  for(const nf of c.nfs.lista) {
    const meta=ceMeta_(nf.status).registro;
    if(!meta||meta.tipo!=='NF'||meta.ambiente!==CE_CONFIG.AMBIENTE||meta.xml.estado!=='CONCLUIDO')continue;
    if(somenteProducao&&(meta.dadosDeTeste!==false||meta.simulado===true))continue;
    const plano=meta.faturamento&&meta.faturamento.plano;
    for(const i of c.nfItens.lista.filter(x=>x.chave===nf.chave)) {
      const recs=c.movimentos.lista.filter(m=>m.tipo==='REC'&&m.item===i.id);
      const recebido=ceSomar_(recs,m=>ceNum_(m.qtd));
      ceAssert_(recebido<=i.qtd,'Recebimento excede NF: '+i.id);
      const transito=ceQtd_(i.qtd-recebido);
      const vinculos=plano?plano.linhas.filter(l=>l.item===i.id).map(l=>l.pedido):[];
      lista.push({id:i.id,chave:nf.chave,numero:nf.numero,cnpj:nf.cnpj,codigo:i.codigo,produto:i.produto,
        unidade:i.unidade,qtd:i.qtd,recebido,transito,data:ceTxt_(i.data).slice(0,10),
        pedidos:vinculos.join(' ; '),
        situacao:transito===0?'RECEBIDO INTEGRALMENTE':vinculos.includes(CE_COMPRA_SEM_PEDIDO)?
          'EM TRANSITO · COMPRA ANTIGA SEM PEDIDO':vinculos.length?'EM TRANSITO · VINCULADO':'EM TRANSITO · VINCULAR NO RECEBIMENTO',
        origem:'IMPORTAÇÃO NF · CEV3'});
    }
  }
  return lista.sort((a,b)=>a.chave.localeCompare(b.chave)||a.id.localeCompare(b.id));
}

/** Atualiza uma aba de leitura derivada, sem lançar movimentações ou alterar pedidos.
 * Idempotente: a mesma NF importada duas vezes não duplica linhas.
 */
function ceAtualizarTransitoNf_(c) {
  const nome='NF - Em Trânsito',header=['ID Item NF','Chave NF','Número NF','CNPJ','Código NF','Produto','Unidade',
    'Quantidade NF','Recebido','Em Transporte','Pedido Vinculado','Situação','Origem'];
  const ss=c.ss,ls=ceTransitoNfs_(c);
  let sh=ss.getSheetByName(nome);
  if(!sh) {
    sh=ss.insertSheet(nome);sh.setFrozenRows(1);sh.getRange(1,1,1,header.length).setValues([header]);
    sh.getRange(1,1,1,header.length).setBackground('#e2f0ed').setFontWeight('bold');
    sh.setColumnWidth(1,240);sh.setColumnWidth(2,240);sh.setColumnWidth(6,310);sh.setColumnWidth(11,250);sh.setColumnWidth(12,270);
  }
  const atual=sh.getRange(1,1,1,header.length).getDisplayValues()[0];
  ceAssert_(header.every((h,i)=>h===atual[i]),'Cabeçalho alterado na aba '+nome);
  const linhas=ls.map(r=>[r.id,r.chave,r.numero,r.cnpj,r.codigo,r.produto,r.unidade,r.qtd,r.recebido,r.transito,r.pedidos.split(' ; ').map(id=>id===CE_COMPRA_SEM_PEDIDO?'Compra antiga sem pedido':id).join(' ; '),r.situacao,r.origem]);
  const antigas=Math.max(0,sh.getLastRow()-1);
  const max=Math.max(antigas,linhas.length);
  ceAssert_(max+1<=CE_CONFIG.MAX_LINHAS,'Projeção de trânsito excedeu capacidade.');
  if(sh.getMaxRows()<max+1)sh.insertRowsAfter(sh.getMaxRows(),max+1-sh.getMaxRows());
  if(max) {
    // Preserva CNPJ, chaves e códigos como texto, inclusive zeros à esquerda.
    [1,2,3,4,5,6,7,11,12,13].forEach(col=>sh.getRange(2,col,max,1).setNumberFormat('@'));
    const range=sh.getRange(2,1,max,header.length);
    // Impede execução de fórmulas injetadas em descrições vindas do XML.
    const escaped=linhas.map(row=>row.map(v=>typeof v==='string'&&/^[=+\-@]/.test(v)?"'"+v:v));
    const values=escaped.concat(Array.from({length:max-linhas.length},()=>Array(header.length).fill('')));
    const before=range.getValues();
    if(!before.every((row,i)=>row.every((v,j)=>ceStable_(v)===ceStable_(values[i][j]))))range.setValues(values);
  }
  return {itens:ls.length,emTransito:ls.filter(r=>r.transito>0).length,aba:nome};
}

/**
 * Fase 1 — diagnostico e previa de publicacao dos saldos nas montagens.
 * Projeto V3 / laboratorio: SOMENTE LEITURA. Nunca escreve em outra planilha.
 * Leitura fonte: pedidos HOMOLOGADOS e movimentos FAT/REC verificados por cePreviaSaldos_.
 * A origem e o historico precisam coincidir com os da propria montagem.
 * Sem pedidos homologados para um SKU nao e sinonimo de saldo ZERO.
 */
function cePublicacaoChave_(cnpj,codigo,unidade) {
  return [ceCnpj_(cnpj),ceTxt_(codigo),ceNorm_(unidade)].join('|');
}
function cePublicacaoConfiguracoes_(sh) {
  ceAssert_(sh,'Aba Configurações ausente na planilha de montagem.');
  const linhas=sh.getRange(1,1,Math.min(sh.getLastRow(),40),3).getDisplayValues(),map=new Map();
  linhas.forEach((linha,i)=>{
    const chave=ceNorm_(linha[0]);
    if(!chave)return;
    ceAssert_(!map.has(chave),'Etiqueta duplicada em Configurações: '+linha[0]);
    map.set(chave,{valor:ceTxt_(linha[1]),linha:i+1});
  });
  const busca=(nome)=>{const item=map.get(ceNorm_(nome));return item?item.valor:'';};
  return {cnpj:busca('CNPJ fornecedor'),idMontagem:busca('ID planilha montagem'),
    historico:busca('ID histórico pedidos'),estado:busca('Publicação de saldos'),
    consolidadora:busca('ID Consolidadora V3')};
}
/**
 * Funcao pura usada tanto em diagnostico quanto nos testes Node. Nao acessa Drive.
 * cadastro: linhas A:M (SKU A, codigo C, unidade I, ativo M)
 * montagem: linhas A:Q (codigo A, unidade J, SKU Q)
 */
function cePublicacaoAnalisarCatalogo_(args) {
  const {cnpj,cadastro,montagem,linhaInicial,saldos,transitos}=args;
  const cad=[],ids=new Map(),codigos=new Map(),destinos=new Map(),issues=[];
  (cadastro||[]).forEach((r,index)=>{
    const sku=ceTxt_(r[0]),codigo=ceTxt_(r[2]),unidade=ceNorm_(r[8]),ativo=ceNorm_(r[12]);
    if(!sku||ativo!=='SIM')return;
    const key=cePublicacaoChave_(cnpj,codigo,unidade);
    const item={sku,codigo,unidade,key,indice:index+2};
    cad.push(item);
    if(ids.has(sku))issues.push('SKU_DUPLICADO: '+sku);
    ids.set(sku,(ids.get(sku)||0)+1);
    codigos.set(key,(codigos.get(key)||0)+1);
  });
  (montagem||[]).forEach((r,index)=>{
    const sku=ceTxt_(r[16]);if(!sku)return;
    const vals=destinos.get(sku)||[];
    vals.push({linha:linhaInicial+index,codigo:ceTxt_(r[0]),unidade:ceNorm_(r[9])});
    destinos.set(sku,vals);
  });
  const mapSaldo=new Map(),nfsSemVinculo=new Map();
  (saldos||[]).filter(s=>s.cnpj===cnpj).forEach(s=>{
    const k=cePublicacaoChave_(s.cnpj,s.codigo,s.unidade);
    ceAssert_(!mapSaldo.has(k),'Duplicidade na projeção de saldos: '+k);
    ceAssert_(Number.isFinite(s.fabrica)&&s.fabrica>=0&&Number.isFinite(s.transporte)&&s.transporte>=0,
      'Saldo negativo/inválido: '+k);
    mapSaldo.set(k,s);
  });
  // A visao NF nasce na importacao. Aqui entram APENAS NFs sem vinculo FAT.
  // NFs vinculadas ja estao dentro de s.transporte; soma-las outra vez duplicaria a mercadoria.
  (transitos||[]).filter(t=>t.cnpj===cnpj&&t.transito>0&&!ceTxt_(t.pedidos)).forEach(t=>{
    const k=cePublicacaoChave_(t.cnpj,t.codigo,t.unidade);
    ceAssert_(Number.isFinite(t.transito)&&t.transito>0,'Transito de NF sem vinculo invalido: '+k);
    if(!nfsSemVinculo.has(k))nfsSemVinculo.set(k,[]);
    nfsSemVinculo.get(k).push(t);
  });
  // Uma atribuicao PROVISORIA e somente uma projecao, nunca um FAT nem um REC.
  // Projeta por SKU com o saldo acumulado dos pedidos existentes na data de cada NF.
  const linhas=cad.map(item=>{
    const dest=destinos.get(item.sku)||[],s=mapSaldo.get(item.key),pendentes=nfsSemVinculo.get(item.key)||[];
    const quantidadeNf=ceQtd_(pendentes.reduce((total,nf)=>total+nf.transito,0));
    let situacao='COBERTO',motivo='Saldo derivado de pedido homologado e movimentos verificados.';
    let nfPendente=0;
    let fabrica=s?s.fabrica:null,transporte=s?s.transporte:null;
    if(!item.codigo||!item.unidade){situacao='CADASTRO_INCOMPLETO';motivo='Codigo do fornecedor ou unidade ausente.';}
    else if(ids.get(item.sku)>1){situacao='SKU_DUPLICADO';motivo='SKU repetido no cadastro.';}
    else if(codigos.get(item.key)>1){situacao='CODIGO_UNIDADE_AMBIGUOS';motivo='Duas variantes ativas compartilham o mesmo codigo e unidade.';}
    else if(dest.length!==1){situacao='DESTINO_AMBIGUO';motivo=dest.length?'SKU repetido na aba Pedido.':'SKU sem linha na aba Pedido.';}
    else if(dest[0].codigo!==item.codigo||dest[0].unidade!==item.unidade){situacao='CODIGO_UNIDADE_DIVERGENTES';motivo='Cadastro e Pedido nao correspondem (sem conversao automatica).';}
    else if(pendentes.length){
      const abertos=s&&Array.isArray(s.pedidosAbertos)?s.pedidosAbertos:[];
      const dataValida=data=>/^\d{4}-\d{2}-\d{2}$/.test(data);
      const elegiveis=abertos.filter(p=>dataValida(p.data)&&Number.isFinite(p.qtd)&&p.qtd>0);
      const porData=pendentes.filter(nf=>dataValida(ceTxt_(nf.data)))
        .sort((a,b)=>ceTxt_(a.data).localeCompare(ceTxt_(b.data)));
      let projetado=0;
      for(const nf of porData){
        const capacidade=elegiveis.reduce((total,p)=>p.data<=ceTxt_(nf.data)?total+p.qtd:total,0);
        const disponivel=Math.max(0,ceQtd_(Math.min(s?s.fabrica:0,capacidade)-projetado));
        projetado=ceQtd_(projetado+Math.min(nf.transito,disponivel));
      }
      if(projetado>0){
        situacao='COBERTO_PROVISORIO';
        fabrica=ceQtd_(s.fabrica-projetado);
        transporte=ceQtd_(s.transporte+projetado);
        motivo='Projecao por SKU de '+projetado+' '+item.unidade+' em transporte.';
      }else{
        situacao='NF_PENDENTE_CONCILIACAO';
        fabrica=null;transporte=null;
      }
      nfPendente=ceQtd_(quantidadeNf-projetado);
      if(nfPendente>0)motivo=(projetado>0?motivo+' ':'')+nfPendente+' '+item.unidade+
        ' sem saldo compativel na data da NF, aguardando conciliacao.';
    }else if(!s){situacao='SEM_COBERTURA';motivo='Nenhum pedido homologado para este SKU; NAO assumir saldo zero.';}
    return {sku:item.sku,codigo:item.codigo,unidade:item.unidade,
      linha:dest.length===1?dest[0].linha:null,fabrica,transporte,
      situacao,motivo,nfSemVinculo:quantidadeNf,nfPendente};
  });
  const contagem={};linhas.forEach(l=>{contagem[l.situacao]=(contagem[l.situacao]||0)+1;});
  const cobertas=linhas.filter(l=>['COBERTO','COBERTO_PROVISORIO'].includes(l.situacao));
  const pendencias=linhas.filter(l=>l.nfPendente>0);
  const chavesCatalogo=new Set(cad.map(l=>l.key)),nfsSemCadastro=[];
  for(const [k,nfs] of nfsSemVinculo)if(!chavesCatalogo.has(k))
    nfs.forEach(nf=>nfsSemCadastro.push({nf:nf.numero,codigo:nf.codigo,
      unidade:nf.unidade,quantidade:nf.transito}));
  return {total:linhas.length,contagem,prontos:cobertas.length,provisorios:contagem.COBERTO_PROVISORIO||0,
    fabricaCoberta:ceQtd_(cobertas.reduce((a,l)=>a+l.fabrica,0)),
    transporteCoberto:ceQtd_(cobertas.reduce((a,l)=>a+l.transporte,0)),
    linhas,pendencias,avisos:issues,nfsSemCadastro};
}
function cePublicacaoPreviaFornecedor_(fonte,ssOrigem,saldos,transitos) {
  const cnpj=ceCnpj_(fonte.cnpj),ss=SpreadsheetApp.openById(ceId_(fonte.montagem));
  const cfg=cePublicacaoConfiguracoes_(ss.getSheetByName('Configurações'));
  const bloqueios=[];
  if(ceCnpj_(cfg.cnpj)!==cnpj)bloqueios.push('CNPJ da montagem diverge da fonte.');
  if(ceId_(cfg.idMontagem)!==ss.getId())bloqueios.push('ID da montagem em Configurações não coincide.');
  if(ceId_(cfg.historico)!==ceId_(fonte.historico))bloqueios.push('HISTÓRICO DIVERGENTE: montagem e V3 utilizam históricos distintos.');
  if(cfg.consolidadora&&ceId_(cfg.consolidadora)!==ssOrigem.getId())bloqueios.push('Configurações apontam para outra Consolidadora.');
  if(ceNorm_(cfg.estado)!=='DESATIVADA')bloqueios.push('Estado de publicação inesperado; deve permanecer DESATIVADA nas montagens.');
  if(CE_CONFIG.AMBIENTE==='TESTE')bloqueios.push('Ambiente LABORATÓRIO: publicação externa não autorizada.');
  if(CE_CONFIG.PUBLICAR_SALDOS!==false)bloqueios.push('Flag de publicação inesperada; interromper a prévia.');
  const cadastro=ss.getSheetByName('Cadastro'),pedido=ss.getSheetByName('Pedido');
  ceAssert_(cadastro&&pedido,'Abas Cadastro/Pedido ausentes: '+fonte.id);
  const lastCad=cadastro.getLastRow(),cab=pedido.getRange(10,1,1,17).getDisplayValues()[0];
  ceAssert_(cab[0]==='COD FORN'&&cab[5]==='SALDO FÁBRICA'&&cab[6]==='EM TRANSPORTE'&&cab[8]==='QTD PEDIR'&&cab[16]==='SKU','Layout Pedido incompatível: '+fonte.id);
  const entries=lastCad>1?cadastro.getRange(2,1,lastCad-1,13).getDisplayValues():[];
  const cfgMap=ss.getSheetByName('Configurações').getRange(1,1,Math.min(35,ss.getSheetByName('Configurações').getLastRow()),3).getDisplayValues();
  const ini=Number((cfgMap.find(l=>ceNorm_(l[0])==='PRIMEIRA LINHA DE ITENS')||[])[1]);
  const fim=Number((cfgMap.find(l=>ceNorm_(l[0])==='ULTIMA LINHA DE ITENS')||[])[1]);
  ceAssert_(Number.isInteger(ini)&&Number.isInteger(fim)&&ini>=11&&fim>=ini&&fim<=pedido.getMaxRows(),'Limites da aba Pedido inválidos.');
  const linhasPedido=pedido.getRange(ini,1,fim-ini+1,17).getDisplayValues();
  const plano=cePublicacaoAnalisarCatalogo_({cnpj,cadastro:entries,montagem:linhasPedido,linhaInicial:ini,saldos,transitos});
  return {fornecedor:fonte.id,cnpj,nome:ss.getName(),montagem:ss.getId(),historicoMontagem:ceId_(cfg.historico),
    historicoV3:ceId_(fonte.historico),estado:'PREVIA_SEM_GRAVACAO',bloqueios,
    totalSKUs:plano.total,comCobertura:plano.prontos,semCobertura:plano.contagem.SEM_COBERTURA||0,
    demaisPendencias:plano.total-plano.prontos-(plano.contagem.SEM_COBERTURA||0),situacoes:plano.contagem,
    totaisCobertos:{fabrica:plano.fabricaCoberta,transporte:plano.transporteCoberto},
    exemplosComCobertura:plano.linhas.filter(l=>l.situacao==='COBERTO').slice(0,12),
    exemplosPendencias:plano.linhas.filter(l=>l.situacao!=='COBERTO').slice(0,12),
    nfsSemCadastro:plano.nfsSemCadastro.slice(0,20)};
}
/** Botao no painel central: somente leitura em TODOS os arquivos. */
function cePainelPreviaPublicacaoSaldos() {
  ceAmbiente_();
  const c=ceContexto_(),resumo=cePreviaSaldos_(c),transitos=ceTransitoNfs_(c);
  const fontes=c.fontes.lista.filter(f=>ceNorm_(f.ativo)==='SIM');
  const out=fontes.map(f=>cePublicacaoPreviaFornecedor_(f,c.ss,resumo.saldos,transitos));
  return {etapa:'ETAPA_1_SALDOS',ambiente:CE_CONFIG.AMBIENTE,alteracoes:0,
    publicacaoPermitida:false,fornecedores:out};
}
/** Deliberadamente indisponivel nesta versão; liberar exige processo de homologação separado. */
function cePublicarSaldosComerciaisV3(req) {
  // Nenhum atalho inseguro: a API antiga usa as mesmas confirmações F/G.
  return cePainelSincronizarSaldosMontagensAssistida(req);
}

/**
 * ETAPA 1.2 - SINCRONIZACAO AUTOMATICA EXCLUSIVAMENTE ENTRE ARQUIVOS DE TESTE.
 * A V3 continua em TESTE; CE_CONFIG.PUBLICAR_SALDOS continua FALSE.
 * Ativa apenas o fluxo explicitamente autorizado abaixo. O codigo e generico,
 * mas outros fornecedores exigem inclusao intencional na lista.
 *
 * A rotina NAO importa pedidos nem grava FAT/REC; projeta saldos de pedidos
 * homologados na V3, validados pelo calculo existente (ceSaldoPedido_).
 */
const CE_SALDOS_LAB = Object.freeze({
  ativo: CE_CONFIG.PERFIL_INSTALACAO==='LAB',
  consolidadora: CE_CONFIG.PLANILHA_ID,
  abaDestinos: 'Destinos - Saldos LAB',
  maxDestinos: 30
});
/**
 * Cadastro explícito de autorizações, independente do código. Cada nova fonte
 * necessita também de fonte ativa na aba "Fornecedores", configurações
 * coerentes na montagem e aprovação humana SIM na aba Destinos - Saldos LAB.
 * NAO/SIM são estados de LAB, não de publicação comercial.
 */
function ceSaldosLabDestinos_(c) {
  ceAmbiente_();
  ceAssert_(CE_SALDOS_LAB.ativo===true&&CE_CONFIG.AMBIENTE==='TESTE',
    'Sincronização LAB desativada.');
  ceAssert_(c.ss.getId()===CE_SALDOS_LAB.consolidadora,
    'A origem V3 não é a planilha de laboratório autorizada.');
  ceAssert_(CE_CONFIG.PUBLICAR_SALDOS===false,
    'Publicação comercial de saldos não pode estar habilitada.');
  const sh=c.ss.getSheetByName(CE_SALDOS_LAB.abaDestinos);
  ceAssert_(sh,'Aba de destinos LAB ausente. Configurar antes de sincronizar.');
  ceAssert_(sh.getLastRow()>=2&&sh.getLastRow()<=CE_SALDOS_LAB.maxDestinos+1,
    'Quantidade de linhas do cadastro de destinos fora do limite.');
  const esperado=['ID FORNECEDOR','CNPJ','ID MONTAGEM','ID HISTORICO V3',
    'ID HISTORICO MONTAGEM','AUTORIZADO LAB','OBSERVACOES'];
  const cab=sh.getRange(1,1,1,7).getDisplayValues()[0].map(ceNorm_);
  ceAssert_(esperado.every((v,i)=>cab[i]===v),
    'Cabeçalhos de Destinos - Saldos LAB incompatíveis.');
  const rows=sh.getRange(2,1,sh.getLastRow()-1,7).getDisplayValues(),ativos=[];
  const ids=new Set(),montagens=new Set(),cnpjs=new Set();
  for(let i=0;i<rows.length;i++) {
    const r=rows[i],id=ceTxt_(r[0]),estado=ceNorm_(r[5]);
    if(!r.some(v=>ceTxt_(v)))continue;
    ceAssert_(id,'Destino LAB sem identificador na linha '+(i+2));
    ceAssert_(['SIM','NAO'].includes(estado),
      'Autorização LAB deve ser SIM ou NÃO na linha '+(i+2));
    if(estado!=='SIM')continue;
    const fornecedor=id.toUpperCase(),cnpj=ceCnpj_(r[1]),
      montagem=ceId_(r[2]),historicoV3=ceId_(r[3]),
      historicoMontagem=ceId_(r[4]);
    ceAssert_(cnpj.length===14&&/^\d{14}$/.test(cnpj)&&
      !!montagem&&!!historicoV3&&!!historicoMontagem,
      'Destino LAB ativo incompleto: '+fornecedor);
    ceAssert_(!ids.has(fornecedor)&&!montagens.has(montagem)&&!cnpjs.has(cnpj),
      'Destino LAB duplicado/ambíguo: '+fornecedor);
    ids.add(fornecedor);montagens.add(montagem);cnpjs.add(cnpj);
    const fontes=c.fontes.lista.filter(f=>ceTxt_(f.id)===fornecedor&&
      ceNorm_(f.ativo)==='SIM');
    ceAssert_(fontes.length===1,'Fonte ativa não encontrada ou ambígua: '+fornecedor);
    const fonte=fontes[0];
    ceAssert_(ceCnpj_(fonte.cnpj)===cnpj&&
      ceId_(fonte.montagem)===montagem&&ceId_(fonte.historico)===historicoV3,
      'Cadastro LAB diverge de Fornecedores: '+fornecedor);
    ativos.push({fornecedor,cnpj,montagem,historicoV3,historicoMontagem});
  }
  ceAssert_(ativos.length>0,'Nenhum fornecedor explicitamente autorizado no LAB.');
  return ativos;
}
function ceSaldosLabNota_(sku,col,numero,modo) {
  const origem=modo==='ASSISTIDA'?'ASSISTIDA':'LAB';
  return 'CEV3|SALDOS_'+origem+'|V1|'+sku+'|'+col+'|'+numero;
}
function ceSaldosLabLerNota_(nota) {
  const texto=ceTxt_(nota);
  const m=texto.match(/^CEV3\|SALDOS_(LAB|ASSISTIDA)\|V1\|([^|]+)\|(F|G)\|([0-9]+(?:\.[0-9]+)?)$/);
  if(m)return {modo:m[1],sku:m[2],col:m[3],numero:Number(m[4])};
  const p=texto.match(/^CEV3\|SALDOS_(LAB|ASSISTIDA)\|V2\|([^|]+)\|(F|G)\|(.*)$/);
  if(!p)return null;
  try {
    const par=JSON.parse(p[4]);
    if(!Array.isArray(par)||par.length!==2||
      !par.every(x=>x===''||Number.isFinite(x)&&x>=0))return null;
    return {modo:p[1],sku:p[2],col:p[3],pendente:true,antes:par[0],depois:par[1]};
  } catch(err) {
    return null;
  }
}
function ceSaldosLabDiferenca_(a,b) {
  return typeof a==='number'&&typeof b==='number'?Math.abs(a-b)>0.000001:a!==b;
}
function ceSaldosLabPlano_(c,alvo) {
  ceAmbiente_();
  ceAssert_(CE_SALDOS_LAB.ativo===true&&CE_CONFIG.AMBIENTE==='TESTE','Sincronizacao LAB desativada.');
  ceAssert_(c.ss.getId()===CE_SALDOS_LAB.consolidadora,'A origem V3 nao e a planilha de LAB autorizada.');
  ceAssert_(CE_CONFIG.PUBLICAR_SALDOS===false,
    'Nao executar sincronizacao LAB com publicacao externa habilitada.');
  const fontes=c.fontes.lista.filter(f=>ceTxt_(f.id)===alvo.fornecedor&&ceNorm_(f.ativo)==='SIM');
  ceAssert_(fontes.length===1,'Fonte do fornecedor ausente, desativada ou ambigua.');
  const fonte=fontes[0],cnpj=ceCnpj_(fonte.cnpj);
  ceAssert_(cnpj===alvo.cnpj&&ceCnpj_(alvo.cnpj)===alvo.cnpj,'CNPJ do fornecedor mudou.');
  ceAssert_(ceId_(fonte.montagem)===alvo.montagem,'Montagem de destino diferente da permitida.');
  ceAssert_(ceId_(fonte.historico)===alvo.historicoV3,'Historico da V3 mudou.');
  const ss=SpreadsheetApp.openById(alvo.montagem);
  ceAssert_(ss&&ss.getId()===alvo.montagem,'Falha ao abrir montagem autorizada.');
  const cfg=cePublicacaoConfiguracoes_(ss.getSheetByName('Configurações'));
  ceAssert_(ceCnpj_(cfg.cnpj)===cnpj,'CNPJ da montagem nao corresponde.');
  ceAssert_(ceId_(cfg.idMontagem)===alvo.montagem,'ID em Configuracoes nao corresponde ao destino.');
  // Os dois historicos sao exclusivamente TESTE e nao precisam ser iguais.
  // Exigimos os dois IDs exatos para impedir trocas silenciosas de origem.
  ceAssert_(ceId_(cfg.historico)===alvo.historicoMontagem,'Historico da montagem mudou.');
  ceAssert_(ceId_(cfg.consolidadora)===CE_SALDOS_LAB.consolidadora,'Origem V3 diferente.');
  ceAssert_(ceNorm_(cfg.estado)==='DESATIVADA','Publicacao comercial deve permanecer DESATIVADA.');
  const cadastro=ss.getSheetByName('Cadastro'),pedido=ss.getSheetByName('Pedido'),resumo=ss.getSheetByName('Resumo');
  ceAssert_(cadastro&&pedido&&resumo,'Aba Cadastro, Pedido ou Resumo ausente.');
  const cab=pedido.getRange(10,1,1,17).getDisplayValues()[0];
  ceAssert_(cab[0]==='COD FORN'&&cab[5]==='SALDO FÁBRICA'&&cab[6]==='EM TRANSPORTE'&&
    cab[8]==='QTD PEDIR'&&cab[16]==='SKU','Cabecalho Pedido alterado.');
  const cfgLinhas=ss.getSheetByName('Configurações').getRange(1,1,40,3).getDisplayValues();
  const linhaCfg=label=>cfgLinhas.findIndex(row=>ceNorm_(row[0])===ceNorm_(label))+1;
  const rIni=linhaCfg('Primeira linha de itens'),rFim=linhaCfg('Última linha de itens');
  ceAssert_(rIni>0&&rFim>0,'Parametros de linhas ausentes.');
  const ini=Number(cfgLinhas[rIni-1][1]),fim=Number(cfgLinhas[rFim-1][1]);
  ceAssert_(Number.isInteger(ini)&&Number.isInteger(fim)&&ini>=11&&fim>=ini&&fim<=pedido.getMaxRows(),
    'Intervalo de Pedido invalido.');
  const last=cadastro.getLastRow();
  const tabela=last>1?cadastro.getRange(2,1,last-1,13).getDisplayValues():[];
  const destino=pedido.getRange(ini,1,fim-ini+1,17).getDisplayValues();
  const origem=cePreviaSaldos_(c),transitos=ceTransitoNfs_(c);
  const plano=cePublicacaoAnalisarCatalogo_({cnpj,cadastro:tabela,montagem:destino,linhaInicial:ini,
    saldos:origem.saldos,transitos});
  ceAssert_(plano.total>0&&(plano.prontos>0||plano.pendencias.length>0),
    'Nenhum SKU com cobertura confiavel ou NF pendente; nenhuma escrita.');
  // Inconsistencias estruturais continuam bloqueando toda a sincronizacao.
  // Somente NF sem vinculo fica isolada no SKU para nao paralisar os demais.
  const pendentes=plano.linhas.filter(l=>!['COBERTO','COBERTO_PROVISORIO',
    'SEM_COBERTURA','NF_PENDENTE_CONCILIACAO'].includes(l.situacao));
  ceAssert_(pendentes.length===0,'Existem '+pendentes.length+' divergencias de cadastro/codigo/UM; nenhuma escrita.');
  ceAssert_(plano.linhas.filter(l=>['COBERTO','COBERTO_PROVISORIO'].includes(l.situacao)).every(l=>
    Number.isInteger(l.linha)&&l.linha>=ini&&l.linha<=fim&&Number.isFinite(l.fabrica)&&
    Number.isFinite(l.transporte)&&l.fabrica>=0&&l.transporte>=0),
    'Plano contem linha/quantidade invalida.');
  // Validacao preventiva das areas de diagnostico antes de escrever em F/G.
  const labels=resumo.getRange(20,1,6,1).getDisplayValues().map(r=>ceNorm_(r[0]));
  ceAssert_(ceStable_(labels)===ceStable_(['FONTE DE SALDOS','PUBLICACAO','ULTIMA ATUALIZACAO',
    'COBERTURA','NA FABRICA','EM TRANSPORTE']),
    'Layout de indicadores do Resumo foi alterado.');
  for(const etiqueta of ['Publicação de saldos','Última atualização saldos','Cobertura de saldos'])
    ceAssert_(linhaCfg(etiqueta)>0,'Indicador ausente em Configurações: '+etiqueta);
  return {alvo,ss,pedido,resumo,cfgLinhas,linhaCfg,ini,fim,plano};
}
/**
 * Preflight de todas as linhas antes da primeira escrita. O marcador da nota
 * permite substituir APENAS os valores ja publicados por esta mesma rotina.
 * Uma alteracao manual posterior fica bloqueada, nao sobrescrita.
 * Em caso de perda de cobertura, remove SOMENTE F/G anteriormente gerenciados.
 */
function ceSaldosLabAlteracoes_(ctx,modo) {
  const autor=modo==='ASSISTIDA'?'ASSISTIDA':'LAB';
  const {pedido,ini,fim,plano}=ctx;
  const range=pedido.getRange(ini,6,fim-ini+1,2);
  const values=range.getValues(),notes=range.getNotes(),formulas=range.getFormulas();
  const cobertos=new Map(),itensPorLinha=new Map();
  plano.linhas.forEach(l=>{
    if(l.linha!==null){ceAssert_(!itensPorLinha.has(l.linha),'Dois SKUs compartilham a mesma linha.');itensPorLinha.set(l.linha,l);}
    if(['COBERTO','COBERTO_PROVISORIO'].includes(l.situacao))cobertos.set(l.linha,l);
  });
  const alteracoes=[];
  for(let j=0;j<values.length;j++) {
    const linha=ini+j,l=cobertos.get(linha),dest=itensPorLinha.get(linha);
    const atual=values[j],oldNote=notes[j],formula=formulas[j];
    const esperado=l?[l.fabrica,l.transporte]:[null,null];
    const novo=atual.slice(),nNotas=oldNote.slice(),pendentes=oldNote.slice();
    let mudou=false;
    for(let k=0;k<2;k++) {
      const campo=k===0?'F':'G',marcado=ceSaldosLabLerNota_(oldNote[k]);
      const notaComPrefixo=ceTxt_(oldNote[k]).startsWith('CEV3|SALDOS_');
      ceAssert_(!notaComPrefixo||marcado,'Marcador de propriedade corrompido em '+campo+linha);
      ceAssert_(!marcado||marcado.modo===autor&&dest&&marcado.sku===dest.sku&&marcado.col===campo,
        'Marcador de outro SKU/coluna em '+campo+linha);
      ceAssert_(!ceTxt_(formula[k]),'Formula inserida em coluna gerenciada: '+campo+linha);
      if(marcado)ceAssert_(marcado.pendente?
        !ceSaldosLabDiferenca_(atual[k],marcado.antes)||!ceSaldosLabDiferenca_(atual[k],marcado.depois):
        !ceSaldosLabDiferenca_(atual[k],marcado.numero),
        'Valor alterado manualmente apos sincronizacao em '+campo+linha);
      if(l) {
        if(!marcado) {
          const v=atual[k],nota=ceTxt_(oldNote[k]);
          ceAssert_(v===''||v===null||v===undefined||typeof v==='number'&&
            !ceSaldosLabDiferenca_(v,esperado[k]),
            'Celula nao gerenciada possui valor diferente do saldo homologado: '+campo+linha);
          ceAssert_(!nota||nota.startsWith('TESTE:'),
            'Nota nao gerenciada deve ser revisada antes de tomar posse de '+campo+linha);
        }
        const texto=ceSaldosLabNota_(l.sku,campo,esperado[k],autor);
        if(ceSaldosLabDiferenca_(novo[k],esperado[k])||nNotas[k]!==texto){novo[k]=esperado[k];nNotas[k]=texto;mudou=true;}
      }else if(marcado) {
        // Uma origem que perdeu cobertura nao pode continuar exibindo saldo antigo.
        if(novo[k]!==''||nNotas[k]!==''){novo[k]='';nNotas[k]='';mudou=true;}
      }
      if(ceSaldosLabDiferenca_(atual[k],novo[k])||oldNote[k]!==nNotas[k]){
        pendentes[k]='CEV3|SALDOS_'+autor+'|V2|'+dest.sku+'|'+campo+'|'+
          JSON.stringify([atual[k]??'',novo[k]]);
      }
    }
    if(mudou)alteracoes.push({linha,antes:atual,notasAntes:oldNote,depois:novo,
      notasPendentes:pendentes,notasDepois:nNotas});
  }
  return {alteracoes,gerenciados:cobertos.size,semCobertura:plano.contagem.SEM_COBERTURA||0,
    pendentesConciliacao:plano.pendencias.length};
}
function ceSaldosLabAtualizarIndicadores_(ctx,origem) {
  const {ss,resumo,plano,linhaCfg}=ctx,conf=ss.getSheetByName('Configurações');
  const data=ceAgora_(),cobertos=plano.prontos,aberto=plano.total-cobertos,
    pendencias=plano.pendencias.length;
  const entradas=[
    ['Publicação de saldos','DESATIVADA','Publicação comercial desativada; somente a rotina LAB está ativa'],
    ['Última atualização saldos',data,'Sincronização automática/manual do laboratório; origem '+origem],
    ['Cobertura de saldos',cobertos+'/'+plano.total+' SKUs (TESTE)',
      aberto+' sem cobertura/conciliacao; '+pendencias+' SKU(s) com NF pendente']
  ];
  entradas.forEach(([rotulo,valor,obs])=>{
    const linha=linhaCfg(rotulo);
    ceAssert_(ceNorm_(conf.getRange(linha,1).getDisplayValue())===ceNorm_(rotulo),
      'Rótulo de Configurações alterado: '+rotulo);
    conf.getRange(linha,2,1,2).setValues([[valor,obs]]);
  });
  resumo.getRange(21,2,5,2).setValues([
    ['DESATIVADA (EXTERNA)','Sincronização de saldos somente em TESTE; financeiro por leitura interna'],
    [data,'Atualização da montagem '+ctx.alvo.fornecedor+' via '+origem],
    [cobertos+'/'+plano.total+' SKUs',aberto+' nao estao cobertos; '+pendencias+' com NF pendente'],
    [plano.fabricaCoberta+' UN (TESTE)','Somente SKUs cobertos, inclusive conciliacao provisoria'],
    [plano.transporteCoberto+' UN (TESTE)',
      'Somente SKUs cobertos; NF nao conciliadas ficam em NF - Em Trânsito, fora deste total']
  ]);
}
/**
 * Preparação em todos os destinos antes da primeira gravação.
 * Um fornecedor bloqueado não impede os outros, mas nunca recebe escrita.
 * A configuração central (cabeçalhos, IDs, autorização) falha fechada.
 */
function ceSaldosLabPreparar_(c) {
  const destinos=ceSaldosLabDestinos_(c),aprovados=[],bloqueados=[];
  destinos.forEach(alvo=>{
    try {
      const ctx=ceSaldosLabPlano_(c,alvo),tarefas=ceSaldosLabAlteracoes_(ctx);
      aprovados.push({ctx,tarefas});
    } catch(err) {
      const motivo=String(err&&err.message||err);
      Logger.log('CEV3 LAB fornecedor '+alvo.fornecedor+' BLOQUEADO: '+motivo);
      bloqueados.push({fornecedor:alvo.fornecedor,destino:alvo.montagem,
        resultado:'BLOQUEADO',motivo,linhasAtualizadas:0});
    }
  });
  return {destinos,aprovados,bloqueados};
}

/** Assinatura da prévia: protege contra mudanças entre a conferência e a gravação. */
function ceSaldosLabToken_(preparado) {
  const estado={
    ambiente:CE_CONFIG.AMBIENTE,
    destinos:preparado.destinos.map(a=>({
      fornecedor:a.fornecedor,cnpj:a.cnpj,montagem:a.montagem,
      historicoV3:a.historicoV3,historicoMontagem:a.historicoMontagem
    })),
    fornecedores:preparado.aprovados.map(({ctx,tarefas})=>({
      fornecedor:ctx.alvo.fornecedor,destino:ctx.alvo.montagem,
      totais:[ctx.plano.total,ctx.plano.prontos,ctx.plano.fabricaCoberta,
        ctx.plano.transporteCoberto,ctx.plano.provisorios],
      linhas:ctx.plano.linhas.map(l=>[l.sku,l.codigo,l.unidade,l.linha,
        l.situacao,l.fabrica,l.transporte,l.nfSemVinculo,l.nfPendente,l.motivo]),
      alteracoes:tarefas.alteracoes,
      semCobertura:tarefas.semCobertura,
      pendentesConciliacao:tarefas.pendentesConciliacao
    })),
    bloqueados:preparado.bloqueados.map(b=>({fornecedor:b.fornecedor,motivo:b.motivo}))
  };
  return ceHash_(estado);
}
function ceSaldosLabValidarConfirmacao_(req,preparado) {
  ceAssert_(CE_CONFIG.AMBIENTE==='TESTE'&&CE_SALDOS_LAB.ativo===true&&
    CE_CONFIG.GRAVAR_SALDOS_LAB===true&&CE_CONFIG.PUBLICAR_SALDOS===false,'Sincronização somente de LAB não autorizada.');
  ceAssert_(req&&req.confirmado===true,'Confirme explicitamente a gravação dos saldos LAB.');
  ceAssert_(preparado.destinos.length>0&&preparado.bloqueados.length===0&&
    preparado.aprovados.length===preparado.destinos.length,
    'Existe fornecedor bloqueado ou nenhum destino habilitado. Corrija a prévia; nenhuma gravação.');
  ceAssert_(typeof req.token==='string'&&req.token===ceSaldosLabToken_(preparado),
    'Prévia de saldos desatualizada. Gere outra prévia antes de sincronizar.');
}
/** A confirmação roda sob o lock da V3 e refaz o preflight sem reutilizar estado de tela. */
function cePainelSincronizarSaldosTeste(req) {
  return ceLock_(()=>{
    const c=ceContexto_(),preparado=ceSaldosLabPreparar_(c);
    ceSaldosLabValidarConfirmacao_(req,preparado);
    return ceSaldosLabExecutar_(c,'PAINEL_MANUAL',preparado);
  });
}
function ceSaldosLabAplicar_(item,origem,modo) {
  const assistido=modo==='ASSISTIDA';
  if(assistido)ceSaldosAssistidosPermissao_();
  else ceAssert_(CE_CONFIG.GRAVAR_SALDOS_LAB===true,'Gravação de saldos nas montagens bloqueada nesta revisão.');
  const {ctx,tarefas}=item;
  // Cada bloco persiste as notas de retomada antes de escrever os saldos.
  // A nota pendente aceita os valores anterior e planejado de cada célula.
  const tamanhoBloco=50;
  for(let inicio=0;inicio<tarefas.alteracoes.length;inicio+=tamanhoBloco){
    const linhas=tarefas.alteracoes.slice(inicio,inicio+tamanhoBloco).map(t=>
      ({t,r:ctx.pedido.getRange(t.linha,6,1,2)}));
    const conferir=(r,t,valores,notas)=>ceAssert_(
      ceStable_(r.getValues()[0])===ceStable_(valores)&&
      ceStable_(r.getNotes()[0])===ceStable_(notas)&&
      r.getFormulas()[0].every(f=>!f),
      'Dados mudaram durante a sincronização: '+ctx.alvo.fornecedor+
      ' Pedido F'+t.linha+':G'+t.linha);
    linhas.forEach(({t,r})=>{
      conferir(r,t,t.antes,t.notasAntes);
      r.setNotes([t.notasPendentes]);
    });
    SpreadsheetApp.flush();
    linhas.forEach(({t,r})=>{
      conferir(r,t,t.antes,t.notasPendentes);
      r.setValues([t.depois]);
    });
    SpreadsheetApp.flush();
    linhas.forEach(({t,r})=>{
      conferir(r,t,t.depois,t.notasPendentes);
      r.setNotes([t.notasDepois]);
    });
    SpreadsheetApp.flush();
    linhas.forEach(({t,r})=>conferir(r,t,t.depois,t.notasDepois));
  }
  if(!assistido)ceSaldosLabAtualizarIndicadores_(ctx,origem);
  return {fornecedor:ctx.alvo.fornecedor,destino:ctx.alvo.montagem,
    resultado:'SINCRONIZADO',cobertos:tarefas.gerenciados,
    semCobertura:tarefas.semCobertura,linhasAtualizadas:tarefas.alteracoes.length,
    linhasComQuantidadeAlterada:tarefas.alteracoes.filter(t=>
      ceSaldosLabDiferenca_(t.antes[0],t.depois[0])||
      ceSaldosLabDiferenca_(t.antes[1],t.depois[1])).length,
    fabricaTotal:ctx.plano.fabricaCoberta,
    transporteTotal:ctx.plano.transporteCoberto,
    conciliacoesProvisorias:ctx.plano.provisorios,
    pendenciasConciliacao:ctx.plano.pendencias.length,
    pendencias:ctx.plano.pendencias.slice(0,10).map(l=>
      ({sku:l.sku,codigo:l.codigo,unidade:l.unidade,
        transitoSemVinculo:l.nfSemVinculo,quantidadePendente:l.nfPendente,motivo:l.motivo})),
    publicacaoComercial:false};
}
function ceSaldosLabExecutar_(c,origem,preparado) {
  const plano=preparado||ceSaldosLabPreparar_(c),resultados=[],bloqueados=plano.bloqueados.slice();
  plano.aprovados.forEach(item=>{
    try {resultados.push(ceSaldosLabAplicar_(item,origem));}
    catch(err) {
      const motivo=String(err&&err.message||err);
      Logger.log('CEV3 LAB gravação '+item.ctx.alvo.fornecedor+' BLOQUEADA: '+motivo);
      bloqueados.push({fornecedor:item.ctx.alvo.fornecedor,
        destino:item.ctx.alvo.montagem,resultado:'BLOQUEADO',
        motivo,linhasAtualizadas:null,
        aviso:'Se houve falha durante escrita, confira F/G antes de repetir.'});
    }
  });
  return {etapa:'ETAPA_1_2_SALDOS_TESTE',origem,ambiente:'TESTE',
    resultado:bloqueados.length?
      (resultados.length?'PARCIALMENTE_SINCRONIZADO':'BLOQUEADO'):'SINCRONIZADO',
    fornecedores:resultados,bloqueados,
    destinosAutorizados:plano.destinos.length,
    fornecedoresSincronizados:resultados.length,
    linhasAtualizadas:resultados.reduce((n,r)=>n+r.linhasAtualizadas,0),
    publicacaoComercial:false};
}
/**
 * Validação independente da confirmação de tela: é usada exclusivamente pelo
 * gatilho já existente, dentro do mesmo lock que importa os históricos.
 */
function ceSaldosLabValidarAutomatico_(preparado) {
  ceAssert_(CE_CONFIG.AMBIENTE==='TESTE'&&CE_CONFIG.SINCRONIZAR_SALDOS_LAB_AUTOMATICO===true&&
    CE_CONFIG.GRAVAR_SALDOS_LAB===true&&CE_SALDOS_LAB.ativo===true&&
    CE_CONFIG.PUBLICAR_SALDOS===false,
    'Sincronização automática LAB não autorizada.');
  ceAssert_(preparado&&preparado.destinos.length>0&&
    preparado.bloqueados.length===0&&preparado.aprovados.length===preparado.destinos.length,
    'Destinos LAB ausentes ou bloqueados; nenhuma montagem pode ser atualizada.');
}
function ceSaldosLabSincronizarAutomaticamente_(c) {
  const preparado=ceSaldosLabPreparar_(c);
  ceSaldosLabValidarAutomatico_(preparado);
  const alteracoes=preparado.aprovados.reduce((n,p)=>n+p.tarefas.alteracoes.length,0);
  // Evita gravações repetitivas de configurações e indicadores a cada 15 min.
  if(alteracoes===0)return {
    etapa:'ETAPA_1_2_SALDOS_TESTE',origem:'GATILHO_F135',ambiente:'TESTE',
    resultado:'SEM_ALTERACOES',destinosAutorizados:preparado.destinos.length,
    fornecedoresSincronizados:0,linhasAtualizadas:0,bloqueados:[],
    publicacaoComercial:false
  };
  return ceSaldosLabExecutar_(c,'GATILHO_F135',preparado);
}

/** Prévia de todos os destinos autorizados no LAB, sem qualquer escrita. */
function cePainelPreviaSincronizacaoSaldosTeste() {
  return ceLock_(()=>{
    const preparado=ceSaldosLabPreparar_(ceContexto_());
    const fornecedores=preparado.aprovados.map(({ctx,tarefas})=>({
      fornecedor:ctx.alvo.fornecedor,destino:ctx.alvo.montagem,
      resultado:'PREVIA_OK',cobertura:ctx.plano.prontos,totalSkus:ctx.plano.total,
      semCobertura:tarefas.semCobertura,
      pendenciasConciliacao:tarefas.pendentesConciliacao,
      conciliacoesProvisorias:ctx.plano.provisorios,
      linhasComMudanca:tarefas.alteracoes.length,
      linhasComQuantidadeAlterada:tarefas.alteracoes.filter(t=>
        ceSaldosLabDiferenca_(t.antes[0],t.depois[0])||
        ceSaldosLabDiferenca_(t.antes[1],t.depois[1])).length,
      totais:{fabrica:ctx.plano.fabricaCoberta,transporte:ctx.plano.transporteCoberto},
      exemplos:ctx.plano.linhas.filter(l=>['COBERTO','COBERTO_PROVISORIO']
        .includes(l.situacao)).slice(0,10),
      pendencias:ctx.plano.pendencias.slice(0,10).map(l=>({
        sku:l.sku,codigo:l.codigo,unidade:l.unidade,
        transitoSemVinculo:l.nfSemVinculo,quantidadePendente:l.nfPendente,motivo:l.motivo}))
    }));
    return {etapa:'ETAPA_1_2_SALDOS_TESTE',modo:'PREVIA_SEM_GRAVACAO',
      ambiente:'TESTE',destinosAutorizados:preparado.destinos.length,
      token:preparado.bloqueados.length===0&&preparado.destinos.length>0&&
        preparado.aprovados.length===preparado.destinos.length?
        ceSaldosLabToken_(preparado):null,
      gravacaoLabHabilitada:CE_CONFIG.GRAVAR_SALDOS_LAB===true,
      fornecedores,bloqueados:preparado.bloqueados,
      resultado:preparado.bloqueados.length?
        (fornecedores.length?'PREVIA_PARCIAL':'PREVIA_BLOQUEADA'):'PREVIA_OK',
      usoComercial:false,alteracoes:0};
  });
}


/**
 * Atualização ASSISTIDA das colunas F/G das montagens de pedidos.
 * É uma escrita EXPLÍCITA, limitada a montagens cadastradas e pré-autorizadas
 * na V3. Nunca cria pedidos, altera QTD PEDIR, faz FAT/REC ou instala gatilhos.
 * PUBLICAR_SALDOS continua false (rotina comercial genérica bloqueada).
 */
function ceSaldosAssistidosPermissao_() {
  ceAssert_(CE_CONFIG.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA'&&
    CE_CONFIG.AMBIENTE==='PRODUCAO'&&CE_CONFIG.PUBLICAR_SALDOS===false&&
    CE_CONFIG.GRAVAR_SALDOS_MONTAGENS_ASSISTIDO===true,
    'Movimentação manual F/G para montagens não autorizada neste perfil.');
}
function ceSaldosAssistidosFontes_(c,escolha) {
  ceSaldosAssistidosPermissao_();
  const ids=CE_ISOLAMENTO.FONTES_PRODUCAO;
  const selecionadas=c.fontes.lista.filter(f=>ceNorm_(f.ativo)==='SIM'&&
    (!escolha||escolha==='TODOS'||ceTxt_(f.id)===escolha));
  ceAssert_(selecionadas.length>0,'Nenhuma fonte ativa corresponde ao fornecedor selecionado.');
  const vistos=new Set();
  return selecionadas.map(f=>{
    const cfg=ids[f.id];
    ceAssert_(cfg&&!vistos.has(f.id),'Fornecedor não autorizado ou duplicado: '+f.id);
    vistos.add(f.id);
    ceAssert_(ceId_(f.montagem)===ceId_(cfg.montagem)&&
      ceId_(f.historico)===ceId_(cfg.historico),
      'Montagem/histórico divergentes do isolamento de produção assistida: '+f.id);
    ceFornecedor_(c,f.cnpj,true);
    return {fornecedor:f.id,cnpj:ceCnpj_(f.cnpj),montagem:ceId_(f.montagem),
      historicoV3:ceId_(f.historico),historicoMontagem:ceId_(f.historico)};
  });
}
function ceSaldosAssistidosPlano_(c,alvo) {
  ceSaldosAssistidosPermissao_();
  ceAssert_(c.ss.getId()===CE_CONFIG.PLANILHA_ID,'Planilha de origem divergente.');
  const ss=SpreadsheetApp.openById(alvo.montagem);
  ceAssert_(ss&&ss.getId()===alvo.montagem,'Montagem não autorizada.');
  const conf=ss.getSheetByName('Configurações'),cfg=cePublicacaoConfiguracoes_(conf);
  ceAssert_(ceCnpj_(cfg.cnpj)===alvo.cnpj&&ceId_(cfg.idMontagem)===alvo.montagem&&
    ceId_(cfg.historico)===alvo.historicoV3&&
    ceId_(cfg.consolidadora)===c.ss.getId(),
    'Identidade da montagem, histórico ou Consolidadora divergente.');
  ceAssert_(ceNorm_(cfg.estado)==='DESATIVADA',
    'Publicação comercial não deve estar habilitada na montagem.');
  const cadastro=ss.getSheetByName('Cadastro'),pedido=ss.getSheetByName('Pedido');
  ceAssert_(cadastro&&pedido,'Aba Cadastro/Pedido ausente.');
  const cab=pedido.getRange(10,1,1,17).getDisplayValues()[0];
  ceAssert_(cab[0]==='COD FORN'&&cab[5]==='SALDO FÁBRICA'&&
    cab[6]==='EM TRANSPORTE'&&cab[8]==='QTD PEDIR'&&cab[16]==='SKU',
    'Layout da montagem diverge: '+alvo.fornecedor);
  const cfgLinhas=conf.getRange(1,1,Math.min(40,conf.getLastRow()),3).getDisplayValues();
  const linhaCfg=rotulo=>cfgLinhas.findIndex(r=>ceNorm_(r[0])===ceNorm_(rotulo))+1;
  const primeira=linhaCfg('Primeira linha de itens'),ultima=linhaCfg('Última linha de itens');
  ceAssert_(primeira>0&&ultima>0,'Limites da aba Pedido não configurados.');
  const ini=Number(cfgLinhas[primeira-1][1]),fim=Number(cfgLinhas[ultima-1][1]);
  ceAssert_(Number.isInteger(ini)&&Number.isInteger(fim)&&ini>=11&&fim>=ini&&
    fim<=pedido.getMaxRows()&&fim<=CE_CONFIG.MAX_LINHAS,
    'Intervalo da montagem fora dos limites.');
  const n=cadastro.getLastRow(),catalogo=n>1?cadastro.getRange(2,1,n-1,13).getDisplayValues():[];
  const montagem=pedido.getRange(ini,1,fim-ini+1,17).getDisplayValues();
  const origem=cePreviaSaldos_(c),transitos=ceTransitoNfs_(c,CE_CONFIG.MODO_TESTES_LIVRES!==true);
  const plano=cePublicacaoAnalisarCatalogo_({cnpj:alvo.cnpj,cadastro:catalogo,
    montagem,linhaInicial:ini,saldos:origem.saldos,transitos});
  ceAssert_(plano.total>0,'Cadastro ativo da montagem sem SKUs.');
  const invalidas=plano.linhas.filter(l=>!['COBERTO','COBERTO_PROVISORIO',
    'SEM_COBERTURA','NF_PENDENTE_CONCILIACAO'].includes(l.situacao));
  ceAssert_(invalidas.length===0&&plano.avisos.length===0,
    'Divergência de cadastro, SKU, unidade ou NF; revisar prévia antes de movimentar.');
  ceAssert_(plano.linhas.filter(l=>['COBERTO','COBERTO_PROVISORIO']
    .includes(l.situacao)).every(l=>Number.isInteger(l.linha)&&
    l.linha>=ini&&l.linha<=fim&&Number.isFinite(l.fabrica)&&
    Number.isFinite(l.transporte)&&l.fabrica>=0&&l.transporte>=0),
    'Plano de F/G contém linhas ou saldos inválidos.');
  return {alvo,ss,pedido,ini,fim,plano};
}
function ceSaldosAssistidosPreparar_(c,escolha) {
  const destinos=ceSaldosAssistidosFontes_(c,escolha),aprovados=[],bloqueados=[];
  destinos.forEach(alvo=>{
    try {
      const ctx=ceSaldosAssistidosPlano_(c,alvo),tarefas=ceSaldosLabAlteracoes_(ctx,'ASSISTIDA');
      aprovados.push({ctx,tarefas});
    }catch(e){
      bloqueados.push({fornecedor:alvo.fornecedor,resultado:'BLOQUEADO',
        motivo:String(e&&e.message||e)});
    }
  });
  return {destinos,aprovados,bloqueados};
}
function ceSaldosAssistidosValidarConfirmacao_(req,p) {
  ceSaldosAssistidosPermissao_();
  ceAssert_(req&&req.confirmado===true,'Confirmação humana é obrigatória.');
  ceAssert_(p.destinos.length>0&&p.bloqueados.length===0&&
    p.aprovados.length===p.destinos.length,
    'Uma montagem está bloqueada: nenhuma gravação será iniciada.');
  ceAssert_(typeof req.token==='string'&&req.token===ceSaldosLabToken_(p),
    'Prévia expirada/alterada. Gere nova prévia e confira os saldos.');
  ceAssert_(p.aprovados.reduce((n,x)=>n+x.tarefas.alteracoes.length,0)>0,
    'Nenhuma diferença de saldo F/G a gravar.');
}
function cePainelPreviaSaldosMontagensAssistida(req) {
  return ceLock_(()=>{
    const p=ceSaldosAssistidosPreparar_(ceContexto_(),req&&req.fornecedor||'TODOS');
    return {ambiente:CE_CONFIG.AMBIENTE,perfil:CE_CONFIG.PERFIL_INSTALACAO,
      dadosDeTeste:CE_CONFIG.MODO_TESTES_LIVRES===true,modo:'PREVIA_SEM_GRAVACAO',escritaAutomatica:false,
      fornecedores:p.aprovados.map(({ctx,tarefas})=>({
        fornecedor:ctx.alvo.fornecedor,cobertos:ctx.plano.prontos,
        semCobertura:tarefas.semCobertura,pendencias:tarefas.pendentesConciliacao,
        nfsSemCadastro:ctx.plano.nfsSemCadastro.slice(0,20),
        linhasAAtualizar:tarefas.alteracoes.length,
        fabrica:ctx.plano.fabricaCoberta,transporte:ctx.plano.transporteCoberto,
        exemplos:tarefas.alteracoes.slice(0,8).map(t=>({
          linha:t.linha,antes:t.antes,depois:t.depois}))
      })),
      bloqueados:p.bloqueados,linhasAAtualizar:p.aprovados.reduce((n,x)=>
        n+x.tarefas.alteracoes.length,0),
      token:p.bloqueados.length===0&&p.destinos.length===p.aprovados.length&&
        p.aprovados.some(x=>x.tarefas.alteracoes.length>0)?ceSaldosLabToken_(p):null,
      gravacaoPermitida:CE_CONFIG.GRAVAR_SALDOS_MONTAGENS_ASSISTIDO===true,
      publicacaoComercial:false,dadosAlterados:0};
  });
}
function cePainelSincronizarSaldosMontagensAssistida(req) {
  return ceLock_(()=>{
    const c=ceContexto_(),p=ceSaldosAssistidosPreparar_(c,req&&req.fornecedor||'TODOS');
    ceSaldosAssistidosValidarConfirmacao_(req,p);
    const resultados=[],bloqueados=[];
    p.aprovados.forEach(item=>{
      try {resultados.push(ceSaldosLabAplicar_(item,'PAINEL_MANUAL','ASSISTIDA'));}
      catch(e){bloqueados.push({fornecedor:item.ctx.alvo.fornecedor,
        motivo:String(e&&e.message||e),aviso:'Confira as células F/G antes de repetir.'});}
    });
    return {ambiente:CE_CONFIG.AMBIENTE,perfil:CE_CONFIG.PERFIL_INSTALACAO,
      dadosDeTeste:CE_CONFIG.MODO_TESTES_LIVRES===true,escritaAutomatica:false,publicacaoComercial:false,
      resultado:bloqueados.length?'PARCIAL_OU_BLOQUEADO':'SINCRONIZADO',
      fornecedores:resultados,bloqueados,linhasAtualizadas:resultados.reduce((n,r)=>
        n+r.linhasAtualizadas,0)};
  });
}


/**
 * Ciclo automático F/G nas montagens autorizadas. Somente executa se um gatilho
 * foi explicitamente instalado ou se o ciclo foi invocado manualmente.
 * Reutiliza a mesma validacao estrutural e protecao dos marcadores do painel.
 * Nunca publica diretamente os dados da fila financeira nem altera QTD PEDIR.
 */
function ceSaldosAssistidosSincronizarAutomaticamente_(c) {
  ceSaldosAssistidosPermissao_();
  ceAssert_(CE_CONFIG.SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO===true,
    'Atualizacao automatica F/G exige habilitação explícita.');
  const dadosDeTeste=CE_CONFIG.MODO_TESTES_LIVRES===true;
  const p=ceSaldosAssistidosPreparar_(c,'TODOS'),alteracoes=p.aprovados.reduce(
    (n,x)=>n+x.tarefas.alteracoes.length,0);
  if(p.bloqueados.length||p.destinos.length!==p.aprovados.length)
    return {ambiente:CE_CONFIG.AMBIENTE,dadosDeTeste,resultado:'BLOQUEADO',
      bloqueados:p.bloqueados,linhasAtualizadas:0};
  const nfsSemCadastro=p.aprovados.flatMap(({ctx})=>ctx.plano.nfsSemCadastro.map(nf=>
    ({fornecedor:ctx.alvo.fornecedor,...nf})));
  const pendencias={totalItensNfSemCadastro:nfsSemCadastro.length,
    nfsSemCadastro:nfsSemCadastro.slice(0,20)};
  if(!alteracoes)return {ambiente:CE_CONFIG.AMBIENTE,dadosDeTeste,...pendencias,
    resultado:'SEM_ALTERACOES',linhasAtualizadas:0,bloqueados:[]};
  const resultados=[],bloqueados=[];
  p.aprovados.forEach(item=>{
    try {
      resultados.push(ceSaldosLabAplicar_(item,dadosDeTeste?'GATILHO_F135_TESTE':'GATILHO_F135_PRODUCAO','ASSISTIDA'));
    }catch(e) {
      bloqueados.push({fornecedor:item.ctx.alvo.fornecedor,
        motivo:String(e&&e.message||e),
        aviso:'Falha parcial possivel: conferir F/G antes de novo ciclo.'});
    }
  });
  return {ambiente:CE_CONFIG.AMBIENTE,dadosDeTeste,...pendencias,
    resultado:bloqueados.length?'PARCIAL_OU_BLOQUEADO':'SINCRONIZADO',
    fornecedores:resultados,bloqueados,linhasAtualizadas:resultados.reduce(
      (n,x)=>n+x.linhasAtualizadas,0),publicacaoComercial:false};
}
