const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'../pacote/04_Saldos_Financeiro.gs'),'utf8');
const cx=vm.createContext({
 console,Map,Set,CE_CONFIG:{AMBIENTE:'TESTE',MAX_LINHAS:10000},
 CE_COMPRA_SEM_PEDIDO:'SEM_PEDIDO_LEGADO',
 CE_EXCEDENTE_SEM_PEDIDO:'EXCEDENTE_SEM_PEDIDO',
 ceTxt_:v=>String(v??'').trim(),
 ceAssert_:(ok,msg)=>{if(!ok)throw Error(msg)},
 ceMeta_:text=>({registro:JSON.parse(text).registro}),
 ceSomar_:(rows,fn)=>Math.round(rows.reduce((acc,row)=>acc+fn(row),0)*1e6)/1e6,
 ceNum_:n=>{if(typeof n!=='number'||!Number.isFinite(n)||n<=0)throw Error('Invalid num');return n},
 ceQtd_:n=>Math.round(n*1e6)/1e6,
 ceStable_:v=>JSON.stringify(v)
});vm.runInContext(src,cx);
class Range {
 constructor(sh,r,c,n,m){Object.assign(this,{sh,r,c,n,m});}
 getValues(){return Array.from({length:this.n},(_,i)=>Array.from({length:this.m},(_,j)=>this.sh.data[this.r+i-1]?.[this.c+j-1]??''))}
 getDisplayValues(){return this.getValues().map(row=>row.map(String));}
 setValues(rows){assert.equal(rows.length,this.n);this.sh.writes++;rows.forEach((v,i)=>{assert.equal(v.length,this.m);this.sh.data[this.r+i-1]??=[];v.forEach((x,j)=>this.sh.data[this.r+i-1][this.c+j-1]=x)});return this}
 setBackground(){return this}setFontWeight(){return this}setNumberFormat(){return this}
}
class Sheet {
 constructor(){this.data=[];this.maxRows=1000;this.writes=0}
 getRange(r,c,n,m){return new Range(this,r,c,n,m)}
 setFrozenRows(){}setColumnWidth(){}
 getLastRow(){for(let r=this.data.length-1;r>=0;r--){if(this.data[r]?.some(x=>x!==''&&x!=null))return r+1;}return 0}
 getMaxRows(){return this.maxRows}insertRowsAfter(last,n){this.maxRows+=n}
}
const sheets=new Map();const ss={getSheetByName:n=>sheets.get(n),insertSheet:n=>{const s=new Sheet();sheets.set(n,s);return s}};
const chave='43261107182774000120559999900010029000100022';
const nfs=[{chave,numero:'990001002',cnpj:'07182774000120',status:JSON.stringify({registro:{tipo:'NF',ambiente:'TESTE',xml:{estado:'CONCLUIDO'},faturamento:null}})}];
const nfItens=[{id:chave+'|1',chave,codigo:'120/100',produto:'EUROROMA NATURAL / CRU',unidade:'UN',qtd:3}];
const ctx={ss,nfs:{lista:nfs},nfItens:{lista:nfItens},movimentos:{lista:[]}};
const one=cx.ceAtualizarTransitoNf_(ctx);assert.equal(one.itens,1);assert.equal(one.emTransito,1);let sh=sheets.get('NF - Em Trânsito');assert(sh);assert.equal(sh.data[1][9],3);const writes=sh.writes;
const again=cx.ceAtualizarTransitoNf_(ctx);assert.equal(again.itens,1);assert.equal(sh.writes,writes,'Idempotent refresh wrote duplicate/changed rows');
ctx.movimentos.lista.push({tipo:'REC',item:chave+'|1',qtd:1});cx.ceAtualizarTransitoNf_(ctx);assert.equal(sh.data[1][9],2);assert.equal(sh.data[1][8],1);assert.equal(sh.getLastRow(),2);
ctx.movimentos.lista.push({tipo:'REC',item:chave+'|1',qtd:2});cx.ceAtualizarTransitoNf_(ctx);assert.equal(sh.data[1][9],0);
console.log('OK — sheet creation, idempotency, partial receipt, full receipt, no duplicates.');
