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
const PRE = '1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA';
const XML_LAB = '1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF';
const XML_PRE = '1PREPRODUCAO_XML_NOVO_ISOLADO_FAKE_123456';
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
const pre = Object.assign({}, lab, {
  PERFIL_INSTALACAO: 'PRE_PRODUCAO', PLANILHA_ID: PRE, PASTA_XML_ID: XML_PRE,
  GRAVAR_SALDOS_LAB: false, SINCRONIZAR_SALDOS_LAB_AUTOMATICO: false,
  IMPORTAR_XMLS_AUTOMATICO: false, AUTORIZAR_GATILHO: false,
  ARQUIVAR_XMLS_AUTOMATICO:false,SINCRONIZAR_HISTORICOS_AUTOMATICO:false,
  SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO:false
});
function valido(cfg, book){return ctx.ceValidarInstalacao_(cfg, book);}

test('LAB permanece preso a planilha e pasta XML originais', () => {
  assert.equal(valido(lab, LAB).perfil, 'LAB');
  assert.throws(()=>valido({...lab, PLANILHA_ID: PRE}, PRE), /Perfil LAB/);
  assert.throws(()=>valido({...lab, PASTA_XML_ID: XML_PRE}, LAB), /Perfil LAB/);
  assert.throws(()=>valido(lab, PRE), /vinculado a outra planilha/);
});

test('PRE_PRODUCAO so aceita planilha propria e pasta XML segregada', () => {
  assert.equal(valido(pre, PRE).perfil, 'PRE_PRODUCAO');
  assert.throws(()=>valido({...pre, PLANILHA_ID: LAB}, LAB), /Perfil PRE_PRODUCAO/);
  assert.throws(()=>valido({...pre, PASTA_XML_ID: XML_LAB}, PRE), /pasta XML propria/);
  assert.throws(()=>valido({...pre, PASTA_XML_ID: '19bTKlyYiWpedZvyq4ufA4Ou1-BZpNPck'}, PRE), /pasta XML propria/);
  assert.throws(()=>valido({...pre, PASTA_XML_ID: ''}, PRE), /pasta XML propria/);
  assert.throws(()=>valido(pre, LAB), /vinculado a outra planilha/);
});

test('PRE_PRODUCAO falha fechada para qualquer flag automatica ou externa', () => {
  for(const flag of ['GRAVAR_SALDOS_LAB','SINCRONIZAR_SALDOS_LAB_AUTOMATICO',
    'IMPORTAR_XMLS_AUTOMATICO','AUTORIZAR_GATILHO','ARQUIVAR_XMLS_AUTOMATICO',
    'SINCRONIZAR_HISTORICOS_AUTOMATICO','SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO']) {
    assert.throws(()=>valido({...pre,[flag]:true},PRE), /rotinas legadas de escrita F\/G|automatizacoes nao autorizados/,flag);
  }
  assert.equal(Object.prototype.hasOwnProperty.call(pre,'ENVIAR_FINANCEIRO'),false);
  assert.throws(()=>valido({...pre,PUBLICAR_SALDOS:true},PRE), /Publicacao externa de saldos/);
  assert.throws(()=>valido({...pre,AMBIENTE:'PRODUCAO'},PRE), /exclusivamente em TESTE/);
  assert.throws(()=>valido({...pre,PERFIL_INSTALACAO:'PRODUCAO'},PRE), /desconhecido/);
});

test('PRE_PRODUCAO rejeita originais de montagens, historicos e historico alternativo', () => {
  const originais=['1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU',
    '17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0',
    '1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY',
    '1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w',
    '1XaoaRV8_UvGi9lG20onLyF5i1yxu_DNie0vSR54A35o'];
  for(const id of originais){
    assert.throws(()=>ctx.ceFontePreProducaoSegura_(pre,id,'1HISTORICO_DE_TESTE_ISOLADO_123'),/Use copias isoladas/);
    assert.throws(()=>ctx.ceFontePreProducaoSegura_(pre,'1MONTAGEM_DE_TESTE_ISOLADA_123',id),/Use copias isoladas/);
  }
  assert.equal(ctx.ceFontePreProducaoSegura_(pre,'1MONTAGEM_DE_TESTE_ISOLADA_123',
    '1HISTORICO_DE_TESTE_ISOLADO_123'),true);
  assert.equal(ctx.ceFontePreProducaoSegura_(lab,originais[0],originais[2]),true);
});

