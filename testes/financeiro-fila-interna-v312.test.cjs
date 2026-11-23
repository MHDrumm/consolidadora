'use strict';
/** Regressão V3.1.2: fila financeira como fonte interna de leitura (sem ponte de envio). */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {createHash}=require('node:crypto');
const test=require('node:test');
const base=path.join(__dirname,'..','pacote');
const src=['01_Configuracoes_Nucleo.gs','03_Notas_Recebimentos.gs','04_Saldos_Financeiro.gs']
  .map(f=>fs.readFileSync(path.join(base,f),'utf8')).join('\n');

function ambiente({duplicatas=[{parcela:'001',vencimento:'2026-12-15',valor:100}],
  liquido=100,simulado=false}={}) {
  const ctx=vm.createContext({Map,Set,Date});
  vm.runInContext(src,ctx);
  ctx.ceHash_=obj=>createHash('sha256').update(ctx.ceStable_(obj)).digest('hex');
  const chave='42261107182774000120559999900010051900010037';
  const somadas=duplicatas.reduce((s,p)=>s+p.valor,0);
  const nf={chave,numero:'990001005',cnpj:'07182774000120',total:120,produtos:100,
    liquido,totalDuplicatas:somadas,numeroParcelas:duplicatas.length,
    cobranca:!duplicatas.length?'SEM DUPLICATAS NO XML':somadas===liquido?'PARCELAS CONFERIDAS':'DIVERGÊNCIA ENTRE DUPLICATAS E FATURA'};
  nf.hash=ctx.ceHash_([chave,nf.numero,nf.cnpj,12000,10000,liquido*100,
    duplicatas.map(p=>[p.parcela,p.vencimento,Math.round(p.valor*100)])]);
  const reg={versao:3,tipo:'NF',ambiente:'PRODUCAO',xml:{estado:'CONCLUIDO'},simulado,faturamento:null};
  const linhaNf={chave,numero:nf.numero,status:ctx.ceComMeta_('',reg)};
  const estado={completo:false,escritas:0,n:{nf,reg,itens:[{id:chave+'|1',qtd:2,unidade:'UN'}]}};
  const tab=()=>({idx:new Map(),lista:[]});
  const c={nfs:tab(),nfItens:tab(),parcelas:tab(),recebimentos:tab(),fila:tab(),lotes:tab(),ss:{}};
  c.nfs.lista.push(linhaNf);
  c.nfs.idx.set(chave,linhaNf);
  duplicatas.forEach(p=>{const row={...p,chave,cnpj:nf.cnpj,numero:nf.numero,hash:nf.hash};
    c.parcelas.lista.push(row);});
  ctx.ceRegistroNf_=(contexto,k)=>{assert.equal(k,chave);return estado.n;};
  ctx.ceNotaCompleta_=()=>estado.completo;
  ctx.ceRecRegistro_=r=>({estado:'CONCLUIDO',hash:r.id});
  ctx.cePut_=(t,row,ignorar=[])=>{
    const id=row.id||row.chave;let existente=t.idx.get(id);
    if(existente) {
      for(const key of Object.keys(row).filter(k=>!ignorar.includes(k)))
        assert.equal(ctx.ceStable_(existente[key]??''),ctx.ceStable_(row[key]??''),'Coluna imutável: '+key);
      return existente;
    }
    existente={...row};t.idx.set(id,existente);t.lista.push(existente);estado.escritas++;return existente;
  };
  ctx.ceCell_=(t,row,key,value)=>{row[key]=value;estado.escritas++;};
  return {ctx,c,estado,chave};
}

test('XML completo cria fila financeira antes de FAT e REC',()=>{
  const {ctx,c,chave}=ambiente();
  const out=ctx.ceConciliarFinanceiro_(c,chave);
  assert.equal(out.status,'FILA_DISPONIVEL_PARA_LEITURA');
  assert.equal(out.recebimentoCompleto,false);
  assert.equal(c.fila.lista.length,1);
  assert.match(c.fila.lista[0].status,/DISPONÍVEL PARA CONFERÊNCIA/);
  assert.equal(c.fila.lista[0].parcelas,1);
  assert.match(c.fila.lista[0].vencimentos,/2026-12-15/);
  assert.equal(c.fila.lista[0].recebimento,'');
  assert.equal(c.fila.lista[0].dataCompleto,'');
});

