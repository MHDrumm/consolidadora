'use strict';
/**
 * F14 — testes de contrato de instalacao e isolamento, sem acesso ao Drive.
 * Executar: node --test testes/segregacao-preproducao.test.cjs
 * Estes ensaios nao atestam gatilhos nem permissoes reais do Apps Script.
 */
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = path.join(__dirname, '..');
const src = nome => fs.readFileSync(path.join(repo, nome), 'utf8');
const core = src('pacote/01_Configuracoes_Nucleo.gs');
const pedido = src('pacote/02_Pedidos.gs');
const painel = src('pacote/05_Painel_Central.gs');
const LAB = '15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0';
const PRODUCAO = '1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA';
const XML_LAB = '1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF';
const XML_ALTERNATIVO = '1PASTA_XML_ALTERNATIVA_FAKE_123456';
const ctx = vm.createContext({});
vm.runInContext(core, ctx);
const assistida = vm.runInContext('({...CE_CONFIG})', ctx);
const testesLivres = {...assistida,
  MODO_TESTES_LIVRES:true, AUTORIZAR_GATILHO:true, IMPORTAR_XMLS_AUTOMATICO:true,
  SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO:true, PERMITIR_XML_FICTICIO:true
};
const XML_PRODUCAO = XML_LAB; // A mesma Entrada preexistente, agora sem XMLs de teste na raiz.
const lab = Object.assign({}, assistida, {
  AMBIENTE:'TESTE', PERFIL_INSTALACAO:'LAB', PLANILHA_ID:LAB,
  PASTA_XML_ID:XML_LAB, GRAVAR_SALDOS_LAB:true,
  SINCRONIZAR_SALDOS_LAB_AUTOMATICO:true, IMPORTAR_XMLS_AUTOMATICO:true,
  AUTORIZAR_GATILHO:true
});
const pre = {...assistida, AMBIENTE:'TESTE', PERFIL_INSTALACAO:'PRE_PRODUCAO',
  PASTA_XML_ID:XML_ALTERNATIVO};
function valido(cfg, book){return ctx.ceValidarInstalacao_(cfg, book);}

test('LAB permanece preso a planilha e pasta XML originais', () => {
  assert.equal(valido(lab, LAB).perfil, 'LAB');
  assert.throws(()=>valido({...lab, PLANILHA_ID: PRODUCAO}, PRODUCAO), /Perfil LAB/);
  assert.throws(()=>valido({...lab, PASTA_XML_ID: XML_ALTERNATIVO}, LAB), /Perfil LAB/);
  assert.throws(()=>valido(lab, PRODUCAO), /vinculado a outra planilha/);
});

test('Perfil PRE_PRODUCAO aposentado rejeita qualquer dos destinos antes de iniciar serviços', () => {
  assert.throws(()=>valido(pre, PRODUCAO),/Perfil de instalacao desconhecido/);
  assert.throws(()=>valido({...pre,PLANILHA_ID:LAB,PASTA_XML_ID:XML_LAB},LAB),/Perfil de instalacao desconhecido/);
  assert.throws(()=>ctx.ceGatilhoPermitido_(pre),/Perfil de instalacao desconhecido/);
  const sim=vm.createContext({});
  vm.runInContext((core+'\n'+pedido)
    .replace("AMBIENTE: 'PRODUCAO'", "AMBIENTE: 'TESTE'")
    .replace("PERFIL_INSTALACAO: 'PRODUCAO_ASSISTIDA'", "PERFIL_INSTALACAO: 'PRE_PRODUCAO'"),sim);
  assert.throws(()=>sim.f135SincronizacaoAgendada(),/Perfil de instalacao desconhecido/);
  assert.throws(()=>sim.instalarSincronizacaoAutomaticaF13_5(),/Perfil de instalacao desconhecido/);
});

test('Produção mantém sincronização manual apenas dos históricos',()=>{
  const eventos=[];
  const sim=vm.createContext({
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>eventos.push('unlock')})},
    SpreadsheetApp:{flush:()=>eventos.push('flush')},
    Logger:{log:()=>{}}
  });
  vm.runInContext(core+'\n'+pedido+'\n'+painel,sim);
  assert.throws(()=>sim.ceSincronizarHistoricosManualV3(),/Confirme a sincronizacao manual/);
  sim.ceContexto_=()=>({fontes:{lista:[]}});
  sim.ceSincronizar_=(_,gravar)=>{assert.equal(gravar,true);eventos.push('historicos');return{lotesNovos:0,itensNovos:0};};
  const r=sim.ceManutencao({acao:'SINCRONIZAR',confirmado:true});
  assert.equal(r.modo,'MANUAL_PRODUCAO_ASSISTIDA');
  assert.deepEqual(eventos,['historicos','flush','unlock']);
});

