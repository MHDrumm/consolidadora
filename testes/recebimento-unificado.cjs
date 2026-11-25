'use strict';
/** Testes locais de regressão — não acessam Drive ou Apps Script. */
const assert=require('assert'),fs=require('fs'),vm=require('vm'),path=require('path');
const base=path.join(__dirname,'../pacote');
const src05=fs.readFileSync(path.join(base,'05_Painel_Central.gs'),'utf8');
const src03=fs.readFileSync(path.join(base,'03_Notas_Recebimentos.gs'),'utf8');
const html=src05.match(/return String\.raw`([\s\S]*?)`;\s*\}/);
assert(html,'HTML do painel ausente');const js=html[1].match(/<script>([\s\S]*?)<\/script>/);
assert(js,'JavaScript do painel ausente');
new vm.Script(src03);new vm.Script(src05);new vm.Script(js[1]);
let total=0;const test=(name,fn)=>{fn();total++;console.log('OK — '+name)};
function el(tag){const n={nodeType:1,tag,children:[],parentNode:null,text:'',style:{},attributes:{},validity:{valid:true,badInput:false},
 setAttribute(key,value){this.attributes[key]=value},
 appendChild(x){x.parentNode=this;this.children.push(x);return x},
 after(x){x.parentNode=this.parentNode;const siblings=this.parentNode.children;siblings.splice(siblings.indexOf(this)+1,0,x)},
 remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this)},
 set textContent(s){this.text=String(s??'');this.children=[]},get textContent(){return this.text},
 select(){this._selected=true},get options(){return this.children}};
 let val='';Object.defineProperty(n,'value',{get(){return val},set(v){val=v===''&&tag==='select'&&n.children.length&&!n.children.some(x=>x.value==='')?n.children[0].value:v}});
 return n;
}
function find(n,p){return [...(p(n)?[n]:[]),...n.children.flatMap(x=>find(x,p))]}
const body=el('body'),doc={body,createElement:el,getElementById(id){return find(body,x=>x.id===id)[0]||null},
 querySelectorAll(){return find(body,x=>['button','input','select','textarea'].includes(x.tag))},execCommand(){return true}};
let last=null;const runner={withSuccessHandler(f){this.success=f;return this},withFailureHandler(f){this.failure=f;return this},
 cePainelDados(){return this},cePreviaOperacao(r){
   last=r;
   let previa=r.dados;
   if(r.acao==='CANCELAR_SALDOS')previa={...r.dados,itens:r.dados.itens.map(i=>({
     ...i,codigo:i.pedido,produto:'NATURAL CRU',unidade:'UN',antes:{disponivel:4},depois:{disponivel:4-i.quantidade}
   }))};
   if(r.acao==='FLUXO_NF')previa={faturamento:{linhas:r.dados.vinculos},
     recebimento:r.dados.recebimentos?{linhas:r.dados.recebimentos}:null};
   this.success({previa,token:'TOKEN'});return this;
 }};
const browser=vm.createContext({console,Map,Set,document:doc,confirm:()=>true,google:{script:{run:runner}}});
vm.runInContext(js[1],browser);
function show(detail){
  body.children=[];
  const root=el('main');
  body.appendChild(root);
  browser.detail=detail;
  vm.runInContext("data={ambiente:'PRODUCAO',nfs:[{id:detail.chave,numero:detail.numero}]};selection={id:detail.chave,detail};",browser);
  browser.notes(root);
  return root;
}
const item={id:'CHAVE008|1',codigo:'120/100',produto:'NATURAL CRU',unidade:'UN',qtd:2,data:'2026-11-15'};
const candidato={id:'PEDIDO-4',numero:'ER-LAB-005',codigo:item.codigo,unidade:item.unidade,data:'2026-11-14',disponivel:4};
const baseNF={tipo:'NF',chave:'CHAVE008',numero:'990001008',cnpj:'07182774000120',total:25,
  compraAntiga:'SEM_PEDIDO_LEGADO',excedente:'EXCEDENTE_SEM_PEDIDO',itens:[item],candidatos:[candidato],
  sugestoes:{itens:[{item:item.id,estado:'UNICO',pedido:candidato.id}]}};