test('Reimportação e conciliação repetida não duplicam nem reescrevem a fila',()=>{
  const {ctx,c,chave,estado}=ambiente();
  ctx.ceConciliarFinanceiro_(c,chave);
  const antes=estado.escritas;
  ctx.ceConciliarFinanceiro_(c,chave);
  assert.equal(c.fila.lista.length,1);
  assert.equal(estado.escritas,antes);
});

test('A fila distingue a importação oficial dos registros anteriores à mudança',()=>{
  const ensaio=ambiente();
  ensaio.ctx.ceConciliarFinanceiro_(ensaio.c,ensaio.chave);
  assert.equal(JSON.parse(ensaio.c.fila.lista[0].obs).dadosDeTeste,true);

  const oficial=ambiente();
  oficial.estado.n.reg.dadosDeTeste=false;
  oficial.ctx.ceConciliarFinanceiro_(oficial.c,oficial.chave);
  assert.equal(JSON.parse(oficial.c.fila.lista[0].obs).dadosDeTeste,false);
});

test('Sem duplicatas o valor da NF fica visível, mas a cobrança permanece pendente',()=>{
  const {ctx,c,chave}=ambiente({duplicatas:[]});
  const out=ctx.ceConciliarFinanceiro_(c,chave);
  assert.equal(out.status,'FILA_PENDENTE_CONFERENCIA');
  assert.equal(c.fila.lista[0].total,120);
  assert.equal(c.fila.lista[0].parcelas,0);
  assert.equal(c.fila.lista[0].vencimentos,'');
  assert.match(c.fila.lista[0].status,/PENDENTE DE COBRANÇA/);
});

test('Duplicatas divergentes não são consideradas aptas para conferência financeira',()=>{
  const {ctx,c,chave}=ambiente({duplicatas:[{parcela:'001',vencimento:'2026-12-15',valor:95}]});
  const out=ctx.ceConciliarFinanceiro_(c,chave);
  assert.equal(out.status,'FILA_PENDENTE_CONFERENCIA');
  assert(out.motivos.includes('DUPLICATAS DIVERGEM DA FATURA'));
  assert.equal(c.fila.lista.length,1);
});

test('Simulação permanece identificável para quem lê a fila',()=>{
  const {ctx,c,chave}=ambiente({simulado:true});
  ctx.ceConciliarFinanceiro_(c,chave);
  assert.match(c.fila.lista[0].status,/SIMULAÇÃO.*NÃO PROCESSAR/);
  assert.equal(c.fila.lista[0].destino,'LEITURA NA ORIGEM');
});

test('Simulação sem duplicatas também fica marcada como NÃO PROCESSAR',()=>{
  const {ctx,c,chave}=ambiente({simulado:true,duplicatas:[]});
  ctx.ceConciliarFinanceiro_(c,chave);
  assert.match(c.fila.lista[0].status,/SIMULAÇÃO.*NÃO PROCESSAR/);
});

test('Recebimento parcial preserva a fila; integral acrescenta protocolo sem criar outra linha',()=>{
  const {ctx,c,chave,estado}=ambiente();
  ctx.ceConciliarFinanceiro_(c,chave);
  estado.n.reg.faturamento={estado:'CONCLUIDO'};
  const parcial=ctx.ceConciliarFinanceiro_(c,chave);
  assert.equal(parcial.recebimentoCompleto,false);
  assert.equal(c.fila.lista[0].recebimento,'');
  estado.completo=true;
  const recebido={id:'CEV3|PRODUCAO|REC|ABC123',chave,data:'2026-11-19T16:00:00Z',fila:'BLOQUEADO'};
  c.recebimentos.lista.push(recebido);
  const completo=ctx.ceConciliarFinanceiro_(c,chave);
  assert.equal(completo.recebimentoCompleto,true);
  assert.equal(c.fila.lista.length,1);
  assert.equal(c.fila.lista[0].recebimento,recebido.id);
  assert.equal(c.fila.lista[0].dataCompleto,recebido.data);
  const antes=estado.escritas;
  ctx.ceConciliarFinanceiro_(c,chave);
  assert.equal(estado.escritas,antes);
});