test('Fornecedores inativos sem IDs sao aceitos na produção, com validação separada no LAB',()=>{
  const fonte={id:'CIRCULO',nome:'Circulo',cnpj:'84043009000170',ativo:'NAO',
    idFonte:'CIRCULO',montagem:'',historico:'',aba:'Pedido',
    prefixo:'Pedido_',modo:'SOMENTE PREPARACAO',fonteAtiva:'NAO'};
  assert.equal(ctx.ceFontesDoCadastro_({lista:[fonte]}).lista.length,0);
  assert.throws(()=>ctx.ceFontesDoCadastro_({lista:[{...fonte,ativo:'SIM'}]}),
    /Fonte de pedidos incompleta/);
  const labCtx=vm.createContext({});
  const labCode=core
    .replace("AMBIENTE: 'PRODUCAO'", "AMBIENTE: 'TESTE'")
    .replace("PERFIL_INSTALACAO: 'PRODUCAO_ASSISTIDA'", "PERFIL_INSTALACAO: 'LAB'");
  vm.runInContext(labCode,labCtx);
  assert.throws(()=>labCtx.ceFontesDoCadastro_({lista:[fonte]}),
    /Fonte de pedidos incompleta/,'LAB continua recusando fonte parcial');
});


test('PRODUCAO_ASSISTIDA usa planilha propria, Entrada XML original e automações de produção autorizadas',()=>{
  assert.equal(valido(assistida,PRODUCAO).perfil,'PRODUCAO_ASSISTIDA');
  assert.equal(assistida.AMBIENTE,'PRODUCAO');
  assert.throws(()=>valido({...assistida,PLANILHA_ID:LAB},LAB),/IDs exatos/);
  assert.equal(assistida.PASTA_XML_ID,XML_LAB);
  assert.throws(()=>valido({...assistida,PASTA_XML_ID:'1ytOZyuA2pvT70YbL0RThT1CE3sthU9XK'},PRODUCAO),/IDs exatos/);
  assert.throws(()=>valido({...assistida,AMBIENTE:'TESTE'},PRODUCAO),/incompativeis/);
  for(const flag of ['GRAVAR_SALDOS_LAB','SINCRONIZAR_SALDOS_LAB_AUTOMATICO',
    'PERMITIR_XML_FICTICIO','PUBLICAR_SALDOS']){
    assert.throws(()=>valido({...assistida,[flag]:true},PRODUCAO),/Publicacao externa de saldos|rotinas legadas de escrita F\/G|XML ficticio exige/,flag);
  }
  assert.equal(ctx.ceGatilhoPermitido_(assistida),true);
  assert.throws(()=>ctx.ceGatilhoPermitido_({...assistida,AUTORIZAR_GATILHO:false}),/habilitacao explicita em LAB ou producao assistida/);
  assert.equal(ctx.ceGatilhoPermitido_(testesLivres),true);
});

test('PRODUCAO_ASSISTIDA autoriza somente pares reais de montagem e historico',()=>{
  const er=['1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU',
    '1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY'];
  const ci=['17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0',
    '1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w'];
  assert.equal(ctx.ceValidarFonteProducao_(assistida,...er,'EUROROMA'),true);
  assert.equal(ctx.ceValidarFonteProducao_(assistida,...ci,'CIRCULO'),true);
  assert.throws(()=>ctx.ceValidarFonteProducao_(assistida,er[0],ci[1],'EUROROMA'),/par/);
  assert.throws(()=>ctx.ceValidarFonteProducao_(assistida,...ci,'EUROROMA'),/par/);
  assert.throws(()=>ctx.ceValidarFonteProducao_(assistida,...er,'OUTRO'),/par/);
});

test('Modulos editados mantem sintaxe JavaScript valida', () => {
  for(const nome of ['pacote/01_Configuracoes_Nucleo.gs','pacote/02_Pedidos.gs',
    'pacote/05_Painel_Central.gs','pacote/06_Diagnosticos.gs'])
    assert.doesNotThrow(()=>new vm.Script(src(nome),{filename:nome}));
});
