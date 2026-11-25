const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'../pacote/04_Saldos_Financeiro.gs'),'utf8');
const norm=v=>String(v??'');
const cx=vm.createContext({
  console, Map,Set, CE_CONFIG:{AMBIENTE:'TESTE',MAX_LINHAS:10000},
 CE_COMPRA_SEM_PEDIDO:'SEM_PEDIDO_LEGADO',
 CE_EXCEDENTE_SEM_PEDIDO:'EXCEDENTE_SEM_PEDIDO',
  ceTxt_:v=>String(v??'').trim(),
 ceAssert_:(ok,msg)=>{if(!ok)throw Error(msg)},
  ceMeta_:text=>({registro:JSON.parse(text).registro}),
  ceSomar_:(rows,fn)=>Math.round(rows.reduce((acc,row)=>acc+fn(row),0)*1e6)/1e6,
  ceNum_:n=>{if(typeof n!=='number'||!Number.isFinite(n)||n<=0)throw Error('Invalid num');return n},
  ceQtd_:n=>Math.round(n*1e6)/1e6,
  ceStable_:v=>JSON.stringify(v),
});vm.runInContext(src,cx);
const key='43261107182774000120559999900010029000100022';
const item={id:key+'|1',chave:key,numero:'990001002',cnpj:'07182774000120',codigo:'120/100',produto:'EUROROMA NATURAL 700 / CRU',unidade:'UN',qtd:3};
const meta=JSON.stringify({registro:{tipo:'NF',ambiente:'TESTE',xml:{estado:'CONCLUIDO'},faturamento:null}});
const nf={chave:key,numero:'990001002',cnpj:'07182774000120',status:meta};
let ctx={nfs:{lista:[nf]},nfItens:{lista:[item]},movimentos:{lista:[]}};
const cases=[];function test(name,fn){try{fn();cases.push(['OK',name])}catch(e){cases.push(['FAIL',name,e.message]);}}
test('NF imported no order → automatically all transit',()=>{const t=cx.ceTransitoNfs_(ctx);assert.equal(t.length,1);assert.equal(t[0].transito,3);assert.equal(t[0].pedidos,'');assert(t[0].situacao.includes('VINCULAR'))});
test('partial physical receipt decreases transit',()=>{ctx.movimentos.lista.push({tipo:'REC',item:item.id,qtd:1});let t=cx.ceTransitoNfs_(ctx);assert.equal(t[0].recebido,1);assert.equal(t[0].transito,2);});
test('full receipt eliminates transit',()=>{ctx.movimentos.lista.push({tipo:'REC',item:item.id,qtd:2});let t=cx.ceTransitoNfs_(ctx);assert.equal(t[0].transito,0);assert(t[0].situacao.includes('RECEBIDO INTEGRALMENTE'));});
test('excess receipt is rejected',()=>{ctx.movimentos.lista.push({tipo:'REC',item:item.id,qtd:1});assert.throws(()=>cx.ceTransitoNfs_(ctx),/Recebimento excede NF/);ctx.movimentos.lista.pop();});
test('previously linked FAT does not count transit twice',()=>{nf.status=JSON.stringify({registro:{tipo:'NF',ambiente:'TESTE',xml:{estado:'CONCLUIDO'},faturamento:{plano:{linhas:[{item:item.id,pedido:'PEDIDO-X',qtd:3}]}}}});let t=cx.ceTransitoNfs_(ctx);assert.equal(t[0].transito,0);assert.equal(t[0].pedidos,'PEDIDO-X');});
test('multiple NFs separate by source/item',()=>{const k2='KEY2';ctx.nfs.lista.push({chave:k2,numero:'990001003',cnpj:'07182774000120',status:meta});ctx.nfItens.lista.push({...item,chave:k2,id:k2+'|1',qtd:7});let t=cx.ceTransitoNfs_(ctx);assert.equal(t.length,2);assert.equal(t.find(r=>r.chave===k2).transito,7);});
test('cannot double count imported same item twice',()=>{const t=cx.ceTransitoNfs_(ctx);assert.equal(new Set(t.map(x=>x.id)).size,t.length);});
const failures=cases.filter(x=>x[0]==='FAIL');console.log(cases.map(x=>x.join(' — ')).join('\n'));console.log(`${cases.length} tested, ${failures.length} failed`);if(failures.length)process.exit(1);
