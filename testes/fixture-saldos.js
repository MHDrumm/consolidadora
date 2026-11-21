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
  CE_CONFIG:{AMBIENTE:'TESTE',PERFIL_INSTALACAO:'LAB',PLANILHA_ID:v3,GRAVAR_SALDOS_LAB:true,PUBLICAR_SALDOS:false,ENVIAR_FINANCEIRO:false},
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
ctx.transitos=[];vm.createContext(ctx);vm.runInContext(code,ctx);ctx.cePreviaSaldos_=()=>({saldos:ctx.saldos});ctx.ceTransitoNfs_=()=>ctx.transitos;
const destino={fornecedor:'EUROROMA',cnpj:'07182774000120',montagem:uid,
 historicoV3:'1XaoaRV8_UvGi9lG20onLyF5i1yxu_DNie0vSR54A35o',
 historicoMontagem:'1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY'};
const destinos=new Sheet('Destinos - Saldos LAB');
destinos.getRange(1,1,2,7).setValues([
 ['ID FORNECEDOR','CNPJ','ID MONTAGEM','ID HISTORICO V3','ID HISTORICO MONTAGEM','AUTORIZADO LAB','OBSERVACOES'],
 [destino.fornecedor,destino.cnpj,destino.montagem,destino.historicoV3,destino.historicoMontagem,'SIM','']
]);
const c={ss:{getId:()=>v3,getSheetByName:()=>destinos},fontes:{lista:[{id:'EUROROMA',cnpj:'07182774000120',montagem:uid,historico:'1XaoaRV8_UvGi9lG20onLyF5i1yxu_DNie0vSR54A35o',ativo:'SIM'}]}};
module.exports={ctx,c,destino,pedido,conf};