test('Gatilho automatico bloqueado em PRE_PRODUCAO, inclusive se chamado diretamente', () => {
  assert.equal(ctx.ceGatilhoPermitido_(lab),true);
  assert.throws(()=>ctx.ceGatilhoPermitido_(pre),/habilitacao explicita em LAB ou producao assistida/);
  const code = (core+'\n'+pedido+'\n'+painel)
    .replace("AMBIENTE: 'PRODUCAO'", "AMBIENTE: 'TESTE'")
    .replace("PERFIL_INSTALACAO: 'PRODUCAO_ASSISTIDA'", "PERFIL_INSTALACAO: 'PRE_PRODUCAO'")
    .replace(/(AUTORIZAR_GATILHO|IMPORTAR_XMLS_AUTOMATICO|SINCRONIZAR_HISTORICOS_AUTOMATICO|ARQUIVAR_XMLS_AUTOMATICO|SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO): true/g,'$1: false')
    .replace("PASTA_XML_ID: '"+XML_PRODUCAO+"'", "PASTA_XML_ID: '"+XML_PRE+"'");
  const eventos = [];
  const sim = vm.createContext({
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>eventos.push('unlock')})},
    SpreadsheetApp:{flush:()=>eventos.push('flush')},
    Logger:{log:()=>{}}
  });
  vm.runInContext(code,sim);
  assert.throws(()=>sim.f135SincronizacaoAgendada(),/habilitacao explicita em LAB ou producao assistida/);
  assert.throws(()=>sim.instalarSincronizacaoAutomaticaF13_5(),/habilitacao explicita em LAB ou producao assistida/);
  assert.deepEqual(eventos,[],'O bloqueio precisa ocorrer antes de abrir lock/servicos');
  assert.throws(()=>sim.ceSincronizarHistoricosManualV3(),/Confirme a sincronizacao manual/);
  sim.ceContexto_=()=>({fontes:{lista:[]}});
  sim.ceSincronizar_=(_,gravar)=>{assert.equal(gravar,true);eventos.push('historicos');return{lotesNovos:0,itensNovos:0};};
  const r=sim.ceManutencao({acao:'SINCRONIZAR',confirmado:true});
  assert.equal(r.modo,'MANUAL_PRE_PRODUCAO');
  assert.deepEqual(eventos,['historicos','flush','unlock']);
});

test('Fornecedores inativos sem IDs sao aceitos na PRE_PRODUCAO e PROD_ASSISTIDA, nao no LAB',()=>{
  const profileCode=core.replace("PERFIL_INSTALACAO: 'PRODUCAO_ASSISTIDA'",
    "PERFIL_INSTALACAO: 'PRE_PRODUCAO'");
  const preCtx=vm.createContext({});
  vm.runInContext(profileCode,preCtx);
  const fonte={id:'CIRCULO',nome:'Circulo',cnpj:'84043009000170',ativo:'NAO',
    idFonte:'CIRCULO',montagem:'',historico:'',aba:'Pedido',
    prefixo:'Pedido_',modo:'SOMENTE PREPARACAO',fonteAtiva:'NAO'};
  assert.equal(preCtx.ceFontesDoCadastro_({lista:[fonte]}).lista.length,0);
  assert.equal(ctx.ceFontesDoCadastro_({lista:[fonte]}).lista.length,0);
  assert.throws(()=>preCtx.ceFontesDoCadastro_({lista:[{...fonte,ativo:'SIM'}]}),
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
  assert.equal(valido(assistida,PRE).perfil,'PRODUCAO_ASSISTIDA');
  assert.equal(assistida.AMBIENTE,'PRODUCAO');
  assert.throws(()=>valido({...assistida,PLANILHA_ID:LAB},LAB),/IDs exatos/);
  assert.equal(assistida.PASTA_XML_ID,XML_LAB);
  assert.throws(()=>valido({...assistida,PASTA_XML_ID:'1ytOZyuA2pvT70YbL0RThT1CE3sthU9XK'},PRE),/IDs exatos/);
  assert.throws(()=>valido({...assistida,AMBIENTE:'TESTE'},PRE),/incompativeis/);
  for(const flag of ['GRAVAR_SALDOS_LAB','SINCRONIZAR_SALDOS_LAB_AUTOMATICO',
    'PERMITIR_XML_FICTICIO','PUBLICAR_SALDOS']){
    assert.throws(()=>valido({...assistida,[flag]:true},PRE),/Publicacao externa de saldos|rotinas legadas de escrita F\/G|XML ficticio exige/,flag);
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
  assert.equal(ctx.ceFontePreProducaoSegura_(assistida,...er,'EUROROMA'),true);
  assert.equal(ctx.ceFontePreProducaoSegura_(assistida,...ci,'CIRCULO'),true);
  assert.throws(()=>ctx.ceFontePreProducaoSegura_(assistida,er[0],ci[1],'EUROROMA'),/par/);
  assert.throws(()=>ctx.ceFontePreProducaoSegura_(assistida,...ci,'EUROROMA'),/par/);
  assert.throws(()=>ctx.ceFontePreProducaoSegura_(assistida,...er,'OUTRO'),/par/);
});

test('Modulos editados mantem sintaxe JavaScript valida', () => {
  for(const nome of ['pacote/01_Configuracoes_Nucleo.gs','pacote/02_Pedidos.gs',
    'pacote/05_Painel_Central.gs','pacote/06_Diagnosticos.gs'])
    assert.doesNotThrow(()=>new vm.Script(src(nome),{filename:nome}));
});
