'use strict';
const fs=require('fs'), vm=require('vm'),assert=require('assert');
const here=__dirname;
const src=fs.readFileSync(here+'/../pacote/05_Painel_Central.gs','utf8');
const fixture={nf:{chave:'TESTNF',numero:'990001003',cnpj:'07182774000120',total:125,status:'HAS_META'},xml:{estado:'CONCLUIDO'},fat:{estado:'CONCLUIDO'}};
let items=[];
const recebimentos=[],conferencia=[];
const ss={getSheetByName:()=>null};
const seed={ceEtiqueta_:teste=>teste,Map,Set,console,CE_CONFIG:{VERSAO:'3.0.0',AMBIENTE:'TESTE'},
 ceContexto_:()=>({ss,movimentos:{lista:[]},conferencia:{lista:conferencia},lotes:{lista:[]},pedidos:{lista:[]},nfs:{lista:[fixture.nf]},recebimentos:{lista:recebimentos},fila:{lista:[]},fornecedores:{lista:[]},fontes:{lista:[]}}),
 ceMeta_:()=>({registro:{xml:fixture.xml,faturamento:fixture.fat}}),
 ceTransitoNfs_:()=>items,
 ceStatus_:()=>true,
 ceTxt_:v=>String(v==null?'':v),
 ceNorm_:v=>String(v||'').toUpperCase(),
 ceSomar_:(arr,fn)=>arr.reduce((sum,item)=>sum+fn(item),0),
};
const c=vm.createContext(seed);vm.runInContext(src,c);
let checks=0;
const check=(name,actual,expected)=>{assert.strictEqual(actual,expected,name);checks++;console.log('OK: '+name+' = '+actual)};
function item(q,r,um='UN',id='I1'){return {chave:'TESTNF',id,qtd:q,recebido:r,transito:q-r,unidade:um}}
fixture.fat=null;items=[item(10,0)];check('importada sem FAT',c.cePainelDados().nfs[0].status,'EM TRÂNSITO · VINCULAR NO RECEBIMENTO');
fixture.fat={estado:'CONCLUIDO'};check('FAT sem REC',c.cePainelDados().nfs[0].status,'EM TRÂNSITO · AGUARDANDO RECEBIMENTO');
items=[item(10,6)];check('REC 6/10',c.cePainelDados().nfs[0].status,'RECEBIMENTO PARCIAL · 6/10 UN');
items=[item(10,10)];check('REC 10/10',c.cePainelDados().nfs[0].status,'RECEBIDO INTEGRALMENTE');
items=[item(10,3,'UN'),item(2,1,'CX','I2')];check('UM mistas sem soma',c.cePainelDados().nfs[0].status,'RECEBIMENTO PARCIAL · CONFERIR ITENS');
fixture.fat={estado:'PREPARADO'};check('FAT em preparo',c.cePainelDados().nfs[0].status,'FATURAMENTO EM PREPARAÇÃO');
check('legado',c.ceStatusNfPainel_(null,[item(10,0)]),'LEGADO · REIMPORTAR XML');
fixture.fat={estado:'CONCLUIDO'};
const antiga='2020-01-01T00:00:00Z',rec={chave:'TESTNF',status:'CONCLUÍDO · CEV3',atualizado:antiga};
const oculto=()=>c.cePainelDados().nfs[0].oculto;
recebimentos.push(rec);fixture.nf.cobranca='PARCELAS CONFERIDAS';items=[item(10,10)];
check('NF integral antiga',oculto(),true);
items=[item(10,9)];check('NF parcial antiga',oculto(),false);items=[item(10,10)];
conferencia.push({item:'I1',diferenca:1});check('divergência pendente',oculto(),false);conferencia.pop();
rec.atualizado=new Date().toISOString();check('NF encerrada hoje',oculto(),false);
const reg={estado:'CONCLUIDO',data:antiga,plano:{linhas:[{id:'A'},{id:'B'}]}};
const saldo={fabrica:0,transporte:0,total:0},saldos={idx:new Map([['A',saldo],['B',saldo]])};
const datas=new Map([['A',Date.parse(antiga)],['B',Date.parse(antiga)]]);
c.ceMeta_=()=>({registro:reg});
const limite=Date.now()-30*86400000;
const pedidoOculto=()=>c.cePedidoEncerradoPainel_({saldos},{},datas,limite);
check('pedido encerrado antigo',pedidoOculto(),true);
datas.set('B',limite+1);check('última baixa recente',pedidoOculto(),false);
datas.set('B',limite);check('limite exato',pedidoOculto(),true);
saldo.fabrica=1;check('saldo em fábrica',pedidoOculto(),false);
saldo.fabrica=0;saldo.transporte=1;check('saldo em transporte',pedidoOculto(),false);
check('prazo configurável',c.cePrazoSeletores_({getSheetByName:()=>({getRange:()=>({getValue:()=>7})})}),7);
const source03=fs.readFileSync(here+'/../pacote/03_Notas_Recebimentos.gs','utf8');
const c03=vm.createContext({console,ceEtiqueta_:teste=>teste,CE_CONFIG:{AMBIENTE:'TESTE'}});vm.runInContext(source03,c03);
c03.ceAssert_=(v,msg)=>{if(!v)throw Error(msg)};
c03.ceAplicarFaturamento_=()=>({status:'NF_FATURADA_EM_TESTE'});
c03.cePlanejarRecebimento_=(context,dados)=>({...dados,tipo:'RECEBIMENTO'});
c03.ceAplicarRecebimento_=()=>({status:'RECEBIMENTO_PARCIAL_TESTE'});
c03.ceHash_=()=> 'HASH';
const contexto={recebimentos:{idx:new Map()}};
const plan={tipo:'FLUXO_NF',ambiente:'TESTE',chave:'NF',modo:'RECEBIDO_JUNTO',faturamento:{},
 recebimento:{chave:'NF',referencia:'REC',linhas:[{item:'I1',pedido:'P1',qtd:6}]}};
check('retorno FAT+REC parcial',c03.ceAplicarFluxoNf_(contexto,plan).status,'NF_FATURADA_COM_RECEBIMENTO_PARCIAL_TESTE');
c03.ceAplicarRecebimento_=()=>({status:'RECEBIMENTO_INTEGRAL_TESTE'});
check('retorno FAT+REC integral',c03.ceAplicarFluxoNf_(contexto,plan).status,'NF_FATURADA_E_RECEBIDA_TESTE');
assert(src.includes("if(d.faturamento.linhas.every(l=>l.restante===0))"));checks++;console.log('OK: painel bloqueia nova baixa de NF integralmente recebida');
console.log('\n'+checks+' testes aprovados.');
