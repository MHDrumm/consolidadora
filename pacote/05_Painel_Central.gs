/** Única interface; sem painéis de ensaio, ponte ou liberação isolados. */
function onOpen() {SpreadsheetApp.getUi().createMenu('Consolidadora').addItem('Abrir painel central','abrirPainelCentralConsolidadoraV3').addItem('Verificar integridade','diagnosticarConsolidadoraV3').addToUi();}
function abrirPainelCentralConsolidadoraV3() {ceSS_();SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(ceHtmlPainel_()).setWidth(1250).setHeight(820) ,CE_CONFIG.AMBIENTE==='PRODUCAO'?'Consolidadora — produção assistida':'Consolidadora — ambiente de testes');}
/** Situação VISUAL da NF: faturamento concluído não é recebimento integral.
 * Não soma unidades diferentes; o detalhamento por item permanece em NF - Em Trânsito.
 * Consultas somente leitura, sem novos FAT/REC.
 */
function ceStatusNfPainel_(meta,itens) {
  if(!meta)return 'LEGADO · REIMPORTAR XML';
  if(meta.xml.estado!=='CONCLUIDO')return 'IMPORTAÇÃO PENDENTE';
  if(!itens.length)return 'SEM ITENS NF';
  if(meta.faturamento&&meta.faturamento.estado!=='CONCLUIDO')return 'FATURAMENTO EM PREPARAÇÃO';
  const comRecebimento=itens.some(i=>i.recebido>0),integral=itens.every(i=>i.transito===0);
  if(comRecebimento&&!meta.faturamento)return 'REVISAR · REC SEM FAT';
  if(integral&&meta.faturamento)return 'RECEBIDO INTEGRALMENTE';
  if(comRecebimento) {
    const unidade=itens[0].unidade;
    if(itens.every(i=>i.unidade===unidade)) {
      const recebido=ceSomar_(itens,i=>i.recebido),total=ceSomar_(itens,i=>i.qtd);
      return 'RECEBIMENTO PARCIAL · '+recebido+'/'+total+' '+unidade;
    }
    return 'RECEBIMENTO PARCIAL · CONFERIR ITENS';
  }
  if(!meta.faturamento)return 'EM TRÂNSITO · VINCULAR NO RECEBIMENTO';
  return 'EM TRÂNSITO · AGUARDANDO RECEBIMENTO';
}
function cePrazoSeletores_(ss) {
  const aba=ss.getSheetByName('Configurações');
  const dias=aba && aba.getRange('B2').getValue();
  return Number.isSafeInteger(dias) && dias>=0 ? dias : 30;
}
function cePedidoEncerradoPainel_(c,lote,ultimaMovimentacao,limite) {
  const reg=ceMeta_(lote.obs).registro;
  if(!reg || reg.estado!=='CONCLUIDO' || !(Date.parse(reg.data)<=limite))return false;
  return reg.plano.linhas.length>0 && reg.plano.linhas.every(linha=>{
    if(linha.qtd===0)return true;
    const saldo=c.saldos.idx.get(linha.id);
    return saldo && saldo.fabrica===0 && saldo.transporte===0 && saldo.total===0 &&
      ultimaMovimentacao.get(linha.id)<=limite;
  });
}
function cePainelDados() {
  const c=ceContexto_(),transitosPorChave=new Map();
  const limite=Date.now()-cePrazoSeletores_(c.ss)*86400000;
  const ultimaMovimentacao=new Map(),ultimaBaixa=new Map(),itensPendentes=new Set();
  for(const m of c.movimentos.lista){
    const anterior=ultimaMovimentacao.get(m.pedido);
    ultimaMovimentacao.set(m.pedido,Math.max(anterior===undefined?0:anterior,Date.parse(m.data)));
  }
  for(const r of c.recebimentos.lista){
    const anterior=ultimaBaixa.get(r.chave);
    const data=r.status==='CONCLUÍDO · CEV3'?Date.parse(r.atualizado):NaN;
    ultimaBaixa.set(r.chave,Math.max(anterior===undefined?0:anterior,data));
  }
  for(const linha of c.conferencia.lista){
    if(linha.diferenca!==0 || !['CONFERIDO · CEV3','CONFERIDO TESTE · CEV3'].includes(linha.status))
      itensPendentes.add(linha.item);
  }
  ceTransitoNfs_(c).forEach(item=>{
    if(!transitosPorChave.has(item.chave))transitosPorChave.set(item.chave,[]);
    transitosPorChave.get(item.chave).push(item);
  });
  return {versao:CE_CONFIG.VERSAO,ambiente:CE_CONFIG.AMBIENTE,
    resumo:{lotes:c.lotes.lista.length,pedidos:c.pedidos.lista.filter(p=>ceStatus_(p.status)).length,nfs:c.nfs.lista.length,
      recebimentos:c.recebimentos.lista.filter(r=>ceTxt_(r.id).startsWith('CEV3|')).length,fila:c.fila.lista.filter(r=>ceTxt_(r.id).startsWith('CEV3|')).length},
    lotes:c.lotes.lista.map(l=>({id:l.id,fornecedor:l.fornecedor,numero:l.numeroLoja,status:ceTriagem_(c,l).status,itens:l.itens,oculto:cePedidoEncerradoPainel_(c,l,ultimaMovimentacao,limite)})),
    nfs:c.nfs.lista.map(n=>{
      const itens=transitosPorChave.get(n.chave)||[];
      const status=ceStatusNfPainel_(ceMeta_(n.status).registro,itens);
      const oculto=status==='RECEBIDO INTEGRALMENTE' && ultimaBaixa.get(n.chave)<=limite &&
        n.cobranca==='PARCELAS CONFERIDAS' && itens.every(i=>!itensPendentes.has(i.id));
      return {id:n.chave,numero:n.numero,cnpj:n.cnpj,total:n.total,status,oculto};
    }),
    fila:c.fila.lista.filter(r=>ceTxt_(r.id).startsWith('CEV3|')).map(r=>({numero:r.numero,total:r.total,parcelas:r.parcelas,status:r.status,vencimentos:r.vencimentos})),
    fornecedores:c.fornecedores.lista.map(r=>({nome:r.nome,cnpj:r.cnpj,ativo:r.ativo,fonteAtiva:c.fontes.lista.some(f=>f.cnpj===r.cnpj&&ceNorm_(f.ativo)==='SIM')})),
    fontesSaldos:c.fontes.lista.filter(f=>ceNorm_(f.ativo)==='SIM').map(f=>({id:f.id,nome:f.id})),
    modoTestesLivres:CE_CONFIG.MODO_TESTES_LIVRES===true,
    cicloAutomatico:CE_CONFIG.AUTORIZAR_GATILHO===true,
    xmlAutomatico:CE_CONFIG.IMPORTAR_XMLS_AUTOMATICO===true,
    arquivamentoAutomatico:CE_CONFIG.ARQUIVAR_XMLS_AUTOMATICO===true||CE_CONFIG.MODO_TESTES_LIVRES===true,
    arquivamentoDisponivel:typeof previaArquivamentoXmlMensalV3==='function'};
}
function cePainelDetalhe(d) {
  const c=ceContexto_();
  if(d.tipo==='PEDIDO') {
    const l=c.lotes.idx.get(d.id);ceAssert_(l,'Lote não encontrado.');const rv=c.revisoes.idx.get(l.id)||{},reg=ceMeta_(l.obs).registro;
    const homologado=!!(reg&&reg.estado==='CONCLUIDO'),reservas=homologado?ceReservasFaturamento_(c):null;
    const decisoes=new Map(reg?reg.plano.linhas.map(linha=>[linha.id,linha]):[]);
    return {tipo:'PEDIDO',lote:l.id,fornecedor:l.fornecedor,numero:l.numeroLoja,triagem:ceTriagem_(c,l),oficial:rv.oficial||l.oficial||'',documento:rv.documento||'',responsavel:rv.responsavel||'',aprovado:!!reg,homologado,
      itens:c.itens.lista.filter(i=>i.lote===l.id).map(i=>{
        const decisao=decisoes.get(i.id);
        const item={id:i.id,produto:i.produto,cor:i.nomeCor,codigoHistorico:i.codigoHistorico,unidadeHistorica:i.unidade,qtdHistorica:i.qtd,
          codigo:i.codigoConfirmado||i.codigoHistorico||i.codigoSugerido,unidade:i.unidadeConfirmada||i.unidade,
          qtd:decisao?decisao.qtd:(i.qtdConfirmada||i.qtd),justificativa:decisao?decisao.justificativa:'',resolvido:!!(decisao&&decisao.resolvido)};
        if(homologado&&item.qtd>0){
          const saldo=ceSaldoPedido_(c,i.id);
          item.saldo={fabrica:saldo.fabrica,faturado:saldo.faturado,cancelado:saldo.cancelado,
            cancelavel:ceSaldoCancelavel_(saldo,reservas.get(i.id)||0)};
        }
        return item;
      })};
  }
  ceAssert_(d.tipo==='NF','Seleção desconhecida.');const n=ceRegistroNf_(c,d.id,false),f=n.reg.faturamento;
  // Fonte única para sugestão e seleção manual: somente pedidos com saldo livre
  // para FAT (descontadas reservas de outras NFs), nunca pedidos já esgotados.
  const sugestoes=f?null:ceSugerirVinculosNf_(c,d.id);
  const candidatos=sugestoes?sugestoes.candidatos:[];
  const situacao=ceStatusNfPainel_(n.reg,ceTransitoNfs_(c).filter(i=>i.chave===d.id));
  return {tipo:'NF',chave:d.id,numero:n.nf.numero,cnpj:n.nf.cnpj,total:n.nf.total,cobranca:n.nf.cobranca,candidatos,sugestoes,situacao,
    compraAntiga:CE_COMPRA_SEM_PEDIDO,excedente:CE_EXCEDENTE_SEM_PEDIDO,
    itens:n.itens.map(i=>({id:i.id,codigo:i.codigo,produto:i.produto,qtd:i.qtd,unidade:i.unidade,data:i.data})),
    faturamento:f?{estado:f.estado,documento:f.plano.documento,responsavel:f.plano.responsavel,linhas:f.plano.linhas.map(l=>Object.assign({},l,{recebido:ceRecebido_(c,l.item,l.pedido,''),restante:ceQtd_(l.qtd-ceRecebido_(c,l.item,l.pedido,''))}))}:null};
}
function ceOperacao_(req, confirmar) {
  const operacoes=new Map([
    ['PEDIDO',[cePlanejarPedido_,ceAplicarPedido_]],
    ['CANCELAR_SALDO',[cePlanejarCancelamentoSaldo_,ceAplicarCancelamentoSaldo_]],
    ['CANCELAR_SALDOS',[cePlanejarCancelamentos_,ceAplicarCancelamentos_]],
    ['RECEBIMENTO',[cePlanejarRecebimento_,ceAplicarRecebimento_]],
    ['FLUXO_NF',[cePlanejarFluxoNf_,ceAplicarFluxoNf_]]
  ]);
  const operacao=req&&operacoes.get(req.acao);
  ceAssert_(operacao,'Ação desconhecida.');
  const [planejar,aplicar]=operacao,c=ceContexto_(),p=planejar(c,req.dados);
  if(!confirmar)return ceResultado_(p);
  ceConfirmar_(req.dados,p);
  return aplicar(c,p);
}
function cePreviaOperacao(req) {
  ceAmbiente_();
  return ceOperacao_(req,false);
}
function ceConfirmarOperacao(req) {
  return ceLock_(()=>ceOperacao_(req,true));
}
function ceManutencao(req) {
  ceAssert_(req&&req.confirmado===true,'Confirme a operação.');
  if(req.acao==='INSTALAR_F135')return instalarSincronizacaoAutomaticaF13_5();
  if(req.acao==='REMOVER_F135')return desinstalarSincronizacaoAutomaticaF13_5();
  if(req.acao==='EXECUTAR_F135')return f135SincronizacaoAgendada();
  if(req.acao==='INSTALAR_ARQUIVAMENTO'){
    ceAssert_(typeof instalarGatilhoArquivamentoXmlMensalV3==='function',
      'Instale primeiro o módulo de arquivamento mensal de XML.');
    return instalarGatilhoArquivamentoXmlMensalV3();
  }
  if(req.acao==='REMOVER_ARQUIVAMENTO'){
    ceAssert_(typeof desinstalarGatilhoArquivamentoXmlMensalV3==='function',
      'Instale primeiro o módulo de arquivamento mensal de XML.');
    return desinstalarGatilhoArquivamentoXmlMensalV3();
  }
  if(req.acao==='SINCRONIZAR')
    return CE_CONFIG.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA'?
      ceSincronizarHistoricosManualV3(req.confirmado===true):f135SincronizacaoAgendada();
  return ceLock_(()=>{const c=ceContexto_();
    switch(req.acao){case 'XML':return ceImportarXmls_(c);
      case 'XML_AUTO':return ceImportarXmlsAutomaticamente_(c);
      case 'RETOMAR':return ceRetomar_(c);case 'SALDOS':return ceAtualizarSaldos_(c);case 'TRANSITO':return ceAtualizarTransitoNf_(c);case 'TRIAGEM':ceAtualizarTriagem_(c);return {atualizado:true};
      default:throw new Error('Ação de manutenção desconhecida.');}
  });
}
function cePainelSaldos() {const c=ceContexto_();return Object.assign({},cePreviaSaldos_(c),{transitoNfs:ceTransitoNfs_(c)});}
function ceHtmlPainel_() {
  return String.raw`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{font:14px system-ui,sans-serif;margin:0;background:#f4f6f7;color:#203137}header{padding:19px 24px;background:#143e43;color:#fff;display:flex;justify-content:space-between;align-items:center}h1{font-size:21px;margin:0}header span{font-size:12px;border:1px solid #72a9a4;padding:5px 10px;border-radius:15px}.shell{display:grid;grid-template-columns:165px 1fr;min-height:690px}nav{background:white;padding:18px 10px;border-right:1px solid #dde4e5}nav button{display:block;width:100%;text-align:left;margin-bottom:7px;background:transparent;color:#24494c}nav button.active{background:#dcecea}main{padding:22px;min-width:0}button{border:0;border-radius:7px;padding:10px 14px;cursor:pointer;background:#196f69;color:white;font-weight:600}button.secondary{background:#e3e9eb;color:#25494d}button:disabled{opacity:.45;cursor:wait}h2{font-size:20px;margin:0 0 15px}h3{font-size:15px;margin:16px 0 9px}.card{background:#fff;border:1px solid #dce4e5;border-radius:10px;padding:17px;margin-bottom:15px}.notice{border-left:4px solid #cc9f49;background:#fff8e7;padding:12px 15px;margin-bottom:16px;line-height:1.5}.row{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap}.field{display:flex;flex-direction:column;gap:6px;min-width:150px;flex:1;margin:7px 0}label,.muted{font-size:12px;color:#536a70}input,select,textarea{width:100%;border:1px solid #bdcbce;border-radius:6px;padding:9px;font:inherit;background:#fff}input[type=checkbox]{width:auto}table{border-collapse:collapse;width:100%;font-size:12px}th,td{padding:10px 8px;text-align:left;border-bottom:1px solid #e3e9eb;vertical-align:top}th{background:#eef4f3;font-weight:600}.scroll{overflow:auto}table input{min-width:95px}table select{min-width:145px}.metric{font-size:28px;display:block;color:#196f69}.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px ui-monospace,monospace}.error{color:#a12d32;background:#ffeded}.success{background:#e4f3ed;color:#1a5644}#message{padding:0 22px 18px 187px}#message:empty{padding:0}.actions{margin-top:14px;display:flex;gap:10px;flex-wrap:wrap}a{color:#196f69}.pill{font-size:11px;background:#edf2f2;padding:4px 6px;border-radius:4px}.small{font-size:11px}details{margin:12px 0}
  .somente-vinculo .recebimento-nf,.somente-vinculo .vinculos-nf :is(th,td):nth-child(5){display:none}
  </style></head><body><header><h1>Controle de estoques e recebimentos</h1><span>${CE_CONFIG.MODO_TESTES_LIVRES?'TESTES LIVRES':CE_CONFIG.AMBIENTE==='PRODUCAO'?'PRODUÇÃO ASSISTIDA':'TESTE'} · ${CE_CONFIG.VERSAO}</span></header><div class="shell"><nav id="nav"></nav><main id="main"></main></div><div id="message" role="status" aria-live="polite"></div>
  <script>
  let data=null,page='Resumo',selection=null,preview=null,ultimoResultadoSaldos='',ultimoTokenSaldos='',ultimoTokenAssistido='',ultimoFornecedorAssistido='';
  const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;};
  function add(p,x){p.appendChild(x);return x;}function msg(text,error){const box=$('message');box.textContent='';add(box,el('div',text,error?'card error':'card success'));}
  function setBusy(v){document.querySelectorAll('button,input,select,textarea').forEach(x=>x.disabled=v);if(!v&&$('confirm'))$('confirm').disabled=!preview;if(!v&&$('sincronizarSaldosLab'))$('sincronizarSaldosLab').disabled=!ultimoTokenSaldos;if(!v&&$('sincronizarSaldosAssistido'))$('sincronizarSaldosAssistido').disabled=!ultimoTokenAssistido;}
  function fail(e){setBusy(false);msg(e.message||String(e),true);}
  function invalidate(){preview=null;if($('confirm'))$('confirm').disabled=true;if($('preview'))$('preview').textContent='';}
  function button(p,text,fn,secondary){const b=add(p,el('button',text,secondary?'secondary':''));b.onclick=fn;return b;}
  function field(p,label,value,type){const f=add(p,el('div',undefined,'field'));add(f,el('label',label));const i=add(f,el(type==='textarea'?'textarea':'input'));i.value=value||'';if(type&&type!=='textarea')i.type=type;i.oninput=invalidate;return i;}
  function table(p,headers,rows){const wrap=add(p,el('div',undefined,'scroll')),t=add(wrap,el('table')),h=add(t,el('thead')),tr=add(h,el('tr'));headers.forEach(x=>add(tr,el('th',x)));const body=add(t,el('tbody'));rows.forEach(row=>{const r=add(body,el('tr'));row.forEach(v=>{const td=add(r,el('td'));if(v&&v.nodeType)td.appendChild(v);else td.textContent=v===undefined?'':v;});});return body;}
  function select(items,value){const s=el('select');items.forEach(o=>{const opt=add(s,el('option',o.text));opt.value=o.value;});s.value=value||'';s.onchange=invalidate;return s;}
  function number(v){const i=el('input');i.type='number';i.min='0';i.step='0.000001';i.value=String(v);i.oninput=invalidate;return i;}
  function load(){setBusy(true);google.script.run.withSuccessHandler(r=>{data=r;setBusy(false);render();}).withFailureHandler(fail).cePainelDados();}
  function render(){invalidate();ultimoTokenSaldos='';ultimoTokenAssistido='';const nav=$('nav');nav.textContent='';
    ['Resumo','Pedidos','Notas e recebimentos','Saldos','Financeiro','Diagnósticos'].forEach(p=>{const b=button(nav,p,()=>{page=p;selection=null;render();},true);if(page===p)b.classList.add('active');});
    const root=$('main');root.textContent='';add(root,el('h2',page));add(root,el('div',data&&data.ambiente==='PRODUCAO'?
      data.modoTestesLivres?
      'TESTES LIVRES: todos os registros atuais são de ensaio. Pedidos, XMLs e movimentações têm validação normal; automação só roda depois de instalar o gatilho manualmente. F/G pode ser enviado manualmente ou no ciclo F135, se ativado. Não enviar informações financeiras externamente.':
      'PRODUÇÃO ASSISTIDA. Consulte os acionadores em Diagnósticos. Homologação e recebimento são confirmados no painel.':
      'Ambiente de teste. Aprovações, movimentações e fila financeira ficam na Consolidadora. A publicação comercial permanece bloqueada; a fila financeira é consultada na própria Consolidadora. As montagens de fornecedores só recebem saldos pela sincronização manual LAB explicitamente confirmada.','notice'));
    if(!data)return;
    if(page==='Resumo')summary(root);else if(page==='Pedidos')orders(root);else if(page==='Notas e recebimentos')notes(root);else if(page==='Saldos')balances(root);else if(page==='Financeiro')finance(root);else diagnosis(root);
  }
  function maintenance(a,label){if(!confirm(label+(data&&data.ambiente==='PRODUCAO'?' na produção assistida?':' no ambiente de teste?')))return;setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);msg(JSON.stringify(r,null,2));load();}).withFailureHandler(fail).ceManutencao({acao:a,confirmado:true});}
  function summary(root){const grid=add(root,el('div',undefined,'grid'));Object.entries(data.resumo).forEach(([k,v])=>{const c=add(grid,el('div',undefined,'card'));add(c,el('span',v,'metric'));add(c,el('span',k));});
    const c=add(root,el('div',undefined,'card'));add(c,el('h3','Fornecedores'));table(c,['Fornecedor','CNPJ','Ativo','Fonte de pedidos'],data.fornecedores.map(f=>[f.nome,f.cnpj,f.ativo,f.fonteAtiva?'Configurada':'Ainda não configurada']));add(c,el('p','Novos fornecedores e fontes de pedidos são cadastrados na única aba Fornecedores. A importação prepara os dados; a aprovação continua sendo uma decisão explícita.','muted'));
    const row=add(root,el('div',undefined,'actions'));button(row,'Sincronizar pedidos',()=>maintenance('SINCRONIZAR','Sincronizar históricos'));button(row,'Importar XMLs',()=>maintenance('XML','Importar XMLs e dados de cobrança'),true);
    if(data.xmlAutomatico)button(row,'Importar apenas XMLs novos (agora)',()=>maintenance('XML_AUTO','Conferir e importar automaticamente XMLs novos agora'),true);
    button(row,'Retomar operações',()=>maintenance('RETOMAR','Retomar registros incompletos e conciliar'),true);
  }
  const mostrarEncerrados={PEDIDO:false,NF:false};
  function choose(root,opcoes,kind){
    const label=add(root,el('label')),check=add(label,el('input'));
    check.type='checkbox';check.checked=mostrarEncerrados[kind];
    add(label,el('span','Mostrar também os encerrados'));
    check.onchange=()=>{mostrarEncerrados[kind]=check.checked;selection=null;render();};
    const items=opcoes.filter(o=>!o.oculto||check.checked);
    if(selection&&!items.some(o=>o.value===selection.id))selection=null;
    const s=select([{value:'',text:'Selecione...'}].concat(items),selection&&selection.id);add(root,s);s.onchange=()=>{invalidate();if(!s.value){selection=null;render();return;}setBusy(true);google.script.run.withSuccessHandler(r=>{selection={id:s.value,detail:r};setBusy(false);render();}).withFailureHandler(fail).cePainelDetalhe({tipo:kind,id:s.value});};}
  function operator(root,d){const row=add(root,el('div',undefined,'row'));return {responsavel:field(row,'Responsável',d.responsavel),documento:field(row,'Evidência / documento',d.documento)};}
  function decision(root,acao,builder,mostrarPrevia){const actions=add(root,el('div',undefined,'actions'));button(actions,'1. Gerar prévia',()=>{invalidate();let d;try{d=builder();}catch(e){fail(e);return;}setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);preview={acao,dados:d,token:r.token};if(mostrarPrevia)mostrarPrevia($('preview'),r.previa);else $('preview').textContent=JSON.stringify(r.previa,null,2);$('confirm').disabled=false;}).withFailureHandler(fail).cePreviaOperacao({acao,dados:d});});const b=button(actions,data&&data.ambiente==='PRODUCAO'?'2. Confirmar operação':'2. Confirmar operação de teste',()=>{
      if(!preview||!confirm('Confirmar a operação exibida na prévia?'))return;const req={acao:preview.acao,dados:Object.assign({},preview.dados,{token:preview.token,confirmado:true})};setBusy(true);
      google.script.run.withSuccessHandler(r=>{setBusy(false);invalidate();msg(JSON.stringify(r,null,2));selection=null;load();}).withFailureHandler(fail).ceConfirmarOperacao(req);
    });b.id='confirm';b.disabled=true;const details=add(root,el('details'));add(details,el('summary','Prévia e protocolo'));add(details,el(mostrarPrevia?'div':'pre')).id='preview';details.open=true;
  }
  function cancelarSaldo(c,d){
    add(c,el('h4','Cancelar saldos do pedido'));
    add(c,el('p','Preencha a quantidade nas linhas que deseja cancelar. Deixe as demais em branco.','muted'));
    const camposPorItem=[];
    table(c,['Produto / cor','Código','UM','Pedido','Faturado','Cancelado','Em fábrica','Disponível para cancelar','Quantidade a cancelar'],
      d.itens.map(i=>{
        if(i.qtd===0)return [i.produto+' / '+i.cor,i.codigo,i.unidade,0,0,0,0,0,'Zerado na homologação ('+i.qtdHistorica+' '+i.unidadeHistorica+' solicitadas). '+i.justificativa];
        let quantidade='—';
        if(i.saldo.cancelavel>0){
          const rotulo=i.codigo+' · '+i.produto+' / '+i.cor;
          quantidade=number('');
          quantidade.max=String(i.saldo.cancelavel);
          quantidade.setAttribute('aria-label','Quantidade a cancelar: '+rotulo);
          camposPorItem.push({pedido:i.id,rotulo,quantidade});
        }
        return [i.produto+' / '+i.cor,i.codigo,i.unidade,i.qtd,i.saldo.faturado,
          i.saldo.cancelado,i.saldo.fabrica,i.saldo.cancelavel,quantidade];
      }));
    if(!camposPorItem.length){add(c,el('p','Nenhum item tem saldo disponível para cancelar.','notice'));return;}
    const campos=add(c,el('div',undefined,'row'));
    const responsavel=field(campos,'Responsável','');
    const documento=field(campos,'Referência da confirmação do fornecedor','');
    const motivo=field(c,'Motivo do cancelamento','','textarea');
    add(c,el('p','O responsável, a referência e o motivo valem para todas as linhas selecionadas.','muted'));
    decision(c,'CANCELAR_SALDOS',()=>{
      const itens=[];
      for(const {pedido,rotulo,quantidade} of camposPorItem){
        if(quantidade.validity.badInput)throw Error('Confira as quantidades preenchidas.');
        const qtd=Number(quantidade.value);
        if(qtd===0)continue;
        if(!quantidade.validity.valid)throw Error('Confira a quantidade de '+rotulo+'.');
        itens.push({pedido,quantidade:qtd});
      }
      if(!itens.length)throw Error('Informe pelo menos uma quantidade a cancelar.');
      return {lote:d.lote,itens,responsavel:responsavel.value,documento:documento.value,motivo:motivo.value};
    },(root,previa)=>{
      add(root,el('p',previa.itens.length+' item(ns) · Referência '+previa.documento));
      table(root,['Código','Produto','UM','A cancelar','Disponível antes','Disponível depois'],
        previa.itens.map(i=>[i.codigo,i.produto,i.unidade,i.quantidade,i.antes.disponivel,i.depois.disponivel]));
    });
  }
  function orders(root){
    const acoes=add(root,el('div',undefined,'actions'));
    button(acoes,'Atualizar situação das homologações',()=>maintenance('TRIAGEM','Revisar e corrigir situação dos pedidos já homologados'),true);
    button(acoes,'Conferir / enviar saldos aos Pedidos',()=>{page='Saldos';selection=null;render();},true);
    choose(root,data.lotes.map(l=>({value:l.id,oculto:l.oculto,text:(l.numero||l.id)+' · '+l.fornecedor+' · '+l.status})),'PEDIDO');
    if(!selection||selection.detail.tipo!=='PEDIDO')return;const d=selection.detail,c=add(root,el('div',undefined,'card'));add(c,el('h3',d.fornecedor+' · '+(d.numero||'sem número')));add(c,el('p',d.triagem.status,'pill'));if(d.triagem.motivos.length)add(c,el('p',d.triagem.motivos.join(' · '),'muted'));
    if(d.homologado){cancelarSaldo(c,d);return;}
    if(d.aprovado){add(c,el('p','Existe uma decisão em preparação. Use Retomar operações para concluir a aprovação.','notice'));return;}
    const op=operator(c,d),oficial=field(c,'Número oficial do fornecedor',d.oficial),inputs=[];
    table(c,['Produto / cor','Histórico','Código confirmado','UM','Quantidade','Resolução de divergência','Justificativa'],d.itens.map(i=>{
      const cod=el('input');cod.value=i.codigo||'';cod.oninput=invalidate;const um=el('input');um.value=i.unidade||'';um.oninput=invalidate;const q=number(i.qtd),ck=el('input');ck.type='checkbox';ck.onchange=invalidate;const j=el('input');j.placeholder='Obrigatória se houver diferença';j.oninput=invalidate;
      inputs.push({id:i.id,cod,um,q,ck,j});return [i.produto+' / '+i.cor,(i.codigoHistorico||'sem código')+' · '+(i.unidadeHistorica||'sem UM')+' · '+i.qtdHistorica,cod,um,q,ck,j];
    }));
    decision(c,'PEDIDO',()=>({lote:d.lote,oficial:oficial.value,responsavel:op.responsavel.value,documento:op.documento.value,itens:inputs.map(x=>({id:x.id,codigo:x.cod.value,unidade:x.um.value,qtd:x.q.value===''?null:Number(x.q.value),resolvido:x.ck.checked,justificativa:x.j.value}))}));
  }
  function notes(root){choose(root,data.nfs.map(n=>({value:n.id,oculto:n.oculto,text:'NF '+n.numero+' · '+n.cnpj+' · '+n.status})),'NF');
    if(!selection||selection.detail.tipo!=='NF')return;const d=selection.detail,c=add(root,el('div',undefined,'card'));add(c,el('h3','NF '+d.numero+' · R$ '+Number(d.total).toFixed(2)));add(c,el('p',d.cobranca,'muted'));add(c,el('p','Situação da NF: '+d.situacao,'pill'));const op=operator(c,{responsavel:'',documento:''});
    const nomeDestino=pedido=>pedido===d.compraAntiga?'Compra antiga sem pedido':pedido===d.excedente?'Excedente sem pedido':
      d.candidatos.find(p=>p.id===pedido)?.numero||pedido.split('|').slice(-2).join(' / ');
    if(!d.faturamento){
      const sugestoes=new Map((d.sugestoes&&d.sugestoes.itens||[]).map(x=>[x.item,x]));
      add(c,el('p','A NF já consta em trânsito desde a importação. Escolha a operação de acordo com a chegada da mercadoria.','muted'));
      const modo=select([{value:'RECEBIDO_JUNTO',text:'Vincular e registrar recebimento'},
        {value:'EM_TRANSITO',text:'Vincular NF sem recebimento'}],'RECEBIDO_JUNTO');
      const rotuloModo=add(c,el('label','Operação da NF'));
      rotuloModo.htmlFor=modo.id='modoNf';
      add(c,modo);
      const opcoesRecebimento=add(c,el('div',undefined,'recebimento-nf'));
      const referencia=field(opcoesRecebimento,'Referência única do recebimento físico','');
      // Além do código/UM, a NF deve ser posterior ao pedido. O servidor já excluiu
      // quantidades FAT/reservadas e pedidos sem saldo disponível.
      const options=i=>[{value:'',text:'Selecione o destino'},
        {value:d.compraAntiga,text:'Sem pedido · compra antiga'},
        {value:d.excedente,text:'Excedente sem pedido'}].concat(
        d.candidatos.filter(p=>p.codigo===i.codigo&&p.unidade===i.unidade&&
          String(p.data).slice(0,10)<=String(i.data).slice(0,10))
          .map(p=>({value:p.id,text:p.numero+' · '+p.codigo+' · '+p.disponivel+' '+p.unidade+' disponíveis'}))),inputs=[];
      const body=table(c,['Item NF','Quantidade NF','Destino','Quantidade neste destino','Recebido agora',''],[]);
      body.parentNode.className='vinculos-nf';
      const numero=value=>Math.round(value*1e6)/1e6;
      function addLink(i,q,pedido,rec=q,apos) {
        const tr=el('tr'),destinos=options(i);
        if(apos)apos.after(tr);else add(body,tr);
        const sel=select(destinos,pedido||''),qty=number(q),recebido=number(rec);
        const entry={item:i.id,sel,qty,recebido,active:true,temPedido:destinos.length>3};
        inputs.push(entry);
        [i.produto+' · '+i.codigo,i.qtd+' '+i.unidade,sel,qty,recebido].forEach(v=>{const td=add(tr,el('td'));v&&v.nodeType?td.appendChild(v):td.textContent=v;});
        sel.options[1].hidden=modo.value==='EM_TRANSITO';
        const td=add(tr,el('td'));button(td,'Dividir',()=>{
          const distribuido=inputs.filter(x=>x.active&&x.item===i.id).reduce((s,x)=>s+Number(x.qty.value),0);
          const restante=Math.max(0,numero(i.qtd-distribuido));
          addLink(i,restante,'',restante,tr);invalidate();
        },true);
        button(td,'Remover',()=>{entry.active=false;tr.remove();invalidate();},true);
        sel.onchange=()=>{
          if(sel.value===d.compraAntiga)recebido.value='';
          const escolhido=d.candidatos.find(p=>p.id===sel.value);
          if(escolhido){
            const usado=inputs.filter(x=>x!==entry&&x.active&&x.sel.value===sel.value)
              .reduce((s,x)=>s+Number(x.qty.value),0);
            const disponivel=numero(escolhido.disponivel-usado),valor=Number(qty.value);
            if(disponivel>0&&valor>disponivel){
              const recebidoAntes=Number(recebido.value);
              qty.value=String(disponivel);
              recebido.value=String(Math.min(recebidoAntes,disponivel));
              addLink(i,numero(valor-disponivel),'',Math.max(0,numero(recebidoAntes-disponivel)),tr);
            }
          }
          invalidate();
        };
        recebido.oninput=invalidate;qty.oninput=invalidate;
        return tr;
      }
      d.itens.forEach(i=>{
        const sug=sugestoes.get(i.id);
        if(sug?.estado==='PARCIAL'){
          const linha=addLink(i,sug.qtd,sug.pedido),restante=numero(i.qtd-sug.qtd);
          addLink(i,restante,'',restante,linha);
        }else addLink(i,i.qtd,sug?.estado==='UNICO'?sug.pedido:'');
        if(sug&&sug.estado!=='UNICO')add(c,el('p',i.produto+': '+sug.motivo,'notice'));
      });
      modo.onchange=()=>{
        const soVinculo=modo.value==='EM_TRANSITO';
        c.className=soVinculo?'card somente-vinculo':'card';
        inputs.forEach(({sel})=>{sel.options[1].hidden=soVinculo;if(soVinculo&&sel.value===d.compraAntiga)sel.value='';});
        invalidate();
      };
      const compraAntiga=add(c,el('div',undefined,'recebimento-nf'));
      button(compraAntiga,'Marcar linhas sem vínculo como compra antiga',()=>{
        inputs.filter(x=>x.active&&!x.sel.value&&!x.temPedido&&!sugestoes.get(x.item)?.unidadeDivergente).forEach(x=>{x.sel.value=d.compraAntiga;x.recebido.value='';});
        invalidate();
      },true);
      add(compraAntiga,el('p','A marcação em lote deixa de fora linhas com divergência de unidade. Use Compra antiga apenas para itens sem pedido recuperável.','muted'));
      const check=add(c,el('label')),fiscal=add(check,el('input'));fiscal.type='checkbox';fiscal.id='situacaoFiscalConferida';fiscal.onchange=invalidate;
      add(check,el('span',' Conferi o documento e a situação fiscal quando aplicável. O sistema não consulta a SEFAZ; dados fictícios são apenas de TESTE.'));

      add(c,el('p','Use Excedente sem pedido na linha da quantidade enviada a mais. Some todas as linhas de cada item para conferir com a quantidade da NF.','muted'));
      decision(c,'FLUXO_NF',()=>{
        const ativos=inputs.filter(x=>x.active);
        const dados={chave:d.chave,modo:modo.value,responsavel:op.responsavel.value,documento:op.documento.value,
          situacaoFiscalConferida:fiscal.checked,
          vinculos:ativos.map(x=>({item:x.item,pedido:x.sel.value,qtd:Number(x.qty.value)}))};
        if(modo.value==='EM_TRANSITO')return dados;
        return {...dados,referencia:referencia.value,
          compraAntigaSemPedido:ativos.some(x=>x.sel.value===d.compraAntiga),
          recebimentos:ativos.map(x=>({item:x.item,pedido:x.sel.value,qtd:Number(x.recebido.value)}))};
      },(root,previa)=>{
        const linhas=previa.faturamento.linhas;
        if(!linhas.some(l=>l.pedido===d.excedente)){add(root,el('pre',JSON.stringify(previa,null,2)));return;}
        const itens=new Map(d.itens.map(i=>[i.id,i])),rec=new Map((previa.recebimento?.linhas||[])
          .map(l=>[l.item+'|'+l.pedido,l.qtd]));
        add(root,el('p',previa.faturamento.responsavel+' · '+previa.faturamento.documento));
        table(root,['Item NF','Destino','Quantidade','Recebido agora'],
          linhas.map(l=>{const i=itens.get(l.item);return [i.produto+' · '+i.codigo,nomeDestino(l.pedido),
            l.qtd+' '+i.unidade,previa.recebimento?(rec.get(l.item+'|'+l.pedido)||0)+' '+i.unidade:'—'];}));
      });
    }else{add(c,el('p','Faturamento: '+d.faturamento.estado,'pill'));if(d.faturamento.estado!=='CONCLUIDO'){add(c,el('p','Use Retomar operações para concluir o faturamento.','notice'));return;}
      if(d.faturamento.linhas.every(l=>l.restante===0)) {
        add(c,el('p','Recebimento integral concluído. Esta NF não possui saldo em trânsito para baixar.','notice'));
        if(d.faturamento.linhas.some(l=>l.pedido===d.excedente))
          table(c,['Item','Destino','Faturado','Recebido'],d.faturamento.linhas.map(l=>
            [d.itens.find(i=>i.id===l.item).produto,nomeDestino(l.pedido),l.qtd,l.recebido]));
        return;
      }
      const ref=field(c,'Referência única do recebimento (ex.: REC-001)',''),inputs=[];
      table(c,['Item','Destino','Faturado','Recebido','Em transporte','Recebido agora'],d.faturamento.linhas.map(l=>{const i=d.itens.find(i=>i.id===l.item),q=number(l.restante);inputs.push({l,q});return [i.produto,nomeDestino(l.pedido),l.qtd,l.recebido,l.restante,q];}));
      decision(c,'RECEBIMENTO',()=>({chave:d.chave,referencia:ref.value,responsavel:op.responsavel.value,documento:op.documento.value,linhas:inputs.map(x=>({item:x.l.item,pedido:x.l.pedido,qtd:Number(x.q.value)})).filter(x=>x.qtd!==0)}));
    }
  }
  function balances(root){
    const actions=add(root,el('div',undefined,'actions'));
    button(actions,'Recalcular saldos internos por pedido',()=>maintenance('SALDOS','Recalcular saldos derivados de pedidos e FAT/REC'),true);
    if(data&&data.ambiente==='PRODUCAO'){
      const assistido=add(root,el('div',undefined,'card'));
      add(assistido,el('h3','Saldos da Consolidadora → montagens de Pedidos (F/G)'));
      add(assistido,el('p',(data.modoTestesLivres?'Sincronização de teste. ':'')+'A atualização manual grava Saldo Fábrica e Em Transporte (F/G) nas montagens autorizadas. Gere a prévia e confira as quantidades antes de confirmar.','notice'));
      const opcoes=[{value:'TODOS',text:'Todos os fornecedores ativos'}].concat((data.fontesSaldos||[]).map(f=>({value:f.id,text:f.nome})));
      const fonte=select(opcoes,'TODOS');
      add(assistido,el('p','Selecione os fornecedores cujos saldos serão enviados para as respectivas abas Pedido.','muted'));add(assistido,fonte);
      fonte.onchange=()=>{ultimoTokenAssistido='';ultimoFornecedorAssistido='';if($('sincronizarSaldosAssistido'))$('sincronizarSaldosAssistido').disabled=true;};
      const controles=add(assistido,el('div',undefined,'actions'));
      button(controles,'1. Gerar prévia de cobertura e envio F/G',()=>{
        ultimoTokenAssistido='';ultimoFornecedorAssistido='';
        const target=$('publicacaoPrevia');target.textContent='Validando os fornecedores, códigos e alterações das colunas F/G...';
        setBusy(true);
        google.script.run.withSuccessHandler(r=>{
          ultimoTokenAssistido=r.token||'';
          ultimoFornecedorAssistido=ultimoTokenAssistido?fonte.value:'';
          ultimoResultadoSaldos=JSON.stringify(r,null,2);target.textContent=ultimoResultadoSaldos;
          setBusy(false);
          if(r.bloqueados.length)msg('Há montagens bloqueadas. Consulte os motivos na prévia.',true);
          else if(!ultimoTokenAssistido)msg('A prévia encontrou zero alterações F/G para gravar.');
        }).withFailureHandler(e=>{ultimoTokenAssistido='';target.textContent='';fail(e);})
          .cePainelPreviaSaldosMontagensAssistida({fornecedor:fonte.value});
      });
      const b=button(controles,'2. Atualizar F/G nas montagens de Pedidos',()=>{
        if(!ultimoTokenAssistido||!ultimoFornecedorAssistido||fonte.value!==ultimoFornecedorAssistido){
          msg('Gere nova prévia do fornecedor escolhido antes de confirmar.',true);return;
        }
        if(!confirm('Confirmar a gravação '+(data.modoTestesLivres?'de teste ':'')+'em F/G das montagens selecionadas?'))return;
        const token=ultimoTokenAssistido,fornecedor=ultimoFornecedorAssistido;
        ultimoTokenAssistido='';ultimoFornecedorAssistido='';
        setBusy(true);
        google.script.run.withSuccessHandler(r=>{
          ultimoResultadoSaldos=JSON.stringify(r,null,2);
          setBusy(false);msg(ultimoResultadoSaldos,r.resultado!=='SINCRONIZADO');load();
        }).withFailureHandler(fail).cePainelSincronizarSaldosMontagensAssistida({
          confirmado:true,token,fornecedor});
      });
      b.id='sincronizarSaldosAssistido';b.disabled=true;
    }
    if(data&&data.ambiente!=='PRODUCAO'){
    button(actions,'Prévia de saldos — fornecedores autorizados (TESTE)',()=>{
      ultimoTokenSaldos='';
      const target=$('publicacaoPrevia');target.textContent='Conferindo todos os destinos de sincronização autorizados em TESTE...';
      setBusy(true);
      google.script.run.withSuccessHandler(r=>{
        ultimoTokenSaldos=r.resultado==='PREVIA_OK'&&r.gravacaoLabHabilitada===true&&r.token?r.token:'';
        ultimoResultadoSaldos=JSON.stringify(r,null,2);target.textContent=ultimoResultadoSaldos;
        setBusy(false);
        if(!ultimoTokenSaldos)msg('Prévia sem autorização de escrita. Verifique os fornecedores bloqueados ou a configuração LAB.',true);
      })
        .withFailureHandler(e=>{ultimoTokenSaldos='';target.textContent='';fail(e);})
        .cePainelPreviaSincronizacaoSaldosTeste();
    },true);
    const sincronizar=button(actions,'Sincronizar saldos LAB (F/G) — TESTE',()=>{
      if(!ultimoTokenSaldos){msg('Execute a prévia de saldos LAB antes de confirmar.',true);return;}
      if(!confirm('Gravar somente os saldos F/G das montagens autorizadas em TESTE? A publicação comercial continuará bloqueada; a fila financeira não envia dados.'))return;
      const token=ultimoTokenSaldos;ultimoTokenSaldos='';setBusy(true);
      google.script.run.withSuccessHandler(r=>{
        ultimoResultadoSaldos=JSON.stringify(r,null,2);setBusy(false);
        msg(ultimoResultadoSaldos,r.resultado!=='SINCRONIZADO');load();
      }).withFailureHandler(fail).cePainelSincronizarSaldosTeste({confirmado:true,token});
    });
    sincronizar.id='sincronizarSaldosLab';sincronizar.disabled=!ultimoTokenSaldos;
    } // Controles exclusivos do LAB; nao exibidos na producao.
    button(actions,'Copiar último JSON da prévia',()=>{
      if(!ultimoResultadoSaldos){msg('Nenhuma prévia foi executada neste painel ainda.',true);return;}
      const temp=add(document.body,el('textarea'));temp.value=ultimoResultadoSaldos;
      temp.style.position='fixed';temp.style.left='-9999px';temp.select();
      let ok=false;try{ok=document.execCommand('copy');}catch(e){ok=false;}finally{temp.remove();}
      if(ok)msg('Retorno copiado para a área de transferência.');
      else msg('Não foi possível copiar automaticamente. Selecione o texto no campo de resultado.',true);
    },true);
    add(root,el('pre',ultimoResultadoSaldos)).id='publicacaoPrevia';
    const area=add(root,el('div',undefined,'card'));add(area,el('p','Calculando saldos...','muted'));setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);area.textContent='';
    add(area,el('h3','Trânsito por NF — automático desde a importação'));
    add(area,el('p','Não depende de vínculo com pedido. O recebimento físico baixa este trânsito. Não some esta visão ao trânsito por pedido: representam a mesma mercadoria.','muted'));
    table(area,['NF','CNPJ','Código','Unidade','Qtd NF','Recebido','Em trânsito','Situação'],(r.transitoNfs||[]).map(t=>[t.numero,t.cnpj,t.codigo,t.unidade,t.qtd,t.recebido,t.transito,t.situacao]));
    add(area,el('h3','Saldos por pedido homologado'));
    add(area,el('p',r.motivo,'notice'));table(area,['CNPJ','Código','Unidade','Na fábrica','Em transporte'],r.saldos.map(s=>[s.cnpj,s.codigo,s.unidade,s.fabrica,s.transporte]));
  }).withFailureHandler(fail).cePainelSaldos();}
  function finance(root){const c=add(root,el('div',undefined,'card'));add(c,el('p','A importação do XML já prepara a fila financeira, independentemente do recebimento físico. Cobranças sem parcelas completas ou com divergências ficam pendentes de conferência; a consulta pela outra planilha acontece diretamente na fila, sem envio desta Consolidadora. Valores de unidades diferentes não são somados para estoque.','muted'));table(c,['NF','Total R$','Parcelas','Situação','Vencimentos'],data.fila.map(f=>[f.numero,Number(f.total).toFixed(2),f.parcelas,f.status,f.vencimentos]));}
  function diagnosis(root){const c=add(root,el('div',undefined,'card'));add(c,el('p','O diagnóstico lê as tabelas e confere rastreabilidade. Os testes internos usam dados em memória.','muted'));
    button(c,'Verificar integridade',()=>{setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);$('diag').textContent=JSON.stringify(r,null,2);}).withFailureHandler(fail).diagnosticarConsolidadoraV3();});
    button(c,'Executar testes internos',()=>{setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);$('diag').textContent=JSON.stringify(r,null,2);}).withFailureHandler(fail).testarRegrasConsolidadoraV3();},true);
    add(c,el('pre')).id='diag';
    if(data.cicloAutomatico){
      const a=add(root,el('div',undefined,'card'));add(a,el('h3','Controle de automações'));
      add(a,el('p','Instalar gatilho habilita ciclos periódicos de pedidos, XMLs novos e atualização F/G. Nenhuma automação é instalada por apenas atualizar o código. Você pode testar o mesmo ciclo imediatamente pelo botão abaixo, ou desinstalá-lo depois.','notice'));
      const controls=add(a,el('div',undefined,'actions'));
      button(controls,'Executar ciclo completo F135 agora',()=>maintenance('EXECUTAR_F135','Executar agora a sincronização de pedidos, XMLs novos e saldos F/G'),true);
      button(controls,'Instalar gatilho automático F135',()=>maintenance('INSTALAR_F135','INSTALAR gatilho a cada 15 minutos'),true);
      button(controls,'Desinstalar gatilho F135',()=>maintenance('REMOVER_F135','REMOVER gatilho automático'),true);
    }
    if(data.arquivamentoDisponivel){
        const area=add(root,el('div',undefined,'card'));add(area,el('h3','Arquivamento mensal de XML'));
        add(area,el('p','Esta função movimenta arquivos do Drive somente após a prévia e confirmação, sem apagar o XML. Para executar, use o token retornado na prévia.','notice'));
        const arquivarToken=field(area,'Token da prévia de arquivamento','');
        const acts=add(area,el('div',undefined,'actions'));
        button(acts,'Gerar prévia de arquivamento',()=>{setBusy(true);
          google.script.run.withSuccessHandler(r=>{setBusy(false);
            arquivarToken.value=r.token||'';
            $('diag').textContent=JSON.stringify({
              competenciaAtual:r.competenciaAtual,aptos:r.aptos,
              duplicadosParaArquivar:r.duplicadosParaArquivar,
              planejados:r.planejados,analises:r.analises,token:r.token
            },null,2);
          }).withFailureHandler(fail).previaArquivamentoXmlMensalV3();
        },true);
        button(acts,'Confirmar arquivamento manual',()=>{
          if(!arquivarToken.value||!confirm('Mover os XMLs listados na prévia para as pastas mensais?'))return;
          setBusy(true);
          google.script.run.withSuccessHandler(r=>{setBusy(false);msg(JSON.stringify(r,null,2));load();})
            .withFailureHandler(fail).confirmarArquivamentoXmlMensalV3({confirmado:true,token:arquivarToken.value});
        },true);
        if(data.arquivamentoAutomatico)button(acts,'Instalar gatilho mensal XML',()=>maintenance('INSTALAR_ARQUIVAMENTO','INSTALAR arquivamento mensal automático'),true);
        button(acts,'Desinstalar gatilho mensal XML',()=>maintenance('REMOVER_ARQUIVAMENTO','REMOVER arquivamento mensal automático'),true);
    }
    const row=add(root,el('div',undefined,'actions'));
    button(row,'Atualizar visão de trânsito NF',()=>maintenance('TRANSITO','Atualizar trânsito das notas já importadas'),true);
  }

  load();
  </script></body></html>`;
}
