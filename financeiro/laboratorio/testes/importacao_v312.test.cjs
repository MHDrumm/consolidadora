const fs=require('fs'),vm=require('vm'),assert=require('assert'),crypto=require('crypto');
const code=fs.readFileSync(require('path').join(__dirname,'..','02_Importacao_Diaria_Consolidadora_V312_TESTE.gs'),'utf8');
const LAB='15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0', DEST='1e1Yj7KmtGwI4x6fgOlupJ-4N99C4gToYghqQcbUcMMI';
const PROD='1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA';
const key='42261007182774000120550010005090681497771426',cnpj='07182774000120',number='509068',hash='example_sha256_hash_from_XML';
const env={Logger:{log(){}},Utilities:{DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF-8'},computeDigest:(_alg,str)=>Array.from(crypto.createHash('sha256').update(str).digest()).map(x=>x>127?x-256:x),formatDate:(date,zone,fmt)=>{assert.equal(zone,'America/Sao_Paulo');return date.toLocaleDateString('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})}},SpreadsheetApp:{openById(id){if(!env.sheets[id])throw Error('unknown id '+id);return env.sheets[id]}},sheets:{},Date,console};
vm.createContext(env);vm.runInContext(code,env);
const defs=vm.runInContext('FIN_IMPORT_CABECALHOS',env);
function sheet(name,cols,rows){return {getName(){return name},getMaxColumns(){return cols.length},getLastRow(){return rows.length+1},getRange(row,col,height,width){return {getValues(){if(row===1)return [cols.slice(0,width)];if(row===2)return rows.slice(0,height).map(r=>r.slice(0,width)); throw Error(name+' unexpected range '+row)} }}}}
function build(cfg={}){
 const ambiente=cfg.producao?'PRODUCAO':'TESTE';
 const statuses=cfg.status||(cfg.producao?'DISPONÍVEL PARA CONFERÊNCIA':'DISPONÍVEL PARA CONFERÊNCIA · TESTE');
 const ids=cfg.parts||['001','002','003'];const cents=cfg.cents||[42213,42213,42214];const sum=cents.reduce((x,y)=>x+y,0)/100;
 const nf=Array(18).fill('');Object.assign(nf,{0:key,1:number,2:cfg.nfCnpj||cnpj,3:'ECOFIBRAS INDUSTRIA TEXTIL LTDA',5:sum,7:sum,8:sum,9:ids.length,10:'PARCELAS CONFERIDAS',12:cfg.protocolo===undefined?'242260516149388':cfg.protocolo,13:cfg.tipo||'XML AUTORIZADO · USO DE TESTE CEV3',14:cfg.statusTecnico||'[CEV3] estado=CONCLUIDO',16:cfg.hashOverride||hash});
 const o={versao:3,ambiente,hashXml:hash,origem:'IMPORTACAO_XML',cobranca:'PARCELAS CONFERIDAS'};
 if(cfg.producao)o.dadosDeTeste=cfg.dadosDeTeste;
 const fila=Array(16).fill('');Object.assign(fila,{0:'CEV3|'+ambiente+'|FIN|'+key,1:key,2:number,3:cfg.filaCnpj||cnpj,8:sum,9:ids.length,11:statuses,12:'LEITURA NA ORIGEM',14:JSON.stringify(cfg.obs||o)});
 const ps=ids.map((id,i)=>{const r=Array(11).fill('');Object.assign(r,{0:key+'|'+id,1:key,2:number,3:cnpj,4:id,5:'2026-11-25',6:cents[i]/100,9:hash});return r});
 const records=cfg.existing||[];
 const vals=Array.from({length:300},(_,i)=>records[i]||Array(10).fill(''));
 const destSheet={getMaxColumns(){return 13},getMaxRows(){return 330},getRange(row,col,height,width){return {getValues(){if(row===6&&col===1)return [defs.DESTINO];if(row===7&&col===1)return vals;throw Error('DEST invalid getValues '+JSON.stringify({row,col,height,width}))},getFormulas(){if(row===7&&col===11)return Array.from({length:300},()=>['=FORMULA','=FORMULA','=FORMULA']);throw Error('DEST invalid getFormulas '+row)}}}};
 const config={getRange(a1){return{getValue(){assert.equal(a1,'B16');return cfg.configAmbiente||ambiente},getValues(){assert.equal(a1,'H2:H7');return[['Mercadoria'],['Despesas'],['Venda'],['Folha'],['Investimento'],['Transferencia']]}}}};
 const origem=cfg.producao?PROD:LAB;
 env.sheets[origem]={getId(){return origem},getSheetByName(name){return {[`Financeiro - Fila`]:sheet('Financeiro - Fila',defs.FILA,[fila]),['NF - Parcelas XML']:sheet('NF - Parcelas XML',defs.PARCELAS,ps),['NF - Financeiro XML']:sheet('NF - Financeiro XML',defs.NFS,[nf])}[name]}};
 env.sheets[DEST]={getId(){return DEST},getSheetByName(name){return {'Fila de NFs':destSheet,'Configurações':config}[name]}};
 env.SpreadsheetApp.getActiveSpreadsheet=()=>cfg.vinculoErrado?env.sheets[origem]:env.sheets[DEST];
 return {nf,fila,ps,destSheet,vals};
}
const tests=[];function test(name,fn){try{fn();tests.push({name,result:'PASS'})}catch(e){tests.push({name,result:'FAIL',error:String(e.stack||e)})}}
function plan(){return env.finImportPlanejar_(true)}
test('3.1.2 status disponível sem recebimento',()=>{build();const p=plan();assert.equal(p.novas,3);assert.equal(p.bloqueados.length,0);assert.equal(p.parcelasElegiveis,3)});
test('3.1.1 compatibilidade disponível não enviar',()=>{build({status:'DISPONÍVEL PARA CONFERÊNCIA · TESTE · NÃO ENVIAR'});assert.equal(plan().novas,3)});
test('legado LAB simulação não enviar + XML real autorizado',()=>{build({status:'SIMULAÇÃO - NÃO ENVIAR · CEV3'});assert.equal(plan().novas,3)});
test('3.1.2 simulação interna nunca entra',()=>{build({status:'SIMULAÇÃO · DADOS DE TESTE · NÃO PROCESSAR',tipo:'SIMULACAO INTERNA · NAO E NOTA FISCAL',protocolo:'SEM AUTORIZACAO SEFAZ'});const x=plan();assert.equal(x.novas,0);assert.equal(x.bloqueados.length,1)});
test('3.1.1 simulação disponível nunca entra',()=>{build({status:'SIMULAÇÃO · DISPONÍVEL · NÃO ENVIAR'});assert.equal(plan().novas,0)});
test('simulação escondida sob status legado também bloqueia',()=>{build({status:'SIMULAÇÃO - NÃO ENVIAR · CEV3',tipo:'SIMULACAO INTERNA · NAO E NOTA FISCAL',protocolo:'SEM AUTORIZACAO SEFAZ'});assert.equal(plan().novas,0)});
test('status cobrança pendente bloqueia',()=>{build({status:'PENDENTE DE COBRANÇA · TESTE'});assert.equal(plan().novas,0)});
test('hash divergente bloqueia',()=>{build({hashOverride:'outro'});assert.equal(plan().novas,0)});
test('CNPJ divergente bloqueia',()=>{build({nfCnpj:'99999999000199'});assert.equal(plan().novas,0)});
test('protocolo fiscal ausente bloqueia',()=>{build({protocolo:''});assert.equal(plan().novas,0)});
test('reimportação de ID e valor iguais',()=>{const mk=build();const first=plan();mk.vals[0]=[first._novos[0].id,first._novos[0].campos[1],'Mercadoria','NF TESTE','','Saida',422.13,'Transferido','',''];const r=plan();assert.equal(r.novas,2);assert.equal(r.jaExistentes,1)});
test('ID existente com valor diferente não é atualizado',()=>{const mk=build();const p=plan();mk.vals[0]=[p._novos[0].id,p._novos[0].campos[1],'Mercadoria','NF TESTE','','Saida',500,'Transferido','',''];const r=plan();assert.equal(r.novas,2);assert.equal(r.bloqueados.length,1)});
test('até 30 caracteres de parcela CEV3',()=>{build({parts:['123456789012345678901234567890'],cents:[42213]});const p=plan();assert.equal(p.novas,1);assert.equal(p._novos[0].id.length,79)});
test('caractere especial nDup gera hash id compatível',()=>{build({parts:['01/NF A'],cents:[42213]});const p=plan();assert.equal(p.novas,1);assert.match(p._novos[0].id,/^XML-[0-9]{44}-H[0-9a-f]{24}$/)});
test('ID especial gera hash estável',()=>{assert.equal(env.finImportId_(key+'|01/NF A'),env.finImportId_(key+'|01/NF A'))});
test('origem origem XML diferente bloqueada',()=>{build({obs:{versao:3,ambiente:'TESTE',hashXml:hash,origem:'MANUAL',cobranca:'PARCELAS CONFERIDAS'}});assert.equal(plan().novas,0)});
test('cobrança distinta nos metadados bloqueada',()=>{build({obs:{versao:3,ambiente:'TESTE',hashXml:hash,origem:'IMPORTACAO_XML',cobranca:'PENDENTE'}});assert.equal(plan().novas,0)});
const planoProducao=()=>env.financeiroPreviaImportacaoProducao();
test('produção importa três parcelas e reconhece as três na repetição',()=>{
 const {vals}=build({producao:true,dadosDeTeste:false,configAmbiente:'PRODUÇÃO'});
 const primeira=planoProducao();
 assert.equal(primeira.novas,3);
 assert.equal(primeira.bloqueados.length,0);
 primeira._novos.forEach((p,i)=>{vals[i]=p.campos.concat('','');});
 const repeticao=planoProducao();
 assert.equal(repeticao.novas,0);
 assert.equal(repeticao.jaExistentes,3);
});
test('produção ignora fila de ensaio ainda que o XML seja autorizado',()=>{
 for(const dadosDeTeste of [undefined,true]){
  build({producao:true,dadosDeTeste,configAmbiente:'PREPARAÇÃO'});
  assert.equal(planoProducao().novas,0);
  assert.match(planoProducao().bloqueados[0].motivo,/origem na produção assistida/);
 }
});
test('preparação permite prévia sem habilitar escrita',()=>{
 build({producao:true,dadosDeTeste:false,configAmbiente:'PREPARAÇÃO'});
 assert.equal(planoProducao().novas,3);
 assert.throws(()=>vm.runInContext('finImportPlanejar_(false,FIN_IMPORT_PRODUCAO)',env),/B16/);
 assert.throws(()=>env.finImportPlanejar_(false),/B16/);
});
test('produção bloqueia instalação no Apps Script de outra planilha',()=>{
 build({producao:true,dadosDeTeste:false,vinculoErrado:true});
 assert.throws(planoProducao,/vinculado/);
});
console.log(JSON.stringify({total:tests.length,passed:tests.filter(x=>x.result==='PASS').length,failures:tests.filter(x=>x.result==='FAIL')},null,2));if(tests.some(x=>x.result==='FAIL'))process.exit(1);
