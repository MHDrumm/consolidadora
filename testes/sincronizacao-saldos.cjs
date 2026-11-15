/* Testa a rotina de sincronização sem acessar Google Drive e sem gravar em planilhas reais.
 * Executar: node TESTES_LOCAIS.js
 */
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const code=fs.readFileSync(__dirname+'/../pacote/04_Saldos_Financeiro.gs','utf8');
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
test('Origem com dois SKUs cobertos',()=>{let plan=ctx.ceSaldosLabPlano_(c,ctx.CE_SALDOS_LAB.destinos[0]);assert.strictEqual(plan.plano.prontos,2);assert.strictEqual(plan.plano.total,300);});
test('Primeira sincronizacao adota marcadores de teste existentes',()=>{let a=ctx.ceSaldosLabExecutar_(c,'PAINEL');assert.strictEqual(a.linhasAtualizadas,2);assert.strictEqual(a.cobertos,2);assert.strictEqual(pedido.rows[10][5],3);assert.strictEqual(pedido.rows[202][5],0);});
test('Os dois SKUs recebem marcador próprio',()=>{assert(pedido.notes[10][5].startsWith('CEV3|SALDOS_LAB|'));assert(pedido.notes[202][6].startsWith('CEV3|SALDOS_LAB|'));});
test('Idempotencia, segunda sincronizacao nao reescreve F/G',()=>{assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'GATILHO_F135').linhasAtualizadas,0);});
test('298 produtos sem cobertura continuam vazios',()=>{for(let i=0;i<300;i++)if(i!==0&&i!==192){assert.strictEqual(pedido.rows[10+i][5],'');assert.strictEqual(pedido.rows[10+i][6],'');}});
test('Atualizacao real de fabrica quando muda o pedido',()=>{ctx.saldos[0].fabrica=2;assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'GATILHO_F135').linhasAtualizadas,1);assert.strictEqual(pedido.rows[10][5],2);});
test('Atualizacao real de transporte',()=>{ctx.saldos[0].transporte=2;assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'GATILHO_F135').linhasAtualizadas,1);assert.strictEqual(pedido.rows[10][6],2);});
test('Edicao manual de valor gerenciado e bloqueada sem sobrescrever',()=>{pedido.rows[10][5]=25;expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'alterado manualmente');assert.strictEqual(pedido.rows[10][5],25);pedido.rows[10][5]=2;});
test('Codigo de fornecedor alterado e bloqueado',()=>{pedido.rows[10][0]='XYZ';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'divergencias');pedido.rows[10][0]='120/100';});
test('CNPJ invalido e bloqueado',()=>{conf.rows[3][1]='99999999999999';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'CNPJ da montagem');conf.rows[3][1]='07182774000120';});
test('Historico da montagem alterado e bloqueado',()=>{conf.rows[6][1]='ID ERRADO';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'Historico da montagem');conf.rows[6][1]='1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY';});
test('Montagem configurada fora da whitelist bloqueada',()=>{const old=c.fontes.lista[0].montagem;c.fontes.lista[0].montagem='OUTRO';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'destino diferente');c.fontes.lista[0].montagem=old;});
test('Publicacao externa habilitada bloqueia a rotina',()=>{ctx.CE_CONFIG.PUBLICAR_SALDOS=true;expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'publicacao externa');ctx.CE_CONFIG.PUBLICAR_SALDOS=false;});
test('Envio financeiro externo habilitado bloqueia a rotina',()=>{ctx.CE_CONFIG.ENVIAR_FINANCEIRO=true;expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'publicacao externa');ctx.CE_CONFIG.ENVIAR_FINANCEIRO=false;});
test('Arquivo de origem errado bloqueado',()=>{const old=c.ss;c.ss={getId:()=> 'OUTRA CONSOLIDADORA'};expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'origem V3');c.ss=old;});
test('Conserva valores manuais sem cobertura',()=>{pedido.rows[30][5]=13;assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'PAINEL').linhasAtualizadas,0);assert.strictEqual(pedido.rows[30][5],13);pedido.rows[30][5]='';});
test('Remover cobertura limpa apenas saldos gerenciados',()=>{ctx.saldos=ctx.saldos.slice(1);assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'PAINEL').linhasAtualizadas,1);assert.strictEqual(pedido.rows[10][5],'');assert.strictEqual(pedido.rows[10][6],'');assert.strictEqual(pedido.rows[202][5],0);});
test('Sem qualquer cobertura aborta sem escrever',()=>{ctx.saldos=[];expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'Nenhum SKU');ctx.saldos=[{cnpj:'07182774000120',codigo:'800/1000',unidade:'UN',fabrica:0,transporte:0}];});
test('Repeticao depois da baixa nao causa atualizacoes',()=>{assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'PAINEL').linhasAtualizadas,0);});
test('Marcador adulterado bloqueia',()=>{pedido.notes[202][5]='CEV3|SALDOS_LAB|V1|ER-0193|F|BAD';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'corrompido');pedido.notes[202][5]='CEV3|SALDOS_LAB|V1|ER-0193|F|0';});
test('Formula em F/G bloqueia',()=>{pedido.formulas[202][5]='=123';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'Formula inserida');pedido.formulas[202][5]='';});
console.log(`TESTES APROVADOS: ${checks}`);