test('Dados financeiros adulterados impedem a gravação na fila',()=>{
  const {ctx,c,chave,estado}=ambiente();
  estado.n.nf.total=121; // Modificação fiscal sem alterar o hash registrado no XML.
  assert.throws(()=>ctx.ceConciliarFinanceiro_(c,chave),/alterados depois do XML/);
  assert.equal(c.fila.lista.length,0);
});

test('Fila de legado com hash diferente é bloqueada, nunca substituída',()=>{
  const {ctx,c,chave}=ambiente();
  const id='CEV3|PRODUCAO|FIN|'+chave;
  const antiga={id,obs:JSON.stringify({hashXml:'OUTRA NF'})};
  c.fila.idx.set(id,antiga);c.fila.lista.push(antiga);
  assert.throws(()=>ctx.ceConciliarFinanceiro_(c,chave),/outro XML/);
});

test('Retomar operações preenche fila de NF já importada após interrupção',()=>{
  const {ctx,c,chave}=ambiente();
  ctx.ceAtualizarSaldos_=()=>({});
  ctx.ceAtualizarTriagem_=()=>({});
  ctx.ceAtualizarTransitoNf_=()=>({});
  const res=ctx.ceRetomar_(c);
  assert.equal(res.retomadas,0);
  assert.equal(c.fila.lista.length,1);
  assert.equal(c.fila.lista[0].chave,chave);
});

test('Importação manual registra NF e parcelas na fila sem qualquer FAT/REC',()=>{
  const {ctx,c,chave,estado}=ambiente();
  c.nfs.idx.clear();c.nfs.lista.length=0;
  c.parcelas.lista.length=0;
  ctx.ceFornecedor_=()=>({ativo:true});
  const d={
    nf:{...estado.n.nf,arquivo:'autorizada.xml'},
    itens:[{id:chave+'|1',chave,nItem:1,codigo:'PROD-1',unidade:'UN',qtd:2,produto:'ITEM'}],
    parcelas:[{id:'001',data:'2026-12-15',centavos:10000}],
    docHash:'HASH_FISCAL_TESTE',
    simulado:false
  };
  ctx.ceLerXml_=()=>d;
  const xml={getName:()=> 'autorizada.xml',getBlob:()=>({getDataAsString:()=>'<xml/>'})};
  const out=ctx.ceImportarXmlsSelecionados_(c,true,[xml],false);
  assert.equal(out.nfsNovas,1);
  assert.equal(out.filasFinanceiras,1);
  assert.equal(out.pendenciasFinanceiras,0);
  assert.equal(c.fila.lista.length,1);
  assert.equal(c.recebimentos.lista.length,0);
  assert.equal(c.fila.lista[0].dataCompleto,'');
  const writes=estado.escritas;
  ctx.ceImportarXmlsSelecionados_(c,true,[xml],false);
  assert.equal(c.fila.lista.length,1);
  assert.equal(estado.escritas,writes);
});

test('Registros anteriores convergem para o modelo de leitura sem duplicar NFs',()=>{
  const {ctx,c,chave,estado}=ambiente();
  ctx.ceConciliarFinanceiro_(c,chave);
  const row=c.fila.lista[0];
  row.destino='NENHUM (BLOQUEADO)';
  row.status='DISPONÍVEL PARA CONFERÊNCIA · ENVIO EXTERNO BLOQUEADO';
  const antes=estado.escritas;
  ctx.ceConciliarFinanceiro_(c,chave);
  assert.equal(c.fila.lista.length,1);
  assert.equal(row.destino,'LEITURA NA ORIGEM');
  assert.equal(row.status,'DISPONÍVEL PARA CONFERÊNCIA');
  assert.equal(estado.escritas,antes+2);
});

test('Nao existe rotina, flag ou destino configuravel de envio financeiro',()=>{
  const {ctx,c,chave}=ambiente();
  assert.equal(typeof ctx.enviarFinanceiroConsolidadoraV3,'undefined');
  const config=vm.runInContext('CE_CONFIG',ctx);
  assert.equal(Object.prototype.hasOwnProperty.call(config,'ENVIAR_FINANCEIRO'),false);
  ctx.ceConciliarFinanceiro_(c,chave);
  assert.equal(c.fila.lista[0].destino,'LEITURA NA ORIGEM');
});
