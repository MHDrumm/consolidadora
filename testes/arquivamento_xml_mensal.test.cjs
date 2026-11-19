'use strict';
/**
 * Testes locais do modulo 07 (SEM acessar Google Drive).
 * Rodar: node --test testes/arquivamento_xml_mensal.test.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'pacote', '07_Arquivamento_XML_Mensal_OPCIONAL.gs'), 'utf8');

function fixture(opts={}) {
  const {anoDuplicado=false, importado=true, ativo=false, jaNoDestino=false,
    competenciaAtual='2026-11'}=opts;
  const events={movidos:0,pastasCriadas:0,logs:[]};
  const iter=x=>{let i=0;return {hasNext:()=>i<x.length,next:()=>x[i++]};};
  const parent=id=>({getId:()=>id});
  const file={getId:()=> 'FILE1',getName:()=> 'EXEMPLO.xml',
    getBlob:()=>({getDataAsString:()=> 'EXEMPLO.xml'}),
    getLastUpdated:()=>new Date('2026-11-01T12:00:00Z'),
    getParents:()=>iter([parent(events.movidos?'MONTH':'ENTRY')]),
    moveTo:()=>{events.movidos++;}};
  const dir=(name,id,files=[])=>({
    getName:()=>name,getId:()=>id,getFiles:()=>iter(files),
    getFoldersByName:()=>iter([]),
    getFilesByName:()=>iter(jaNoDestino?[file]:[]),
    createFolder:()=>{events.pastasCriadas++;return dir('criada','MONTH');}
  });
  const month=dir('10 - Outubro','MONTH');
  const year={...dir('2026','YEAR'),
    getFoldersByName:name=>iter(name==='10 - Outubro'?[month]:[])};
  const root={...dir('XML Recebidos','ROOT'),
    getFoldersByName:name=>iter(name==='2026'?(anoDuplicado?[year,year]:[year]):[])};
  const entrada={...dir('Entrada','ENTRY',[file]),
    getParents:()=>iter([parent('ROOT')])};
  const drive={getFolderById:id=>id==='ROOT'?root:id==='ENTRY'?entrada:null,
    getFileById:()=>file};
  const code=source
    .replace('HABILITADO: false, //','HABILITADO: '+ativo+', //')
    .replace("RAIZ_ID: '19bTKlyYiWpedZvyq4ufA4Ou1-BZpNPck'",
      "RAIZ_ID: 'ROOT'")
    .replace("ENTRADA_ID: '1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF'",
      "ENTRADA_ID: 'ENTRY'");
  assert.notEqual(code,source, 'fixture deve substituir flags e IDs');
  const ctx={
    CE_CONFIG:{AMBIENTE:'TESTE',PLANILHA_ID:'15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0',
      PASTA_XML_ID:'ENTRY',PUBLICAR_SALDOS:false,ENVIAR_FINANCEIRO:false},
    DriveApp:drive,Utilities:{formatDate:(d,tz,format)=>format==='yyyy-MM'?competenciaAtual:'1'},
    ceLock_:fn=>fn(),ceContexto_:()=>({nfs:{idx:new Map(importado?[
      ['CHAVE',{chave:'CHAVE',arquivo:'EXEMPLO.xml',hash:'HNF',status:'meta'}]]:[])}}),
    ceLerXml_:()=>({nf:{chave:'CHAVE',hash:'HNF',data:'2026-10-28'},docHash:'DOC'}),
    ceMeta_:()=>({registro:{tipo:'NF',ambiente:'TESTE',xml:{estado:'CONCLUIDO',hash:'DOC'}}}),
    ceHash_:x=>JSON.stringify(x),
    ceAssert_:(ok,msg)=>{if(!ok)throw Error(msg);},
    Logger:{log:msg=>events.logs.push(String(msg))},
    ScriptApp:{getProjectTriggers:()=>[]}
  };
  vm.runInNewContext(code+
    '\nthis.api={previaArquivamentoXmlMensalV3,confirmarArquivamentoXmlMensalV3};',ctx);
  return {api:ctx.api,events};
}

test('previsualizar nao cria pastas nem move XMLs',()=>{
  const x=fixture(),p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.aptos,1);
  assert.equal(x.events.movidos,0);
  assert.equal(x.events.pastasCriadas,0);
});
test('desabilitado impede movimentacao ate com token valido',()=>{
  const x=fixture(),p=x.api.previaArquivamentoXmlMensalV3();
  assert.throws(()=>x.api.confirmarArquivamentoXmlMensalV3({
    confirmado:true,token:p.token}),/desligado/);
  assert.equal(x.events.movidos,0);
});
test('ano duplicado bloqueia o arquivo',()=>{
  const x=fixture({anoDuplicado:true,ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.aptos,0);
  assert.equal(p.analises[0].situacao,'BLOQUEADO');
});
test('XML que ainda nao consta no livro fiscal nao move',()=>{
  const x=fixture({importado:false,ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.aptos,0);
  assert.equal(p.analises[0].situacao,'AGUARDANDO_IMPORTACAO');
});
test('nome ja existente no destino bloqueia',()=>{
  const x=fixture({jaNoDestino:true,ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.analises[0].situacao,'DESTINO_JA_CONTEM_NOME');
});
test('competencia do mes em aberto nao move',()=>{
  const x=fixture({competenciaAtual:'2026-10',ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.analises[0].situacao,'MES_ABERTO');
});
test('XML apto move uma unica vez com confirmacao explicita',()=>{
  const x=fixture({ativo:true}),p=x.api.previaArquivamentoXmlMensalV3();
  const done=x.api.confirmarArquivamentoXmlMensalV3({confirmado:true,token:p.token});
  assert.equal(done.quantidade,1);
  assert.equal(x.events.movidos,1);
});

test('previa escreve resumo e detalhe por arquivo no registro sem alterar Drive',()=>{
  const x=fixture();
  const plano=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(x.events.logs.length,2);
  const resumo=JSON.parse(x.events.logs[0]);
  const arquivo=JSON.parse(x.events.logs[1]);
  assert.equal(resumo.etapa,'PREVIA_ARQUIVAMENTO_XML_MENSAL_V3');
  assert.equal(resumo.porSituacao.APTO,1);
  assert.equal(resumo.planejados,1);
  assert.equal(resumo.arquivosMovidos,0);
  assert.equal(resumo.dadosAlterados,0);
  assert.equal(resumo.token,plano.token);
  assert.equal(arquivo.arquivo,'EXEMPLO.xml');
  assert.equal(arquivo.situacao,'APTO');
  assert.equal(arquivo.destino,'2026/10 - Outubro');
  assert.equal(x.events.movidos,0);
  assert.equal(x.events.pastasCriadas,0);
});
