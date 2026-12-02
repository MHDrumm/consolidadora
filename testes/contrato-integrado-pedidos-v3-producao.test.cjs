'use strict';
/**
 * Contrato entre projetos distintos: 6 modulos da Consolidadora V3 e
 * 5 modulos identicos de pedidos instalados em cada montagem.
 *
 * node --test testes/contrato-integrado-pedidos-v3-producao.test.cjs
 *
 * Nenhum Google Drive, planilha ou trigger e alterado por este teste.
 */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');

const raiz=path.resolve(__dirname,'..');
const centrais=[
 'pacote/01_Configuracoes_Nucleo.gs','pacote/02_Pedidos.gs',
 'pacote/03_Notas_Recebimentos.gs','pacote/04_Saldos_Financeiro.gs',
 'pacote/05_Painel_Central.gs','pacote/06_Diagnosticos.gs'
];
const montagens=[
 'pedidos/comum/01_Config_Nucleo.gs','pedidos/comum/02_Numeracao_F132.gs',
 'pedidos/comum/03_Pedido_PDF_Historico.gs','pedidos/comum/04_Menu_Diagnosticos.gs',
 'pedidos/comum/05_Exportacao_XLSX.gs'
];
const source=n=>fs.readFileSync(path.join(raiz,n),'utf8');
const central=centrais.map(source).join('\n'),pedido=montagens.map(source).join('\n');
const CENTRAL_ID='1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA';
const XML_ENTRADA='1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF';
const suppliers=[
 {id:'EUROROMA',cnpj:'07182774000120',prefix:'ER',
  montagem:'1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU',
  historico:'1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY',
  pasta:'1M5y3UQKO8eGF9IfO-7qwrTzOsMch9Dr9',fim:310},
 {id:'CIRCULO',cnpj:'84043009000170',prefix:'CI',
  montagem:'17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0',
  historico:'1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w',
  pasta:'1Ah36Uhgsxl4BK_hDLkSVEy4nIfrJ1qEz',fim:2294}
];
const Utilities={
 DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'},
 computeDigest:(_,texto)=>Array.from(crypto.createHash('sha256').update(String(texto),'utf8').digest())
};
function v3(){
 const ctx=vm.createContext({Utilities,Logger:{log(){}},
   ScriptApp:{getProjectTriggers:()=>[]}});
 vm.runInContext(central,ctx);
 return ctx;
}
function montar(f,alteracoes={}){
 const linhas=[
  ['ID fornecedor',f.id],['Fornecedor',f.id],['CNPJ fornecedor',f.cnpj],
  ['Prefixo pedido',f.prefix],['ID planilha montagem',f.montagem],
  ['ID histórico pedidos',f.historico],['Primeira linha de itens',11],
  ['Última linha de itens',f.fim],['Coluna quantidade',9],
  ['Pasta PDF (ID)',f.pasta],['ID Consolidadora V3',CENTRAL_ID]
 ];
 Object.entries(alteracoes).forEach(([chave,valor])=>{
  const p=linhas.find(x=>x[0]===chave);
  if(!p)throw Error('Campo inesperado em fixture: '+chave);
  p[1]=valor;
 });
 const ss={getId:()=>f.montagem,getSheetByName:aba=>aba==='Configurações'?{
  getLastRow:()=>linhas.length,
  getRange:()=>({getDisplayValues:()=>linhas})
 }:null};
 const ctx=vm.createContext({SpreadsheetApp:{getActiveSpreadsheet:()=>ss},
  Logger:{log(){}},ScriptApp:{getProjectTriggers:()=>[]}});
 vm.runInContext(pedido,ctx);
 return ctx;
}
test('Todos os 11 modulos carregam sem erros sintaticos',()=>{
 for(const p of centrais.concat(montagens))
  assert.doesNotThrow(()=>new vm.Script(source(p),{filename:p}));
});
test('Consolidadora tem os IDs, flags e 13 tabelas do perfil assistido',()=>{
 const c=v3(),cfg=vm.runInContext('CE_CONFIG',c),isol=vm.runInContext('CE_ISOLAMENTO',c);
 assert.equal(cfg.PERFIL_INSTALACAO,'PRODUCAO_ASSISTIDA');
 assert.equal(Object.prototype.hasOwnProperty.call(cfg,'ENVIAR_FINANCEIRO'),false);
 assert.equal(cfg.AMBIENTE,'PRODUCAO');
 assert.equal(cfg.PLANILHA_ID,CENTRAL_ID);
 assert.equal(cfg.PASTA_XML_ID,XML_ENTRADA);
 assert.equal(cfg.PASTA_XML_ID,isol.PRODUCAO_ASSISTIDA_XML);
 assert.equal(Object.keys(vm.runInContext('CE_TABELAS',c)).length,13);
 for(const k of ['MODO_TESTES_LIVRES','PERMITIR_XML_FICTICIO'])assert.equal(cfg[k],false,k);
 for(const k of ['AUTORIZAR_GATILHO','IMPORTAR_XMLS_AUTOMATICO','SINCRONIZAR_HISTORICOS_AUTOMATICO',
  'SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO','ARQUIVAR_XMLS_AUTOMATICO'])assert.equal(cfg[k],true,k);
 assert.equal(cfg.GRAVAR_SALDOS_MONTAGENS_ASSISTIDO,true);
 for(const k of ['PUBLICAR_SALDOS','GRAVAR_SALDOS_LAB',
  'SINCRONIZAR_SALDOS_LAB_AUTOMATICO'])
  assert.equal(cfg[k],false,k);
});
test('Cabecalho A:J do historico e identico no exportador e importador',()=>{
 const m=source('pedidos/comum/03_Pedido_PDF_Historico.gs').match(/const titulo=(\[[^;]+\]);/);
 const c=source('pacote/02_Pedidos.gs').match(/esperado=(\[[^;]+\]);/);
 assert.ok(m&&c,'Cabeçalhos não encontrados.');
 // O importador normaliza caixa e acentos com ceNorm_: "UN por Pacote" e
 // "UN POR PACOTE" são a mesma coluna contratual.
 const norm=x=>String(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ');
 assert.deepEqual(Array.from(vm.runInNewContext(m[1])).map(norm),
   Array.from(vm.runInNewContext(c[1])).map(norm));
 assert.match(pedido,/CEV3\|HISTORICO\|CONCLUIDO/);
 assert.match(central,/ceHistoricoLiberado_\(estado,nome\)/);
 assert.match(pedido,/\['Nº pedido',numero\]/); // metadado M1, verificar abaixo se mudar
});
test('IDs de montagem e historico autorizados em ambos os motores',()=>{
 const c=v3();
 for(const f of suppliers){
  const p=montar(f),config=vm.runInContext('pedConfiguracao_()',p);
  assert.equal(config.idFornecedor,f.id);
  assert.equal(c.ceValidarFonteProducao_({PERFIL_INSTALACAO:"PRODUCAO_ASSISTIDA"},f.montagem,f.historico,f.id),true);
  assert.equal(config.idHistorico,f.historico);
  assert.equal(config.idMontagem,f.montagem);
  assert.equal(config.idConsolidadoraV3,CENTRAL_ID);
  assert.equal(config.pastaPdf,f.pasta);
  assert.equal(vm.runInContext('CONFIG.AMBIENTE',p),'PRODUCAO');
  assert.equal(vm.runInContext('pedConfiguracao_().exportarPdf',p),true);
  assert.equal(vm.runInContext('pedConfiguracao_().exportarXlsx',p),true);
 }
});
test('Fonte cruzada, LAB e pasta comercial ausente sao recusados',()=>{
 const erro=fn=>assert.throws(fn,/Configurações inconsistentes|BLOQUEADO|produção|PRODUÇÃO|pares autorizados|Pasta PDF/);
 erro(()=>vm.runInContext('pedConfiguracao_()',montar(suppliers[0],
  {'ID histórico pedidos':suppliers[0].montagem})));
 erro(()=>vm.runInContext('pedConfiguracao_()',montar(suppliers[1],
  {'ID Consolidadora V3':'15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0'})));
 erro(()=>vm.runInContext('pedConfiguracao_()',montar(suppliers[0],
  {'Pasta PDF (ID)':''})));
});
test('Historico incompleto nao entra na V3, CONCLUIDO entra',()=>{
 const c=v3();
 assert.equal(vm.runInContext("ceHistoricoLiberado_('CEV3|HISTORICO|PREPARADO','Pedido_1')",c),false);
 assert.equal(vm.runInContext("ceHistoricoLiberado_('CEV3|HISTORICO|CONCLUIDO','Pedido_1')",c),true);
 assert.throws(()=>vm.runInContext("ceHistoricoLiberado_('','Pedido_1')",c),/Historico nao foi concluido/);
});
test('Perfil assistido distingue XML fiscal e envelope de simulacao',()=>{
 const c=v3();
 function ide(tpAmb){return {getChildren:()=>[{getName:()=> 'tpAmb',getText:()=>tpAmb}]};}
 c.ideMock=ide('1');
 assert.equal(vm.runInContext('ceValidarAmbienteFiscal_(ideMock,false)',c),true);
 c.ideMock=ide('2');
 assert.throws(()=>vm.runInContext('ceValidarAmbienteFiscal_(ideMock,true)',c),/formato ficticio CEV3/);
 assert.throws(()=>vm.runInContext('ceValidarAmbienteFiscal_(ideMock,false)',c),/formato ficticio CEV3/);
 c.ideMock=ide('1');
 assert.throws(()=>vm.runInContext('ceValidarAmbienteFiscal_(ideMock,true)',c),/formato ficticio CEV3/);
});
test('Gatilhos e menus nao duplicados entre modulos do mesmo projeto',()=>{
 assert.equal((central.match(/^function onOpen\s*\(/gm)||[]).length,1);
 assert.equal((pedido.match(/^function onOpen\s*\(/gm)||[]).length,1);
 assert.equal((pedido.match(/^function f132AoEditarPedido\s*\(/gm)||[]).length,1);
 assert.match(source('pedidos/comum/03_Pedido_PDF_Historico.gs'),/pedPDFConferido_\(pedPastaPDF_\(ss\),numero,prova\.hash\)/);
});
test('Suite interna central de 46 verificacoes aprovada sem alterar arquivos',()=>{
 const c=v3(),r=vm.runInContext('testarRegrasConsolidadoraV3()',c);
 assert.equal(r.total,46);
 assert.equal(r.aprovados,46);
 assert.equal(r.falhas.length,0);
 assert.equal(r.dadosAlterados,0);
});
