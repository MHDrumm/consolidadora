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
test('Excesso real 6 para pedido 4 sinalizado SEM presumir vinculo',()=>{const p=labPlan().plano,l=p.linhas.find(x=>x.codigo===key);assert.equal(l.situacao,'NF_PENDENTE_CONCILIACAO');assert.equal(l.nfSemVinculo,6);assert.equal(l.fabrica,null);assert.equal(l.transporte,null);assert.equal(p.prontos,1);assert.equal(p.pendencias.length,1)});
test('NF sem vinculo nao bloqueia SKU independente e limpa SOMENTE 120/100',()=>{const a=labSync();assert.equal(a.resultado,'SINCRONIZADO');assert.equal(a.fornecedores[0].pendenciasConciliacao,1);assert.equal(a.linhasAtualizadas,1);assert.equal(pedido.rows[10][5],'');assert.equal(pedido.rows[10][6],'');assert.equal(pedido.notes[10][5],'');assert.equal(pedido.notes[10][6],'');assert.equal(pedido.rows[202][5],0);assert(pedido.notes[202][5].startsWith('CEV3|SALDOS_LAB|'))});
test('Repetir pendencia nao altera a planilha',()=>{assert.equal(labSync().linhasAtualizadas,0)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4},{id:'PEDIDO-B',data:'2026-11-14',qtd:2}],[item('990001008',2)]);
test('Varios pedidos em aberto exigem conciliacao, mesmo com NF pequena',()=>{assert.equal(labPlan().plano.pendencias.length,1)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-16',qtd:4}],[item('990001008',2)]);
test('NF anterior ao pedido nao pode gerar conciliacao provisoria',()=>{assert.equal(labPlan().plano.pendencias.length,1)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[item('990001008',2)]);
test('Apos retirar ambiguidade, saldo provisao fica 2/2',()=>{const p=labPlan().plano,l=p.linhas.find(x=>x.codigo===key);assert.equal(l.situacao,'COBERTO_PROVISORIO');assert.equal(l.fabrica,2);assert.equal(l.transporte,2);const a=labSync();assert.equal(pedido.rows[10][5],2);assert.equal(pedido.rows[10][6],2);assert.equal(a.fornecedores[0].pendenciasConciliacao,0)});
setScenario(2,4,[{id:'PEDIDO-B',data:'2026-11-14',qtd:2}],[item('990001007',4,{pedidos:uidPedido}),item('990001008',2)]);
test('FAT vinculada nao duplica NF; NF restante e conciliada so uma vez',()=>{const p=labPlan().plano,l=p.linhas.find(x=>x.codigo===key);assert.equal(l.fabrica,0);assert.equal(l.transporte,6);assert.equal(p.transporteCoberto,6)});
test('Projecao nao altera movimentos originais nem cria FAT/REC',()=>{assert.equal(ctx.transitos.length,2);assert.equal(ctx.saldos[0].fabrica,2);assert.equal(ctx.saldos[0].transporte,4)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[]);
test('Sem NF pendente restaura saldo formal de 4/0',()=>{const a=labSync();assert.equal(a.fornecedores[0].conciliacoesProvisorias,0);assert.equal(pedido.rows[10][5],4);assert.equal(pedido.rows[10][6],0)});
ctx.saldos=[];ctx.transitos=[];
test('Ausencia completa de cobertura continua bloqueada',()=>{expectReject(labSync,'Nenhum SKU')});
console.log('TESTES DE CONCILIACAO APROVADOS: '+checks);
