'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const root=__dirname;
const context=vm.createContext({console,CE_CONFIG:{AMBIENTE:'TESTE'}});
const code03=fs.readFileSync(path.join(root,'../pacote/03_Notas_Recebimentos.gs'),'utf8');
const code05=fs.readFileSync(path.join(root,'../pacote/05_Painel_Central.gs'),'utf8');
vm.runInContext(code03,context);
vm.runInContext(code05,context);
const key='42261107182774000120559999900010041900010030';
const input={id:key+'|1',codigo:'120/100',unidade:'UN',data:'2026-11-13T12:05:00-03:00',qtd:5,produto:'EUROROMA NATURAL 700'};
let fixture={
  pedidos:[
    {id:'E-A',cnpj:'07182774000120',codigo:'120/100',unidade:'UN',data:'2026-11-13',qtd:5,numero:'ER-003',status:'APROVADO TESTE · CEV3'},
    {id:'E-B',cnpj:'07182774000120',codigo:'120/100',unidade:'UN',data:'2026-11-13',qtd:5,numero:'ER-004',status:'APROVADO TESTE · CEV3'},
    {id:'E-Z',cnpj:'07182774000120',codigo:'120/100',unidade:'UN',data:'2026-11-13',qtd:1,numero:'ER-ZERO',status:'APROVADO TESTE · CEV3'},
    {id:'F-C',cnpj:'84043009000170',codigo:'120/100',unidade:'UN',data:'2026-11-13',qtd:99,numero:'CI-1',status:'APROVADO TESTE · CEV3'},
    {id:'E-X',cnpj:'07182774000120',codigo:'120/100',unidade:'KG',data:'2026-11-13',qtd:99,numero:'ER-KG',status:'APROVADO TESTE · CEV3'},
    {id:'E-Y',cnpj:'07182774000120',codigo:'120/100',unidade:'UN',data:'2026-11-14',qtd:99,numero:'ER-FUTURO',status:'APROVADO TESTE · CEV3'},
    {id:'E-OLD',cnpj:'07182774000120',codigo:'120/100',unidade:'UN',data:'2026-11-13',qtd:99,numero:'ER-SEM-HOMOLOG',status:'NÃO HOMOLOGADO'},
    {id:'E-O',cnpj:'07182774000120',codigo:'999/100',unidade:'UN',data:'2026-11-13',qtd:99,numero:'ER-OUTRO',status:'APROVADO TESTE · CEV3'}
  ],
  reserved:[{pedido:'E-Z',qtd:1},{pedido:'E-A',qtd:3},{pedido:'E-B',qtd:2}],
  item:input
};
const c={pedidos:{lista:fixture.pedidos},nfs:{lista:[]},movimentos:{lista:[]}};
context.ceRegistroNf_=(c,k)=>({nf:{chave:k,numero:'990001004',cnpj:'07182774000120',total:62.5,cobranca:'PARCELAS CONFERIDAS'},reg:{faturamento:null,xml:{estado:'CONCLUIDO'}},itens:[fixture.item]});
context.cePedidoGerenciado_=(c,id)=>{const p=c.pedidos.lista.find(p=>p.id===id);return {lote:{cnpj:p.cnpj},reg:{plano:{numeroLoja:p.numero}},pedido:p}};
context.ceAssert_=(yes,msg)=>{if(!yes)throw new Error(msg)};
context.ceQtd_=n=>Math.round(n*1e6)/1e6;
context.ceCnpj_=v=>String(v).replace(/\D/g,'');
context.ceNorm_=v=>String(v).trim().toUpperCase();
context.ceNum_=v=>Number(v);
context.ceTxt_=v=>String(v??'').trim();
context.ceStatus_=v=>String(v).includes('CEV3');
context.ceData_=v=>String(v).slice(0,10);
context.ceSomar_=(xs,f)=>xs.reduce((a,x)=>a+f(x),0);
context.ceHash_=()=> 'hash-ok';
context.ceMeta_=v=>({registro:v});
context.ceTransitoNfs_=()=>[{chave:key,recebido:0,transito:5,qtd:5,unidade:'UN'}];
context.ceRecebido_=()=>0;
context.ceContexto_=()=>c;
function buildReservations(){c.nfs.lista=[{chave:'OUTRA-NF',status:{ambiente:'TESTE',faturamento:{hash:'hash-ok',plano:{linhas:fixture.reserved.map(x=>({...x,item:'OUTRO-NF|1'}))}}}}]}
let checked=0;
function check(title,fn){fn();checked++;console.log('OK',title)}
buildReservations();
const initial=context.ceSugerirVinculosNf_(c,key);
check('desconta FAT de outra NF, inclusive preparado',()=>{
  assert.equal(initial.candidatos.find(x=>x.id==='E-A').disponivel,2);
  assert.equal(initial.candidatos.find(x=>x.id==='E-B').disponivel,3);
  assert(!initial.candidatos.some(x=>x.id==='E-Z'));
});
check('não mistura fornecedores nem pedidos não homologados',()=>{
  assert(!initial.candidatos.some(x=>x.id==='F-C'));
  assert(!initial.candidatos.some(x=>x.id==='E-OLD'));
});
check('preserva data, código, unidade e números do pedido na consulta',()=>{
  assert(initial.candidatos.some(x=>x.id==='E-Y'&&x.data==='2026-11-14'));
  assert(initial.candidatos.find(x=>x.id==='E-A').numero==='ER-003');
});
check('dois pedidos elegíveis não são selecionados automaticamente',()=>{
  assert.equal(initial.automaticos,0);
  assert.equal(initial.pendentes,1);
  assert.equal(initial.itens[0].pedido,'');
});
const detail=context.cePainelDetalhe({tipo:'NF',id:key});
check('painel devolve apenas candidatos com saldo e mostra os saldos corretos',()=>{
  assert(!detail.candidatos.some(x=>x.id==='E-Z'));
  assert.equal(detail.candidatos.find(x=>x.id==='E-A').disponivel,2);
  assert.equal(detail.candidatos.find(x=>x.id==='E-B').disponivel,3);
  assert.equal(detail.itens[0].data,input.data);
});
const html=context.ceHtmlPainel_();
const inline=html.match(/<script>([\s\S]*?)<\/script>/);
assert(inline, 'Script do painel não foi encontrado no HTML');
new vm.Script(inline[1]);
check('HTML embutido do painel tem sintaxe JS válida',()=>{});
const snippet=inline[1].match(/const options=i=>([\s\S]*?),inputs=\[\];/);
assert(snippet, 'Função de opções do dropdown não localizada');
const selectFn=vm.runInNewContext('i=>'+snippet[1],{d:detail});
const visible=selectFn(input).slice(1);
check('dropdown exibe apenas código/UM/data compatíveis',()=>{
  assert.deepEqual(visible.map(x=>x.value).sort(),['E-A','E-B','EXCEDENTE_SEM_PEDIDO','SEM_PEDIDO_LEGADO']);
  assert(visible.find(x=>x.value==='E-A').text.includes('2 UN disponíveis'));
  assert(visible.find(x=>x.value==='E-B').text.includes('3 UN disponíveis'));
});
check('NF de outro código não oferece pedidos de 120/100',()=>{
  assert.deepEqual(selectFn({...input,codigo:'NENHUM'}).slice(1).map(x=>x.value),['SEM_PEDIDO_LEGADO','EXCEDENTE_SEM_PEDIDO']);
});
check('NF antes da data do pedido não oferece pedido futuro',()=>{
  assert(!visible.some(x=>x.value==='E-Y'));
});
check('quantidade disponível fica íntegra após sugestões automáticas',()=>{
  fixture.pedidos=[fixture.pedidos[0]];
  c.pedidos.lista=fixture.pedidos;
  fixture.reserved=[];buildReservations();
  const out=context.ceSugerirVinculosNf_(c,key);
  assert.equal(out.automaticos,1);
  assert.equal(out.candidatos[0].disponivel,5);
  assert.equal(out.candidatos[0].numero,'ER-003');
});
check('opções desaparecem para pedido totalmente comprometido',()=>{
  fixture.reserved=[{pedido:'E-A',qtd:5}];buildReservations();
  const out=context.ceSugerirVinculosNf_(c,key);
  assert.equal(out.candidatos.length,0);
  assert.equal(out.automaticos,0);
});
check('um único pedido com saldo parcial sugere a parte coberta e conserva o saldo original no menu',()=>{
  fixture.reserved=[{pedido:'E-A',qtd:2}];buildReservations();
  const out=context.ceSugerirVinculosNf_(c,key),sugestao=out.itens[0];
  assert.equal(sugestao.estado,'PARCIAL');
  assert.equal(sugestao.pedido,'E-A');
  assert.equal(sugestao.qtd,3);
  assert(sugestao.motivo.includes('2 UN restantes'));
  assert.equal(out.candidatos[0].disponivel,3);
});
console.log('\n'+checked+' cenários aprovados.');
