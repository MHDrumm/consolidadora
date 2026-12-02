'use strict';
const fs=require('fs'),vm=require('vm'),crypto=require('crypto'),assert=require('assert');
const dir=require('path').join(__dirname,'..');
const src=fs.readFileSync(require('path').join(dir,'03_Menu_Arquivamento_Transferencias_TESTE.gs'),'utf8')+'\n'+fs.readFileSync(require('path').join(dir,'01_Fila_NF_Para_Lancamentos_TESTE.gs'),'utf8');
const ID='1e1Yj7KmtGwI4x6fgOlupJ-4N99C4gToYghqQcbUcMMI';
const H=['Data da operação','Grupo','Descrição','Conta','Entrada / Saída','Valor','Situação da operação'];
function colNum(s){return s.split('').reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)}
function a1(s){let m=s.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);if(!m)throw Error('A1 invalida '+s);const c=colNum(m[1]),r=+m[2],d=m[3]?colNum(m[3]):c,t=m[4]?+m[4]:r;return [r,c,t-r+1,d-c+1]}
class Sheet{
 constructor(name,cols=12,rows=1000){this.name=name;this.cols=cols;this.rows=Array.from({length:rows},()=>Array(cols).fill(''));this.failNextWriteAt=null}
 getName(){return this.name}
 getLastRow(){for(let i=this.rows.length-1;i>=0;i--)if(this.rows[i].some(x=>x!==''&&x!==null))return i+1;return 0}
 getMaxRows(){return this.rows.length}
 getMaxColumns(){return this.cols}
 getRange(a,b,c,d){const [r,col,h,w]=typeof a==='string'?a1(a):[a,b,c||1,d||1];assert(r>0&&col>0&&r+h-1<=this.rows.length&&col+w-1<=this.cols,`invalid range ${this.name} ${r}:${h}/${col}:${w}`);let self=this;
 return {getSheet:()=>self,getRow:()=>r,getColumn:()=>col,getNumRows:()=>h,getNumColumns:()=>w,
 getValues:()=>Array.from({length:h},(_,i)=>self.rows[r-1+i].slice(col-1,col-1+w).map(v=>v instanceof Date?new Date(v.getTime()):v)),
 getFormulas:()=>Array.from({length:h},()=>Array(w).fill('')),
 setValues:values=>{assert.equal(values.length,h);for(let i=0;i<h;i++){assert.equal(values[i].length,w);for(let j=0;j<w;j++)self.rows[r-1+i][col-1+j]=values[i][j];}if(self.failNextWriteAt===r){self.failNextWriteAt=null;throw Error('SIMULATED CRASH AFTER WRITE')}},
 clearContent:()=>{for(let i=0;i<h;i++)for(let j=0;j<w;j++)self.rows[r-1+i][col-1+j]='';return this},
 setValue:val=>{assert(h===1&&w===1);self.rows[r-1][col-1]=val;},
 getValue:()=>{assert(h===1&&w===1);return self.rows[r-1][col-1];},
 setNote:()=>{}
 }}
 set(row,values){values.forEach((v,i)=>this.rows[row-1][i]=v)}
}
function newEnv(){
 const conf=new Sheet('Configurações'),lan=new Sheet('Lançamentos',7,5000),tra=new Sheet('Transferências',13,220),fila=new Sheet('Fila de NFs',13,330);
 const q=(v)=>new Date(v);
 const hist=new Sheet('Histórico de Lançamentos',7,4902);
 hist.set(1,H);
 lan.set(9,H);
 conf.rows[15][1]='TESTE';conf.rows[2][1]=10;conf.rows[3][1]=80;conf.rows[4][1]=2;
 ['Folha','Mercadoria','Despesas','Investimento','Transferencia','Venda'].forEach((x,i)=>conf.rows[i+1][7]=x);
 ['Banri','Bling','Stone','Caixa'].forEach((x,i)=>conf.rows[i+1][9]=x);
 const sheets={'Histórico de Lançamentos':hist,'Configurações':conf,'Lançamentos':lan,'Transferências':tra,'Fila de NFs':fila};
 const props={};let triggerList=[],toasts=[],menuCalls=[];
 const ss={getId:()=>ID,getSheetByName:n=>sheets[n]||null,getActiveRange:()=>ss.selected||null,toast:(...x)=>toasts.push(x)};
 lan.getParent=()=>ss;
 const ui={createMenu:(name)=>{const calls={name,items:[]};menuCalls.push(calls);return {addItem(a,b){calls.items.push([a,b]);return this},addSeparator(){calls.items.push(['-']);return this},addToUi(){return this}}}};
 const context={Date,console,Logger:{log(){}},SpreadsheetApp:{getActiveSpreadsheet:()=>ss,getUi:()=>ui,flush(){}},LockService:{getDocumentLock(){return {tryLock:()=>true,releaseLock(){}}},getScriptLock(){throw Error('should use documentLock')}},PropertiesService:{getDocumentProperties(){return {getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=v},deleteProperty:k=>{delete props[k]}}}},ScriptApp:{getProjectTriggers:()=>triggerList},Utilities:{DigestAlgorithm:{SHA_256:'SHA256'},Charset:{UTF_8:'UTF8'},computeDigest:(_alg,text)=>Array.from(crypto.createHash('sha256').update(text).digest()).map(b=>b>127?b-256:b)}};
 vm.createContext(context);vm.runInContext(src,context);
 return {env:context,sheets,ss,props,ui,menuCalls,toasts,q,conf,lan,hist,tra,fila};
}
const tests=[];function test(name,fn){try{fn();tests.push({name,result:'PASS'});}catch(e){tests.push({name,result:'FAIL',detail:String(e.stack||e)})}}
const x=(date,group,desc,acc,type,value,status)=>[new Date(date),group,desc,acc,type,value,status];
test('previsao sem movimentos e sem escrita',()=>{const e=newEnv(),r=e.env.financeiroPreviaArquivamentoTeste();assert.equal(r.efetivados,0);assert.equal(r.status,'PREVIA_OK');assert.equal(e.lan.getLastRow(),9);});
test('arquivo A:G preserva Programado e Cancelado',()=>{const e=newEnv();e.lan.set(10,x('2026-11-19T10:00:00Z','Mercadoria','NF [TEST-1]','Banri','Saida',200,'Efetivado'));e.lan.set(11,x('2026-11-25T12:00:00Z','Despesas','programacao','Banri','Saida',99,'Programado'));e.lan.set(12,x('2026-11-25T12:00:00Z','Despesas','cancelado','Bling','Saida',1,'Cancelado'));const prev=e.env.financeiroPreviaArquivamentoTeste();assert.equal(prev.efetivados,1);const r=e.env.financeiroArquivarEfetivadosTeste();assert.equal(r.arquivados,1);assert.equal(e.hist.rows[1][6],'Efetivado');assert.equal(e.lan.rows[9][0],'');assert.equal(e.lan.rows[10][6],'Programado');assert.equal(e.lan.rows[11][6],'Cancelado');assert.equal(e.env.financeiroArquivarEfetivadosTeste().status,'SEM_EFETIVADOS');});
test('arquivar multiples sem sobrescrever historia',()=>{const e=newEnv();e.hist.set(2,x('2026-11-11T10:00:00Z','Venda','existente','Banri','Entrada',3,'Efetivado'));e.lan.set(10,x('2026-11-19T11:00:00Z','Mercadoria','NF [TEST-2]','Banri','Saida',8,'Efetivado'));e.lan.set(12,x('2026-11-20T11:00:00Z','Mercadoria','NF [TEST-3]','Banri','Saida',9,'Efetivado'));const r=e.env.financeiroArquivarEfetivadosTeste();assert.equal(r.historicoInicio,3);assert.equal(e.hist.rows[1][5],3);assert.equal(e.hist.rows[2][5],8);assert.equal(e.hist.rows[3][5],9);});
test('rejeita Efetivado incompleto',()=>{const e=newEnv();e.lan.set(10,x('2026-11-19T10:00:00Z','Mercadoria','','Banri','Saida',200,'Efetivado'));const a=e.env.financeiroPreviaArquivamentoTeste();assert.equal(a.status,'BLOQUEADO_POR_INTEGRIDADE');assert.throws(()=>e.env.financeiroArquivarEfetivadosTeste(),/bloqueado/);});
test('rejeita uma duplicata de ID ja arquivada',()=>{const e=newEnv();e.lan.set(10,x('2026-11-19T10:00:00Z','Mercadoria','NF [TEST-4]','Banri','Saida',200,'Efetivado'));e.hist.set(2,x('2026-11-19T10:00:00Z','Mercadoria','NF [TEST-4]','Banri','Saida',200,'Efetivado'));assert.equal(e.env.financeiroPreviaArquivamentoTeste().status,'BLOQUEADO_POR_INTEGRIDADE');});
test('interrupcao com destino gravado mantem origem e jornal',()=>{const e=newEnv();e.lan.set(10,x('2026-11-19T10:00:00Z','Mercadoria','NF [TEST-5]','Banri','Saida',200,'Efetivado'));e.hist.failNextWriteAt=2;assert.throws(()=>e.env.financeiroArquivarEfetivadosTeste(),/CRASH/);assert.equal(e.lan.rows[9][6],'Efetivado');assert.equal(e.hist.rows[1][6],'Efetivado');assert(e.env.financeiroDiagnosticoArquivamentoTeste().estado[0].destinoConferido);assert.throws(()=>e.env.financeiroArquivarEfetivadosTeste(),/Jornal/);const r=e.env.financeiroRecuperarArquivamentoTeste();assert.equal(r.status,'RECUPERADO');assert.equal(e.lan.rows[9][0],'');assert.equal(e.env.financeiroDiagnosticoArquivamentoTeste().status,'SEM_INTERRUPCAO');});
test('interrupcao: bloqueia recuperar quando origem alterada',()=>{const e=newEnv();e.lan.set(10,x('2026-11-19T10:00:00Z','Mercadoria','NF [TEST-6]','Banri','Saida',200,'Efetivado'));e.hist.failNextWriteAt=2;assert.throws(()=>e.env.financeiroArquivarEfetivadosTeste());e.lan.rows[9][5]=201;assert.throws(()=>e.env.financeiroRecuperarArquivamentoTeste(),/mudou/);assert.equal(e.lan.rows[9][5],201);});
test('jornal sem escrita pode ser descartado',()=>{const e=newEnv();e.lan.set(10,x('2026-11-19T10:00:00Z','Mercadoria','NF [TEST-7]','Banri','Saida',200,'Efetivado'));const key='FINANCEIRO_TESTE_ARQUIVAMENTO_V1';e.props[key]=JSON.stringify({destino:100,origens:[10],hashes:['fake'],inicio:'2026-11-19'});assert.equal(e.env.financeiroDescartarJornalSemDestinoTeste().status,'JORNAL_DESCARTADO_SEM_ESCRITA');});
test('nao atua fora do ID de TESTE',()=>{const e=newEnv();e.ss.getId=()=> 'WRONG';assert.throws(()=>e.env.financeiroPreviaArquivamentoTeste(),/BLOQUEADO/);});
test('gera par da transferencia e nao duplica',()=>{const e=newEnv();e.tra.set(7,['TRF-001',new Date('2026-11-21T13:00:00Z'),'Banri','Bling',70,'Programado']);e.ss.selected=e.tra.getRange(7,1);const r=e.env.financeiroGerarTransferenciaSelecionadaTeste();assert.equal(r.novos,2);assert.equal(e.lan.rows[9][4],'Saida');assert.equal(e.lan.rows[10][4],'Entrada');assert.equal(e.lan.rows[9][6],'Programado');assert.equal(e.lan.rows[10][6],'Programado');assert.equal(e.env.financeiroGerarTransferenciaSelecionadaTeste().novos,0);});
test('recupera transferencia parcial ao reenviar',()=>{const e=newEnv();const dt=new Date('2026-11-21T13:00:00Z');e.tra.set(7,['TRF-002',dt,'Banri','Bling',88,'Programado']);e.lan.set(10,[dt,'Transferencia','Transferencia Banri → Bling [TRF-002]','Banri','Saida',88,'Programado']);e.ss.selected=e.tra.getRange(7,1);const r=e.env.financeiroGerarTransferenciaSelecionadaTeste();assert.equal(r.novos,1);assert.equal(r.jaExistentes,1);assert.equal(e.lan.rows[10][4],'Entrada');});
test('bloqueia transferencia com lado divergente',()=>{const e=newEnv();const dt=new Date('2026-11-21T13:00:00Z');e.tra.set(7,['TRF-003',dt,'Banri','Bling',88,'Programado']);e.lan.set(10,[dt,'Transferencia','Transferencia Banri → Bling [TRF-003]','Banri','Saida',89,'Programado']);e.ss.selected=e.tra.getRange(7,1);assert.throws(()=>e.env.financeiroGerarTransferenciaSelecionadaTeste(),/diverge/);});
test('bloqueia ID duplicado em transferencias',()=>{const e=newEnv();const dt=new Date('2026-11-21T13:00:00Z');e.tra.set(7,['TRF-004',dt,'Banri','Bling',88,'Programado']);e.tra.set(8,['TRF-004',dt,'Banri','Bling',88,'Programado']);e.ss.selected=e.tra.getRange(7,1);assert.throws(()=>e.env.financeiroGerarTransferenciaSelecionadaTeste(),/repetido/);});
test('permite criacao direta de par Efetivado e idempotencia',()=>{const e=newEnv();e.tra.set(7,['TRF-005',new Date('2026-11-21T13:00:00Z'),'Banri','Bling',88,'Efetivado']);e.ss.selected=e.tra.getRange(7,1);const r=e.env.financeiroGerarTransferenciaSelecionadaTeste();assert.equal(r.novos,2);assert.equal(e.lan.rows[9][6],'Efetivado');assert.equal(e.lan.rows[10][6],'Efetivado');assert.equal(e.env.financeiroGerarTransferenciaSelecionadaTeste().status,'PAR_JA_EXISTENTE');});
test('menu e diagnostico sem instalar gatilhos',()=>{const e=newEnv();e.env.onOpen();assert(e.menuCalls[0].items.some(x=>x[0].includes('Arquivar')));assert.equal(e.env.financeiroDiagnosticoGeralTeste().importadorPresente,false);});
test('gatilho existente sincroniza somente apos os dois lados Efetivado',()=>{
 const e=newEnv(),dt=new Date('2026-11-21T13:00:00Z');e.tra.set(7,['TRF-SYNC-01',dt,'Banri','Bling',13,'Programado']);
 e.ss.selected=e.tra.getRange(7,1);e.env.financeiroGerarTransferenciaSelecionadaTeste();
 e.lan.rows[9][6]='Efetivado';
 e.env.financeiroAoEditarFilaNfTeste({source:e.ss,range:e.lan.getRange(10,7),value:'Efetivado'});
 assert.equal(e.tra.rows[6][5],'Programado');
 e.lan.rows[10][6]='Efetivado';
 e.env.financeiroAoEditarFilaNfTeste({source:e.ss,range:e.lan.getRange(11,7),value:'Efetivado'});
 assert.equal(e.tra.rows[6][5],'Efetivado');
});
test('onEdit de produção registra apenas parcela válida, sem duplicar nem efetivar',()=>{
 const e=newEnv(),dt=new Date('2026-11-23T12:00:00Z');
 e.conf.rows[15][1]='PRODUÇÃO';
 e.conf.rows[16][1]='INATIVA';
 e.fila.set(7,['NF-1',dt,'Mercadoria','Nota de teste em memória','','Saida',25,'Programado',dt]);
 const ev={source:e.ss,range:e.fila.getRange(7,8),value:'Programado'};
 e.env.financeiroAoEditarFilaNfProducao(ev);
 assert.equal(e.lan.getLastRow(),9);
 e.conf.rows[16][1]='ATIVA_PRODUCAO';
 e.env.financeiroAoEditarFilaNfProducao(ev);
 assert.equal(e.lan.getLastRow(),9,'conta é obrigatória');
 e.fila.rows[6][4]='Banri';
 e.env.financeiroAoEditarFilaNfTeste(ev);
 assert.equal(e.lan.getLastRow(),9,'gatilho legado ignora dados de produção');
 e.env.financeiroAoEditarFilaNfProducao({...ev,value:'Pendente'});
 assert.equal(e.lan.getLastRow(),9);
 e.env.financeiroAoEditarFilaNfProducao(ev);
 e.env.financeiroAoEditarFilaNfProducao(ev);
 assert.equal(e.lan.getLastRow(),10);
 assert.equal(e.lan.rows[9][6],'Programado');
 assert.equal(e.lan.rows[9][5],25);
});
test('sincronizacao manual encontra movimentos historicos',()=>{
 const e=newEnv(),dt=new Date('2026-11-21T13:00:00Z');e.tra.set(7,['TRF-HIST-01',dt,'Banri','Bling',17,'Programado']);
 e.hist.set(2,[dt,'Transferencia','Transferencia Banri → Bling [TRF-HIST-01]','Banri','Saida',17,'Efetivado']);
 e.hist.set(3,[dt,'Transferencia','Transferencia Banri → Bling [TRF-HIST-01]','Bling','Entrada',17,'Efetivado']);
 assert.equal(e.env.financeiroSincronizarTransferenciasTeste().atualizadas,1);
 assert.equal(e.tra.rows[6][5],'Efetivado');
});
test('arquivamento sincroniza transferencia antiga quando os dois lados ja foram efetivados',()=>{
 const e=newEnv(),dt=new Date('2026-11-21T13:00:00Z');e.tra.set(7,['TRF-ARCH-01',dt,'Banri','Bling',17,'Programado']);
 e.lan.set(10,[dt,'Transferencia','Transferencia Banri → Bling [TRF-ARCH-01]','Banri','Saida',17,'Efetivado']);
 e.lan.set(11,[dt,'Transferencia','Transferencia Banri → Bling [TRF-ARCH-01]','Bling','Entrada',17,'Efetivado']);
 const r=e.env.financeiroArquivarEfetivadosTeste();assert.equal(r.arquivados,2);
 assert.equal(e.tra.rows[6][5],'Efetivado');
 assert.equal(e.hist.rows[1][6],'Efetivado');assert.equal(e.hist.rows[2][6],'Efetivado');
});
test('nao efetiva movimentos ja existentes apenas porque F foi editada',()=>{
 const e=newEnv(),dt=new Date('2026-11-21T13:00:00Z');e.tra.set(7,['TRF-NOCONV-01',dt,'Banri','Bling',22,'Programado']);
 e.ss.selected=e.tra.getRange(7,1);e.env.financeiroGerarTransferenciaSelecionadaTeste();
 e.tra.rows[6][5]='Efetivado';
 assert.throws(()=>e.env.financeiroGerarTransferenciaSelecionadaTeste(),/diverge/);
 assert.equal(e.lan.rows[9][6],'Programado');assert.equal(e.lan.rows[10][6],'Programado');
});
test('cancelada e a programar nao criam lançamentos',()=>{
 for(const estado of ['Cancelado','A programar']){
  const e=newEnv();e.tra.set(7,['TRF-SEM-01',new Date('2026-11-21T13:00:00Z'),'Banri','Bling',7,estado]);
  e.ss.selected=e.tra.getRange(7,1);
  const r=e.env.financeiroGerarTransferenciaSelecionadaTeste();assert.equal(r.novos,0);assert.equal(e.lan.getLastRow(),9);
 }
});
test('encontra par efetivado no historico apos linha 999',()=>{
 const e=newEnv(),dt=new Date('2026-11-21T13:00:00Z');
 e.tra.set(7,['TRF-FAR-01',dt,'Banri','Bling',33,'Efetivado']);
 e.hist.set(4500,[dt,'Transferencia','Transferencia Banri → Bling [TRF-FAR-01]','Banri','Saida',33,'Efetivado']);
 e.hist.set(4501,[dt,'Transferencia','Transferencia Banri → Bling [TRF-FAR-01]','Bling','Entrada',33,'Efetivado']);
 e.ss.selected=e.tra.getRange(7,1);
 const r=e.env.financeiroGerarTransferenciaSelecionadaTeste();
 assert.equal(r.status,'PAR_JA_EXISTENTE');assert.equal(r.novos,0);
});
const failed=tests.filter(t=>t.result==='FAIL');console.log(JSON.stringify({total:tests.length,passed:tests.length-failed.length,failures:failed},null,2));if(failed.length)process.exitCode=1;
