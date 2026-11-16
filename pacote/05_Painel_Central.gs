/** Única interface; sem painéis de ensaio, ponte ou liberação isolados. */
function onOpen() {SpreadsheetApp.getUi().createMenu('Consolidadora').addItem('Abrir painel central','abrirPainelCentralConsolidadoraV2').addItem('Verificar integridade','diagnosticarConsolidadoraV3').addToUi();}
function abrirPainelCentralConsolidadoraV2() {ceSS_();SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(ceHtmlPainel_()).setWidth(1250).setHeight(820),'Consolidadora — ambiente de testes');}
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
    fornecedores:c.fornecedores.lista.map(r=>({nome:r.nome,cnpj:r.cnpj,ativo:r.ativo,fonteAtiva:c.fontes.lista.some(f=>f.cnpj===r.cnpj&&ceNorm_(f.ativo)==='SIM')}))};
}
function cePainelDetalhe(d) {
  const c=ceContexto_();
  if(d.tipo==='PEDIDO') {
    const l=c.lotes.idx.get(d.id);ceAssert_(l,'Lote não encontrado.');const rv=c.revisoes.idx.get(l.id)||{},reg=ceMeta_(l.obs).registro;
    return {tipo:'PEDIDO',lote:l.id,fornecedor:l.fornecedor,numero:l.numeroLoja,triagem:ceTriagem_(c,l),oficial:rv.oficial||l.oficial||'',documento:rv.documento||'',responsavel:rv.responsavel||'',aprovado:!!reg,
      itens:c.itens.lista.filter(i=>i.lote===l.id).map(i=>({id:i.id,produto:i.produto,cor:i.nomeCor,codigoHistorico:i.codigoHistorico,unidadeHistorica:i.unidade,qtdHistorica:i.qtd,
        codigo:i.codigoConfirmado||i.codigoHistorico||i.codigoSugerido,unidade:i.unidadeConfirmada||i.unidade,qtd:i.qtdConfirmada||i.qtd,justificativa:'',resolvido:false}))};
  }
  ceAssert_(d.tipo==='NF','Seleção desconhecida.');const n=ceRegistroNf_(c,d.id,false),f=n.reg.faturamento;
  // Fonte única para sugestão e seleção manual: somente pedidos com saldo livre
  // para FAT (descontadas reservas de outras NFs), nunca pedidos já esgotados.
  const sugestoes=f?null:ceSugerirVinculosNf_(c,d.id);
  const candidatos=sugestoes?sugestoes.candidatos:[];
  const situacao=ceStatusNfPainel_(n.reg,ceTransitoNfs_(c).filter(i=>i.chave===d.id));
  return {tipo:'NF',chave:d.id,numero:n.nf.numero,cnpj:n.nf.cnpj,total:n.nf.total,cobranca:n.nf.cobranca,candidatos,sugestoes,situacao,
    itens:n.itens.map(i=>({id:i.id,codigo:i.codigo,produto:i.produto,qtd:i.qtd,unidade:i.unidade,data:i.data})),
    faturamento:f?{estado:f.estado,documento:f.plano.documento,responsavel:f.plano.responsavel,linhas:f.plano.linhas.map(l=>Object.assign({},l,{recebido:ceRecebido_(c,l.item,l.pedido,''),restante:ceQtd_(l.qtd-ceRecebido_(c,l.item,l.pedido,''))}))}:null};
}
function cePreviaOperacao(req) {
  ceAmbiente_();const c=ceContexto_();
  ceAssert_(req&&['PEDIDO','FATURAMENTO','RECEBIMENTO','FLUXO_NF'].includes(req.acao),'Ação desconhecida.');
  const f={PEDIDO:cePlanejarPedido_,FATURAMENTO:cePlanejarFaturamento_,RECEBIMENTO:cePlanejarRecebimento_,FLUXO_NF:cePlanejarFluxoNf_}[req.acao];ceAssert_(f,'Ação desconhecida.');
  return ceResultado_(f(c,req.dados));
}
function ceConfirmarOperacao(req) {
  return ceLock_(()=>{const c=ceContexto_(),d=req.dados;
    ceAssert_(req&&['PEDIDO','FATURAMENTO','RECEBIMENTO','FLUXO_NF'].includes(req.acao),'Ação desconhecida.');
    const planos={PEDIDO:cePlanejarPedido_,FATURAMENTO:cePlanejarFaturamento_,RECEBIMENTO:cePlanejarRecebimento_,FLUXO_NF:cePlanejarFluxoNf_};
    const gravar={PEDIDO:ceAplicarPedido_,FATURAMENTO:ceAplicarFaturamento_,RECEBIMENTO:ceAplicarRecebimento_,FLUXO_NF:ceAplicarFluxoNf_};
    ceAssert_(planos[req.acao],'Ação desconhecida.');const p=planos[req.acao](c,d);ceConfirmar_(d,p);return gravar[req.acao](c,p);
  });
}
function ceManutencao(req) {
  ceAssert_(req.confirmado===true,'Confirme a operação de teste.');
  return ceLock_(()=>{const c=ceContexto_();
    switch(req.acao){case 'SINCRONIZAR':return ceSincronizar_(c,true);case 'XML':return ceImportarXmls_(c,true);
      case 'RETOMAR':return ceRetomar_(c);case 'SALDOS':return ceAtualizarSaldos_(c);case 'TRANSITO':return ceAtualizarTransitoNf_(c);case 'TRIAGEM':ceAtualizarTriagem_(c);return {atualizado:true};
      default:throw new Error('Ação de manutenção desconhecida.');}
  });
}
function cePainelSaldos() {const c=ceContexto_();return Object.assign({},cePreviaSaldos_(c),{transitoNfs:ceTransitoNfs_(c)});}
function ceHtmlPainel_() {
  return String.raw`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{font:14px system-ui,sans-serif;margin:0;background:#f4f6f7;color:#203137}header{padding:19px 24px;background:#143e43;color:#fff;display:flex;justify-content:space-between;align-items:center}h1{font-size:21px;margin:0}header span{font-size:12px;border:1px solid #72a9a4;padding:5px 10px;border-radius:15px}.shell{display:grid;grid-template-columns:165px 1fr;min-height:690px}nav{background:white;padding:18px 10px;border-right:1px solid #dde4e5}nav button{display:block;width:100%;text-align:left;margin-bottom:7px;background:transparent;color:#24494c}nav button.active{background:#dcecea}main{padding:22px;min-width:0}button{border:0;border-radius:7px;padding:10px 14px;cursor:pointer;background:#196f69;color:white;font-weight:600}button.secondary{background:#e3e9eb;color:#25494d}button:disabled{opacity:.45;cursor:wait}h2{font-size:20px;margin:0 0 15px}h3{font-size:15px;margin:16px 0 9px}.card{background:#fff;border:1px solid #dce4e5;border-radius:10px;padding:17px;margin-bottom:15px}.notice{border-left:4px solid #cc9f49;background:#fff8e7;padding:12px 15px;margin-bottom:16px;line-height:1.5}.row{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap}.field{display:flex;flex-direction:column;gap:6px;min-width:150px;flex:1;margin:7px 0}label,.muted{font-size:12px;color:#536a70}input,select,textarea{width:100%;border:1px solid #bdcbce;border-radius:6px;padding:9px;font:inherit;background:#fff}input[type=checkbox]{width:auto}table{border-collapse:collapse;width:100%;font-size:12px}th,td{padding:10px 8px;text-align:left;border-bottom:1px solid #e3e9eb;vertical-align:top}th{background:#eef4f3;font-weight:600}.scroll{overflow:auto}table input{min-width:95px}table select{min-width:145px}.metric{font-size:28px;display:block;color:#196f69}.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px ui-monospace,monospace}.error{color:#a12d32;background:#ffeded}.success{background:#e4f3ed;color:#1a5644}#message{padding:0 22px 18px 187px}#message:empty{padding:0}.actions{margin-top:14px;display:flex;gap:10px;flex-wrap:wrap}a{color:#196f69}.pill{font-size:11px;background:#edf2f2;padding:4px 6px;border-radius:4px}.small{font-size:11px}details{margin:12px 0}
  </style></head><body><header><h1>Controle de estoques e recebimentos</h1><span>TESTE · V3</span></header><div class="shell"><nav id="nav"></nav><main id="main"></main></div><div id="message" role="status" aria-live="polite"></div>
  <script>
  let data=null,page='Resumo',selection=null,preview=null,build=null,action='',busy=false,ultimoResultadoSaldos='';
  const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;};
  function add(p,x){p.appendChild(x);return x;}function msg(text,error){const box=$('message');box.textContent='';add(box,el('div',text,error?'card error':'card success'));}
  function setBusy(v){busy=v;document.querySelectorAll('button,input,select,textarea').forEach(x=>x.disabled=v);if(!v&&$('confirm'))$('confirm').disabled=!preview;}
  function fail(e){setBusy(false);msg(e.message||String(e),true);}
  function invalidate(){preview=null;if($('confirm'))$('confirm').disabled=true;if($('preview'))$('preview').textContent='';}
  function button(p,text,fn,secondary){const b=add(p,el('button',text,secondary?'secondary':''));b.onclick=fn;return b;}
  function field(p,label,value,type){const f=add(p,el('div',undefined,'field'));add(f,el('label',label));const i=add(f,el(type==='textarea'?'textarea':'input'));i.value=value||'';if(type&&type!=='textarea')i.type=type;i.oninput=invalidate;return i;}
  function table(p,headers,rows){const wrap=add(p,el('div',undefined,'scroll')),t=add(wrap,el('table')),h=add(t,el('thead')),tr=add(h,el('tr'));headers.forEach(x=>add(tr,el('th',x)));const body=add(t,el('tbody'));rows.forEach(row=>{const r=add(body,el('tr'));row.forEach(v=>{const td=add(r,el('td'));if(v&&v.nodeType)td.appendChild(v);else td.textContent=v===undefined?'':v;});});return body;}
  function select(items,value){const s=el('select');items.forEach(o=>{const opt=add(s,el('option',o.text));opt.value=o.value;});s.value=value||'';s.onchange=invalidate;return s;}
  function number(v){const i=el('input');i.type='number';i.min='0';i.step='0.000001';i.value=String(v);i.oninput=invalidate;return i;}
  function load(){setBusy(true);google.script.run.withSuccessHandler(r=>{data=r;setBusy(false);render();}).withFailureHandler(fail).cePainelDados();}
  function render(){invalidate();const nav=$('nav');nav.textContent='';['Resumo','Pedidos','Notas e recebimentos','Simulações','Saldos','Financeiro','Diagnósticos'].forEach(p=>{const b=button(nav,p,()=>{page=p;selection=null;render();},true);if(page===p)b.classList.add('active');});
    const root=$('main');root.textContent='';add(root,el('h2',page));add(root,el('div','Ambiente de teste. Aprovações, movimentações e fila financeira ficam na Consolidadora. A publicação comercial e o envio financeiro externo estão bloqueados; a sincronização de saldos em TESTE permanece disponível.','notice'));
    if(!data)return;
    if(page==='Resumo')summary(root);else if(page==='Pedidos')orders(root);else if(page==='Notas e recebimentos')notes(root);else if(page==='Saldos')balances(root);else if(page==='Financeiro')finance(root);else if(page==='Simulações')simulacoes(root);else diagnosis(root);
  }
  function maintenance(a,label){if(!confirm(label+' no ambiente de teste?'))return;setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);msg(JSON.stringify(r,null,2));load();}).withFailureHandler(fail).ceManutencao({acao:a,confirmado:true});}
  function summary(root){const grid=add(root,el('div',undefined,'grid'));Object.entries(data.resumo).forEach(([k,v])=>{const c=add(grid,el('div',undefined,'card'));add(c,el('span',v,'metric'));add(c,el('span',k));});
    const c=add(root,el('div',undefined,'card'));add(c,el('h3','Fornecedores'));table(c,['Fornecedor','CNPJ','Ativo','Fonte de pedidos'],data.fornecedores.map(f=>[f.nome,f.cnpj,f.ativo,f.fonteAtiva?'Configurada':'Ainda não configurada']));add(c,el('p','Novos fornecedores e fontes de pedidos são cadastrados na única aba Fornecedores. A importação prepara os dados; a aprovação continua sendo uma decisão explícita.','muted'));
    const row=add(root,el('div',undefined,'actions'));button(row,'Sincronizar pedidos',()=>maintenance('SINCRONIZAR','Sincronizar históricos'));button(row,'Importar XMLs',()=>maintenance('XML','Importar XMLs e dados de cobrança'),true);button(row,'Retomar operações',()=>maintenance('RETOMAR','Retomar registros incompletos e conciliar'),true);
  }
  function choose(root,items,kind){const s=select([{value:'',text:'Selecione...'}].concat(items),selection&&selection.id);add(root,s);s.onchange=()=>{invalidate();if(!s.value)return;setBusy(true);google.script.run.withSuccessHandler(r=>{selection={id:s.value,detail:r};setBusy(false);render();}).withFailureHandler(fail).cePainelDetalhe({tipo:kind,id:s.value});};}
  function operator(root,d){const row=add(root,el('div',undefined,'row'));return {responsavel:field(row,'Responsável',d.responsavel),documento:field(row,'Evidência / documento',d.documento)};}
  function decision(root,acao,builder){action=acao;build=builder;const actions=add(root,el('div',undefined,'actions'));button(actions,'1. Gerar prévia',()=>{invalidate();let d;try{d=build();}catch(e){fail(e);return;}setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);preview={acao,dados:d,token:r.token};$('preview').textContent=JSON.stringify(r.previa,null,2);$('confirm').disabled=false;}).withFailureHandler(fail).cePreviaOperacao({acao,dados:d});});const b=button(actions,'2. Confirmar operação de teste',()=>{
      if(!preview||!confirm('Confirmar a operação exibida na prévia?'))return;const req={acao:preview.acao,dados:Object.assign({},preview.dados,{token:preview.token,confirmado:true})};setBusy(true);
      google.script.run.withSuccessHandler(r=>{setBusy(false);invalidate();msg(JSON.stringify(r,null,2));selection=null;load();}).withFailureHandler(fail).ceConfirmarOperacao(req);
    });b.id='confirm';b.disabled=true;const details=add(root,el('details'));add(details,el('summary','Prévia e protocolo'));add(details,el('pre')).id='preview';details.open=true;
  }
  function orders(root){choose(root,data.lotes.map(l=>({value:l.id,text:(l.numero||l.id)+' · '+l.fornecedor+' · '+l.status})),'PEDIDO');
    if(!selection||selection.detail.tipo!=='PEDIDO')return;const d=selection.detail,c=add(root,el('div',undefined,'card'));add(c,el('h3',d.fornecedor+' · '+(d.numero||'sem número')));add(c,el('p',d.triagem.status,'pill'));if(d.triagem.motivos.length)add(c,el('p',d.triagem.motivos.join(' · '),'muted'));
    const op=operator(c,d),oficial=field(c,'Número oficial do fornecedor',d.oficial),inputs=[];
    table(c,['Produto / cor','Histórico','Código confirmado','UM','Quantidade','Resolução de divergência','Justificativa'],d.itens.map(i=>{
      const cod=el('input');cod.value=i.codigo||'';cod.oninput=invalidate;const um=el('input');um.value=i.unidade||'';um.oninput=invalidate;const q=number(i.qtd),ck=el('input');ck.type='checkbox';ck.onchange=invalidate;const j=el('input');j.placeholder='Obrigatória se houver diferença';j.oninput=invalidate;
      inputs.push({id:i.id,cod,um,q,ck,j});return [i.produto+' / '+i.cor,(i.codigoHistorico||'sem código')+' · '+(i.unidadeHistorica||'sem UM')+' · '+i.qtdHistorica,cod,um,q,ck,j];
    }));if(d.aprovado){add(c,el('p','Existe uma decisão registrada. Use Retomar operações se ela estiver incompleta. Não crie outra aprovação para este lote.','notice'));return;}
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
      const options=i=>[{value:'',text:'Selecione pedido com saldo disponível'}].concat(
        d.candidatos.filter(p=>p.codigo===i.codigo&&p.unidade===i.unidade&&
          String(p.data).slice(0,10)<=String(i.data).slice(0,10))
          .map(p=>({value:p.id,text:p.numero+' · '+p.codigo+' · '+p.disponivel+' '+p.unidade+' disponíveis'}))),inputs=[];
      const body=table(c,['Item NF','Quantidade NF','Pedido','Quantidade vinculada','Recebido agora',''],[]);
      function addLink(i,q,pedido) {
        const tr=add(body,el('tr')),sel=select(options(i),pedido||''),qty=number(q),recebido=number(q),entry={item:i.id,sel,qty,recebido,active:true};inputs.push(entry);
        [i.produto+' · '+i.codigo,i.qtd+' '+i.unidade,sel,qty,recebido].forEach(v=>{const td=add(tr,el('td'));v&&v.nodeType?td.appendChild(v):td.textContent=v;});
        const td=add(tr,el('td'));button(td,'Dividir',()=>{addLink(i,0,'');invalidate();},true);
        button(td,'Remover',()=>{entry.active=false;tr.remove();invalidate();},true);
        recebido.oninput=invalidate;qty.oninput=invalidate;
        return entry;
      }
      d.itens.forEach(i=>{const sug=sugestoes.get(i.id),auto=sug&&sug.estado==='UNICO'?sug.pedido:'';addLink(i,i.qtd,auto);if(sug&&sug.estado!=='UNICO')add(c,el('p',i.produto+': '+sug.motivo,'notice'));});
      const check=add(c,el('label')),fiscal=add(check,el('input'));fiscal.type='checkbox';fiscal.onchange=invalidate;
      add(check,el('span',' Conferi o documento e a situação fiscal quando aplicável. O sistema não consulta a SEFAZ; dados fictícios são apenas de TESTE.'));

      add(c,el('p','Vínculos preenchidos automaticamente só quando existe exatamente um pedido com fornecedor, código, unidade, data e saldo compatíveis. Revise a prévia antes de confirmar.','muted'));
      decision(c,'FLUXO_NF',()=>{
        const ativos=inputs.filter(x=>x.active);
        return {chave:d.chave,modo:'RECEBIDO_JUNTO',responsavel:op.responsavel.value,documento:op.documento.value,
          situacaoFiscalConferida:fiscal.checked,referencia:referencia.value,
          vinculos:ativos.map(x=>({item:x.item,pedido:x.sel.value,qtd:Number(x.qty.value)})),
          recebimentos:ativos.map(x=>({item:x.item,pedido:x.sel.value,qtd:Number(x.recebido.value)}))};
      });
    }else{add(c,el('p','Faturamento: '+d.faturamento.estado,'pill'));if(d.faturamento.estado!=='CONCLUIDO'){add(c,el('p','Use Retomar operações para concluir o faturamento.','notice'));return;}
      if(d.faturamento.linhas.every(l=>l.restante===0)) {
        add(c,el('p','Recebimento integral concluído. Esta NF não possui saldo em trânsito para baixar.','notice'));return;
      }
      const ref=field(c,'Referência única do recebimento (ex.: REC-001)',''),inputs=[];
      table(c,['Item','Pedido','Faturado','Recebido','Em transporte','Recebido agora'],d.faturamento.linhas.map(l=>{const i=d.itens.find(i=>i.id===l.item),q=number(l.restante);inputs.push({l,q});return [i.produto,l.pedido.split('|').slice(-2).join(' / '),l.qtd,l.recebido,l.restante,q];}));
      decision(c,'RECEBIMENTO',()=>({chave:d.chave,referencia:ref.value,responsavel:op.responsavel.value,documento:op.documento.value,linhas:inputs.map(x=>({item:x.l.item,pedido:x.l.pedido,qtd:Number(x.q.value)})).filter(x=>x.qtd!==0)}));
    }
  }
  function balances(root){
    const actions=add(root,el('div',undefined,'actions'));
    button(actions,'Prévia da publicação nas montagens (sem gravar)',()=>{
      const target=$('publicacaoPrevia');target.textContent='Conferindo códigos, unidades, histórico e cobertura...';
      setBusy(true);
      google.script.run.withSuccessHandler(r=>{setBusy(false);target.textContent=JSON.stringify(r,null,2);})
        .withFailureHandler(e=>{setBusy(false);target.textContent='';fail(e);})
        .cePainelPreviaPublicacaoSaldos();
    },true);
    button(actions,'Prévia de saldos — fornecedores autorizados (TESTE)',()=>{
      const target=$('publicacaoPrevia');target.textContent='Conferindo todos os destinos de sincronização autorizados em TESTE...';
      setBusy(true);
      google.script.run.withSuccessHandler(r=>{setBusy(false);target.textContent=JSON.stringify(r,null,2);})
        .withFailureHandler(e=>{setBusy(false);target.textContent='';fail(e);})
        .cePainelPreviaSincronizacaoSaldosTeste();
    },true);
    button(actions,'Sincronizar saldos — fornecedores autorizados (TESTE)',()=>{
      if(!confirm('Sincronizar F/G nas montagens dos fornecedores autorizados na aba Destinos - Saldos LAB? Fornecedores bloqueados serão listados. Saldos sem cobertura permanecem vazios. Nenhum envio financeiro externo.'))return;
      const target=$('publicacaoPrevia');target.textContent='Validando vínculos e atualizando montagens autorizadas em TESTE...';
      setBusy(true);
      google.script.run.withSuccessHandler(r=>{
        setBusy(false);ultimoResultadoSaldos=JSON.stringify(r,null,2);target.textContent=ultimoResultadoSaldos;load();
      }).withFailureHandler(e=>{setBusy(false);target.textContent='';fail(e);})
        .cePainelSincronizarSaldosTeste();
    });
    button(actions,'Copiar último JSON da sincronização',()=>{
      if(!ultimoResultadoSaldos){msg('Nenhuma sincronização foi executada neste painel ainda.',true);return;}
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
  function finance(root){const c=add(root,el('div',undefined,'card'));add(c,el('p','A fila só é preparada após receber todos os itens e conferir as parcelas do XML. Valores de unidades diferentes não são somados para estoque.','muted'));table(c,['NF','Total R$','Parcelas','Situação','Vencimentos'],data.fila.map(f=>[f.numero,Number(f.total).toFixed(2),f.parcelas,f.status,f.vencimentos]));}
  function diagnosis(root){const c=add(root,el('div',undefined,'card'));add(c,el('p','O diagnóstico lê as tabelas e confere rastreabilidade. Os testes internos usam dados em memória.','muted'));
    button(c,'Verificar integridade',()=>{setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);$('diag').textContent=JSON.stringify(r,null,2);}).withFailureHandler(fail).diagnosticarConsolidadoraV3();});
    button(c,'Executar testes internos',()=>{setBusy(true);google.script.run.withSuccessHandler(r=>{setBusy(false);$('diag').textContent=JSON.stringify(r,null,2);}).withFailureHandler(fail).testarRegrasConsolidadoraV3();},true);add(c,el('pre')).id='diag';
    const row=add(root,el('div',undefined,'actions'));button(row,'Atualizar triagem F12',()=>maintenance('TRIAGEM','Atualizar a triagem F12'),true);button(row,'Atualizar visão de trânsito NF',()=>maintenance('TRANSITO','Atualizar trânsito das notas já importadas'),true);button(row,'Recalcular saldos locais',()=>maintenance('SALDOS','Recalcular saldos de teste'),true);button(row,'Retomar operações',()=>maintenance('RETOMAR','Retomar operações e conciliar fila'),true);
  }

  /** Painel de simulações sem scripts descartáveis; utiliza a aprovação normal da V3. */
  let simModo='PEDIDO',simCache=null,simPreview=null;
  function simRun(fn,req,onOk){
    setBusy(true);
    google.script.run.withSuccessHandler(v=>{setBusy(false);onOk(v);})
      .withFailureHandler(fail)[fn](req);
  }
  function simDecision(root,prever,executar,build){
    const actions=add(root,el('div',undefined,'actions'));
    const out=add(root,el('pre'));out.id='simPrevia';
    const previewBtn=button(actions,'1. Gerar prévia',()=>{
      simPreview=null;confirmBtn.disabled=true;out.textContent='Conferindo dados...';
      let d;try{d=build();}catch(e){fail(e);return;}
      simRun(prever,d,r=>{simPreview=r;out.textContent=JSON.stringify(r.previa,null,2);confirmBtn.disabled=false;});
    },true);
    const confirmBtn=button(actions,'2. Confirmar simulação',()=>{
      if(!simPreview||!confirm('Confirmar a simulação exatamente como exibida na prévia?'))return;
      const p=simPreview;simRun(executar,{plano:p.previa,token:p.token,confirmado:true},result=>{
        simPreview=null;msg(JSON.stringify(result,null,2));load();
      });
    });confirmBtn.disabled=true;
    const limpar=()=>{simPreview=null;confirmBtn.disabled=true;out.textContent='Prévia invalidada após alteração. Gere outra.';};
    root.querySelectorAll('input,select,textarea').forEach(x=>{
      x.addEventListener('input',limpar);x.addEventListener('change',limpar);
    });
  }
  function simFormPedido(root,sim){
    const card=add(root,el('div',undefined,'card'));
    add(card,el('h3','Criar e homologar um pedido fictício'));
    add(card,el('p','O histórico configurado receberá um novo pedido; a V3 o importará e homologará usando as funções originais.','muted'));
    const fornecedor=select(sim.fornecedores.map(x=>({value:x.id,text:x.nome+' · '+x.cnpj})));add(card,fornecedor);
    const area=add(card,el('div'));
    function cat(){area.textContent='Carregando produtos ativos...';const sel=fornecedor.value;
      simRun('ceSimulacaoCatalogo',{fornecedor:sel},r=>{
        if(fornecedor.value!==sel)return;area.textContent='';
        if(!r.itens.length){add(area,el('p','Fornecedor sem produtos ativos.','notice'));return;}
        const product=select(r.itens.map(x=>({value:x.sku,text:x.sku+' · '+x.produto+' · '+x.nomeCor+' · '+x.codigo+' / '+x.unidade})));
        add(area,el('p','Produto'));add(area,product);
        const line=add(area,el('div',undefined,'row'));
        const qtd=field(line,'Quantidade do pedido','4','number');
        const preco=field(line,'Preço unitário simulado (R$)','12.50','number');
        const op=operator(area,{responsavel:'OPERADOR TESTE',documento:'SIMULAÇÃO V3 — PEDIDO FICTÍCIO'});
        simDecision(area,'ceSimulacaoPreviaPedido','ceSimulacaoCriarPedido',()=>({
          fornecedor:sel,sku:product.value,qtd:Number(qtd.value),preco:Number(preco.value),
          responsavel:op.responsavel.value,documento:op.documento.value}));
      });
    }
    fornecedor.onchange=()=>{simPreview=null;cat();};if(sim.fornecedores.length)cat();
    else add(area,el('p','Nenhum fornecedor de testes está ativo.','notice'));
  }
  function simFormHomologar(root,sim){
    const card=add(root,el('div',undefined,'card'));add(card,el('h3','Homologar pedido já existente no histórico'));
    add(card,el('p','Use após Sincronizar pedidos. O código, a unidade e a quantidade serão conferidos pelo núcleo F12/F14.','muted'));
    if(!sim.pendentes.length){add(card,el('p','Não há pedidos simples aguardando homologação.','muted'));return;}
    const sel=select(sim.pendentes.map(l=>({value:l.id,text:(l.numero||l.id)+' · '+l.itens.length+' item(ns)'})));add(card,sel);
    const area=add(card,el('div'));
    function refresh(){area.textContent='';const l=sim.pendentes.find(x=>x.id===sel.value);
      table(area,['Produto','Código','Unidade','Quantidade'],l.itens.map(i=>[i.produto,i.codigo,i.unidade,i.qtd]));
      const oficial=field(area,'Referência fictícia do fornecedor','LAB-FORN-'+(l.numero||'TESTE'));
      const op=operator(area,{responsavel:'OPERADOR TESTE',documento:'SIMULAÇÃO V3 — HOMOLOGAÇÃO DE PEDIDO'});
      decision(area,'PEDIDO',()=>({lote:l.id,oficial:oficial.value,responsavel:op.responsavel.value,
        documento:op.documento.value,itens:l.itens.map(i=>({id:i.id,codigo:i.codigo,unidade:i.unidade,
          qtd:i.qtd,resolvido:false,justificativa:''}))}));
    }
    sel.onchange=refresh;refresh();
  }
  function simFormNF(root,sim){
    const card=add(root,el('div',undefined,'card'));
    add(card,el('h3','Criar nota fiscal fictícia'));
    add(card,el('p','Somente pedidos homologados com saldo na fábrica. A NF será preparada sem FAT ou REC, mas entrará automaticamente na visão de trânsito. Para testar importação real prefira XML de TESTE na pasta de entrada.','muted'));
    const validos=sim.pedidos.filter(p=>p.fabrica>0);
    if(!validos.length){add(card,el('p','Nenhum pedido com saldo livre na fábrica. Crie primeiro um pedido fictício.','notice'));return;}
    const ped=select(validos.map(p=>({value:p.id,text:p.id+' · '+p.produto+' · '+p.fabrica+' '+p.unidade+' na fábrica'})));
    add(card,ped);
    const line=add(card,el('div',undefined,'row'));
    const qtd=field(line,'Quantidade a faturar',String(validos[0].fabrica),'number');
    const preco=field(line,'Preço unitário fictício (R$)','12.50','number');
    const venc=field(line,'Vencimento fictício','2026-12-20','date');
    const op=operator(card,{responsavel:'OPERADOR TESTE',documento:'SIMULAÇÃO V3 — NF FICTÍCIA SEM XML'});
    simDecision(card,'ceSimulacaoPreviaNF','ceSimulacaoCriarNF',()=>({
      pedido:ped.value,qtd:Number(qtd.value),preco:Number(preco.value),vencimento:venc.value,
      responsavel:op.responsavel.value,documento:op.documento.value}));
  }
  function simFormFat(root,sim){
    const card=add(root,el('div',undefined,'card'));add(card,el('h3','Vincular NF sem recebimento (opcional)'));
    add(card,el('p','A NF já aparece em trânsito desde a importação. Esta opção registra somente FAT para vínculo com pedido; não confirma recebimento e não cria uma segunda carga em transporte. Para receber, use a opção de recebimento abaixo.','notice'));
    const nfs=sim.nfs.filter(n=>!n.faturada&&n.itens.length===1);
    if(!nfs.length){add(card,el('p','Nenhuma NF fictícia aguardando FAT.','muted'));return;}
    const nf=select(nfs.map(n=>({value:n.chave,text:'NF '+n.numero+' · '+n.itens[0].produto+' · '+n.itens[0].qtd+' '+n.itens[0].unidade})));add(card,nf);
    const area=add(card,el('div'));
    function refresh(){area.textContent='';const n=nfs.find(x=>x.chave===nf.value),i=n.itens[0];
      const candidates=sim.pedidos.filter(p=>p.cnpj===n.cnpj&&p.codigo===i.codigo&&p.unidade===i.unidade&&p.fabrica>0&&p.data.slice(0,10)<=n.data.slice(0,10));
      if(!candidates.length){add(area,el('p','Não há pedido homologado com saldo disponível compatível.','notice'));return;}
      const ped=select(candidates.map(p=>({value:p.id,text:p.id+' · '+p.fabrica+' disponíveis'})));add(area,el('p','Pedido de destino'));add(area,ped);
      const qtd=field(area,'Quantidade vinculada',String(i.qtd),'number');
      const op=operator(area,{responsavel:'OPERADOR TESTE',documento:'SIMULAÇÃO V3 — FAT SEM RECEBIMENTO'});
      const l=add(area,el('label')),check=add(l,el('input'));check.type='checkbox';check.onchange=invalidate;
      add(l,el('span',' Confirmo que é apenas documento fictício de laboratório, sem validade SEFAZ.'));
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
    if(!nfs.length){add(card,el('p','Nenhuma NF simulada de um item com saldo a receber. Para múltiplos itens ou vínculos use Notas e recebimentos.','muted'));return;}
    const nf=select(nfs.map(n=>({value:n.chave,text:'NF '+n.numero+' · '+n.itens[0].produto+' · '+
      (n.faturada?n.vinculos[0].restante:n.itens[0].qtd)+' '+n.itens[0].unidade+' pendentes'})));add(card,nf);
    const area=add(card,el('div'));
    function refresh(){
      area.textContent='';const n=nfs.find(x=>x.chave===nf.value);
      if(n.faturada){
        const l=n.vinculos[0],qtd=field(area,'Quantidade recebida agora',String(l.restante),'number');
        let seq=1,refSug;do{refSug='REC-LAB-'+n.numero+'-'+String(seq++).padStart(2,'0');}
        while((n.referencias||[]).includes(refSug));
        const ref=field(area,'Referência única (não repetir)',refSug);
        const op=operator(area,{responsavel:'OPERADOR TESTE',documento:'SIMULAÇÃO V3 — RECEBIMENTO FÍSICO'});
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
      let seq=1,refSug;do{refSug='REC-LAB-'+n.numero+'-'+String(seq++).padStart(2,'0');}
      while((n.referencias||[]).includes(refSug));
      const ref=field(area,'Referência única do recebimento',refSug);
      const op=operator(area,{responsavel:'OPERADOR TESTE',documento:'SIMULAÇÃO V3 — XML IMPORTADO / CONFERÊNCIA FÍSICA'});
      const label=add(area,el('label')),check=add(label,el('input'));check.type='checkbox';check.onchange=invalidate;
      add(label,el('span',' Conferi a identificação e situação fiscal. XMLs CEV3 são fictícios e não possuem autorização SEFAZ.'));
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
    const p=add(card,el('pre'));
    button(card,'Consultar prévia multifornecedor sem gravar',()=>simRun('cePainelPreviaSincronizacaoSaldosTeste',{},x=>p.textContent=JSON.stringify(x,null,2)),true);
    add(card,el('p','O gatilho f135 continua responsável pela atualização automática. Use a aba Saldos para sincronização manual.','muted'));
  }
  function simulacoes(root){
    const nav=add(root,el('div',undefined,'card'));
    add(nav,el('p','Todas as simulações são internas. Nenhuma NF gerada aqui é documento fiscal. Não enviar dados ao financeiro externo.','notice'));
    const choices=[['PEDIDO','Criar pedido fictício'],['HOMOLOGAR','Homologar pedido do histórico'],['NF','Criar NF fictícia'],['FAT','Faturar sem receber'],['REC','Receber NF importada / complementar'],['SALDOS','Conferir saldos']];
    button(nav,'Sincronizar pedidos do histórico',()=>maintenance('SINCRONIZAR','Importar novos pedidos de TESTE'),true);
    const choice=select(choices.map(([value,text])=>({value,text})),simModo);add(nav,choice);
    choice.onchange=()=>{simModo=choice.value;simPreview=null;render();};
    const body=add(root,el('div'));add(body,el('p','Carregando contexto da simulação...','muted'));
    simRun('ceSimulacaoDados',{},sim=>{
      if(page!=='Simulações')return;
      body.textContent='';simCache=sim;
      if(simModo==='PEDIDO')simFormPedido(body,sim);
      else if(simModo==='HOMOLOGAR')simFormHomologar(body,sim);
      else if(simModo==='NF')simFormNF(body,sim);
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
  ceAssert_(CE_CONFIG.PUBLICAR_SALDOS === false && CE_CONFIG.ENVIAR_FINANCEIRO === false,
    'Simulações exigem publicação comercial e envio financeiro externo desativados.');
}
function ceSimFonte_(c, id) {
  ceSimProtecao_();
  const fonte=c.fontes.lista.find(f=>f.id===ceTxt_(id)&&ceNorm_(f.ativo)==='SIM');
  ceAssert_(fonte,'Fornecedor não possui fonte de testes ativa.');
  ceFornecedor_(c,fonte.cnpj,true);
  ceAssert_(ceId_(fonte.historico) && ceId_(fonte.montagem),'Histórico/montagem de testes não configurados.');
  return fonte;
}
function ceSimCatalogo_(c,fonte) {
  const book=SpreadsheetApp.openById(ceId_(fonte.montagem));
  const sh=book.getSheetByName('Cadastro'); ceAssert_(sh,'Cadastro do fornecedor não encontrado.');
  const vals=sh.getDataRange().getDisplayValues();
  const headers=vals.shift().map(ceNorm_);const index=k=>headers.indexOf(k);
  const a=index('SKU'),b=index('COD FORNECEDOR'),c0=index('PRODUTO'),u=index('UNIDADE'),ativo=index('ATIVO');
  ceAssert_([a,b,c0,u,ativo].every(x=>x>=0),'Cadastro sem SKU, código, produto, unidade ou ativo.');
  const cor=index('NOME DA COR'),codCor=index('COD COR'),familia=index('FAMILIA'),interno=index('COD INTERNO');
  const list=vals.filter(r=>ceNorm_(r[ativo])==='SIM'&&r[a]&&r[b]&&r[u]).map(r=>({
    sku:ceTxt_(r[a]),codigo:ceTxt_(r[b]),produto:ceTxt_(r[c0]),
    nomeCor:cor>=0?ceTxt_(r[cor]):'',cor:codCor>=0?ceTxt_(r[codCor]):'',familia:familia>=0?ceTxt_(r[familia]):'',codigoInterno:interno>=0?ceTxt_(r[interno]):'',
    unidade:ceNorm_(r[u])}));
  const ids=new Set();list.forEach(x=>{ceAssert_(!ids.has(x.sku),'SKU duplicado em Cadastro: '+x.sku);ids.add(x.sku);});
  ceAssert_(list.length<=5000,'Catálogo de simulação acima do limite de 5000 SKUs.');
  return list;
}
function ceSimulacaoCatalogo(req) {
  const c=ceContexto_(),f=ceSimFonte_(c,req.fornecedor);
  return {fornecedor:f.id,itens:ceSimCatalogo_(c,f)};
}
function ceSimulacaoDados() {
  const c=ceContexto_();ceSimProtecao_();
  const fornecedores=c.fontes.lista.filter(f=>ceNorm_(f.ativo)==='SIM').map(f=>({id:f.id,cnpj:f.cnpj,nome:f.nome}));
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
    const m=ceMeta_(n.status).registro;return m&&m.simulado===true&&m.ambiente==='TESTE';
  }).map(n=>{
    const d=ceRegistroNf_(c,n.chave,false),fat=d.reg.faturamento,sugestoes=fat?null:ceSugerirVinculosNf_(c,n.chave);
    return {chave:n.chave,numero:n.numero,cnpj:n.cnpj,data:n.data,
      faturada:!!(fat&&fat.estado==='CONCLUIDO'),faturamentoPendente:!!(fat&&fat.estado!=='CONCLUIDO'),sugestoes,
      referencias:c.recebimentos.lista.filter(r=>r.chave===n.chave).map(r=>r.referencia),
      itens:d.itens.map(i=>({id:i.id,codigo:i.codigo,produto:i.produto,unidade:i.unidade,qtd:i.qtd})),
      vinculos:fat&&fat.estado==='CONCLUIDO'?fat.plano.linhas.map(l=>({item:l.item,pedido:l.pedido,
        qtd:l.qtd,recebido:ceRecebido_(c,l.item,l.pedido,''),restante:ceQtd_(l.qtd-ceRecebido_(c,l.item,l.pedido,''))})):[]};
  });
  return {ambiente:'TESTE',fornecedores,pedidos,pendentes,nfs};
}
function ceSimStamp_() {return Utilities.formatDate(new Date(),'America/Sao_Paulo','yyyy-MM-dd_HH-mm-ss');}
function ceSimPlanoPedido_(c,d) {
  const f=ceSimFonte_(c,d.fornecedor),catalogo=ceSimCatalogo_(c,f);
  const item=catalogo.find(x=>x.sku===ceTxt_(d.sku));ceAssert_(item,'SKU de teste ausente/inativo.');
  const qtd=ceNum_(d.qtd),preco=ceNum_(d.preco),stamp=ceTxt_(d.stamp||ceSimStamp_());
  ceAssert_(/^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/.test(stamp),'Identificador do pedido inválido.');
  const data=ceData_(stamp.slice(0,10)),prefixo=ceTxt_(f.prefixo)||'Pedido_';
  const aba=prefixo+stamp,seq=stamp.replace(/\D/g,''),numero='LAB-'+f.id+'-'+seq;
  ceAssert_(numero.length<80 && Math.abs(preco*100-Math.round(preco*100))<0.00001 &&
    Math.abs(qtd*preco*100-Math.round(qtd*preco*100))<0.00001,'Preço/total devem representar centavos inteiros.');
  const op=ceOperador_(d),oficial='LAB-FORN-'+f.id+'-'+seq;
  return {tipo:'PEDIDO_SIMULADO',ambiente:'TESTE',fornecedor:f.id,cnpj:f.cnpj,historico:ceId_(f.historico),
    montagem:ceId_(f.montagem),sku:item.sku,codigo:item.codigo,codigoInterno:item.codigoInterno,
    produto:item.produto,nomeCor:item.nomeCor,cor:item.cor,familia:item.familia,unidade:item.unidade,qtd,preco,
    total:Math.round(qtd*preco*100)/100,data,stamp,aba,numero,oficial,
    responsavel:op.responsavel,documento:op.documento};
}
function ceSimulacaoPreviaPedido(d) {
  const c=ceContexto_(),p=ceSimPlanoPedido_(c,d);
  ceAssert_(!SpreadsheetApp.openById(p.historico).getSheetByName(p.aba),'Já existe pedido com esse identificador. Gere outra prévia.');
  return ceResultado_(p);
}
function ceSimulacaoCriarPedido(req) {
  return ceLock_(()=>{
    const c=ceContexto_(),p=ceSimPlanoPedido_(c,req.plano);ceConfirmar_({confirmado:req.confirmado,token:req.token},p);
    const f=ceSimFonte_(c,p.fornecedor),book=SpreadsheetApp.openById(p.historico),indice=book.getSheetByName('Índice');
    const controle=book.getSheetByName('Controle - Numeração');
    ceAssert_(indice&&controle,'Histórico precisa das abas Índice e Controle - Numeração.');
    const lote=f.id+'|'+p.aba,id=lote+'|2';
    let sh=book.getSheetByName(p.aba);
    if(!sh){
      sh=book.insertSheet(p.aba);sh.getRange('A1:J1').setValues([['COD','COD FORN','PRODUTO','COR','QUANTIDADE','UNIDADE','UN por Pacote','Nome COR','$ UN','$']]);
      sh.getRange('A2:D2').setNumberFormat('@');sh.getRange('F2:H2').setNumberFormat('@');
      sh.getRange('A2:J2').setValues([[p.codigoInterno,p.codigo,p.produto,p.cor,p.qtd,p.unidade,'',p.nomeCor,p.preco,p.total]]);
      sh.getRange('L1:M3').setValues([['Nº pedido',p.numero],['Salvo em',p.stamp.slice(0,10)+' '+p.stamp.slice(11).replace(/-/g,':')],['Data do pedido',p.data]]);
      sh.getRange('N1:O2').setValues([['SKU','FAMÍLIA'],[p.sku,p.familia]]);
      sh.getRange('L9:M9').setValues([['Observações','DOCUMENTO FICTÍCIO — EXCLUSIVAMENTE TESTE V3.']]);
    }else{
      const x=sh.getRange('A2:J2').getDisplayValues()[0];
      ceAssert_(x[1]===p.codigo&&Number(x[4].replace(/\./g,'').replace(',','.'))===p.qtd&&x[5]===p.unidade,
        'Aba de simulação existente com dados divergentes.');
      ceAssert_(sh.getRange('M1').getDisplayValue()===p.numero,'Número existente divergente.');
    }
    const last=indice.getLastRow(),nomes=last>=4?indice.getRange(4,1,last-3,1).getDisplayValues().flat():[];
    ceAssert_(nomes.filter(x=>x===p.numero).length<=1,'Número duplicado no índice.');
    if(!nomes.includes(p.numero)){
      const r=Math.max(4,last+1);indice.getRange(r,1,1,6).setValues([[p.numero,p.stamp.replace('_',' '),
        '=HYPERLINK("#gid='+sh.getSheetId()+'";"Abrir pedido")',1,p.qtd,p.total]]);
    }
    const nControle=controle.getLastRow(),registrados=nControle>=2?
      controle.getRange(2,1,nControle-1,1).getDisplayValues().flat():[];
    ceAssert_(registrados.filter(x=>x===p.numero).length<=1,'Número duplicado no controle.');
    if(!registrados.includes(p.numero)){
      controle.getRange(Math.max(2,nControle+1),1,1,12).setValues([[
        p.numero,f.id,p.data,Number(p.stamp.slice(11).replace(/-/g,'')),
        'SALVO',p.montagem,p.stamp.slice(0,10)+' '+p.stamp.slice(11).replace(/-/g,':'),
        p.aba,p.stamp.slice(0,10)+' '+p.stamp.slice(11).replace(/-/g,':'),
        'SIMULAÇÃO V3 - PEDIDO FICTÍCIO','PAINEL SIMULAÇÕES','TESTE V3'
      ]]);
    }
    // Importação e homologação pelas funções originais da V3.
    const sync=ceSincronizar_(c,true);ceAssert_(c.lotes.idx.has(lote),'Lote criado não foi reconhecido.');
    if(!c.pedidos.idx.has(id)){
      const plano=cePlanejarPedido_(c,{lote,oficial:p.oficial,responsavel:p.responsavel,documento:p.documento,
        itens:[{id,codigo:p.codigo,unidade:p.unidade,qtd:p.qtd,resolvido:false,justificativa:''}]});
      ceAplicarPedido_(c,plano);
    }else cePedidoGerenciado_(c,id);
    return {status:'PEDIDO_FICTICIO_HOMOLOGADO_TESTE',fornecedor:p.fornecedor,numero:p.numero,
      pedido:id,qtd:p.qtd,unidade:p.unidade,produto:p.produto,referencia:sh.getSheetId(),sincronizacao:sync};
  });
}
function ceSimDigito_(seq) {
  let soma=0,peso=2;for(let i=seq.length-1;i>=0;i--){soma+=Number(seq[i])*peso;peso=peso===9?2:peso+1;}
  const r=soma%11;return r===0||r===1?0:11-r;
}
function ceSimChave_(cnpj,numero,stamp) {
  const aamm=stamp.slice(2,4)+stamp.slice(5,7);
  const base='42'+aamm+cnpj+'55'+'999'+numero+'1'+numero.slice(-8);
  ceAssert_(base.length===43,'Base da chave de simulação inválida.');
  return ceChaveNf_(base+String(ceSimDigito_(base)));
}
function ceSimProximoNumero_(c) {
  const usados=c.nfs.lista.map(n=>ceTxt_(n.numero)).filter(n=>/^99\d{7}$/.test(n)).map(Number);
  const numero=String(Math.max(990000000,...usados)+1);
  ceAssert_(/^99\d{7}$/.test(numero),'Faixa de NFs fictícias esgotada.');return numero;
}
function ceSimPlanoNF_(c,d) {
  ceSimProtecao_();const pedido=cePedidoGerenciado_(c,ceTxt_(d.pedido)).pedido;
  const fonte=ceSimFonte_(c,c.fontes.lista.find(f=>f.cnpj===pedido.fornecedor)?.id);
  const saldo=ceSaldoPedido_(c,pedido.id),qtd=ceNum_(d.qtd),preco=ceNum_(d.preco);
  ceAssert_(qtd<=saldo.fabrica,'Quantidade supera saldo livre na fábrica.');
  const numero=ceTxt_(d.numero||ceSimProximoNumero_(c));
  const existe=c.nfs.idx.get(ceTxt_(d.chave));
  ceAssert_((existe&&existe.numero===numero)||numero===ceSimProximoNumero_(c),'Número fictício ficou desatualizado. Gere outra prévia.');
  const stamp=ceTxt_(d.stamp||ceSimStamp_());ceAssert_(/^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/.test(stamp),'Data simulada inválida.');
  const data=ceData_(stamp.slice(0,10)),vencimento=ceData_(ceTxt_(d.vencimento||'2026-12-20'));
  ceAssert_(data>=pedido.data.slice(0,10),'NF fictícia não pode ser anterior ao pedido.');
  const chave=ceSimChave_(fonte.cnpj,numero,stamp),total=Math.round(qtd*preco*100)/100;
  if(existe)ceAssert_(existe.chave===chave&&existe.cnpj===fonte.cnpj,'NF simulada existente conflitante.');
  ceAssert_(total>0&&Math.abs(preco*100-Math.round(preco*100))<0.00001&&
    Math.abs(qtd*preco*100-total*100)<0.001,'Total fictício inválido. Use valor unitário em centavos.');
  const op=ceOperador_(d);
  return {tipo:'NF_SIMULADA',ambiente:'TESTE',fornecedor:fonte.id,cnpj:fonte.cnpj,pedido:pedido.id,
    codigo:pedido.codigo,produto:pedido.produto,unidade:pedido.unidade,qtd,preco,total,
    numero,chave,stamp,data,vencimento,responsavel:op.responsavel,documento:op.documento};
}
function ceSimulacaoPreviaNF(d) {return ceResultado_(ceSimPlanoNF_(ceContexto_(),d));}
function ceSimulacaoCriarNF(req) {
  return ceLock_(()=>{
    const c=ceContexto_(),p=ceSimPlanoNF_(c,req.plano);
    ceConfirmar_({confirmado:req.confirmado,token:req.token},p);
    const item={id:p.chave+'|1',chave:p.chave,nItem:1,numero:p.numero,
      data:p.data+'T12:00:00-03:00',cnpj:p.cnpj,codigo:p.codigo,
      produto:p.produto+' — SIMULAÇÃO SEM VALIDADE FISCAL',qtd:p.qtd,
      unidade:p.unidade,preco:p.preco,valor:p.total,
      arquivo:'SIMULACAO_INTERNA_SEM_XML_'+p.numero,
      status:'SIMULAÇÃO INTERNA · SEM VALIDADE FISCAL · CEV3'};
    const centavos=Math.round(p.total*100);
    const hash=ceHash_([p.chave,p.numero,p.cnpj,centavos,centavos,centavos,
      [['001',p.vencimento,centavos]]]);
    const documentoHash=ceHash_([hash,[ceFiscalItem_(item)]]);
    const meta={versao:3,tipo:'NF',ambiente:'TESTE',xml:{hash:documentoHash,estado:'CONCLUIDO',origem:'SIMULACAO_INTERNA_SEM_XML'},
      faturamento:null,simulado:true,nota:'DOCUMENTO FICTÍCIO SEM SEFAZ. APENAS TESTE.'};
    const existente=c.nfs.idx.get(p.chave);
    if(existente){
      const conferido=ceRegistroNf_(c,p.chave,false);
      ceAssert_(conferido.nf.numero===p.numero&&conferido.itens.length===1 &&
        conferido.itens[0].qtd===p.qtd&&conferido.itens[0].codigo===p.codigo,'NF simulada existente diverge do plano.');
      const transito=ceAtualizarTransitoNf_(c);
      return {status:'NF_FICTICIA_JA_EXISTE',numero:p.numero,chave:p.chave,pedido:p.pedido,transito};
    }
    const parcial=c.parcelas.idx.get(p.chave+'|001');
    const now=parcial?parcial.importado:ceAgora_();
    cePut_(c.nfItens,item);
    cePut_(c.parcelas,{id:p.chave+'|001',chave:p.chave,numero:p.numero,cnpj:p.cnpj,
      parcela:'001',vencimento:p.vencimento,valor:p.total,arquivo:item.arquivo,
      status:'SIMULAÇÃO INTERNA · NÃO É COBRANÇA',hash,importado:now});
    cePut_(c.nfs,{chave:p.chave,numero:p.numero,cnpj:p.cnpj,razao:p.fornecedor+' — DADOS SIMULADOS',
      data:item.data,total:p.total,produtos:p.total,liquido:p.total,totalDuplicatas:p.total,
      numeroParcelas:1,cobranca:'PARCELAS CONFERIDAS',arquivo:item.arquivo,
      protocolo:'SEM AUTORIZACAO SEFAZ - SIMULACAO',tipo:'SIMULACAO INTERNA · NAO E NOTA FISCAL',
      status:ceComMeta_('SIMULAÇÃO INTERNA — SEM VALIDADE FISCAL',meta),
      resumo:'001 '+p.vencimento+' R$ '+p.total.toFixed(2)+' (SIMULADO)',hash,importado:now});
    ceRegistroNf_(c,p.chave,false);
    const transito=ceAtualizarTransitoNf_(c);
    return {status:'NF_FICTICIA_PREPARADA',numero:p.numero,chave:p.chave,item:item.id,
      pedido:p.pedido,qtd:p.qtd,valor:p.total,recebimentosNovos:0,transito,
      proximaAcao:'AGUARDAR RECEBIMENTO FISICO OU VINCULAR E RECEBER NO PAINEL'};
  });
}
