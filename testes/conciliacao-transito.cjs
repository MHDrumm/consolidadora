/* Testa a rotina de sincronização sem acessar Google Drive e sem gravar em planilhas reais.
 * Executar: node TESTES_LOCAIS.js
 */
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const code=fs.readFileSync(__dirname+'/04_Saldos_Financeiro.gs','utf8');
const uid='1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU';
const v3='15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0';
class Sheet {
  constructor(name){this.name=name;this.rows=Array.from({length:400},()=>Array(20).fill(''));this.notes=Array.from({length:400},()=>Array(20).fill(''));this.formulas=Array.from({length:400},()=>Array(20).fill(''));}
  getLastRow(){for(let i=this.rows.length-1;i>=0;i--)if(this.rows[i].some(x=>x!==''))return i+1;return 0;}
  getMaxRows(){return this.rows.length;}
  getRange(row,col,h=1,w=1){const self=this;function read(a){return Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>a[row+i-1][col+j-1]));}
    function write(a,v){assert.strictEqual(v.length,h);v.forEach((line,i)=>{assert.strictEqual(line.length,w);line.forEach((x,j)=>{a[row+i-1][col+j-1]=x;});});return api;}
    const api={getValues:()=>read(self.rows),getDisplayValues:()=>read(self.rows).map(r=>r.map(x=>x===null||x===undefined?'':String(x))),getNotes:()=>read(self.notes),getFormulas:()=>read(self.formulas),getDisplayValue:()=>String(self.rows[row-1][col-1]||''),setValues:v=>write(self.rows,v),setNotes:v=>write(self.notes,v)};return api;}
}
class Book {constructor(id){this.id=id;this.sheets=new Map;} getId(){return this.id;}getSheetByName(name){return this.sheets.get(name)||null;}}
const book=new Book(uid);for(const name of ['Cadastro','Pedido','Configurações','Resumo'])book.sheets.set(name,new Sheet(name));
const cad=book.getSheetByName('Cadastro'),pedido=book.getSheetByName('Pedido'),conf=book.getSheetByName('Configurações'),res=book.getSheetByName('Resumo');
const header=['COD FORN','PRODUTO','COR','NOME COR','CONTAGEM','SALDO FÁBRICA','EM TRANSPORTE','SUGERIDO','QTD PEDIR','UNIDADE','UN/PACOTE','ESTOQUE MÍN.','ESTOQUE MÁX.','PREÇO UN (R$)','TOTAL (R$)','COD INTERNO','SKU'];
header.forEach((v,i)=>pedido.rows[9][i]=v);
const full=[];
for(let i=1;i<=300;i++){
 const sku='ER-'+String(i).padStart(4,'0'),cod=i===1?'120/100':i===193?'800/1000':'ZZ'+String(i).padStart(3,'0'),row=10+i;
 cad.rows[i][0]=sku;cad.rows[i][2]=cod;cad.rows[i][8]='UN';cad.rows[i][12]='SIM';
 pedido.rows[row-1][0]=cod;pedido.rows[row-1][9]='UN';pedido.rows[row-1][16]=sku;full.push([sku,cod,row]);
}
function set(label,value,row){conf.rows[row-1][0]=label;conf.rows[row-1][1]=value;}
set('CNPJ fornecedor','07182774000120',4);
set('ID planilha montagem',uid,6);
set('ID histórico pedidos','1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY',7);
set('Primeira linha de itens',11,10);set('Última linha de itens',310,11);
set('Publicação de saldos','DESATIVADA',16);
set('ID Consolidadora V3',v3,17);set('Última atualização saldos','NUNCA',18);set('Cobertura de saldos','PENDENTE',19);
['Fonte de saldos','Publicação','Última atualização','Cobertura','Na fábrica','Em transporte'].forEach((name,i)=>res.rows[19+i][0]=name);
pedido.rows[10][5]=3;pedido.rows[10][6]=0;pedido.rows[202][5]=0;pedido.rows[202][6]=0;
for(const r of [10,202])for(const k of [5,6])pedido.notes[r][k]='TESTE: saldo aplicado manualmente na etapa anterior';
const ctx={
  console,Logger:{log:()=>{}},SpreadsheetApp:{openById:id=>{assert.strictEqual(id,uid);return book;},flush:()=>{}},
  CE_CONFIG:{AMBIENTE:'TESTE',PUBLICAR_SALDOS:false,ENVIAR_FINANCEIRO:false},
  ceTxt_:x=>x===null||x===undefined?'':String(x).trim(),
  ceNorm_:x=>x===null||x===undefined?'':String(x).trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' '),
  ceCnpj_:x=>String(x).replace(/\D/g,'').padStart(14,'0'),
  ceId_:x=>String(x).match(/\/d\/([\w-]+)/)?.[1]||String(x),
  ceQtd_:x=>Math.round(x*1e6)/1e6,
  ceStable_:x=>JSON.stringify(x),
  ceAgora_:()=>new Date('2026-11-13T19:30:00.000Z').toISOString(),
  ceAmbiente_:()=>assert.strictEqual(ctx.CE_CONFIG.AMBIENTE,'TESTE'),
  ceAssert_:(x,m)=>{if(!x)throw new Error('BLOQUEADO: '+m);},
  cePreviaSaldos_:()=>({saldos:ctx.saldos}),
  ceTransitoNfs_:()=>ctx.transitos,
};
ctx.saldos=[{cnpj:'07182774000120',codigo:'120/100',unidade:'UN',fabrica:3,transporte:0},
 {cnpj:'07182774000120',codigo:'800/1000',unidade:'UN',fabrica:0,transporte:0}];
