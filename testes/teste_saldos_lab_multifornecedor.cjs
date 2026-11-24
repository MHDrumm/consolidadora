'use strict';
/**
 * Testes locais de regra: node testes/teste_saldos_lab_multifornecedor.cjs
 * Não acessa Apps Script, Drive ou planilhas. Apenas dublês em memória.
 */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../pacote/04_Saldos_Financeiro.gs'),'utf8');
const pre=[
"const CE_CONFIG={AMBIENTE:'TESTE',PERFIL_INSTALACAO:'LAB',PLANILHA_ID:'15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0',GRAVAR_SALDOS_LAB:true,PUBLICAR_SALDOS:false,ENVIAR_FINANCEIRO:false};",
"function ceAmbiente_(){if(CE_CONFIG.AMBIENTE!=='TESTE')throw Error('Ambiente');}",
"function ceAssert_(ok,msg){if(!ok)throw Error('BLOQUEADO: '+msg);}",
"function ceTxt_(x){return String(x===null||x===undefined?'':x).trim();}",
"function ceNorm_(x){return ceTxt_(x).normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toUpperCase().replace(/\\s+/g,' ').trim();}",
"function ceCnpj_(x){return ceTxt_(x).replace(/\\D/g,'').padStart(14,'0');}",
"function ceId_(x){return ceTxt_(x);}",
"const Logger={log(){}};const SpreadsheetApp={flush(){}};"
].join('\n');
const mock=[
"cePreviaSaldos_=function(c){c.leiturasSaldos++;return {saldos:[]};};",
"ceTransitoNfs_=function(c){c.leiturasTransito++;return [];};",
"ceSaldosLabPlano_=function(c,a,consultarOrigem){",
"if(c.bloquear===a.fornecedor)throw Error('DIVERGENCIA '+a.fornecedor);",
"consultarOrigem();",
"return {alvo:a,plano:{prontos:1,total:2,contagem:{SEM_COBERTURA:1},pendencias:[],provisorios:0,linhas:[],fabricaCoberta:2,transporteCoberto:0},",
"pedido:{getRange(){return {getValues:()=>[],getNotes:()=>[],setValues(){},setNotes(){}}}}};};",
"ceSaldosLabAlteracoes_=function(){return {alteracoes:[],gerenciados:1,semCobertura:1,pendentesConciliacao:0};};",
"ceSaldosLabAtualizarIndicadores_=function(){};",
"return {autorizar:ceSaldosLabDestinos_,preparar:ceSaldosLabPreparar_,executar:ceSaldosLabExecutar_,config:CE_CONFIG};"
].join('\n');
const mod=new Function(pre+'\n'+source+'\n'+mock)();
const header=['ID Fornecedor','CNPJ','ID Montagem','ID Histórico V3','ID Histórico Montagem','Autorizado LAB','Observações'];
const E=['EUROROMA','07182774000120','montE','histVE','histME','SIM',''];
const C=['CIRCULO','84043009000170','montC','histVC','histMC','SIM',''];
const T=['TERCEIRO','12345678000199','montT','histVT','histMT','SIM',''];
const refs=[['EUROROMA','07182774000120','montE','histVE'],['CIRCULO','84043009000170','montC','histVC'],['TERCEIRO','12345678000199','montT','histVT']];
function contexto(rows){
 return {leiturasSaldos:0,leiturasTransito:0,ss:{getId(){return '15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0';},getSheetByName(){
  return {getLastRow(){return rows.length;},getRange(r){return {getDisplayValues(){return r===1?[rows[0]]:rows.slice(1);}};}};}},
 fontes:{lista:refs.map(x=>({id:x[0],cnpj:x[1],montagem:x[2],historico:x[3],ativo:'SIM'}))}};
}
let n=0;
function t(name,fn){fn();console.log('OK '+(++n)+' '+name);}
t('dois destinos',()=>assert.equal(mod.autorizar(contexto([header,E,C])).length,2));
t('terceiro fornecedor sem alteração no motor',()=>assert.equal(mod.autorizar(contexto([header,E,C,T])).length,3));
t('NÃO não autoriza',()=>assert.equal(mod.autorizar(contexto([header,E,C,[...T.slice(0,5),'NÃO','']])).length,2));
t('fornecedor duplicado',()=>assert.throws(()=>mod.autorizar(contexto([header,E,C,E])),/duplicado/i));
t('montagem duplicada',()=>assert.throws(()=>mod.autorizar(contexto([header,E,C,['TERCEIRO','12345678000199','montE','histVT','histMT','SIM','']])),/duplicado/i));
t('CNPJ divergente',()=>assert.throws(()=>mod.autorizar(contexto([header,E,['CIRCULO','99999999000199','montC','histVC','histMC','SIM','']])),/diverge/i));
t('histórico divergente',()=>assert.throws(()=>mod.autorizar(contexto([header,E,['CIRCULO','84043009000170','montC','errado','histMC','SIM','']])),/diverge/i));
t('autorização vazia',()=>assert.throws(()=>mod.autorizar(contexto([header,E,['CIRCULO','84043009000170','montC','histVC','histMC','','']])),/SIM ou NÃO/i));
t('bloqueio comercial',()=>{mod.config.PUBLICAR_SALDOS=true;try{assert.throws(()=>mod.autorizar(contexto([header,E,C])),/Publicação comercial/i);}finally{mod.config.PUBLICAR_SALDOS=false;}});
t('nenhum destino',()=>assert.throws(()=>mod.autorizar(contexto([header,[...E.slice(0,5),'NÃO',''],[...C.slice(0,5),'NÃO','']])),/Nenhum fornecedor/i));
t('preparação isola fornecedor bloqueado',()=>{const r=mod.preparar({...contexto([header,E,C]),bloquear:'CIRCULO'});assert.equal(r.aprovados.length,1);assert.equal(r.bloqueados.length,1);});
t('EuroRoma continua quando Círculo bloqueia',()=>{const r=mod.executar({...contexto([header,E,C]),bloquear:'CIRCULO'},'TESTE');assert.equal(r.fornecedoresSincronizados,1);assert.equal(r.resultado,'PARCIALMENTE_SINCRONIZADO');});
t('três destinos sincronizados',()=>{const r=mod.executar(contexto([header,E,C,T]),'TESTE');assert.equal(r.fornecedoresSincronizados,3);});
t('cada preparação consulta a origem uma vez para todos os destinos',()=>{
 const c=contexto([header,E,C,T]);
 assert.equal(mod.preparar(c).aprovados.length,3);
 assert.equal(c.leiturasSaldos,1);
 assert.equal(c.leiturasTransito,1);
 assert.equal(mod.preparar(c).aprovados.length,3);
 assert.equal(c.leiturasSaldos,2);
 assert.equal(c.leiturasTransito,2);
});
t('sem publicação externa',()=>assert.equal(mod.executar(contexto([header,E,C]),'TESTE').publicacaoComercial,false));
console.log(n+' testes locais aprovados; sem operações reais.');
