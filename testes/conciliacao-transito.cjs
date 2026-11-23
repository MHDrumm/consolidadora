const assert=require('node:assert/strict');
const {ctx,c,destino,pedido,conf}=require('./fixture-saldos');
let checks=0;
function test(name,fn){fn();checks++;console.log('OK '+name);}
function expectReject(fn,substr){const r=fn();assert.equal(r.resultado,'BLOQUEADO');assert(r.bloqueados.some(x=>x.motivo.includes(substr)),JSON.stringify(r));}

const cnpj='07182774000120',key='120/100',uidPedido='EUROROMA|Pedido_2026-11-14_17-45-00|2';
const group=(q=4,t=0,abertos=[{id:uidPedido,data:'2026-11-14',qtd:q}])=>({cnpj,codigo:key,unidade:'UN',fabrica:q,transporte:t,pedidosAbertos:abertos});
const item=(n,q,params={})=>Object.assign({cnpj,codigo:key,unidade:'UN',transito:q,pedidos:'',data:'2026-11-15',numero:n},params);
function setScenario(q,t,abertos,transitos){ctx.saldos=[group(q,t,abertos),{cnpj,codigo:'800/1000',unidade:'UN',fabrica:0,transporte:0,pedidosAbertos:[]}];ctx.transitos=transitos;}
function labPlan(){return ctx.ceSaldosLabPlano_(c,destino);}
function labSync(){return ctx.ceSaldosLabExecutar_(c,'PAINEL');}
function asPlain(x){return JSON.parse(JSON.stringify(x));}

setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[]);
pedido.rows[10][5]=4;pedido.rows[10][6]=0;
test('Base com 2 SKUs cobertos e sem NF',()=>{let p=labPlan();assert.equal(p.plano.prontos,2);assert.equal(p.plano.provisorios,0);assert.equal(p.plano.pendencias.length,0)});
test('Primeira sincronizacao adota corretamente 4/0',()=>{let a=labSync();assert.equal(a.fornecedores[0].cobertos,2);assert.equal(pedido.rows[10][5],4);assert.equal(pedido.rows[10][6],0)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[item('990001007',4)]);
test('Uma NF sem FAT com pedido unico e 4 unidades e conciliada provisoriamente',()=>{const p=labPlan().plano;const l=p.linhas.find(x=>x.codigo===key);assert.equal(l.situacao,'COBERTO_PROVISORIO');assert.equal(l.fabrica,0);assert.equal(l.transporte,4);assert.equal(p.fabricaCoberta,0);assert.equal(p.transporteCoberto,4);assert.equal(p.provisorios,1)});
test('Provisao 0/4 propaga somente os saldos',()=>{let a=labSync();assert.equal(pedido.rows[10][5],0);assert.equal(pedido.rows[10][6],4);assert.equal(a.fornecedores[0].conciliacoesProvisorias,1);assert.equal(a.fornecedores[0].pendenciasConciliacao,0)});
test('Idempotencia da conciliacao provisoria',()=>{assert.equal(labSync().linhasAtualizadas,0)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[item('990001007',4),item('990001008',2)]);
test('Excesso de 2 UN preserva a projeção de 4 UN',()=>{
  const plano=labPlan().plano,linha=plano.linhas.find(x=>x.codigo===key);
  assert.equal(linha.situacao,'COBERTO_PROVISORIO');
  assert.equal(linha.nfPendente,2);
  assert.equal(plano.pendencias.length,1);
  assert.equal(labSync().fornecedores[0].pendencias[0].quantidadePendente,2);
  assert.equal(pedido.rows[10][5],0);
  assert.equal(pedido.rows[10][6],4);
  assert.equal(labSync().linhasAtualizadas,0);
});
const doisPedidos=[
  {id:uidPedido,data:'2026-11-14',qtd:4},
  {id:'PEDIDO-B',data:'2026-11-15',qtd:6}
];
setScenario(10,0,doisPedidos,[item('990001008',7)]);
test('Somar dois pedidos compatíveis publica 3 na fábrica e 7 em transporte',()=>{
  assert.equal(labSync().fornecedores[0].pendenciasConciliacao,0);
  assert.equal(pedido.rows[10][5],3);
  assert.equal(pedido.rows[10][6],7);
});
setScenario(10,0,doisPedidos,[item('990001009',3),item('990001008',7,{data:'2026-11-14'})]);
test('Processar por data impede compensar a NF antiga com um pedido posterior',()=>{
  const linha=labPlan().plano.linhas.find(x=>x.codigo===key);
  assert.equal(linha.fabrica,3);
  assert.equal(linha.transporte,7);
  assert.equal(linha.nfPendente,3);
});
setScenario(4,0,[{id:uidPedido,data:'2026-11-16',qtd:4}],[item('990001008',2)]);
test('NF anterior ao pedido nao pode gerar conciliacao provisoria',()=>{assert.equal(labPlan().plano.pendencias.length,1)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[item('990001008',2)]);
test('Apos retirar ambiguidade, saldo provisao fica 2/2',()=>{const p=labPlan().plano,l=p.linhas.find(x=>x.codigo===key);assert.equal(l.situacao,'COBERTO_PROVISORIO');assert.equal(l.fabrica,2);assert.equal(l.transporte,2);const a=labSync();assert.equal(pedido.rows[10][5],2);assert.equal(pedido.rows[10][6],2);assert.equal(a.fornecedores[0].pendenciasConciliacao,0)});
setScenario(2,4,[{id:'PEDIDO-B',data:'2026-11-14',qtd:2}],[item('990001007',4,{pedidos:uidPedido}),item('990001008',2)]);
test('FAT vinculada nao duplica NF; NF restante e conciliada so uma vez',()=>{const p=labPlan().plano,l=p.linhas.find(x=>x.codigo===key);assert.equal(l.fabrica,0);assert.equal(l.transporte,6);assert.equal(p.transporteCoberto,6)});
test('Projecao nao altera movimentos originais nem cria FAT/REC',()=>{assert.equal(ctx.transitos.length,2);assert.equal(ctx.saldos[0].fabrica,2);assert.equal(ctx.saldos[0].transporte,4)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[]);
test('Sem NF pendente restaura saldo formal de 4/0',()=>{const a=labSync();assert.equal(a.fornecedores[0].conciliacoesProvisorias,0);assert.equal(pedido.rows[10][5],4);assert.equal(pedido.rows[10][6],0)});
test('NF sem SKU fica em pendência e mantém a projeção de códigos conhecidos',()=>{
  setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[
    item('2441399',2),item('2441399',1,{codigo:'SEM-CADASTRO',unidade:'PT'})
  ]);
  const plano=labPlan().plano;
  assert.equal(plano.avisos.length,0);
  assert.deepEqual(asPlain(plano.nfsSemCadastro),[
    {nf:'2441399',codigo:'SEM-CADASTRO',unidade:'PT',quantidade:1}
  ]);
  const coberta=plano.linhas.find(l=>l.codigo===key);
  assert.equal(coberta.transporte,2);
  assert.equal(plano.transporteCoberto,2);
});
ctx.saldos=[];ctx.transitos=[];
test('Ausencia completa de cobertura continua bloqueada',()=>{expectReject(labSync,'Nenhum SKU')});
console.log('TESTES DE CONCILIACAO APROVADOS: '+checks);