ctx.transitos=[];vm.createContext(ctx);vm.runInContext(code,ctx);ctx.CE_SALDOS_LAB=vm.runInContext("CE_SALDOS_LAB",ctx);ctx.cePreviaSaldos_=()=>({saldos:ctx.saldos});ctx.ceTransitoNfs_=()=>ctx.transitos;
const c={ss:{getId:()=>v3},fontes:{lista:[{id:'EUROROMA',cnpj:'07182774000120',montagem:uid,historico:'1XaoaRV8_UvGi9lG20onLyF5i1yxu_DNie0vSR54A35o',ativo:'SIM'}]}};
let checks=0;
function test(name,fn){fn();checks++;console.log('OK '+name);}
function expectReject(fn,substr){assert.throws(fn,e=>String(e.message).includes(substr));}

const cnpj='07182774000120',key='120/100',uidPedido='EUROROMA|Pedido_2026-11-14_17-45-00|2';
const group=(q=4,t=0,abertos=[{id:uidPedido,data:'2026-11-14',qtd:q}])=>({cnpj,codigo:key,unidade:'UN',fabrica:q,transporte:t,pedidosAbertos:abertos});
const item=(n,q,params={})=>Object.assign({cnpj,codigo:key,unidade:'UN',transito:q,pedidos:'',data:'2026-11-15',numero:n},params);
function setScenario(q,t,abertos,transitos){ctx.saldos=[group(q,t,abertos),{cnpj,codigo:'800/1000',unidade:'UN',fabrica:0,transporte:0,pedidosAbertos:[]}];ctx.transitos=transitos;}
function labPlan(){return ctx.ceSaldosLabPlano_(c,ctx.CE_SALDOS_LAB.destinos[0]);}
function labSync(){return ctx.ceSaldosLabExecutar_(c,'PAINEL');}
function asPlain(x){return JSON.parse(JSON.stringify(x));}

setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[]);
pedido.rows[10][5]=4;pedido.rows[10][6]=0;
test('Base com 2 SKUs cobertos e sem NF',()=>{let p=labPlan();assert.equal(p.plano.prontos,2);assert.equal(p.plano.provisorios,0);assert.equal(p.plano.pendencias.length,0)});
test('Primeira sincronizacao adota corretamente 4/0',()=>{let a=labSync();assert.equal(a.cobertos,2);assert.equal(pedido.rows[10][5],4);assert.equal(pedido.rows[10][6],0)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[item('990001007',4)]);
test('Uma NF sem FAT com pedido unico e 4 unidades e conciliada provisoriamente',()=>{const p=labPlan().plano;const l=p.linhas.find(x=>x.codigo===key);assert.equal(l.situacao,'COBERTO_PROVISORIO');assert.equal(l.fabrica,0);assert.equal(l.transporte,4);assert.equal(p.fabricaCoberta,0);assert.equal(p.transporteCoberto,4);assert.equal(p.provisorios,1)});
test('Provisao 0/4 propaga somente os saldos',()=>{let a=labSync();assert.equal(pedido.rows[10][5],0);assert.equal(pedido.rows[10][6],4);assert.equal(a.conciliacoesProvisorias,1);assert.equal(a.pendenciasConciliacao,0)});
test('Idempotencia da conciliacao provisoria',()=>{assert.equal(labSync().linhasAtualizadas,0)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[item('990001007',4),item('990001008',2)]);
test('Excesso real 6 para pedido 4 sinalizado SEM presumir vinculo',()=>{const p=labPlan().plano,l=p.linhas.find(x=>x.codigo===key);assert.equal(l.situacao,'NF_PENDENTE_CONCILIACAO');assert.equal(l.nfSemVinculo,6);assert.equal(l.fabrica,null);assert.equal(l.transporte,null);assert.equal(p.prontos,1);assert.equal(p.pendencias.length,1)});
test('NF sem vinculo nao bloqueia SKU independente e limpa SOMENTE 120/100',()=>{const a=labSync();assert.equal(a.resultado,'SINCRONIZADO');assert.equal(a.pendenciasConciliacao,1);assert.equal(a.linhasAtualizadas,1);assert.equal(pedido.rows[10][5],'');assert.equal(pedido.rows[10][6],'');assert.equal(pedido.notes[10][5],'');assert.equal(pedido.notes[10][6],'');assert.equal(pedido.rows[202][5],0);assert(pedido.notes[202][5].startsWith('CEV3|SALDOS_LAB|'))});
test('Repetir pendencia nao altera a planilha',()=>{assert.equal(labSync().linhasAtualizadas,0)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4},{id:'PEDIDO-B',data:'2026-11-14',qtd:2}],[item('990001008',2)]);
test('Varios pedidos em aberto exigem conciliacao, mesmo com NF pequena',()=>{assert.equal(labPlan().plano.pendencias.length,1)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-16',qtd:4}],[item('990001008',2)]);
test('NF anterior ao pedido nao pode gerar conciliacao provisoria',()=>{assert.equal(labPlan().plano.pendencias.length,1)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[item('990001008',2)]);
test('Apos retirar ambiguidade, saldo provisao fica 2/2',()=>{const p=labPlan().plano,l=p.linhas.find(x=>x.codigo===key);assert.equal(l.situacao,'COBERTO_PROVISORIO');assert.equal(l.fabrica,2);assert.equal(l.transporte,2);const a=labSync();assert.equal(pedido.rows[10][5],2);assert.equal(pedido.rows[10][6],2);assert.equal(a.pendenciasConciliacao,0)});
setScenario(2,4,[{id:'PEDIDO-B',data:'2026-11-14',qtd:2}],[item('990001007',4,{pedidos:uidPedido}),item('990001008',2)]);
test('FAT vinculada nao duplica NF; NF restante e conciliada so uma vez',()=>{const p=labPlan().plano,l=p.linhas.find(x=>x.codigo===key);assert.equal(l.fabrica,0);assert.equal(l.transporte,6);assert.equal(p.transporteCoberto,6)});
test('Projecao nao altera movimentos originais nem cria FAT/REC',()=>{assert.equal(ctx.transitos.length,2);assert.equal(ctx.saldos[0].fabrica,2);assert.equal(ctx.saldos[0].transporte,4)});
setScenario(4,0,[{id:uidPedido,data:'2026-11-14',qtd:4}],[]);
test('Sem NF pendente restaura saldo formal de 4/0',()=>{const a=labSync();assert.equal(a.conciliacoesProvisorias,0);assert.equal(pedido.rows[10][5],4);assert.equal(pedido.rows[10][6],0)});
ctx.saldos=[];ctx.transitos=[];
test('Ausencia completa de cobertura continua bloqueada',()=>{expectReject(labSync,'Nenhum SKU')});
console.log('TESTES DE CONCILIACAO APROVADOS: '+checks);