const previa=root=>find(root,x=>x.tag==='button'&&x.textContent==='1. Gerar prévia')[0];
test('Notas e recebimentos prepara FLUXO_NF e recebimento parcial',()=>{
 const r=show(baseNF),received=find(r,x=>x.tag==='input'&&x.type==='number')[1];
 received.value='1';received.oninput();
 const checkbox=find(r,x=>x.tag==='input'&&x.type==='checkbox')[0];checkbox.checked=true;checkbox.onchange();
 previa(r).onclick();
 assert.equal(last.acao,'FLUXO_NF');assert.equal(last.dados.modo,'RECEBIDO_JUNTO');
 assert.equal(last.dados.vinculos[0].qtd,2);assert.equal(last.dados.recebimentos[0].qtd,1);
 assert.equal(last.dados.vinculos[0].pedido,candidato.id);assert.equal(last.dados.situacaoFiscalConferida,true);
});
test('Vincular NF sem recebimento usa o mesmo formulário e preserva vários itens',()=>{
 const segundo={...item,id:'CHAVE008|2'};
 const r=show({...baseNF,itens:[item,segundo],sugestoes:{itens:[...baseNF.sugestoes.itens,
   {item:segundo.id,estado:'UNICO',pedido:candidato.id}]}});
 const modo=doc.getElementById('modoNf'),pedidos=find(r,x=>x.tag==='select').slice(2);
 pedidos[0].value=baseNF.compraAntiga;
 previa(r).onclick();
 assert.equal(doc.getElementById('confirm').disabled,false);
 modo.value='EM_TRANSITO';modo.onchange();
 assert.equal(doc.getElementById('confirm').disabled,true);
 assert.equal(pedidos[0].value,'');
 assert.equal(pedidos[0].options[1].hidden,true);
 pedidos[0].value=candidato.id;
 previa(r).onclick();
 assert.equal(last.acao,'FLUXO_NF');
 assert.equal(last.dados.modo,'EM_TRANSITO');
 assert.equal(last.dados.vinculos.length,2);
 assert.equal(last.dados.vinculos[1].item,segundo.id);
 assert.equal(last.dados.referencia,undefined);
 assert.equal(last.dados.recebimentos,undefined);
 assert.equal(last.dados.compraAntigaSemPedido,undefined);
 modo.value='RECEBIDO_JUNTO';modo.onchange();
 assert.equal(pedidos[0].options[1].hidden,false);
});
test('NF já faturada usa somente REC para segundo recebimento',()=>{
 const r=show({...baseNF,faturamento:{estado:'CONCLUIDO',
   linhas:[{item:item.id,pedido:candidato.id,qtd:2,recebido:1,restante:1}]}});
 previa(r).onclick();
 assert.equal(last.acao,'RECEBIMENTO');assert.equal(last.dados.linhas[0].qtd,1);
});
test('Saldo parcial sugere duas linhas e a prévia mostra o excedente com a sua quantidade',()=>{
 const detalhe={...baseNF,itens:[{...item,qtd:6}],sugestoes:{itens:[
   {item:item.id,pedido:candidato.id,estado:'PARCIAL',qtd:4,motivo:'Saldo parcial'}
 ]}};
 const r=show(detalhe),[pedido,restante]=find(r,x=>x.tag==='select').slice(2);
 const quantidades=find(r,x=>x.tag==='input'&&x.type==='number');
 assert.equal(pedido.value,candidato.id);assert.equal(restante.value,'');
 assert.deepEqual(quantidades.map(x=>x.value),['4','4','2','2']);
 const compraAntiga=find(r,x=>x.textContent==='Marcar linhas sem vínculo como compra antiga')[0];
 compraAntiga.onclick();assert.equal(restante.value,'');
 restante.value=detalhe.excedente;restante.onchange();
 const modo=doc.getElementById('modoNf');modo.value='EM_TRANSITO';modo.onchange();
 assert.equal(restante.value,detalhe.excedente);
 previa(r).onclick();
 assert.deepEqual(JSON.parse(JSON.stringify(last.dados.vinculos)),[
   {item:item.id,pedido:candidato.id,qtd:4},{item:item.id,pedido:detalhe.excedente,qtd:2}
 ]);
 assert.equal(last.dados.recebimentos,undefined);
 const painel=doc.getElementById('preview');
 assert.equal(find(painel,x=>x.tag==='td'&&x.textContent===candidato.numero).length,1);
 assert.equal(find(painel,x=>x.tag==='td'&&x.textContent==='Excedente sem pedido').length,1);
 modo.value='RECEBIDO_JUNTO';modo.onchange();
 previa(r).onclick();
 assert.deepEqual(JSON.parse(JSON.stringify(last.dados.recebimentos)),JSON.parse(JSON.stringify(last.dados.vinculos)));
});
test('Escolher um pedido com saldo parcial reparte a quantidade e deixa a sobra ao lado',()=>{
 const outro={...candidato,id:'PEDIDO-5',numero:'ER-LAB-006',disponivel:1};
 const r=show({...baseNF,itens:[{...item,qtd:7}],candidatos:[candidato,outro],sugestoes:{itens:[]}});
 let [primeiro]=find(r,x=>x.tag==='select').slice(2);
 primeiro.value=candidato.id;primeiro.onchange();
 let [,segundo]=find(r,x=>x.tag==='select').slice(2);
 segundo.value=outro.id;segundo.onchange();
 const [, ,sobra]=find(r,x=>x.tag==='select').slice(2);
 assert.equal(sobra.value,'');
 assert.deepEqual(find(r,x=>x.tag==='input'&&x.type==='number').map(x=>x.value),['4','4','1','1','2','2']);
});
test('FAT ainda PREPARADO orienta a retomada e não abre segundo fluxo',()=>{
 const r=show({...baseNF,faturamento:{estado:'PREPARADO'}});
 assert(!previa(r));
 assert(find(r,x=>x.textContent.includes('Use Retomar operações')).length);
});
test('Pedidos envia as quantidades preenchidas e um formulário para todo o cancelamento',()=>{
 const r=el('main');
 body.children=[];
 body.appendChild(r);
 const itens=[4,4,4,0].map((cancelavel,i)=>({id:'P'+i,codigo:'C'+i,produto:'NATURAL CRU',cor:'CRU',
   unidade:'UN',qtd:4,saldo:{faturado:4-cancelavel,cancelado:0,fabrica:cancelavel,cancelavel}}));
 browser.cancelarSaldo(r,{lote:'PEDIDO-1',itens});
 const quantidades=find(r,x=>x.tag==='input'&&x.type==='number');
 assert.equal(quantidades.length,3);
 assert.equal(quantidades[0].max,'4');
 assert.equal(quantidades[0].attributes['aria-label'],'Quantidade a cancelar: C0 · NATURAL CRU / CRU');
 quantidades[0].value='1';
 quantidades[2].value='3';
 const [responsavel,documento]=find(r,x=>x.tag==='input'&&x.type!=='number');
 responsavel.value='Operadora';
 documento.value='Confirmação 123';
 find(r,x=>x.tag==='textarea')[0].value='Produto descontinuado';
 previa(r).onclick();
 assert.equal(last.acao,'CANCELAR_SALDOS');
 assert.deepStrictEqual(JSON.parse(JSON.stringify(last.dados)),{
   lote:'PEDIDO-1',itens:[{pedido:'P0',quantidade:1},{pedido:'P2',quantidade:3}],
   responsavel:'Operadora',documento:'Confirmação 123',motivo:'Produto descontinuado'
 });
 const painel=doc.getElementById('preview'),confirmar=doc.getElementById('confirm');
 assert.equal(find(painel,x=>x.tag==='td'&&x.textContent==='P0').length,1);
 assert.equal(find(painel,x=>x.tag==='td'&&x.textContent==='P2').length,1);
 assert.equal(confirmar.disabled,false);
 quantidades[0].oninput();
 assert.equal(painel.children.length,0);
 assert.equal(confirmar.disabled,true);
});
test('JSON de sincronização permanece após renderizar',()=>{
 assert(js[1].includes("ultimoResultadoSaldos=JSON.stringify(r,null,2);target.textContent=ultimoResultadoSaldos;"));
 assert(js[1].includes("add(root,el('pre',ultimoResultadoSaldos)).id='publicacaoPrevia'"));
});
test('Painel não cria gatilhos ou escreve no financeiro externo',()=>{
 assert(!src05.includes('ScriptApp.newTrigger'));assert(!src05.includes('ENVIAR_FINANCEIRO'));
});
const ev=[],ctx=vm.createContext({Map,Set,console,CE_CONFIG:{AMBIENTE:'TESTE'},
 ceAssert_:(yes,message)=>{if(!yes)throw Error(message)},ceTxt_:v=>String(v??'').trim(),ceNorm_:v=>String(v??'').toUpperCase(),
 ceNum_:v=>{if(typeof v!=='number'||v<=0)throw Error('Quantidade inválida');return v},ceJson_:JSON.stringify,
 ceHash_:v=>'HASH_OK',ceEtiqueta_:(teste,producao)=>teste,ceMesmos_:(a,b,msg)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(msg)}});
