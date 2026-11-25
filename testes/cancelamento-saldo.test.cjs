'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createHash}=require('node:crypto');

function fixture() {
  const api=vm.createContext({});
  for(const f of ['01_Configuracoes_Nucleo','02_Pedidos','03_Notas_Recebimentos','04_Saldos_Financeiro','05_Painel_Central']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../pacote',f+'.gs'),'utf8'),api);
  }
  const cnpj='84043009000170';
  const pedido={id:'P1',codigo:'120/100',produto:'Natural',unidade:'UN',qtd:10,data:'2026-11-20',
    fornecedor:'CIRCULO',status:'APROVADO · CEV3'};
  const lote={id:'LOTE-1',numeroLoja:'CI-20261120-001',cnpj};
  const segundo={...pedido,id:'P2',codigo:'121/200',produto:'Colorido',unidade:'PT',qtd:5};
  const outro={...pedido,id:'P3',codigo:'122/100'};
  const outroLote={...lote,id:'LOTE-2',numeroLoja:'CI-20261120-002'};
  const tabela=(rows=[])=>({lista:rows,idx:new Map(rows.map(r=>[r.id,r]))});
  const c={nfs:tabela(),movimentos:tabela(),saldos:tabela(),pedidos:tabela([pedido,segundo,outro]),
    lotes:tabela([lote,outroLote]),itens:tabela([pedido,segundo,outro].map(p=>({
      id:p.id,lote:p.id===outro.id?outroLote.id:lote.id
    }))),recebimentos:tabela()};
  const escritas=[];
  c.movimentos.def=vm.runInContext('CE_TABELAS.movimentos',api);
  c.movimentos.sh={
    getLastRow:()=>c.movimentos.lista.length+1,getMaxRows:()=>100,
    getRange:(row,col,altura,largura)=>{
      let valores;
      return {setValues:v=>{
        assert.equal(row,c.movimentos.lista.length+2);
        assert.equal(col,1);
        assert.equal(v.length,altura);
        assert(v.every(l=>l.length===largura));
        valores=v;
        escritas.push(v);
      },getValues:()=>valores};
    }
  };
  Object.assign(api,{
    ceContexto_:()=>c,ceAmbiente_:()=>{},ceLock_:fn=>fn(),SpreadsheetApp:{flush(){}},
    ceHash_:x=>createHash('sha256').update(api.ceStable_(x)).digest('hex'),
    ceAgora_:()=> '2026-11-24T14:00:00Z',
    cePedidoGerenciado_:(_,id)=>{
      const p=c.pedidos.idx.get(id);
      api.ceAssert_(p,'Pedido ainda não homologado.');
      const l=c.lotes.idx.get(c.itens.idx.get(id).lote);
      return {pedido:p,lote:l,reg:{plano:l}};
    },
    cePut_:(t,row)=>{assert(!t.idx.has(row.id),'gravação duplicada');t.idx.set(row.id,row);t.lista.push(row);return row;},
    ceCell_:(_t,row,k,v)=>{row[k]=v;},
    ceRegistroNf_:(_,chave)=>{
      const nf=c.nfs.idx.get(chave);
      return {nf,reg:api.ceMeta_(nf.status).registro,itens:nf.itens};
    },
    ceRecRegistro_:r=>r
  });
  const nf=(chave,qtd,estado,recebido=0)=>{
    const item={id:chave+'|1',codigo:pedido.codigo,unidade:'UN',qtd,data:'2026-11-24'};
    const meta={versao:3,ambiente:'PRODUCAO'};
    const linha={item:item.id,pedido:pedido.id,qtd};
    if(estado)meta.faturamento={estado,plano:{linhas:[linha]},data:api.ceAgora_(),
      hash:api.ceHash_({linhas:[linha]})};
    const row={id:chave,chave,cnpj,status:api.ceComMeta_('',meta),itens:[item]};
    api.cePut_(c.nfs,row);
    if(estado==='CONCLUIDO')api.cePut_(c.movimentos,api.ceMovimento_(c,'FAT','FAT|'+chave,linha,api.ceAgora_()));
    if(recebido){
      const id='REC|'+chave,rec={...linha,qtd:recebido};
      api.cePut_(c.recebimentos,{id,plano:{linhas:[rec]},data:api.ceAgora_()});
      api.cePut_(c.movimentos,api.ceMovimento_(c,'REC',id,rec,api.ceAgora_()));
    }
    return item;
  };
  // FAT uses the chave before the first separator of the item ID.
  const req=(options={})=>({acao:'CANCELAR_SALDO',dados:{
    pedido:'P1',quantidade:4,responsavel:'Operador',documento:'E-mail fornecedor 24/11',
    motivo:'Fornecedor informou falta de estoque',...options}});
  const loteReq=(options={})=>({acao:'CANCELAR_SALDOS',dados:{
    lote:lote.id,itens:[{pedido:'P1',quantidade:4},{pedido:'P2',quantidade:2}],
    responsavel:'Operador',documento:'Aviso fornecedor 25/11',
    motivo:'Fornecedor informou falta de estoque',...options}});
  const confirmar=(r,p)=>api.ceConfirmarOperacao({acao:r.acao,dados:{...r.dados,
    token:p.token,confirmado:true}});
  return {api,c,pedido,nf,req,loteReq,confirmar,escritas};
}

