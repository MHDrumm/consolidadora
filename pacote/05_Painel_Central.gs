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
function cePainelDados() {
  const c=ceContexto_(),transitosPorChave=new Map();
  ceTransitoNfs_(c).forEach(item=>{
    if(!transitosPorChave.has(item.chave))transitosPorChave.set(item.chave,[]);
    transitosPorChave.get(item.chave).push(item);
  });
  return {versao:CE_CONFIG.VERSAO,ambiente:CE_CONFIG.AMBIENTE,
    resumo:{lotes:c.lotes.lista.length,pedidos:c.pedidos.lista.filter(p=>ceStatus_(p.status)).length,nfs:c.nfs.lista.length,
      recebimentos:c.recebimentos.lista.filter(r=>ceTxt_(r.id).startsWith('CEV3|')).length,fila:c.fila.lista.filter(r=>ceTxt_(r.id).startsWith('CEV3|')).length},
    lotes:c.lotes.lista.map(l=>({id:l.id,fornecedor:l.fornecedor,numero:l.numeroLoja,status:ceTriagem_(c,l).status,itens:l.itens})),
    nfs:c.nfs.lista.map(n=>{const m=ceMeta_(n.status).registro;return {id:n.chave,numero:n.numero,cnpj:n.cnpj,total:n.total,status:ceStatusNfPainel_(m,transitosPorChave.get(n.chave)||[])};}),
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
    return {tipo:'PEDIDO',lote:l.id,fornecedor:l.fornecedor,numero:l.numeroLoja,triagem:ceTriagem_(c,l),oficial:rv.oficial||l.oficial||'',documento:rv.documento||'',responsavel:rv.responsavel||'',aprovado:!!reg,homologado,
      itens:c.itens.lista.filter(i=>i.lote===l.id).map(i=>{
        const item={id:i.id,produto:i.produto,cor:i.nomeCor,codigoHistorico:i.codigoHistorico,unidadeHistorica:i.unidade,qtdHistorica:i.qtd,
          codigo:i.codigoConfirmado||i.codigoHistorico||i.codigoSugerido,unidade:i.unidadeConfirmada||i.unidade,
          qtd:i.qtdConfirmada||i.qtd,justificativa:'',resolvido:false};
        if(homologado){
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
  return {tipo:'NF',chave:d.id,numero:n.nf.numero,cnpj:n.nf.cnpj,total:n.nf.total,cobranca:n.nf.cobranca,candidatos,sugestoes,situacao,compraAntiga:CE_COMPRA_SEM_PEDIDO,
    itens:n.itens.map(i=>({id:i.id,codigo:i.codigo,produto:i.produto,qtd:i.qtd,unidade:i.unidade,data:i.data})),
    faturamento:f?{estado:f.estado,documento:f.plano.documento,responsavel:f.plano.responsavel,linhas:f.plano.linhas.map(l=>Object.assign({},l,{recebido:ceRecebido_(c,l.item,l.pedido,''),restante:ceQtd_(l.qtd-ceRecebido_(c,l.item,l.pedido,''))}))}:null};
}
function ceOperacao_(req, confirmar) {
  const operacoes=new Map([
    ['PEDIDO',[cePlanejarPedido_,ceAplicarPedido_]],
    ['CANCELAR_SALDO',[cePlanejarCancelamentoSaldo_,ceAplicarCancelamentoSaldo_]],
    ['FATURAMENTO',[cePlanejarFaturamento_,ceAplicarFaturamento_]],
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
      'Instale primeiro o módulo opcional de arquivamento.');
    return instalarGatilhoArquivamentoXmlMensalV3();
  }
  if(req.acao==='REMOVER_ARQUIVAMENTO'){
    ceAssert_(typeof desinstalarGatilhoArquivamentoXmlMensalV3==='function',
      'Instale primeiro o módulo opcional de arquivamento.');
    return desinstalarGatilhoArquivamentoXmlMensalV3();
  }
  if(req.acao==='SINCRONIZAR')
    return ['PRE_PRODUCAO','PRODUCAO_ASSISTIDA'].includes(CE_CONFIG.PERFIL_INSTALACAO)?
      ceSincronizarHistoricosManualV3(req.confirmado===true):f135SincronizacaoAgendada();
  return ceLock_(()=>{const c=ceContexto_();
    switch(req.acao){case 'XML':return ceImportarXmls_(c,true);
      case 'XML_AUTO':return ceImportarXmlsAutomaticamente_(c);
      case 'RETOMAR':return ceRetomar_(c);case 'SALDOS':return ceAtualizarSaldos_(c);case 'TRANSITO':return ceAtualizarTransitoNf_(c);case 'TRIAGEM':ceAtualizarTriagem_(c);return {atualizado:true};
      default:throw new Error('Ação de manutenção desconhecida.');}
  });
}
function cePainelSaldos() {const c=ceContexto_();return Object.assign({},cePreviaSaldos_(c),{transitoNfs:ceTransitoNfs_(c)});}
function ceHtmlPainel_() {
  return String.raw`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{font:14px system-ui,sans-serif;margin:0;background:#f4f6f7;color:#203137}header{padding:19px 24px;background:#143e43;color:#fff;display:flex;justify-content:space-between;align-items:center}h1{font-size:21px;margin:0}header span{font-size:12px;border:1px solid #72a9a4;padding:5px 10px;border-radius:15px}.shell{display:grid;grid-template-columns:165px 1fr;min-height:690px}nav{background:white;padding:18px 10px;border-right:1px solid #dde4e5}nav button{display:block;width:100%;text-align:left;margin-bottom:7px;background:transparent;color:#24494c}nav button.active{background:#dcecea}main{padding:22px;min-width:0}button{border:0;border-radius:7px;padding:10px 14px;cursor:pointer;background:#196f69;color:white;font-weight:600}button.secondary{background:#e3e9eb;color:#25494d}button:disabled{opacity:.45;cursor:wait}h2{font-size:20px;margin:0 0 15px}h3{font-size:15px;margin:16px 0 9px}.card{background:#fff;border:1px solid #dce4e5;border-radius:10px;padding:17px;margin-bottom:15px}.notice{border-left:4px solid #cc9f49;background:#fff8e7;padding:12px 15px;margin-bottom:16px;line-height:1.5}.row{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap}.field{display:flex;flex-direction:column;gap:6px;min-width:150px;flex:1;margin:7px 0}label,.muted{font-size:12px;color:#536a70}input,select,textarea{width:100%;border:1px solid #bdcbce;border-radius:6px;padding:9px;font:inherit;background:#fff}input[type=checkbox]{width:auto}table{border-collapse:collapse;width:100%;font-size:12px}th,td{padding:10px 8px;text-align:left;border-bottom:1px solid #e3e9eb;vertical-align:top}th{background:#eef4f3;font-weight:600}.scroll{overflow:auto}table input{min-width:95px}table select{min-width:145px}.metric{font-size:28px;display:block;color:#196f69}.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px ui-monospace,monospace}.error{color:#a12d32;background:#ffeded}.success{background:#e4f3ed;color:#1a5644}#message{padding:0 22px 18px 187px}#message:empty{padding:0}.actions{margin-top:14px;display:flex;gap:10px;flex-wrap:wrap}a{color:#196f69}.pill{font-size:11px;background:#edf2f2;padding:4px 6px;border-radius:4px}.small{font-size:11px}details{margin:12px 0}
  </style></head><body><header><h1>Controle de estoques e recebimentos</h1><span>${CE_CONFIG.MODO_TESTES_LIVRES?'TESTES LIVRES':CE_CONFIG.AMBIENTE==='PRODUCAO'?'PRODUÇÃO ASSISTIDA':'TESTE'} · ${CE_CONFIG.VERSAO}</span></header><div class="shell"><nav id="nav"></nav><main id="main"></main></div><div id="message" role="status" aria-live="polite"></div>
  <script>
  let data=null,page='Resumo',selection=null,preview=null,build=null,action='',busy=false,ultimoResultadoSaldos='',ultimoTokenSaldos='',ultimoTokenAssistido='',ultimoFornecedorAssistido='';
  const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;};
  function add(p,x){p.appendChild(x);return x;}function msg(text,error){const box=$('message');box.textContent='';add(box,el('div',text,error?'card error':'card success'));}
  function setBusy(v){busy=v;document.querySelectorAll('button,input,select,textarea').forEach(x=>x.disabled=v);if(!v&&$('confirm'))$('confirm').disabled=!preview;if(!v&&$('sincronizarSaldosLab'))$('sincronizarSaldosLab').disabled=!ultimoTokenSaldos;if(!v&&$('sincronizarSaldosAssistido'))$('sincronizarSaldosAssistido').disabled=!ultimoTokenAssistido;}
  function fail(e){setBusy(false);msg(e.message||String(e),true);}
  function invalidate(){preview=null;if($('confirm'))$('confirm').disabled=true;if($('preview'))$('preview').textContent='';}
  function button(p,text,fn,secondary){const b=add(p,el('button',text,secondary?'secondary':''));b.onclick=fn;return b;}
  function field(p,label,value,type){const f=add(p,el('div',undefined,'field'));add(f,el('label',label));const i=add(f,el(type==='textarea'?'textarea':'input'));i.value=value||'';if(type&&type!=='textarea')i.type=type;i.oninput=invalidate;return i;}
  function table(p,headers,rows){const wrap=add(p,el('div',undefined,'scroll')),t=add(wrap,el('table')),h=add(t,el('thead')),tr=add(h,el('tr'));headers.forEach(x=>add(tr,el('th',x)));const body=add(t,el('tbody'));rows.forEach(row=>{const r=add(body,el('tr'));row.forEach(v=>{const td=add(r,el('td'));if(v&&v.nodeType)td.appendChild(v);else td.textContent=v===undefined?'':v;});});return body;}
  function select(items,value){const s=el('select');items.forEach(o=>{const opt=add(s,el('option',o.text));opt.value=o.value;});s.value=value||'';s.onchange=invalidate;return s;}
  function number(v){const i=el('input');i.type='number';i.min='0';i.step='0.000001';i.value=String(v);i.oninput=invalidate;return i;}
  function load(){setBusy(true);google.script.run.withSuccessHandler(r=>{data=r;setBusy(false);render();}).withFailureHandler(fail).cePainelDados();}
  function render(){invalidate();ultimoTokenSaldos='';ultimoTokenAssistido='';const nav=$('nav');nav.textContent='';(data&&data.ambiente==='PRODUCAO'?
    ['Resumo','Pedidos','Notas e recebimentos','Operações','Saldos','Financeiro','Diagnósticos']:
    ['Resumo','Pedidos','Notas e recebimentos','Simulações','Saldos','Financeiro','Diagnósticos']).forEach(p=>{const b=button(nav,p,()=>{page=p;selection=null;render();},true);if(page===p)b.classList.add('active');});
    const root=$('main');root.textContent='';add(root,el('h2',page));add(root,el('div',data&&data.ambiente==='PRODUCAO'?
      data.modoTestesLivres?
      'TESTES LIVRES: todos os registros atuais são de ensaio. Pedidos, XMLs e movimentações têm validação normal; automação só roda depois de instalar o gatilho manualmente. F/G pode ser enviado manualmente ou no ciclo F135, se ativado. Não enviar informações financeiras externamente.':
      'PRODUÇÃO ASSISTIDA. Consulte os acionadores em Diagnósticos. Homologação e recebimento são confirmados no painel.':
      'Ambiente de teste. Aprovações, movimentações e fila financeira ficam na Consolidadora. A publicação comercial permanece bloqueada; a fila financeira é consultada na própria Consolidadora. As montagens de fornecedores só recebem saldos pela sincronização manual LAB explicitamente confirmada.','notice'));
    if(!data)return;
    if(page==='Resumo')summary(root);else if(page==='Pedidos')orders(root);else if(page==='Notas e recebimentos')notes(root);else if(page==='Saldos')balances(root);else if(page==='Financeiro')finance(root);else if(page==='Simulações'||page==='Operações')simulacoes(root);else diagnosis(root);
  }
  function maintenance(a,label){if(!confirm(label+(data&&data.ambiente==='PRODUCAO'?' na produção assistida?':' no ambiente de teste?')))return;setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);msg(JSON.stringify(r,null,2));load();}).withFailureHandler(fail).ceManutencao({acao:a,confirmado:true});}
  function summary(root){const grid=add(root,el('div',undefined,'grid'));Object.entries(data.resumo).forEach(([k,v])=>{const c=add(grid,el('div',undefined,'card'));add(c,el('span',v,'metric'));add(c,el('span',k));});
    const c=add(root,el('div',undefined,'card'));add(c,el('h3','Fornecedores'));table(c,['Fornecedor','CNPJ','Ativo','Fonte de pedidos'],data.fornecedores.map(f=>[f.nome,f.cnpj,f.ativo,f.fonteAtiva?'Configurada':'Ainda não configurada']));add(c,el('p','Novos fornecedores e fontes de pedidos são cadastrados na única aba Fornecedores. A importação prepara os dados; a aprovação continua sendo uma decisão explícita.','muted'));
    const row=add(root,el('div',undefined,'actions'));button(row,'Sincronizar pedidos',()=>maintenance('SINCRONIZAR','Sincronizar históricos'));button(row,'Importar XMLs',()=>maintenance('XML','Importar XMLs e dados de cobrança'),true);
    if(data.xmlAutomatico)button(row,'Importar apenas XMLs novos (agora)',()=>maintenance('XML_AUTO','Conferir e importar automaticamente XMLs novos agora'),true);
    button(row,'Retomar operações',()=>maintenance('RETOMAR','Retomar registros incompletos e conciliar'),true);
  }
  function choose(root,items,kind){const s=select([{value:'',text:'Selecione...'}].concat(items),selection&&selection.id);add(root,s);s.onchange=()=>{invalidate();if(!s.value)return;setBusy(true);google.script.run.withSuccessHandler(r=>{selection={id:s.value,detail:r};setBusy(false);render();}).withFailureHandler(fail).cePainelDetalhe({tipo:kind,id:s.value});};}
  function operator(root,d){const row=add(root,el('div',undefined,'row'));return {responsavel:field(row,'Responsável',d.responsavel),documento:field(row,'Evidência / documento',d.documento)};}
  function decision(root,acao,builder){action=acao;build=builder;const actions=add(root,el('div',undefined,'actions'));button(actions,'1. Gerar prévia',()=>{invalidate();let d;try{d=build();}catch(e){fail(e);return;}setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);preview={acao,dados:d,token:r.token};$('preview').textContent=JSON.stringify(r.previa,null,2);$('confirm').disabled=false;}).withFailureHandler(fail).cePreviaOperacao({acao,dados:d});});const b=button(actions,data&&data.ambiente==='PRODUCAO'?'2. Confirmar operação':'2. Confirmar operação de teste',()=>{
      if(!preview||!confirm('Confirmar a operação exibida na prévia?'))return;const req={acao:preview.acao,dados:Object.assign({},preview.dados,{token:preview.token,confirmado:true})};setBusy(true);
      google.script.run.withSuccessHandler(r=>{setBusy(false);invalidate();msg(JSON.stringify(r,null,2));selection=null;load();}).withFailureHandler(fail).ceConfirmarOperacao(req);
    });b.id='confirm';b.disabled=true;const details=add(root,el('details'));add(details,el('summary','Prévia e protocolo'));add(details,el('pre')).id='preview';details.open=true;
  }
  function cancelarSaldo(c,d){
    add(c,el('h4','Cancelar saldo do item'));
    table(c,['Produto / cor','Código','UM','Pedido','Faturado','Cancelado','Em fábrica','Disponível para cancelar'],
      d.itens.map(i=>[i.produto+' / '+i.cor,i.codigo,i.unidade,i.qtd,i.saldo.faturado,
        i.saldo.cancelado,i.saldo.fabrica,i.saldo.cancelavel]));
    const disponiveis=d.itens.filter(i=>i.saldo.cancelavel>0);
    if(!disponiveis.length){add(c,el('p','Nenhum item tem saldo disponível para cancelar.','notice'));return;}
    const escolha=add(c,el('div',undefined,'field'));
    add(escolha,el('label','Item do pedido'));
    const itens=select([{value:'',text:'Selecione um item'}].concat(disponiveis.map(i=>({
      value:i.id,text:i.codigo+' · '+i.produto+' · '+i.saldo.cancelavel+' '+i.unidade+' disponíveis'
    }))));
    add(escolha,itens);
    itens.setAttribute('aria-label','Item do pedido');
    const campos=add(c,el('div',undefined,'row'));
    const qtd=field(campos,'Quantidade a cancelar','','number');qtd.min='0.000001';qtd.step='0.000001';
    const responsavel=field(campos,'Responsável','');
    const documento=field(campos,'Referência da confirmação do fornecedor','');
    const motivo=field(c,'Motivo do cancelamento','','textarea');
    add(c,el('p','Confira as notas fiscais e a confirmação do fornecedor. Use uma referência de documento única para cada baixa do mesmo item.','muted'));
    decision(c,'CANCELAR_SALDO',()=>({pedido:itens.value,quantidade:Number(qtd.value),
      responsavel:responsavel.value,documento:documento.value,motivo:motivo.value}));
  }
  function orders(root){
    const acoes=add(root,el('div',undefined,'actions'));
    button(acoes,'Atualizar situação das homologações',()=>maintenance('TRIAGEM','Revisar e corrigir situação dos pedidos já homologados'),true);
    button(acoes,'Conferir / enviar saldos aos Pedidos',()=>{page='Saldos';selection=null;render();},true);
    choose(root,data.lotes.map(l=>({value:l.id,text:(l.numero||l.id)+' · '+l.fornecedor+' · '+l.status})),'PEDIDO');
    if(!selection||selection.detail.tipo!=='PEDIDO')return;const d=selection.detail,c=add(root,el('div',undefined,'card'));add(c,el('h3',d.fornecedor+' · '+(d.numero||'sem número')));add(c,el('p',d.triagem.status,'pill'));if(d.triagem.motivos.length)add(c,el('p',d.triagem.motivos.join(' · '),'muted'));
    if(d.homologado){cancelarSaldo(c,d);return;}
    if(d.aprovado){add(c,el('p','Existe uma decisão em preparação. Use Retomar operações para concluir a aprovação.','notice'));return;}
    const op=operator(c,d),oficial=field(c,'Número oficial do fornecedor',d.oficial),inputs=[];
    table(c,['Produto / cor','Histórico','Código confirmado','UM','Quantidade','Resolução de divergência','Justificativa'],d.itens.map(i=>{
      const cod=el('input');cod.value=i.codigo||'';cod.oninput=invalidate;const um=el('input');um.value=i.unidade||'';um.oninput=invalidate;const q=number(i.qtd),ck=el('input');ck.type='checkbox';ck.onchange=invalidate;const j=el('input');j.placeholder='Obrigatória se houver diferença';j.oninput=invalidate;
      inputs.push({id:i.id,cod,um,q,ck,j});return [i.produto+' / '+i.cor,(i.codigoHistorico||'sem código')+' · '+(i.unidadeHistorica||'sem UM')+' · '+i.qtdHistorica,cod,um,q,ck,j];
    }));
    decision(c,'PEDIDO',()=>({lote:d.lote,oficial:oficial.value,responsavel:op.responsavel.value,documento:op.documento.value,itens:inputs.map(x=>({id:x.id,codigo:x.cod.value,unidade:x.um.value,qtd:Number(x.q.value),resolvido:x.ck.checked,justificativa:x.j.value}))}));
  }
  function notes(root){choose(root,data.nfs.map(n=>({value:n.id,text:'NF '+n.numero+' · '+n.cnpj+' · '+n.status})),'NF');
    if(!selection||selection.detail.tipo!=='NF')return;const d=selection.detail,c=add(root,el('div',undefined,'card'));add(c,el('h3','NF '+d.numero+' · R$ '+Number(d.total).toFixed(2)));add(c,el('p',d.cobranca,'muted'));add(c,el('p','Situação da NF: '+d.situacao,'pill'));const op=operator(c,{responsavel:'',documento:''});
    if(!d.faturamento){
      const sugestoes=new Map((d.sugestoes&&d.sugestoes.itens||[]).map(x=>[x.item,x]));
      add(c,el('p','A NF já consta em trânsito desde a importação. Ao confirmar a chegada física, o sistema vincula o pedido e registra FAT + REC internamente nesta mesma operação, sem exigir faturamento manual prévio.','muted'));
      const referencia=field(c,'Referência única do recebimento físico','');
      // Além do código/UM, a NF deve ser posterior ao pedido. O servidor já excluiu
      // quantidades FAT/reservadas e pedidos sem saldo disponível.
      const options=i=>[{value:'',text:'Selecione pedido com saldo disponível'},
        {value:d.compraAntiga,text:'Sem pedido · compra antiga'}].concat(
        d.candidatos.filter(p=>p.codigo===i.codigo&&p.unidade===i.unidade&&
          String(p.data).slice(0,10)<=String(i.data).slice(0,10))
          .map(p=>({value:p.id,text:p.numero+' · '+p.codigo+' · '+p.disponivel+' '+p.unidade+' disponíveis'}))),inputs=[];
      const body=table(c,['Item NF','Quantidade NF','Pedido','Quantidade vinculada','Recebido agora',''],[]);
      function addLink(i,q,pedido) {
        const tr=add(body,el('tr')),sel=select(options(i),pedido||''),qty=number(q),recebido=number(q),entry={item:i.id,sel,qty,recebido,active:true};inputs.push(entry);
        [i.produto+' · '+i.codigo,i.qtd+' '+i.unidade,sel,qty,recebido].forEach(v=>{const td=add(tr,el('td'));v&&v.nodeType?td.appendChild(v):td.textContent=v;});
        const td=add(tr,el('td'));button(td,'Dividir',()=>{addLink(i,0,'');invalidate();},true);
        button(td,'Remover',()=>{entry.active=false;tr.remove();invalidate();},true);
        sel.onchange=()=>{
          if(sel.value===d.compraAntiga)recebido.value='';
          invalidate();
        };
        recebido.oninput=invalidate;qty.oninput=invalidate;
        return entry;
      }
      d.itens.forEach(i=>{const sug=sugestoes.get(i.id),auto=sug&&sug.estado==='UNICO'?sug.pedido:'';addLink(i,i.qtd,auto);if(sug&&sug.estado!=='UNICO')add(c,el('p',i.produto+': '+sug.motivo,'notice'));});
      button(c,'Marcar linhas sem vínculo como compra antiga',()=>{
        inputs.filter(x=>x.active&&!x.sel.value&&!sugestoes.get(x.item)?.unidadeDivergente).forEach(x=>{x.sel.value=d.compraAntiga;x.recebido.value='';});
        invalidate();
      },true);
      add(c,el('p','A marcação em lote deixa de fora linhas com divergência de unidade. Use Compra antiga apenas para itens sem pedido recuperável.','muted'));
      const check=add(c,el('label')),fiscal=add(check,el('input'));fiscal.type='checkbox';fiscal.onchange=invalidate;
      add(check,el('span',' Conferi o documento e a situação fiscal quando aplicável. O sistema não consulta a SEFAZ; dados fictícios são apenas de TESTE.'));

      add(c,el('p','Vínculos preenchidos automaticamente só quando existe exatamente um pedido com fornecedor, código, unidade, data e saldo compatíveis. Revise a prévia antes de confirmar.','muted'));
      decision(c,'FLUXO_NF',()=>{
        const ativos=inputs.filter(x=>x.active);
        return {chave:d.chave,modo:'RECEBIDO_JUNTO',responsavel:op.responsavel.value,documento:op.documento.value,
          situacaoFiscalConferida:fiscal.checked,referencia:referencia.value,
          compraAntigaSemPedido:ativos.some(x=>x.sel.value===d.compraAntiga),
          vinculos:ativos.map(x=>({item:x.item,pedido:x.sel.value,qtd:Number(x.qty.value)})),
          recebimentos:ativos.map(x=>({item:x.item,pedido:x.sel.value,qtd:Number(x.recebido.value)}))};
      });
    }else{add(c,el('p','Faturamento: '+d.faturamento.estado,'pill'));if(d.faturamento.estado!=='CONCLUIDO'){add(c,el('p','Use Retomar operações para concluir o faturamento.','notice'));return;}
      if(d.faturamento.linhas.every(l=>l.restante===0)) {
        add(c,el('p','Recebimento integral concluído. Esta NF não possui saldo em trânsito para baixar.','notice'));return;
      }
      const ref=field(c,'Referência única do recebimento (ex.: REC-001)',''),inputs=[];
      table(c,['Item','Pedido','Faturado','Recebido','Em transporte','Recebido agora'],d.faturamento.linhas.map(l=>{const i=d.itens.find(i=>i.id===l.item),q=number(l.restante);inputs.push({l,q});return [i.produto,l.pedido===d.compraAntiga?'Compra antiga sem pedido':l.pedido.split('|').slice(-2).join(' / '),l.qtd,l.recebido,l.restante,q];}));
      decision(c,'RECEBIMENTO',()=>({chave:d.chave,referencia:ref.value,responsavel:op.responsavel.value,documento:op.documento.value,linhas:inputs.map(x=>({item:x.l.item,pedido:x.l.pedido,qtd:Number(x.q.value)})).filter(x=>x.qtd!==0)}));
    }
  }
  function balances(root){
    const actions=add(root,el('div',undefined,'actions'));
    button(actions,'Prévia da publicação nas montagens (sem gravar)',()=>{
      ultimoTokenSaldos='';
      const target=$('publicacaoPrevia');target.textContent='Conferindo códigos, unidades, histórico e cobertura...';
      setBusy(true);
      google.script.run.withSuccessHandler(r=>{ultimoResultadoSaldos=JSON.stringify(r,null,2);target.textContent=ultimoResultadoSaldos;setBusy(false);})
        .withFailureHandler(e=>{target.textContent='';fail(e);})
        .cePainelPreviaPublicacaoSaldos();
    },true);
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
      button(controles,'1. Gerar prévia de envio F/G',()=>{
        ultimoTokenAssistido='';ultimoFornecedorAssistido='';
        const target=$('publicacaoPrevia');target.textContent='Validando os fornecedores, códigos e alterações das colunas F/G...';
        setBusy(true);
        google.script.run.withSuccessHandler(r=>{
          ultimoTokenAssistido=r.token||'';
          ultimoFornecedorAssistido=ultimoTokenAssistido?fonte.value:'';
          ultimoResultadoSaldos=JSON.stringify(r,null,2);target.textContent=ultimoResultadoSaldos;
          setBusy(false);
          if(!ultimoTokenAssistido)msg('Prévia bloqueada ou não há diferença autorizada em F/G. Nenhum dado foi gravado.',true);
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
    button(c,'Diagnosticar gatilhos F13.5 (somente leitura)',()=>{setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);$('diag').textContent=JSON.stringify(r,null,2);}).withFailureHandler(fail).diagnosticarSincronizacaoAutomaticaF13_5();},true);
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
        const area=add(root,el('div',undefined,'card'));add(area,el('h3','Arquivamento XML — módulo opcional'));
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
    const row=add(root,el('div',undefined,'actions'));button(row,'Atualizar triagem F12',()=>maintenance('TRIAGEM','Atualizar a triagem F12'),true);button(row,'Atualizar visão de trânsito NF',()=>maintenance('TRANSITO','Atualizar trânsito das notas já importadas'),true);button(row,'Recalcular saldos locais',()=>maintenance('SALDOS','Recalcular saldos internos'),true);button(row,'Retomar operações',()=>maintenance('RETOMAR','Retomar operações e conciliar fila'),true);
  }

  /** Operações assistidas; formulários simulados somente no LAB. */
  let simModo='HOMOLOGAR';
  function simRun(fn,req,onOk){
    setBusy(true);
    google.script.run.withSuccessHandler(v=>{setBusy(false);onOk(v);})
      .withFailureHandler(fail)[fn](req);
  }
  function simFormHomologar(root,sim){
    const card=add(root,el('div',undefined,'card'));add(card,el('h3','Homologar pedido já existente no histórico'));
    add(card,el('p','Use após Sincronizar pedidos. O código, a unidade e a quantidade serão conferidos pelo núcleo F12/F14.','muted'));
    if(!sim.pendentes.length){add(card,el('p','Não há pedidos simples aguardando homologação.','muted'));return;}
    const sel=select(sim.pendentes.map(l=>({value:l.id,text:(l.numero||l.id)+' · '+l.itens.length+' item(ns)'})));add(card,sel);
    const area=add(card,el('div'));
    function refresh(){area.textContent='';const l=sim.pendentes.find(x=>x.id===sel.value);
      table(area,['Produto','Código','Unidade','Quantidade'],l.itens.map(i=>[i.produto,i.codigo,i.unidade,i.qtd]));
      const oficial=field(area,sim.ambiente==='PRODUCAO'?'Nº / referência efetiva do fornecedor':'Referência fictícia do fornecedor',
        sim.ambiente==='PRODUCAO'?'':'LAB-FORN-'+(l.numero||'TESTE'));
      const op=operator(area,sim.ambiente==='PRODUCAO'?{responsavel:'',documento:''}:{responsavel:'OPERADOR TESTE',documento:'SIMULAÇÃO V3 — HOMOLOGAÇÃO DE PEDIDO'});
      decision(area,'PEDIDO',()=>({lote:l.id,oficial:oficial.value,responsavel:op.responsavel.value,
        documento:op.documento.value,itens:l.itens.map(i=>({id:i.id,codigo:i.codigo,unidade:i.unidade,
          qtd:i.qtd,resolvido:false,justificativa:''}))}));
    }
    sel.onchange=refresh;refresh();
  }
  function simFormFat(root,sim){
    const card=add(root,el('div',undefined,'card'));add(card,el('h3','Vincular NF sem recebimento (opcional)'));
    add(card,el('p','A NF já aparece em trânsito desde a importação. Esta opção registra somente FAT para vínculo com pedido; não confirma recebimento e não cria uma segunda carga em transporte. Para receber, use a opção de recebimento abaixo.','notice'));
    const nfs=sim.nfs.filter(n=>!n.faturada&&n.itens.length===1);
    if(!nfs.length){add(card,el('p','Nenhuma NF aguardando FAT.','muted'));return;}
    const nf=select(nfs.map(n=>({value:n.chave,text:'NF '+n.numero+' · '+n.itens[0].produto+' · '+n.itens[0].qtd+' '+n.itens[0].unidade})));add(card,nf);
    const area=add(card,el('div'));
    function refresh(){area.textContent='';const n=nfs.find(x=>x.chave===nf.value),i=n.itens[0];
      const candidates=sim.pedidos.filter(p=>p.cnpj===n.cnpj&&p.codigo===i.codigo&&p.unidade===i.unidade&&p.fabrica>0&&p.data.slice(0,10)<=n.data.slice(0,10));
      if(!candidates.length){add(area,el('p','Não há pedido homologado com saldo disponível compatível.','notice'));return;}
      const ped=select(candidates.map(p=>({value:p.id,text:p.id+' · '+p.fabrica+' disponíveis'})));add(area,el('p','Pedido de destino'));add(area,ped);
      const qtd=field(area,'Quantidade vinculada',String(i.qtd),'number');
      const op=operator(area,sim.ambiente==='PRODUCAO'?{responsavel:'',documento:''}:{responsavel:'OPERADOR TESTE',documento:'SIMULAÇÃO V3 — FAT SEM RECEBIMENTO'});
      const l=add(area,el('label')),check=add(l,el('input'));check.type='checkbox';check.onchange=invalidate;
      add(l,el('span',sim.ambiente==='PRODUCAO'?' Conferi a autenticidade e a situação fiscal da NF fora do sistema.':' Confirmo que é apenas documento fictício de laboratório, sem validade SEFAZ.'));
      decision(area,'FATURAMENTO',()=>({chave:n.chave,responsavel:op.responsavel.value,
        documento:op.documento.value,situacaoFiscalConferida:check.checked,
        vinculos:[{item:i.id,pedido:ped.value,qtd:Number(qtd.value)}]}));
    }
    nf.onchange=refresh;refresh();
  }
  function simFormRec(root,sim){
    const card=add(root,el('div',undefined,'card'));
    add(card,el('h3','Receber NF importada — parcial ou integral'));
    add(card,el('p','NF sem FAT: o sistema confirma vínculo e recebimento em uma única operação FLUXO_NF (FAT + REC internos). NF já vinculada: registra somente REC. O trânsito nasceu na importação e não é duplicado.','muted'));
    // Atalho para NF simulada de um único item e um único pedido. Divisões e
    // documentos com vários itens continuam na aba Notas e recebimentos.
    const nfs=sim.nfs.filter(n=>n.itens.length===1&&(
      n.faturada?n.vinculos.length===1&&n.vinculos.some(l=>l.restante>0):!n.faturamentoPendente));
    if(!nfs.length){add(card,el('p','Nenhuma NF de um item com saldo a receber. Para múltiplos itens ou vínculos use Notas e recebimentos.','muted'));return;}
    const nf=select(nfs.map(n=>({value:n.chave,text:'NF '+n.numero+' · '+n.itens[0].produto+' · '+
      (n.faturada?n.vinculos[0].restante:n.itens[0].qtd)+' '+n.itens[0].unidade+' pendentes'})));add(card,nf);
    const area=add(card,el('div'));
    function refresh(){
      area.textContent='';const n=nfs.find(x=>x.chave===nf.value);
      if(n.faturada){
        const l=n.vinculos[0],qtd=field(area,'Quantidade recebida agora',String(l.restante),'number');
        let seq=1,refSug;do{refSug=(sim.ambiente==='PRODUCAO'?'REC-':'REC-LAB-')+n.numero+'-'+String(seq++).padStart(2,'0');}
        while((n.referencias||[]).includes(refSug));
        const ref=field(area,'Referência única (não repetir)',refSug);
        const op=operator(area,sim.ambiente==='PRODUCAO'?{responsavel:'',documento:''}:{responsavel:'OPERADOR TESTE',documento:'SIMULAÇÃO V3 — RECEBIMENTO FÍSICO'});
        decision(area,'RECEBIMENTO',()=>({chave:n.chave,referencia:ref.value,
          responsavel:op.responsavel.value,documento:op.documento.value,
          linhas:[{item:l.item,pedido:l.pedido,qtd:Number(qtd.value)}]}));
        return;
      }
      const i=n.itens[0],s=n.sugestoes||{},aptos=(s.candidatos||[]).filter(p=>
        p.codigo===i.codigo&&p.unidade===i.unidade&&p.disponivel>=i.qtd&&
        String(p.data).slice(0,10)<=String(n.data).slice(0,10));
      if(!aptos.length){add(area,el('p','Nenhum pedido homologado com saldo livre para vincular a NF inteira. Não será criada movimentação. Para dividir entre pedidos use Notas e recebimentos.','notice'));return;}
      const auto=(s.itens||[]).find(x=>x.item===i.id&&x.estado==='UNICO');
      const ped=select([{value:'',text:'Selecione um pedido'}].concat(aptos.map(p=>({value:p.id,text:(p.numero||p.id)+' · '+p.codigo+
        ' · '+p.disponivel+' '+p.unidade+' disponíveis'}))),auto&&auto.pedido||'');
      add(area,el('p','Pedido a vincular (código, unidade, data e saldo verificados pelo servidor)'));add(area,ped);
      const qtd=field(area,'Quantidade recebida fisicamente agora (0 a '+i.qtd+')',String(i.qtd),'number');
      let seq=1,refSug;do{refSug=(sim.ambiente==='PRODUCAO'?'REC-':'REC-LAB-')+n.numero+'-'+String(seq++).padStart(2,'0');}
      while((n.referencias||[]).includes(refSug));
      const ref=field(area,'Referência única do recebimento',refSug);
      const op=operator(area,sim.ambiente==='PRODUCAO'?{responsavel:'',documento:''}:{responsavel:'OPERADOR TESTE',documento:'SIMULAÇÃO V3 — XML IMPORTADO / CONFERÊNCIA FÍSICA'});
      const label=add(area,el('label')),check=add(label,el('input'));check.type='checkbox';check.onchange=invalidate;
      add(label,el('span',sim.ambiente==='PRODUCAO'?' Conferi o documento, fornecedor e situação fiscal da NF fora do sistema.':' Conferi a identificação e situação fiscal. XMLs CEV3 são fictícios e não possuem autorização SEFAZ.'));
      add(area,el('p','A quantidade vinculada é a totalidade do item da NF; a quantidade recebida pode ser parcial. O restante continua em transporte. Para saldo zero, não confirme recebimento: apenas deixe a NF em trânsito.','muted'));
      decision(area,'FLUXO_NF',()=>({chave:n.chave,modo:'RECEBIDO_JUNTO',
        responsavel:op.responsavel.value,documento:op.documento.value,
        situacaoFiscalConferida:check.checked,referencia:ref.value,
        vinculos:[{item:i.id,pedido:ped.value,qtd:i.qtd}],
        recebimentos:[{item:i.id,pedido:ped.value,qtd:Number(qtd.value)}]}));
    }
    nf.onchange=refresh;refresh();
  }
  function simFormSaldos(root,sim){
    const card=add(root,el('div',undefined,'card'));
    add(card,el('h3','Conferir saldos e propagação'));
    table(card,['Pedido homologado','Código','Fábrica','Transporte'],sim.pedidos.map(p=>[p.id,p.codigo,p.fabrica,p.transporte]));
    if(sim.ambiente==='PRODUCAO'){
      add(card,el('p','Os saldos são calculados internamente. Para enviar F/G às montagens, use a seção Saldos, com prévia e confirmação manual.','notice'));
      return;
    }
    const p=add(card,el('pre'));
    button(card,'Consultar prévia multifornecedor sem gravar',()=>simRun('cePainelPreviaSincronizacaoSaldosTeste',{},x=>p.textContent=JSON.stringify(x,null,2)),true);
    add(card,el('p','O gatilho f135 importa somente os históricos de pedidos. O painel mostra a prévia dos saldos.','muted'));
  }
  function simulacoes(root){
    const nav=add(root,el('div',undefined,'card'));
    add(nav,el('p',data&&data.ambiente==='PRODUCAO'?'Todos os pedidos, inclusive os criados para representar o saldo pendente conhecido, são preparados na montagem do fornecedor, salvos no histórico e importados manualmente na Consolidadora. Não existe rotina paralela de abertura de saldos.':'Os pedidos são criados somente nas planilhas dos fornecedores. Notas fiscais entram pela importação de XML. Este painel apenas homologa e processa registros em TESTE; disponibiliza a fila financeira internamente para consulta.','notice'));
    const choices=[['HOMOLOGAR','Homologar pedido do histórico'],['FAT','Faturar sem receber'],['REC','Receber NF importada / complementar'],['SALDOS','Conferir saldos']];
    button(nav,'Sincronizar pedidos do histórico',()=>maintenance('SINCRONIZAR','Importar novos pedidos do histórico'),true);
    const choice=select(choices.map(([value,text])=>({value,text})),simModo);add(nav,choice);
    choice.onchange=()=>{simModo=choice.value;render();};
    const body=add(root,el('div'));add(body,el('p','Carregando contexto da simulação...','muted'));
    simRun('ceSimulacaoDados',{},sim=>{
      if(page!=='Simulações'&&page!=='Operações')return;
      body.textContent='';
      if(simModo==='HOMOLOGAR')simFormHomologar(body,sim);
      else if(simModo==='FAT')simFormFat(body,sim);
      else if(simModo==='REC')simFormRec(body,sim);
      else simFormSaldos(body,sim);
    });
  }

  load();
  </script></body></html>`;
}


/** SIMULAÇÕES CEV3 — INTEGRADAS AO PAINEL. Sem acionadores ou arquivos temporários. */
function ceSimProtecao_() {
  ceAmbiente_();
  ceAssert_(CE_CONFIG.PUBLICAR_SALDOS === false,
    'Simulações exigem publicação comercial desativada.');
}
function ceSimulacaoDados() {
  const c=ceContexto_();ceSimProtecao_();
  const pedidos=c.pedidos.lista.map(p=>{
    const s=ceSaldoPedido_(c,p.id);
    return {id:p.id,cnpj:p.fornecedor,codigo:p.codigo,produto:p.produto,unidade:p.unidade,
      quantidade:p.qtd,data:p.data,fabrica:s.fabrica,transporte:s.transporte};
  });
  const pendentes=c.lotes.lista.filter(l=>!ceMeta_(l.obs).registro && !CE_CONFIG.LOTES_LEGADO_BLOQUEADOS.includes(l.id) && !!l.numeroLoja)
    .map(l=>({id:l.id,numero:l.numeroLoja,cnpj:l.cnpj,itens:c.itens.lista.filter(i=>i.lote===l.id)
      .map(i=>({id:i.id,codigo:i.codigoHistorico,unidade:i.unidade,qtd:i.qtd,produto:i.produto}))}))
    .filter(l=>l.itens.length>0&&l.itens.every(i=>i.codigo&&i.unidade&&i.qtd>0));
  const nfs=c.nfs.lista.filter(n=>{
    const m=ceMeta_(n.status).registro;return m&&m.ambiente===CE_CONFIG.AMBIENTE&&
      (CE_CONFIG.MODO_TESTES_LIVRES===true?true:
        CE_CONFIG.AMBIENTE==='PRODUCAO'?m.simulado!==true:m.simulado===true);
  }).map(n=>{
    const d=ceRegistroNf_(c,n.chave,false),fat=d.reg.faturamento,sugestoes=fat?null:ceSugerirVinculosNf_(c,n.chave);
    return {chave:n.chave,numero:n.numero,cnpj:n.cnpj,data:n.data,
      faturada:!!(fat&&fat.estado==='CONCLUIDO'),faturamentoPendente:!!(fat&&fat.estado!=='CONCLUIDO'),sugestoes,
      referencias:c.recebimentos.lista.filter(r=>r.chave===n.chave).map(r=>r.referencia),
      itens:d.itens.map(i=>({id:i.id,codigo:i.codigo,produto:i.produto,unidade:i.unidade,qtd:i.qtd})),
      vinculos:fat&&fat.estado==='CONCLUIDO'?fat.plano.linhas.map(l=>({item:l.item,pedido:l.pedido,
        qtd:l.qtd,recebido:ceRecebido_(c,l.item,l.pedido,''),restante:ceQtd_(l.qtd-ceRecebido_(c,l.item,l.pedido,''))})):[]};
  });
  return {ambiente:CE_CONFIG.AMBIENTE,pedidos,pendentes,nfs};
}