vm.runInContext(src03,ctx);
ctx.cePlanejarFaturamento_=(c,d)=>({tipo:'FATURAMENTO',chave:d.chave,linhas:d.vinculos,responsavel:d.responsavel,documento:d.documento});
ctx.ceAplicarFaturamento_=()=>{ev.push('FAT');return {status:'NF_FATURADA_EM_TESTE'}};
ctx.cePlanejarRecebimento_=(c,r)=>{ev.push('PREVIA_REC');return {...r,tipo:'RECEBIMENTO'}};
ctx.ceAplicarRecebimento_=()=>{ev.push('REC');return {status:'RECEBIMENTO_PARCIAL_TESTE'}};
const dados={chave:'CHAVE008',modo:'RECEBIDO_JUNTO',responsavel:'OPERADOR TESTE',documento:'XML FICTICIO',situacaoFiscalConferida:true,
 vinculos:[{item:'ITEM',pedido:'PEDIDO-4',qtd:2}],recebimentos:[{item:'ITEM',pedido:'PEDIDO-4',qtd:1}],referencia:'REC-LAB-008-01'};
const context=()=>({recebimentos:{idx:new Map()}});
test('Prévia FLUXO_NF não produz movimentos',()=>{ev.length=0;ctx.cePlanejarFluxoNf_(context(),dados);assert.equal(ev.length,0)});
test('Confirmação FAT e REC juntos, resultado parcial',()=>{
 ev.length=0;const r=ctx.ceAplicarFluxoNf_(context(),ctx.cePlanejarFluxoNf_(context(),dados));
 assert.deepStrictEqual(ev,['FAT','PREVIA_REC','REC']);assert.equal(r.status,'NF_FATURADA_COM_RECEBIMENTO_PARCIAL_TESTE');
});
test('Quantidade recebida superior à NF é bloqueada na prévia',()=>{
 ev.length=0;assert.throws(()=>ctx.cePlanejarFluxoNf_(context(),{...dados,recebimentos:[{...dados.recebimentos[0],qtd:3}]}));assert.equal(ev.length,0);
});
test('Recebimento ausente é rejeitado antes de FAT',()=>{
 ev.length=0;const p=ctx.cePlanejarFluxoNf_(context(),dados);p.recebimento=null;
 assert.throws(()=>ctx.ceAplicarFluxoNf_(context(),p),/Recebimento conjunto ausente/);assert.equal(ev.length,0);
});
test('Modo desconhecido é rejeitado antes de FAT',()=>{
 ev.length=0;const p=ctx.cePlanejarFluxoNf_(context(),dados);p.modo='INCORRETO';
 assert.throws(()=>ctx.ceAplicarFluxoNf_(context(),p),/Modo da operação/);assert.equal(ev.length,0);
});
test('Referência reaproveitada com outro conteúdo bloqueia sem FAT',()=>{
 ev.length=0;const p=ctx.cePlanejarFluxoNf_(context(),dados),id='CEV3|TESTE|REC|HASH_OK';
 ctx.ceRecRegistro_=()=>({plano:{tipo:'RECEBIMENTO',ambiente:'TESTE',id,chave:p.chave,referencia:p.recebimento.referencia,
   faturamentoHash:'HASH_OK',linhas:[{item:'ITEM',pedido:'PEDIDO-4',qtd:2}],responsavel:p.recebimento.responsavel,
   documento:p.recebimento.documento}});
 assert.throws(()=>ctx.ceAplicarFluxoNf_({recebimentos:{idx:new Map([[id,{}]])}},p),/Referência de recebimento/);
 assert.equal(ev.length,0);
});
test('Fluxo apenas EM_TRANSITO continua compatível',()=>{
 ev.length=0;const p=ctx.cePlanejarFluxoNf_(context(),{...dados,modo:'EM_TRANSITO'});
 const r=ctx.ceAplicarFluxoNf_(context(),p);assert.equal(r.status,'NF_EM_TRANSITO_TESTE');assert.deepStrictEqual(ev,['FAT']);
});
function casoNf(){
 const local=vm.createContext({console});
 for(const file of ['01_Configuracoes_Nucleo.gs','03_Notas_Recebimentos.gs','04_Saldos_Financeiro.gs']){
   vm.runInContext(fs.readFileSync(path.join(base,file),'utf8'),local);
 }
 const key='NF-ANTIGA',item={id:key+'|1',chave:key,qtd:5,codigo:'3402',unidade:'PT',data:'2026-11-01'};
 const pedido={id:'P1',qtd:4,codigo:item.codigo,unidade:item.unidade,data:'2026-10-30',fornecedor:'CIRCULO'};
 const nf={chave:key,numero:'2441399',cnpj:'84043009000170'},reg={tipo:'NF',xml:{hash:'XML',estado:'CONCLUIDO'}};
 reg.ambiente=vm.runInContext('CE_CONFIG.AMBIENTE',local);
 const store=(key,rows=[])=>({lista:rows,idx:new Map(rows.map(row=>[key(row),row])),key});
 const c={nfs:store(x=>x.chave,[nf]),nfItens:store(x=>x.id,[item]),movimentos:store(x=>x.id),
   conferencia:store(x=>x.item+'|'+x.pedido),recebimentos:store(x=>x.id)};
 Object.assign(local,{
   ceChaveNf_:x=>x,ceRegistroNf_:()=>({nf,reg,itens:[item]}),
   ceFornecedor_:()=>({cadastro:{nome:'CIRCULO'}}),
   cePedidoGerenciado_:(unused,id)=>{assert.equal(id,pedido.id);return {pedido,lote:{cnpj:nf.cnpj}}},
   ceHash_:x=>require('node:crypto').createHash('sha256').update(local.ceStable_(x)).digest('hex'),
   ceAgora_:()=> '2026-11-23T12:00:00Z',ceCell_:(t,row,k,val)=>{row[k]=val},
   cePut_:(t,o)=>{const k=t.key(o),old=t.idx.get(k);if(old)return old;t.lista.push(o);t.idx.set(k,o);return o},
   ceComMeta_:()=>'',ceMeta_:()=>({registro:reg}),ceAtualizarSaldos_:()=>{},
   ceAtualizarTransitoNf_:()=>{},ceConciliarFinanceiro_:()=>({})
 });
 return {local,c,key,item,reg};
}
test('NF antiga pode ser recebida em duas chegadas sem consumir saldo de outro pedido',()=>{
 const {local,c,key,item}=casoNf();
 const legado='SEM_PEDIDO_LEGADO';
 const d={chave:key,modo:'RECEBIDO_JUNTO',referencia:'REC-001',responsavel:'Operador',documento:'Canhoto NF',
   situacaoFiscalConferida:true,compraAntigaSemPedido:true,
   vinculos:[{item:item.id,pedido:'P1',qtd:2},{item:item.id,pedido:legado,qtd:3}],
   recebimentos:[{item:item.id,pedido:'P1',qtd:2},{item:item.id,pedido:legado,qtd:1}]};
 assert.throws(()=>local.cePlanejarFaturamento_(c,d),/compra antiga/);
 assert.throws(()=>local.cePlanejarFluxoNf_(c,{...d,compraAntigaSemPedido:false}),/compra antiga/);
 assert.throws(()=>local.cePlanejarFluxoNf_(c,{...d,recebimentos:[d.recebimentos[0],{...d.recebimentos[1],qtd:4}]}),/excede/);
 const plano=local.cePlanejarFluxoNf_(c,d);
 assert.equal(c.movimentos.lista.length,0);
 local.ceAplicarFluxoNf_(c,plano);
 local.ceAplicarFluxoNf_(c,plano);
 assert.equal(c.movimentos.lista.length,4);
 assert.equal(local.ceSaldoPedido_(c,'P1').fabrica,2);
 assert.equal(local.ceTransitoNfs_(c)[0].transito,2);
 const complemento={...d,referencia:'REC-002',linhas:[{item:item.id,pedido:legado,qtd:2}]};
 assert.throws(()=>local.cePlanejarRecebimento_(c,{...complemento,linhas:[{...complemento.linhas[0],qtd:3}]}),/excede/);
 local.ceAplicarRecebimento_(c,local.cePlanejarRecebimento_(c,complemento));
 assert.equal(local.ceTransitoNfs_(c)[0].transito,0);
 assert.equal(local.ceSaldoPedido_(c,'P1').fabrica,2);
 c.movimentos.lista.forEach(m=>local.ceVerificarMovimento_(c,m));
});
test('Excedente é faturado e recebido separadamente, inclusive depois do vínculo em trânsito',()=>{
 const {local,c,key,item,reg}=casoNf(),excedente='EXCEDENTE_SEM_PEDIDO';
 const vinculada={item:item.id,pedido:'P1',qtd:4},extra={item:item.id,pedido:excedente,qtd:1};
 const d={chave:key,modo:'EM_TRANSITO',responsavel:'Operador',documento:'Canhoto NF',situacaoFiscalConferida:true};
 assert.throws(()=>local.cePlanejarFluxoNf_(c,{...d,vinculos:[vinculada]}),/precisam somar 5 PT/);
 assert.throws(()=>local.cePlanejarFluxoNf_(c,{...d,vinculos:[{...vinculada,qtd:5}]}),/excede/);
 assert.equal(c.movimentos.lista.length,0);
 const p=local.cePlanejarFluxoNf_(c,{...d,vinculos:[vinculada,extra]});
 local.ceAplicarFluxoNf_(c,p);
 assert.equal(c.movimentos.lista.length,2);
 assert.equal(local.ceSaldoPedido_(c,'P1').faturado,4);
 assert.equal(local.ceSaldoPedido_(c,'P1').transporte,4);
 const reservas=local.ceReservasFaturamento_(c);
 assert.equal(reservas.get('P1'),4);
 assert.equal(reservas.has(excedente),false);
 assert.equal(local.ceTransitoNfs_(c)[0].transito,5);
 assert.match(local.ceTransitoNfs_(c)[0].pedidosDetalhe,/Excedente sem pedido \(1 PT\)/);
 assert.equal(c.conferencia.idx.get(item.id+'|'+excedente).decisao,'EXCEDENTE SEM PEDIDO');
 assert.equal(JSON.parse(c.movimentos.lista.find(m=>m.pedido===excedente).obs).motivo,excedente);
 const r=local.cePlanejarRecebimento_(c,{...d,referencia:'CHEGADA-1',linhas:[vinculada,extra]});
 const out=local.ceAplicarRecebimento_(c,r);
 local.ceAplicarRecebimento_(c,r);
 assert.match(out.status,/RECEBIMENTO_INTEGRAL/);
 assert.equal(reg.faturamento.estado,'CONCLUIDO');
 assert.equal(c.movimentos.lista.length,4);
 assert.equal(local.ceSaldoPedido_(c,'P1').recebido,4);
 assert.equal(local.ceTransitoNfs_(c)[0].transito,0);
 c.movimentos.lista.forEach(m=>local.ceVerificarMovimento_(c,m));
});
test('Recebimento junto aceita o saldo do pedido e deixa o excedente ainda em trânsito',()=>{
 const {local,c,key,item}=casoNf(),excedente='EXCEDENTE_SEM_PEDIDO';
 const vinculada={item:item.id,pedido:'P1',qtd:4},extra={item:item.id,pedido:excedente,qtd:1};
 const d={chave:key,modo:'RECEBIDO_JUNTO',referencia:'CHEGADA-1',responsavel:'Operador',documento:'Canhoto NF',
   situacaoFiscalConferida:true,vinculos:[vinculada,extra],recebimentos:[vinculada,{...extra,qtd:0}]};
 const p=local.cePlanejarFluxoNf_(c,d),resultado=local.ceAplicarFluxoNf_(c,p);
 assert.match(resultado.status,/RECEBIMENTO_PARCIAL/);
 assert.equal(local.ceSaldoPedido_(c,'P1').transporte,0);
 const linha=local.ceTransitoNfs_(c)[0];
 assert.equal(linha.transito,1);
 assert.match(linha.situacao,/COM EXCEDENTE/);
 assert.equal(c.movimentos.lista.filter(m=>m.tipo==='REC'&&m.pedido===excedente).length,0);
});
console.log('TESTES DE REGRESSÃO: '+total+' aprovados');