test('prévia não grava e confirmação baixa o saldo mantendo FAT, REC e pedido',()=>{
  const x=fixture();x.nf('NF1',6,'CONCLUIDO',3);
  const r=x.req(),p=x.api.cePreviaOperacao(r);
  assert.equal(p.previa.antes.disponivel,4);
  assert.equal(p.previa.depois.fabrica,0);
  assert.equal(p.previa.depois.transporte,3);
  assert.equal(x.c.movimentos.lista.length,2);
  const out=x.confirmar(r,p),s=x.c.saldos.idx.get(x.pedido.id);
  assert.equal(out.status,'SALDO_CANCELADO');
  assert.equal(x.pedido.qtd,10);
  assert.equal(s.cancelado,4);
  assert.equal(s.faturado,6);
  assert.equal(s.recebido,3);
  assert.equal(s.fabrica,0);
  assert.equal(s.transporte,3);
  assert.equal(s.total,3);
  assert.deepEqual(x.c.movimentos.lista.map(m=>m.tipo),['FAT','REC','CAN']);
  const movimento=x.c.movimentos.lista[2];
  assert.equal(x.api.ceVerificarMovimento_(x.c,movimento).plano.documento,r.dados.documento);
  const publicado=x.api.cePreviaSaldos_(x.c).saldos.find(s=>s.codigo===x.pedido.codigo);
  assert.equal(publicado.fabrica,0);
  assert.equal(publicado.transporte,3);
  assert.equal(x.confirmar(r,p).status,'CANCELAMENTO_JA_REGISTRADO');
  assert.equal(x.c.movimentos.lista.length,3);
  assert.throws(()=>x.api.cePreviaOperacao(x.req({quantidade:3})),/mesma referência/);
});

test('quantidade inválida, pedido pendente e reservas de NF impedem o cancelamento',()=>{
  const x=fixture();x.nf('NF1',6,'PREPARADO');
  for(const quantidade of [0,-1,5])assert.throws(()=>x.api.cePreviaOperacao(x.req({quantidade})));
  assert.throws(()=>x.api.cePreviaOperacao(x.req({pedido:'PENDENTE'})),/não homologado/);
  assert.equal(x.api.cePreviaOperacao(x.req()).previa.antes.disponivel,4);
  assert.equal(x.c.movimentos.lista.length,0);
});

test('prévia perde validade ao surgir uma reserva e confirmação não grava',()=>{
  const x=fixture(),r=x.req({quantidade:2}),p=x.api.cePreviaOperacao(r);
  x.nf('NF1',6,'PREPARADO');
  assert.throws(()=>x.confirmar(r,p),/Prévia desatualizada/);
  assert.equal(x.c.movimentos.lista.length,0);
});

test('faturamento e sugestões respeitam cancelamentos parciais acumulados',()=>{
  const x=fixture();
  for(const [documento,quantidade] of [['Aviso 001',2],['Aviso 002',3]]){
    const r=x.req({documento,quantidade});x.confirmar(r,x.api.cePreviaOperacao(r));
  }
  const item=x.nf('NF1',6);
  assert.equal(x.api.ceSugerirVinculosNf_(x.c,'NF1').candidatos.find(p=>p.id===x.pedido.id).disponivel,5);
  assert.throws(()=>x.api.ceValidarVinculos_(x.c,'NF1',[{item:item.id,pedido:'P1',qtd:6}],'FAT|NF1'),
    /depois dos cancelamentos/);
  const compativel=x.nf('NF2',5);
  assert.equal(x.api.ceValidarVinculos_(x.c,'NF2',[{item:compativel.id,pedido:'P1',qtd:5}],'FAT|NF2').length,1);
  assert.equal(x.api.ceSaldoPedido_(x.c,'P1').fabrica,5);
});

