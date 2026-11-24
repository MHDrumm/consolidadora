'use strict';
/**
 * G2 — Testes de falha injetada na V3.0.5 (sem acesso ao Google Drive/Sheets).
 * Executar: node --test testes/g2_recuperacao_interrupcao.test.cjs
 * Usa o corpo REAL das funções dos módulos 02 e 03 e dublês das gravações.
 * Não prova rollback transacional ou comportamento do serviço Apps Script real.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const modPedido = fs.readFileSync(path.join(__dirname,'..','pacote','02_Pedidos.gs'),'utf8');
const modNf = fs.readFileSync(path.join(__dirname,'..','pacote','03_Notas_Recebimentos.gs'),'utf8');
function corpo(src,inicio,proximo) {
  const a=src.indexOf('function '+inicio+'(');
  assert.ok(a>=0,'Função não encontrada: '+inicio);
  const b=src.indexOf('\nfunction '+proximo+'(',a);
  assert.ok(b>a,'Delimitador não encontrado: '+proximo);
  return src.slice(a,b);
}
const err=(cond,msg)=>{if(!cond)throw Error(msg);};
const mesmo=(a,b,msg)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(msg);};
const hash=JSON.stringify;
const soma=(a,f)=>a.reduce((v,o)=>v+f(o),0);
const meta=s=>{try{return{registro:JSON.parse(s).registro};}catch(e){return{registro:null};}};
const tabela=()=>({lista:[],idx:new Map()});
const momento='2026-11-18T20:00:00.000Z';

function ensaioPedido(ponto) {
  const fonte={id:'ITEM1',lote:'LOTE1',status:'PENDENTE'};
  const lote={id:'LOTE1',obs:'',status:'PENDENTE'};
  const c={lotes:{idx:new Map([['LOTE1',lote]])},
    itens:{idx:new Map([['ITEM1',fonte]])},pedidos:tabela()};
  const p={tipo:'PEDIDO',ambiente:'TESTE',lote:'LOTE1',cnpj:'84043009000170',
    oficial:'G2-OFICIAL',linhas:[{id:'ITEM1',codigo:'SKU',unidade:'UN',qtd:4,
      originais:hash('original')}]};
  let escritas=0,armado=true;
  const falha=onde=>{if(armado&&escritas===ponto){armado=false;throw Error('G2_FALHA:'+onde);}escritas++;};
  const put=(t,obj)=>{const old=t.idx.get(obj.id);if(old){mesmo(old,obj,'Registro operacional divergente.');return old;}
    falha('put:'+obj.id);const row={...obj};t.idx.set(row.id,row);t.lista.push(row);return row;};
  const cell=(t,r,k,v)=>{falha('cell:'+k);r[k]=v;};
  const deps=['CE_CONFIG','ceAssert_','ceMeta_','ceHash_','ceAgora_',
    'ceFornecedor_','ceCatalogo_','ceOriginaisItem_','cePedidoCampos_',
    'cePedidoBase_','ceMesmos_','ceCell_','ceComMeta_','cePut_',
    'ceAtualizarSaldos_','ceAtualizarTriagem_','ceEtiqueta_'];
  const aplicar=new Function(...deps,corpo(modPedido,'ceAplicarPedido_','ceTriagem_')+
    corpo(modPedido,'ceDecisaoRevisaoPedido_','ceAtualizarTriagem_')+
    '\nreturn ceAplicarPedido_;')(
      {AMBIENTE:'TESTE'},err,meta,hash,()=>momento,()=>({fonte:{}}),
      ()=>new Set(['SKU|UN']),()=> 'original',
      x=>[x.id,x.lote,x.codigo,x.unidade,x.qtd],
      (l,i,v)=>({id:i.id,lote:l.id,codigo:v.codigo,unidade:v.unidade,qtd:v.qtd}),
      mesmo,cell,(o,r)=>JSON.stringify({registro:r}),put,()=>{},()=>{},(teste,producao)=>teste,'SEM_PEDIDO_LEGADO');
  let primeiro='',segundo='',terceiro='';
  try{aplicar(c,p);}catch(e){primeiro=e.message;}
  try{aplicar(c,p);}catch(e){segundo=e.message;}
  try{aplicar(c,p);}catch(e){terceiro=e.message;}
  return {primeiro,segundo,terceiro,estado:meta(lote.obs).registro?.estado,
    status:fonte.status,pedidos:c.pedidos.lista.length};
}

function ensaioXml(ponto) {
  const c={nfs:tabela(),nfItens:tabela(),parcelas:tabela()};
  const doc={nf:{chave:'G2NF',numero:'123',cnpj:'84043009000170',
    data:'2026-11-17',total:20,produtos:20,liquido:20,
    totalDuplicatas:20,numeroParcelas:1,protocolo:'SIMULADO',hash:'FISCAL',
    arquivo:'G2.xml'},
    itens:[{id:'G2NF|1',chave:'G2NF',nItem:1,codigo:'A',qtd:1,unidade:'UN'},
      {id:'G2NF|2',chave:'G2NF',nItem:2,codigo:'B',qtd:1,unidade:'UN'}],
    parcelas:[{id:'001',data:'2026-12-17',centavos:2000}],
    docHash:'HASH_DOC',simulado:true};
  let escritas=0,armado=true;
  const falha=onde=>{if(armado&&escritas===ponto){armado=false;throw Error('G2_FALHA:'+onde);}escritas++;};
  const put=(t,obj,ignore)=>{const id=obj.id||obj.chave,old=t.idx.get(id);
    if(old){for(const k of Object.keys(obj))if(!(ignore||[]).includes(k))
      mesmo(old[k]??'',obj[k]??'','Documento divergente em '+k);
      return old;}
    falha('put:'+id);const row={...obj};t.idx.set(id,row);t.lista.push(row);return row;};
  const cell=(t,row,k,v)=>{falha('cell:'+k);row[k]=v;};
  const deps=['CE_CONFIG','ceAssert_','ceLerXml_','ceFornecedor_','ceMeta_',
    'ceFiscalItem_','ceMesmos_','ceStable_','ceAgora_','cePut_','ceCell_',
    'ceComMeta_','ceAtualizarTransitoNf_','ceConciliarFinanceiro_'];
  const aplicar=new Function(...deps,corpo(modNf,'ceImportarXmlsSelecionados_','ceXmlAutoSelecionar_')+
    '\nreturn ceImportarXmlsSelecionados_;')(
      {MAX_XMLS:200,AMBIENTE:'TESTE'},err,()=>doc,()=>{},meta,
      i=>[i.id,i.codigo,i.qtd,i.unidade],mesmo,x=>JSON.stringify(x??''),
      ()=>momento,put,cell,(old,r)=>JSON.stringify({registro:r}),()=>{},()=>({status:'FILA_PREPARADA_EM_TESTE'}));
  const f={getName:()=> 'G2.xml',getBlob:()=>({getDataAsString:()=>'<fixture/>'})};
  let primeiro='',segundo='',terceiro='';
  try{aplicar(c,[f],true);}catch(e){primeiro=e.message;}
  try{aplicar(c,[f],true);}catch(e){segundo=e.message;}
  try{aplicar(c,[f],true);}catch(e){terceiro=e.message;}
  return {primeiro,segundo,terceiro,
    estado:meta(c.nfs.lista[0]?.status).registro?.xml?.estado,
    nfs:c.nfs.lista.length,itens:c.nfItens.lista.length,
    parcelas:c.parcelas.lista.length};
}

function ensaioRecebimento(ponto,retomar=false) {
  const c={recebimentos:tabela(),movimentos:tabela(),lotes:tabela(),nfs:{lista:[{
    chave:'CH',status:JSON.stringify({registro:{tipo:'NF',ambiente:'TESTE',xml:{estado:'CONCLUIDO'}}})
  }]}};
  const linhas=[{item:'I1',pedido:'P1',qtd:2},{item:'I2',pedido:'P1',qtd:4}];
  const n={nf:{numero:'NF-G2',cnpj:'84043009000170'},
    reg:{faturamento:{hash:'FAT-HASH',plano:{linhas}}}};
  let escritas=0,armado=true;
  const chamadas=[];
  const falha=onde=>{if(!armado)return;
    if(typeof ponto==='number'&&escritas===ponto){armado=false;throw Error('G2_FALHA:'+onde);}
    if(ponto===onde){armado=false;throw Error('G2_FALHA:'+onde);}
    if(typeof ponto==='number')escritas++;
  };
  const put=(t,obj)=>{const old=t.idx.get(obj.id);
    if(old){mesmo(old,obj,'Movimento duplicado divergente');return old;}
    falha('put');const row={...obj};t.idx.set(obj.id,row);t.lista.push(row);return row;};
  const cell=(t,r,k,v)=>{falha('cell:'+k);chamadas.push(k);r[k]=v;};
  const recQ=(context,item,pedido,op)=>soma(
    context.movimentos.lista.filter(m=>m.tipo==='REC'&&m.item===item&&
      m.pedido===pedido&&m.op!==op),m=>m.qtd);
  const deps=['CE_CONFIG','CE_TABELAS','ceChaveNf_','ceRegistroNf_',
    'ceOperador_','ceTxt_','ceConferirFaturamento_','ceAssert_','ceHash_',
    'ceRecRegistro_','cePedidoGerenciado_','ceMovimentosPedido_',
    'ceVerificarMovimento_','ceNum_','ceSomar_','ceRecebido_','ceQtd_',
    'ceJson_','ceMesmos_','ceMovimento_','ceAgora_','cePut_','ceCell_',
    'ceAtualizarSaldos_','ceAtualizarTransitoNf_','ceConciliarFinanceiro_','ceEtiqueta_','CE_COMPRA_SEM_PEDIDO',
    'ceMeta_','ceAtualizarTriagem_'];
  const funcoes=new Function(...deps,corpo(modNf,'cePlanejarRecebimento_','ceSugerirVinculosNf_')+
    '\nreturn {planejar:cePlanejarRecebimento_,aplicar:ceAplicarRecebimento_,retomar:ceRetomar_};')(
      {AMBIENTE:'TESTE',MAX_ITENS_OPERACAO:300},
      {movimentos:{keys:['id','tipo','op','item','pedido','qtd','data']}},
      x=>x,()=>n,
      d=>({responsavel:d.responsavel,documento:d.documento}),
      x=>String(x??'').trim(),()=>{},err,hash,r=>JSON.parse(r.detalhes),
      ()=>({}),x=>x.movimentos.lista,()=>{},Number,soma,recQ,Number,
      x=>JSON.stringify(x),mesmo,
      (context,tipo,op,l,data)=>({
        id:tipo+'|'+op+'|'+l.item+'|'+l.pedido,tipo,op,
        item:l.item,pedido:l.pedido,qtd:l.qtd,data}),
      ()=>momento,put,cell,
      ()=>{falha('saldos');chamadas.push('saldos');},
      ()=>{falha('transito');chamadas.push('transito');},
      ()=>{falha('financeiro');chamadas.push('financeiro');return {status:'FILA_PREPARADA_EM_TESTE',
        recebimentoCompleto:linhas.every(l=>recQ(c,l.item,l.pedido,'')===l.qtd)};},
      (teste,producao)=>teste,'SEM_PEDIDO_LEGADO',meta,()=>chamadas.push('triagem'));
  const p=funcoes.planejar(c,{chave:'CH',referencia:'REC-G2-001',
    linhas,responsavel:'OPERADOR',documento:'DOC-G2'});
  let primeiro='',segundo='',terceiro='',resumo,confirmacao;
  try{funcoes.aplicar(c,p);}catch(e){primeiro=e.message;}
  chamadas.length=0;
  try{if(retomar)resumo=funcoes.retomar(c);else funcoes.aplicar(c,p);}catch(e){segundo=e.message;}
  const segundaPassagem=chamadas.splice(0);
  try{if(retomar)confirmacao=funcoes.retomar(c);else funcoes.aplicar(c,p);}catch(e){terceiro=e.message;}
  const row=c.recebimentos.lista[0];
  return {primeiro,segundo,terceiro,estado:row&&JSON.parse(row.detalhes).estado,
    status:row?.status,completo:row?.completo,
    recebimentos:c.recebimentos.lista.length,movimentos:c.movimentos.lista.length,
    resumo,confirmacao,segundaPassagem,chamadas};
}

test('G2: homologação retoma em dez pontos de escrita sem duplicações',()=>{
  for(let p=0;p<10;p++){
    const r=ensaioPedido(p);
    assert.match(r.primeiro,/G2_FALHA:/,'ponto '+p);
    assert.equal(r.segundo,'','reexecução '+p);
    assert.equal(r.terceiro,'','idempotência '+p);
    assert.equal(r.estado,'CONCLUIDO');
    assert.equal(r.pedidos,1);
    assert.equal(r.status,'HOMOLOGADO TESTE · CEV3');
  }
});
test('G2: importação de XML retoma em cinco pontos de escrita',()=>{
  for(let p=0;p<5;p++){
    const r=ensaioXml(p);
    assert.match(r.primeiro,/G2_FALHA:/);
    assert.equal(r.segundo,'');
    assert.equal(r.terceiro,'');
    assert.equal(r.estado,'CONCLUIDO');
    assert.equal(r.nfs,1);
    assert.equal(r.itens,2);
    assert.equal(r.parcelas,1);
  }
});
test('G2: recebimento retoma em sete pontos de escrita',()=>{
  for(let p=0;p<7;p++){
    const r=ensaioRecebimento(p);
    assert.match(r.primeiro,/G2_FALHA:/);
    assert.equal(r.segundo,'');
    assert.equal(r.terceiro,'');
    assert.equal(r.estado,'CONCLUIDO');
    assert.equal(r.movimentos,2);
    assert.equal(r.recebimentos,1);
    assert.equal(r.completo,'SIM');
  }
});
test('G2: falha depois do recebimento, nos saldos/trânsito/fila, retoma',()=>{
  for(const p of ['saldos','transito','financeiro']){
    const r=ensaioRecebimento(p);
    assert.match(r.primeiro,/G2_FALHA:/);
    assert.equal(r.segundo,'');
    assert.equal(r.terceiro,'');
    assert.equal(r.estado,'CONCLUIDO');
    assert.equal(r.movimentos,2);
    assert.equal(r.recebimentos,1);
  }
});
test('G2: retomada geral termina o protocolo gravado antes do status e consolida uma vez',()=>{
  const r=ensaioRecebimento('cell:status',true);
  assert.match(r.primeiro,/G2_FALHA:cell:status/);
  assert.equal(r.segundo,'');
  assert.equal(r.terceiro,'');
  assert.equal(r.status,'CONCLUÍDO · CEV3');
  assert.equal(r.completo,'SIM');
  assert.equal(r.movimentos,2);
  assert.equal(r.resumo.retomadas,1);
  assert.equal(r.resumo.resultados[0].financeiro.recebimentoCompleto,true);
  assert.deepEqual(r.segundaPassagem,['atualizado','status','saldos','triagem','transito','financeiro']);
  assert.equal(r.confirmacao.retomadas,0);
  assert.deepEqual(r.chamadas,['saldos','triagem','transito','financeiro']);
});
test('G2: retomada geral repara projeções sem reescrever um protocolo concluído',()=>{
  for(const p of ['saldos','transito','financeiro']){
    const r=ensaioRecebimento(p,true);
    assert.match(r.primeiro,/G2_FALHA:/);
    assert.equal(r.segundo,'');
    assert.equal(r.terceiro,'');
    assert.equal(r.resumo.retomadas,0);
    assert.equal(r.movimentos,2);
    assert.deepEqual(r.segundaPassagem,['saldos','triagem','transito','financeiro']);
  }
});
test('G2: XML PREPARADO requer reimportação antes da retomada geral',()=>{
  const fn=new Function('ceMeta_',corpo(modNf,'ceRetomar_','ceSugerirVinculosNf_')+
    '\nreturn ceRetomar_;')(meta);
  const c={lotes:{lista:[]},nfs:{lista:[{status:JSON.stringify({
    registro:{tipo:'NF',xml:{estado:'PREPARADO'}}})}]}};
  assert.throws(()=>fn(c),/Importação XML interrompida: importe novamente/);
});
