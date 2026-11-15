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
function el(tag){const n={nodeType:1,tag,children:[],parentNode:null,text:'',style:{},
 appendChild(x){x.parentNode=this;this.children.push(x);return x},
 remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this)},
 set textContent(s){this.text=String(s??'');this.children=[]},get textContent(){return this.text},
 select(){this._selected=true}};
 let val='';Object.defineProperty(n,'value',{get(){return val},set(v){val=v===''&&tag==='select'&&n.children.length&&!n.children.some(x=>x.value==='')?n.children[0].value:v}});
 return n;
}
function find(n,p){return [...(p(n)?[n]:[]),...n.children.flatMap(x=>find(x,p))]}
const body=el('body'),doc={body,createElement:el,getElementById(id){return find(body,x=>x.id===id)[0]||null},
 querySelectorAll(){return find(body,x=>['button','input','select','textarea'].includes(x.tag))},execCommand(){return true}};
let last=null;const runner={withSuccessHandler(f){this.success=f;return this},withFailureHandler(f){this.failure=f;return this},
 cePainelDados(){return this},cePreviaOperacao(r){last=r;this.success({previa:r.dados,token:'TOKEN'});return this}};
const browser=vm.createContext({console,Map,Set,document:doc,confirm:()=>true,google:{script:{run:runner}}});
vm.runInContext(js[1],browser);
function show(nfs){body.children=[];const root=el('main');body.appendChild(root);browser.simFormRec(root,{nfs,pedidos:[]});return root}
const baseNF={chave:'CHAVE008',numero:'990001008',cnpj:'07182774000120',data:'2026-11-15T14:00:00-03:00',faturada:false,
 faturamentoPendente:false,referencias:[],itens:[{id:'CHAVE008|1',codigo:'120/100',produto:'NATURAL CRU',unidade:'UN',qtd:2}],vinculos:[],
 sugestoes:{itens:[{item:'CHAVE008|1',estado:'UNICO',pedido:'PEDIDO-4'}],candidatos:[{id:'PEDIDO-4',numero:'ER-LAB-005',codigo:'120/100',unidade:'UN',data:'2026-11-14',disponivel:4}]}};
test('HTML e os dois módulos carregam sintaticamente',()=>assert(src05.includes('function ceSimulacaoDados()')));
test('NF simulada sem FAT abre a conferência física',()=>{
 const r=show([baseNF]);assert.equal(find(r,x=>x.tag==='button'&&x.textContent==='1. Gerar prévia').length,1)});
test('Atalho prepara FLUXO_NF e recebimento parcial sem FAT manual',()=>{
 const r=show([baseNF]);const received=find(r,x=>x.tag==='input'&&x.type==='number')[0];received.value='1';received.oninput();
 const checkbox=find(r,x=>x.tag==='input'&&x.type==='checkbox')[0];checkbox.checked=true;checkbox.onchange();
 find(r,x=>x.tag==='button'&&x.textContent==='1. Gerar prévia')[0].onclick();
 assert.equal(last.acao,'FLUXO_NF');assert.equal(last.dados.modo,'RECEBIDO_JUNTO');
 assert.equal(last.dados.vinculos[0].qtd,2);assert.equal(last.dados.recebimentos[0].qtd,1);
 assert.equal(last.dados.vinculos[0].pedido,'PEDIDO-4');assert.equal(last.dados.situacaoFiscalConferida,true);
});
test('Sem pedido compatível não abre confirmação',()=>{
 const r=show([{...baseNF,sugestoes:{candidatos:[],itens:[]}}]);assert(!find(r,x=>x.tag==='button'&&x.textContent==='1. Gerar prévia').length)});
test('NF já faturada usa somente REC para segundo recebimento',()=>{
 const n={...baseNF,faturada:true,vinculos:[{item:'CHAVE008|1',pedido:'PEDIDO-4',restante:1}]};
 const r=show([n]);find(r,x=>x.tag==='button'&&x.textContent==='1. Gerar prévia')[0].onclick();
 assert.equal(last.acao,'RECEBIMENTO');assert.equal(last.dados.linhas[0].qtd,1);
});
test('FAT ainda PREPARADO não abre segundo fluxo',()=>{
 const r=show([{...baseNF,faturamentoPendente:true}]);assert(!find(r,x=>x.tag==='button'&&x.textContent==='1. Gerar prévia').length)});
test('Mais de um item permanece na aba detalhada de Notas',()=>{
 const r=show([{...baseNF,itens:[baseNF.itens[0],{...baseNF.itens[0],id:'CHAVE008|2'}]}]);
 assert(!find(r,x=>x.tag==='button'&&x.textContent==='1. Gerar prévia').length);
});
test('JSON de sincronização permanece após renderizar',()=>{
 assert(js[1].includes("ultimoResultadoSaldos=JSON.stringify(r,null,2);target.textContent=ultimoResultadoSaldos;load()"));
 assert(js[1].includes("add(root,el('pre',ultimoResultadoSaldos)).id='publicacaoPrevia'"));
});
test('Painel não cria gatilhos ou escreve no financeiro externo',()=>{
 assert(!src05.includes('ScriptApp.newTrigger'));assert(!src05.includes('ENVIAR_FINANCEIRO=true'));
});
test('NF fictícia sem XML também atualiza a visão de trânsito imediatamente',()=>{
 const creator=src05.slice(src05.indexOf('function ceSimulacaoCriarNF('));
 assert.equal((creator.match(/ceAtualizarTransitoNf_\(c\)/g)||[]).length,2);
 assert(creator.includes("proximaAcao:'AGUARDAR RECEBIMENTO FISICO OU VINCULAR E RECEBER NO PAINEL'"));
});
test('Gerador antigo não exige FAT manual para gerar visão de trânsito',()=>{
 const creator=src05.slice(src05.indexOf('function ceSimulacaoCriarNF('));
 assert(!creator.includes("proximaAcao:'FATURAMENTO SEM RECEBIMENTO"));
});
const ev=[],ctx=vm.createContext({Map,Set,console,CE_CONFIG:{AMBIENTE:'TESTE'},
 ceAssert_:(yes,message)=>{if(!yes)throw Error(message)},ceTxt_:v=>String(v??'').trim(),ceNorm_:v=>String(v??'').toUpperCase(),
 ceNum_:v=>{if(typeof v!=='number'||v<=0)throw Error('Quantidade inválida');return v},ceJson_:JSON.stringify,
 ceHash_:v=>'HASH_OK',ceMesmos_:(a,b,msg)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(msg)}});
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
console.log('TESTES DE REGRESSÃO: '+total+' aprovados');
