const fs=require('fs'),vm=require('vm'),assert=require('assert');
const code=fs.readFileSync(require('path').join(__dirname,'..','04_Provisoes_Agenda_TESTE.gs'),'utf8');
const core=fs.readFileSync(require('path').join(__dirname,'..','03_Menu_Arquivamento_Transferencias_TESTE.gs'),'utf8');
const month=(y,m,d)=>new Date(y,m,d,12);
class Sheet{
 constructor(name,rows=1000,cols=17){this.name=name;this.data=Array.from({length:rows},()=>Array(cols).fill(''));this.cols=cols;}
 getName(){return this.name}getMaxRows(){return this.data.length}getMaxColumns(){return this.cols}
 getRange(a,b,h=1,w=1){
  if(typeof a==='string'){const m=/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(a);
   assert(m,'Invalid A1 '+a);const col=x=>x.split('').reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
   const c=col(m[1]),r=Number(m[2]);b=c;a=r;h=m[4]?Number(m[4])-r+1:1;w=m[3]?col(m[3])-c+1:1;
  }
  const self=this;return {getSheet:()=>self,getRow:()=>a,getColumn:()=>b,getNumRows:()=>h,getNumColumns:()=>w,
   getValues:()=>Array.from({length:h},(_,i)=>self.data[a-1+i].slice(b-1,b-1+w)),
   getValue:()=>self.data[a-1][b-1],
   setValue:v=>{assert(h===1&&w===1);self.data[a-1][b-1]=v;},
   setValues:vs=>{assert.equal(vs.length,h);vs.forEach((v,i)=>{assert.equal(v.length,w);for(let j=0;j<w;j++)self.data[a-1+i][b-1+j]=v[j]})}};
 }
 set(row,values){values.forEach((v,i)=>this.data[row-1][i]=v)}
 getLastRow(){let n=this.data.length;while(n>0&&this.data[n-1].every(v=>v===''||v===null))n--;return n;}
}
function env(){
 const c=new Sheet('Configurações',100,10),p=new Sheet('Provisões',1000,12),
  a=new Sheet('Agenda de Provisões',1000,17),l=new Sheet('Lançamentos',5000,7),
  n=new Sheet('Fila de NFs',330,13);
 c.data[15][1]='TESTE';c.data[1][7]='Despesas';c.data[2][7]='Mercadoria';c.data[3][7]='Folha';
 c.data[1][9]='Banri';c.data[2][9]='Caixa';
 const head=['ID Competência','ID Provisão','Competência','Despesa / Compromisso',
  'Vencimento','Grupo','Conta','Valor Previsto','Situação','Valor Realizado','Variação',
  'ID Lançamento','Registros','Conferência','Alerta','Observações','Atualizado em'];
 a.set(6,head);
 p.set(7,['Luz','Mensal','Despesas','','',month(2026,10,25),'',500,'Banri','Ativo','TESTE','PRV-0007']);
 const sheets={'Configurações':c,'Provisões':p,'Agenda de Provisões':a,'Lançamentos':l,'Fila de NFs':n};
 const ss={getId:()=> '1e1Yj7KmtGwI4x6fgOlupJ-4N99C4gToYghqQcbUcMMI',
  getSheetByName:s=>sheets[s],getActiveRange(){return ss.selected},toast(){}};
 const hist=new Sheet('Histórico de Lançamentos',4902,7);
 hist.set(1,['Data da operação','Grupo','Descrição','Conta','Entrada / Saída','Valor','Situação da operação']);
 sheets[hist.getName()]=hist;
 l.getParent=()=>ss;
 const util={formatDate:(d,z,f)=>f==='yyyyMM'?d.getFullYear()+String(d.getMonth()+1).padStart(2,'0'):
  d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
 const app={getActiveSpreadsheet:()=>ss,flush(){}};
 const context={SpreadsheetApp:app,Utilities:util,Logger:{log(){}},finCoreLock_:(f)=>f(),Date,Set,Map};
 vm.createContext(context);vm.runInContext(core,context);context.finCoreLock_=f=>f();vm.runInContext(code,context);
 return {c,p,a,l,n,ss,ctx:context};
}
const tests=[];
function test(name,fn){try{fn();tests.push({name,result:'PASS'})}
 catch(e){tests.push({name,result:'FAIL',error:String(e.stack||e)})}}
test('mensal gera 12 competencias, com ID por mes',()=>{const e=env();const r=e.ctx.finProvCompetencias_(e.p.data[6],month(2026,10,20));assert.equal(r.length,12);assert.equal(r[0].id,'PRV-0007-202611');assert.equal(r[11].id,'PRV-0007-202710')});
test('competencia anual gera uma parcela em 12 meses',()=>{const e=env();e.p.data[6][1]='Anual';e.p.data[6][3]=15;e.p.data[6][4]='Janeiro';e.p.data[6][5]='';const r=e.ctx.finProvCompetencias_(e.p.data[6],month(2026,10,20));assert.equal(r.length,1);assert.equal(r[0].id,'PRV-0007-202701')});
test('dia 31 ajusta fevereiro automaticamente',()=>{const e=env();e.p.data[6][3]=31;e.p.data[6][5]='';const r=e.ctx.finProvCompetencias_(e.p.data[6],month(2026,10,20));assert.equal(r.find(x=>x.id.endsWith('202702')).vencimento.getDate(),28)});
test('sob demanda aparece apenas uma vez',()=>{const e=env();e.p.data[6][1]='Sob demanda';const r=e.ctx.finProvCompetencias_(e.p.data[6],month(2026,10,20));assert.equal(r.length,1)});
test('suspenso não cria competências',()=>{const e=env();e.p.data[6][9]='Suspenso';assert.equal(e.ctx.finProvCompetencias_(e.p.data[6],month(2026,10,20)).length,0)});
test('data de início futura evita competências anteriores',()=>{const e=env();e.p.data[6][5]=month(2027,0,25);const r=e.ctx.finProvCompetencias_(e.p.data[6],month(2026,10,20));assert.equal(r[0].id,'PRV-0007-202701')});
test('prévia não escreve agenda',()=>{const e=env();const r=e.ctx.finProvGerarAgendaInterna_(e.ss,true);assert.equal(r.novas,12);assert.equal(e.a.data[6][0],'');assert.equal(r.semEscrita,true)});
test('gerar agenda é idempotente',()=>{const e=env();assert.equal(e.ctx.finProvGerarAgendaInterna_(e.ss,false).geradas,12);assert.equal(e.ctx.finProvGerarAgendaInterna_(e.ss,false).geradas,0)});
test('programação cria uma saída com ID e situação Programado',()=>{const e=env();e.ctx.finProvGerarAgendaInterna_(e.ss,false);e.ss.selected=e.a.getRange(7,1);const r=e.ctx.financeiroProgramarProvisaoSelecionadaTeste();assert.equal(r.status,'PROGRAMADO');assert.equal(e.l.data[9][4],'Saida');assert.equal(e.l.data[9][6],'Programado');assert(e.l.data[9][2].endsWith('['+e.a.data[6][0]+']'))});
test('repetição não cria pagamento duplicado',()=>{const e=env();e.ctx.finProvGerarAgendaInterna_(e.ss,false);e.ss.selected=e.a.getRange(7,1);e.ctx.financeiroProgramarProvisaoSelecionadaTeste();const r=e.ctx.financeiroProgramarProvisaoSelecionadaTeste();assert.equal(r.status,'JA_PROGRAMADO');assert.equal(e.l.getLastRow(),10)});
test('efetivação sincroniza status Pago e valor realizado',()=>{const e=env();e.ctx.finProvGerarAgendaInterna_(e.ss,false);e.ss.selected=e.a.getRange(7,1);e.ctx.financeiroProgramarProvisaoSelecionadaTeste();e.l.data[9][6]='Efetivado';e.l.data[9][5]=478.5;const out=e.ctx.finProvSincronizarInterna_(e.ss);assert.equal(out.atualizadas,1);assert.equal(e.a.data[6][8],'Pago');assert.equal(e.a.data[6][9],478.5);assert.equal(e.a.data[7][8],'Previsto')});
test('suspensão preserva competências pagas e bloqueia futuras',()=>{const e=env();e.ctx.finProvGerarAgendaInterna_(e.ss,false);e.ss.selected=e.a.getRange(7,1);e.ctx.financeiroProgramarProvisaoSelecionadaTeste();e.l.data[9][6]='Efetivado';e.ctx.finProvSincronizarInterna_(e.ss);e.p.data[6][9]='Suspenso';const r=e.ctx.finProvGerarAgendaInterna_(e.ss,false);assert.equal(r.geradas,0);assert.equal(e.a.data[6][8],'Pago');assert.equal(e.a.data[7][8],'Suspenso')});
test('reativação retoma competências suspensas sem duplicar IDs',()=>{const e=env();e.ctx.finProvGerarAgendaInterna_(e.ss,false);e.p.data[6][9]='Suspenso';e.ctx.finProvGerarAgendaInterna_(e.ss,false);e.p.data[6][9]='Ativo';const r=e.ctx.finProvGerarAgendaInterna_(e.ss,false);assert.equal(r.geradas,0);assert.equal(e.a.data[6][8],'Previsto')});
test('NF compatível bloqueia programação duplicada',()=>{const e=env();e.ctx.finProvGerarAgendaInterna_(e.ss,false);e.n.set(7,['NF-LUZ-01',e.a.data[6][4],'Despesas','Luz — fornecedor','Banri','Saida',500,'Pendente']);e.ss.selected=e.a.getRange(7,1);assert.throws(()=>e.ctx.financeiroProgramarProvisaoSelecionadaTeste(),/duplicidade/i);assert.equal(e.l.getLastRow(),0)});
test('ambiente diferente de TESTE bloqueia programação',()=>{const e=env();e.c.data[15][1]='PRODUCAO';assert.throws(()=>e.ctx.finProvGerarAgendaInterna_(e.ss,false),/TESTE/)});
test('fórmulas geradas usam ID e histórico até linha 5000',()=>{const e=env(),f=e.ctx.finProvFormulas_(7);assert.match(f.registros,/5000/);assert.match(f.variacao,/H7-\$J7/);assert.match(f.alerta,/VENCIDO/)});
test('edição do cadastro suspende competências futuras usando onEdit existente',()=>{
 const e=env();e.ctx.finProvGerarAgendaInterna_(e.ss,false);
 e.p.data[6][9]='Suspenso';
 const r=e.ctx.financeiroAtualizarCadastroProvisoesAoEditarTeste({source:e.ss,range:e.p.getRange(7,10)});
 assert.equal(r.geradas,0);assert.equal(e.a.data[6][8],'Suspenso');
});
test('alteração do valor do lançamento sincroniza novo realizado',()=>{
 const e=env();e.ctx.finProvGerarAgendaInterna_(e.ss,false);
 e.ss.selected=e.a.getRange(7,1);e.ctx.financeiroProgramarProvisaoSelecionadaTeste();
 e.l.data[9][6]='Efetivado';e.l.data[9][5]=478.5;
 const r=e.ctx.financeiroSincronizarProvisaoAoEditarTeste({source:e.ss,range:e.l.getRange(10,6)});
 assert.equal(r.atualizadas,1);assert.equal(e.a.data[6][8],'Pago');
 assert.equal(e.a.data[6][9],478.5);
});
const failed=tests.filter(t=>t.result==='FAIL');
console.log(JSON.stringify({total:tests.length,passed:tests.length-failed.length,failures:failed},null,2));
if(failed.length)process.exit(1);