test('lote usa uma referência e grava os movimentos em uma única escrita',()=>{
  const x=fixture();x.nf('NF1',6,'CONCLUIDO',3);
  const req=x.loteReq(),previa=x.api.cePreviaOperacao(req);
  assert.equal(x.escritas.length,0);
  assert.deepEqual(Array.from(previa.previa.itens,i=>[i.codigo,i.antes.disponivel,i.depois.disponivel]),
    [['120/100',4,0],['121/200',5,3]]);
  const resultado=x.confirmar(req,previa);
  assert.equal(resultado.status,'SALDOS_CANCELADOS');
  assert.equal(resultado.itensCancelados,2);
  assert.equal(resultado.referencia,req.dados.documento);
  assert.equal(x.escritas.length,1);
  assert.equal(x.escritas[0].length,2);
  assert.equal(x.c.saldos.idx.get('P1').transporte,3);
  assert.equal(x.c.saldos.idx.get('P2').fabrica,3);
  assert.equal(x.c.saldos.idx.has('P3'),false);
  const repeticao=x.loteReq({itens:req.dados.itens.slice().reverse()});
  assert.equal(x.confirmar(repeticao,previa).itensCancelados,0);
  assert.equal(x.escritas.length,1);
  assert.throws(()=>x.api.cePreviaOperacao(x.loteReq({itens:[req.dados.itens[0]]})),/referência já foi usada/);
  assert.throws(()=>x.api.cePreviaOperacao(x.loteReq({responsavel:'Outro operador'})),/referência já foi usada/);
  assert.equal(x.c.movimentos.lista.filter(m=>m.tipo==='CAN').length,2);
});

test('um item inválido bloqueia o lote inteiro e uma nova reserva expira a prévia',()=>{
  const x=fixture();
  for(const [itens,erro] of [
    [[],/Informe as quantidades/],
    [[{pedido:'P1',quantidade:1},{pedido:'P1',quantidade:2}],/Item repetido/],
    [[{pedido:'P1',quantidade:1},{pedido:'P3',quantidade:2}],/outro pedido/],
    [[{pedido:'P1',quantidade:1},{pedido:'P2',quantidade:6}],/121\/200/]
  ])assert.throws(()=>x.api.cePreviaOperacao(x.loteReq({itens})),erro);
  const req=x.loteReq(),previa=x.api.cePreviaOperacao(req);
  x.nf('NF1',3,'PREPARADO');
  assert.throws(()=>x.confirmar(req,previa),/Prévia desatualizada/);
  assert.equal(x.escritas.length,0);
  assert.equal(x.c.movimentos.lista.length,0);
});

test('reconfirmar o lote repara projeções interrompidas sem gravar novas baixas',()=>{
  const x=fixture(),req=x.loteReq(),previa=x.api.cePreviaOperacao(req);
  const gravar=x.api.ceGravarSaldoPedido_;
  x.api.ceGravarSaldoPedido_=()=>{throw Error('Interrupção simulada na projeção');};
  assert.throws(()=>x.confirmar(req,previa),/Interrupção/);
  assert.equal(x.c.movimentos.lista.length,2);
  assert.equal(x.c.saldos.lista.length,0);
  x.api.ceGravarSaldoPedido_=gravar;
  assert.equal(x.confirmar(req,previa).itensCancelados,0);
  assert.equal(x.escritas.length,1);
  assert.equal(x.c.saldos.idx.get('P1').fabrica,6);
  assert.equal(x.c.saldos.idx.get('P2').fabrica,3);
});

test('repetir confirmação recupera projeção sem duplicar e auditoria detecta alteração',()=>{
  const x=fixture(),r=x.req(),p=x.api.cePreviaOperacao(r),gravar=x.api.ceGravarSaldoPedido_;
  x.api.ceGravarSaldoPedido_=()=>{throw Error('Interrupção simulada na projeção');};
  assert.throws(()=>x.confirmar(r,p),/Interrupção/);
  assert.equal(x.c.movimentos.lista.length,1);
  x.api.ceGravarSaldoPedido_=gravar;
  assert.equal(x.confirmar(r,p).status,'CANCELAMENTO_JA_REGISTRADO');
  assert.equal(x.c.saldos.idx.get(x.pedido.id).fabrica,6);
  x.c.movimentos.lista[0].qtd=3;
  assert.throws(()=>x.api.ceSaldoPedido_(x.c,'P1'),/Movimento foi alterado/);
});
