/**
 * FINANCEIRO — PROVISÕES E AGENDA POR COMPETÊNCIA
 * Provisões = cadastro; Agenda = competências; Lançamentos = efeitos financeiros.
 * A agenda pode ser atualizada diariamente por acionador de produção.
 */
const FIN_PROV_TESTE = Object.freeze({
  ID:'1e1Yj7KmtGwI4x6fgOlupJ-4N99C4gToYghqQcbUcMMI',
  CADASTRO:'Provisões',AGENDA:'Agenda de Provisões',LAN:'Lançamentos',
  NF:'Fila de NFs',CFG:'Configurações',INICIO:7,FIM:1000,MASTERS:500,
  FUSO:'America/Sao_Paulo',
  CAB:['ID Competência','ID Provisão','Competência','Despesa / Compromisso',
    'Vencimento','Grupo','Conta','Valor Previsto','Situação','Valor Realizado',
    'Variação','ID Lançamento','Registros','Conferência','Alerta','Observações','Atualizado em']
});
function finProvAmbiente_(ss) {
  const c=FIN_PROV_TESTE;
  if(!ss||ss.getId()!==c.ID)throw new Error('Provisões: planilha financeira fora do ID autorizado.');
  const cfg=ss.getSheetByName(c.CFG),cad=ss.getSheetByName(c.CADASTRO),
    ag=ss.getSheetByName(c.AGENDA),lan=ss.getSheetByName(c.LAN),nf=ss.getSheetByName(c.NF);
  const rotulo=cfg?String(cfg.getRange('B16').getValue()).trim():'';
  if(!['TESTE','PRODUÇÃO'].includes(rotulo)||!cad||!ag||!lan||!nf)
    throw new Error('Provisões: abas obrigatórias ou ambiente TESTE/PRODUÇÃO ausentes.');
  if(ag.getMaxRows()<c.FIM||ag.getMaxColumns()!==17||lan.getMaxRows()<5000)
    throw new Error('Provisões: limites da agenda ou do histórico inesperados.');
  const cab=ag.getRange(6,1,1,17).getValues()[0];
  if(cab.some((x,i)=>String(x)!==c.CAB[i]))
    throw new Error('Provisões: cabeçalho da Agenda foi alterado.');
  return {ss,cfg,cad,ag,lan,nf,ambiente:rotulo==='TESTE'?'TESTE':'PRODUCAO'};
}
function finProvData_(v){return v instanceof Date&&!isNaN(v.getTime());}
function finProvDia_(d){return Utilities.formatDate(d,FIN_PROV_TESTE.FUSO,'yyyy-MM-dd');}
function finProvYM_(d){return Utilities.formatDate(d,FIN_PROV_TESTE.FUSO,'yyyyMM');}
function finProvNumero_(n){return typeof n==='number'&&Number.isFinite(n)&&n>0;}
function finProvCents_(n){return Math.round(Number(n)*100);}
function finProvNormal_(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();}
function finProvMesInicio_(data){return new Date(data.getFullYear(),data.getMonth(),1,12);}
function finProvVencimento_(y,m,d){
  const ultimo=new Date(y,m+1,0,12).getDate();
  return new Date(y,m,Math.min(d,ultimo),12);
}
function finProvCompetencias_(master,referencia){
  const [nome,periodicidade,grupo,diaInput,mesInput,inicio,,valor,conta,situacao,,id]=master;
  if(!nome||!id||!['Ativo','Previsto'].includes(String(situacao)))return [];
  const limite=finProvMesInicio_(referencia),inicioValido=finProvData_(inicio);
  const dia=Number.isInteger(Number(diaInput))&&Number(diaInput)>=1&&Number(diaInput)<=31?
    Number(diaInput):(inicioValido?inicio.getDate():null);
  const meses=['JANEIRO','FEVEREIRO','MARCO','ABRIL','MAIO','JUNHO','JULHO',
    'AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'];
  const mesAnual=mesInput?meses.indexOf(finProvNormal_(mesInput)):
    (inicioValido?inicio.getMonth():-1);
  const saida=[];
  for(let m=0;m<12;m++){
    const inicioMes=new Date(limite.getFullYear(),limite.getMonth()+m,1,12);
    const y=inicioMes.getFullYear(),mes=inicioMes.getMonth();
    let due=null;
    if(periodicidade==='Mensal'&&dia) due=finProvVencimento_(y,mes,dia);
    else if(periodicidade==='Anual'&&dia&&mes===mesAnual)due=finProvVencimento_(y,mes,dia);
    else if((periodicidade==='Sob demanda'||periodicidade==='A confirmar')&&inicioValido&&
      inicio.getFullYear()===y&&inicio.getMonth()===mes)due=new Date(inicio.getTime());
    if(!due||(inicioValido&&finProvDia_(due)<finProvDia_(inicio)))continue;
    const competencia=new Date(y,mes,1,12),code=finProvYM_(competencia);
    saida.push({id:String(id)+'-'+code,idMaster:String(id),competencia,
      despesa:String(nome),vencimento:due,grupo:String(grupo),
      conta:String(conta),valor:Number(valor),obs:String(master[10]||'')});
  }
  return saida;
}
function finProvFormulas_(n){
  return {
    variacao:'=IF(OR($A'+n+'="";NOT(ISNUMBER($J'+n+')));"";$H'+n+'-$J'+n+')',
    registros:'=IF($A'+n+'="";"";COUNTIF(\'Lançamentos\'!$C$10:$C$5000;"*["&$A'+n+'&"]*"))',
    conf:'=IF($A'+n+'="";"";IF(COUNTIF($A$7:$A$1000;$A'+n+')>1;"ID DUPLICADO";IF($M'+n+'>1;"LANÇAMENTO DUPLICADO";IF(AND(OR($I'+n+'="Programado";$I'+n+'="Pago";$L'+n+'<>"");$M'+n+'=0);"SEM LANÇAMENTO";IF(AND($I'+n+'="Previsto";$M'+n+'>0);"REVISAR STATUS";"OK")))))',
    alerta:'=IF($A'+n+'="";"";IF($I'+n+'="Suspenso";"SUSPENSO";IF($I'+n+'="Pago";"PAGO";IF($I'+n+'="Cancelado";"CANCELADO";IF($I'+n+'="Programado";"PROGRAMADO";IF($E'+n+'<TODAY();"VENCIDO";IF($E'+n+'<=TODAY()+7;"VENCE EM 7 DIAS";IF($E'+n+'<=TODAY()+30;"VENCE EM 30 DIAS";"FUTURO"))))))))'
  };
}
function finProvNovaLinha_(obj,n){
  const f=finProvFormulas_(n);
  return [obj.id,obj.idMaster,obj.competencia,obj.despesa,obj.vencimento,obj.grupo,
    obj.conta,obj.valor,'Previsto','',f.variacao,'',f.registros,f.conf,f.alerta,obj.obs,''];
}
function finProvIndexar_(ss){
  const ctx=finProvAmbiente_(ss),dados=ctx.ag.getRange(7,1,994,17).getValues(),
    ids=new Map(),livres=[];
  dados.forEach((r,i)=>{
    const id=String(r[0]||'').trim(),row=7+i;
    if(id){
      if(ids.has(id))throw new Error('Agenda contém ID duplicado '+id);
      ids.set(id,{r,row});
    } else if(r.slice(0,10).every(v=>v===''||v===null))livres.push(row);
  });
  return {ctx,ids,livres};
}
/** Preview não altera células; execução é idempotente e preserva competências anteriores. */
function finProvGerarAgendaInterna_(ss,preview) {
  const {ctx,ids,livres}=finProvIndexar_(ss),cad=ctx.cad.getRange(7,1,494,12).getValues();
  const agora=new Date(),hoje=finProvDia_(agora),existentesId=new Set();
  const novo=[],ajustes=[],avisos=[];
  cad.forEach((m,i)=>{
    const row=7+i,nome=String(m[0]||'').trim();
    if(!nome)return;
    let id=String(m[11]||'').trim();
    if(!id){id='PRV-'+String(row).padStart(4,'0');if(!preview)ctx.cad.getRange(row,12).setValue(id);}
    if(!/^PRV-[0-9]{4,6}$/.test(id)){avisos.push({row,motivo:'ID_INVALIDO'});return;}
    if(existentesId.has(id)){avisos.push({row,motivo:'ID_MESTRE_DUPLICADO'});return;}
    existentesId.add(id);
    const st=String(m[9]||'');
    if(st==='Suspenso'){
      for(const [key,item]of ids){
        if(key.startsWith(id+'-')&&item.r[8]==='Previsto'&&
          finProvData_(item.r[4])&&finProvDia_(item.r[4])>=hoje&&!item.r[11]){
          ajustes.push({row:item.row,estado:'Suspenso'});
        }
      }
      return;
    }
    if(!['Ativo','Previsto'].includes(st))return;
    if(!m[2]||!m[8]||!finProvNumero_(m[7])){
      avisos.push({row,motivo:'PREENCHIMENTO_INCOMPLETO'});return;
    }
    const ocorrencias=finProvCompetencias_([...m.slice(0,11),id],agora);
    if(!ocorrencias.length)avisos.push({row,motivo:'SEM_VENCIMENTO_VALIDO'});
    for(const p of ocorrencias){
      const antigo=ids.get(p.id);
      if(!antigo){novo.push(p);continue;}
      const status=String(antigo.r[8]);
      if(!['Previsto','Suspenso'].includes(status)||antigo.r[11])continue;
      const deseja= 'Previsto';
      const mudar=status!==deseja || antigo.r[3]!==p.despesa ||
        !finProvData_(antigo.r[4])||finProvDia_(antigo.r[4])!==finProvDia_(p.vencimento) ||
        antigo.r[5]!==p.grupo||antigo.r[6]!==p.conta||
        finProvCents_(antigo.r[7])!==finProvCents_(p.valor);
      if(mudar)ajustes.push({row:antigo.row,estado:deseja,ocorrencia:p});
    }
  });
  if(novo.length>livres.length)throw new Error('Agenda sem espaço para '+novo.length+' competências.');
  if(preview)return {ambiente:ctx.ambiente,modo:'PREVIA',novas:novo.length,atualizacoes:ajustes.length,avisos,semEscrita:true};
  const writes=novo.map((o,i)=>({row:livres[i],data:finProvNovaLinha_(o,livres[i])}));
  // Agrupar linhas consecutivas para reduzir chamadas ao Sheets.
  for(let k=0;k<writes.length;){
    let j=k+1;while(j<writes.length&&writes[j].row===writes[j-1].row+1)j++;
    ctx.ag.getRange(writes[k].row,1,j-k,17).setValues(writes.slice(k,j).map(w=>w.data));
    k=j;
  }
  ajustes.forEach(a=>{
    if(a.ocorrencia){
      const o=a.ocorrencia;
      ctx.ag.getRange(a.row,4,1,5).setValues([[o.despesa,o.vencimento,o.grupo,o.conta,o.valor]]);
    }
    ctx.ag.getRange(a.row,9).setValue(a.estado);
  });
  if(writes.length||ajustes.length)SpreadsheetApp.flush();
  return {ambiente:ctx.ambiente,status:'AGENDA_ATUALIZADA',geradas:writes.length,atualizadas:ajustes.length,
    avisos,janela:'12 meses',totalExistente:ids.size+writes.length};
}
function financeiroPreviaAgendaProvisoesTeste() {
  const r=finProvGerarAgendaInterna_(SpreadsheetApp.getActiveSpreadsheet(),true);
  Logger.log(JSON.stringify(r,null,2));return r;
}
function financeiroAtualizarAgendaProvisoesTeste(){
  return finCoreLock_(()=>{
    const r=finProvGerarAgendaInterna_(SpreadsheetApp.getActiveSpreadsheet(),false);
    Logger.log(JSON.stringify(r,null,2));return r;
  });
}
const FIN_PROV_DIARIA_PRODUCAO=Object.freeze({
  AMBIENTE:'PRODUCAO',FUNCAO_GATILHO:'financeiroAtualizarAgendaProvisoesProducao',
  HORA_EXECUCAO:7,FUSO:FIN_PROV_TESTE.FUSO,DESTINO_PLANILHA_ID:FIN_PROV_TESTE.ID
});
function finProvContextoProducao_() {
  const ctx=finProvAmbiente_(SpreadsheetApp.getActiveSpreadsheet());
  if(ctx.ambiente!=='PRODUCAO')throw new Error('Configurações!B16 deve ser PRODUÇÃO.');
  return ctx;
}
function financeiroAtualizarAgendaProvisoesProducao() {
  return finCoreLock_(()=>{
    const {ss}=finProvContextoProducao_();
    const r={ambiente:'PRODUCAO',agenda:finProvGerarAgendaInterna_(ss,false),
      sincronizacao:finProvSincronizarInterna_(ss)};
    Logger.log(JSON.stringify(r));
    return r;
  });
}
function financeiroInstalarAgendaProvisoesProducao() {
  return finRotinaDiaria_('INSTALAR',FIN_PROV_DIARIA_PRODUCAO);
}
function financeiroDesativarAgendaProvisoesProducao() {
  return finRotinaDiaria_('DESATIVAR',FIN_PROV_DIARIA_PRODUCAO);
}
function financeiroDiagnosticoAgendaProvisoesProducao() {
  return finRotinaDiaria_('DIAGNOSTICAR',FIN_PROV_DIARIA_PRODUCAO);
}
function finProvLancamentos_(ctx){
  const dados=ctx.lan.getRange(10,1,4991,7).getValues(),map=new Map();
  dados.forEach((v,i)=>{
    const tokens=String(v[2]||'').match(/\[(PRV-[0-9]{4,6}-[0-9]{6})\]/g)||[];
    for(const t of tokens){
      const id=t.slice(1,-1),a=map.get(id)||[];a.push({row:i+10,v});map.set(id,a);
    }
  });
  return map;
}
function finProvSincronizarInterna_(ss,filtrarIds) {
  const {ctx,ids}=finProvIndexar_(ss),mov=finProvLancamentos_(ctx);
  const res={ambiente:ctx.ambiente,avaliadas:0,atualizadas:0,semLancamento:0,divergentes:[]};
  for(const [id,item]of ids){
    if(filtrarIds&&!filtrarIds.has(id))continue;
    const encontrados=mov.get(id)||[],r=item.r,row=item.row;
    res.avaliadas++;
    if(encontrados.length>1){res.divergentes.push({id,motivo:'LANÇAMENTO_DUPLICADO'});continue;}
    if(!encontrados.length){
      if(r[11]||['Programado','Pago'].includes(String(r[8])))
        {res.semLancamento++;res.divergentes.push({id,motivo:'VINCULO_SEM_LANCAMENTO'});}
      continue;
    }
    const v=encontrados[0].v;
    if(v[1]!==r[5]||v[3]!==r[6]||v[4]!=='Saida'||
       !finProvData_(v[0])||!finProvData_(r[4])){
      res.divergentes.push({id,motivo:'DADOS_DO_LANCAMENTO_DIVERGEM'});continue;
    }
    const state=v[6]==='Efetivado'?'Pago':v[6]==='Programado'?'Programado':
      v[6]==='Cancelado'?'Cancelado':null;
    if(!state){res.divergentes.push({id,motivo:'SITUACAO_INVALIDA'});continue;}
    const valorReal=state==='Pago'?Number(v[5]):'';
    if(r[8]!==state||r[11]!==id||(state==='Pago'&&finProvCents_(r[9])!==finProvCents_(valorReal))||
       (state!=='Pago'&&r[9]!=='')){
      ctx.ag.getRange(row,9).setValue(state);
      ctx.ag.getRange(row,10).setValue(valorReal);
      ctx.ag.getRange(row,12).setValue(id);
      ctx.ag.getRange(row,17).setValue(new Date());
      res.atualizadas++;
    }
  }
  if(res.atualizadas)SpreadsheetApp.flush();
  return res;
}
function financeiroSincronizarProvisoesTeste(){
  return finCoreLock_(()=>{
    const r=finProvSincronizarInterna_(SpreadsheetApp.getActiveSpreadsheet());
    Logger.log(JSON.stringify(r,null,2));return r;
  });
}
function finProvChecarOutraOrigem_(ctx,occ){
  const nome=finProvNormal_(occ[3]),valor=finProvCents_(occ[7]),dt=occ[4];
  const fila=ctx.nf.getRange(7,1,300,10).getValues();
  for(const n of fila){
    if(!n[0]||String(n[7])==='Cancelado'||!finProvData_(n[1])||
       finProvCents_(n[6])!==valor||Math.abs(n[1].getTime()-dt.getTime())>7*86400000)continue;
    if(finProvNormal_(n[3]).includes(nome))throw new Error(
      'Possível duplicidade: Fila de NFs '+n[0]+' tem descrição, valor e vencimento semelhantes.');
  }
  const registros=ctx.lan.getRange(10,1,4991,7).getValues();
  for(const l of registros){
    if(l[1]!==occ[5]||l[3]!==occ[6]||l[4]!=='Saida'||!finProvData_(l[0])||
       finProvDia_(l[0])!==finProvDia_(dt)||finProvCents_(l[5])!==valor)continue;
    if(finProvNormal_(l[2]).includes(nome)&&!String(l[2]).includes('['+occ[0]+']'))
      throw new Error('Possível despesa já lançada sem este ID. Revisar antes de programar.');
  }
}
function financeiroProgramarProvisaoSelecionadaTeste(){
  return finCoreLock_(()=>{
    const ss=SpreadsheetApp.getActiveSpreadsheet(),ctx=finProvAmbiente_(ss),range=ss.getActiveRange();
    if(!range||range.getSheet().getName()!==FIN_PROV_TESTE.AGENDA||
       range.getRow()<7||range.getRow()>1000)
      throw new Error('Selecione uma célula da competência desejada na Agenda de Provisões.');
    const row=range.getRow(),occ=ctx.ag.getRange(row,1,1,17).getValues()[0];
    const id=String(occ[0]||''),stat=String(occ[8]||'');
    if(!/^PRV-[0-9]{4,6}-[0-9]{6}$/.test(id))throw new Error('ID de competência inválido.');
    const dados=finProvIndexar_(ss);
    if(dados.ids.get(id)?.row!==row)throw new Error('ID duplicado/incompatível na Agenda.');
    const todos=finProvLancamentos_(ctx),existentes=todos.get(id)||[];
    if(existentes.length>1)throw new Error('ID duplicado em Lançamentos. Nada foi alterado.');
    if(existentes.length===1){
      const s=finProvSincronizarInterna_(ss,new Set([id]));
      if(s.divergentes.length)throw new Error('Lançamento com este ID já existe, mas diverge dos dados da provisão: '+JSON.stringify(s.divergentes));
      return {ambiente:ctx.ambiente,status:'JA_PROGRAMADO',id,linha:existentes[0].row,sincronizacao:s};
    }
    if(stat!=='Previsto')throw new Error('Somente competências Previsto sem lançamento podem ser programadas. Situação: '+stat);
    if(!finProvData_(occ[4])||!finProvNumero_(occ[7])||!occ[3]||!occ[5]||!occ[6])
      throw new Error('Competência sem vencimento, valor, despesa, grupo ou conta válidos.');
    const grupos=ctx.cfg.getRange('H2:H7').getValues().flat(),
      contas=ctx.cfg.getRange('J2:J5').getValues().flat();
    if(!grupos.includes(occ[5])||!contas.includes(occ[6]))
      throw new Error('Grupo ou conta não encontrado em Configurações.');
    const masters=ctx.cad.getRange(7,1,494,12).getValues();
    const fonte=masters.filter(x=>String(x[11])===String(occ[1]));
    if(fonte.length!==1||!['Ativo','Previsto'].includes(String(fonte[0][9])))
      throw new Error('Cadastro de provisão ausente, suspenso ou duplicado.');
    finProvChecarOutraOrigem_(ctx,occ);
    const ativos=ctx.lan.getRange(10,1,80,7).getValues(),
      idx=ativos.findIndex(x=>x.every(v=>v===''||v===null));
    if(idx<0)throw new Error('Sem linhas livres em Lançamentos!A10:G89.');
    const dest=idx+10,novo=[occ[4],occ[5],String(occ[3])+' '+finProvDia_(occ[4])+
      ' ['+id+']',occ[6],'Saida',occ[7],'Programado'];
    ctx.lan.getRange(dest,1,1,7).setValues([novo]);SpreadsheetApp.flush();
    const conf=ctx.lan.getRange(dest,1,1,7).getValues()[0];
    if(!String(conf[2]).includes('['+id+']')||conf[6]!=='Programado'||finProvCents_(conf[5])!==finProvCents_(occ[7]))
      throw new Error('Lançamento escrito mas não confirmado. NÃO repita sem conferir o ID.');
    ctx.ag.getRange(row,9).setValue('Programado');
    ctx.ag.getRange(row,12).setValue(id);
    ctx.ag.getRange(row,17).setValue(new Date());
    Logger.log(JSON.stringify({ambiente:ctx.ambiente,status:'PROGRAMADO',id,linha:dest,valor:occ[7]}));
    ss.toast('Provisão '+id+' programada em Lançamentos!'+dest,'Financeiro',7);
    return {ambiente:ctx.ambiente,status:'PROGRAMADO',id,linha:dest,valor:occ[7]};
  });
}
/** Usa o onEdit já instalado, sem criar novo acionador. */
function financeiroSincronizarProvisaoAoEditarTeste(e){
  if(!e||!e.source||e.source.getId()!==FIN_PROV_TESTE.ID||!e.range)return;
  const range=e.range;
  if(range.getSheet().getName()!=='Lançamentos'||range.getColumn()>7||
     range.getNumColumns()!==1||range.getNumRows()!==1||range.getRow()<10||range.getRow()>5000)return;
  const v=range.getSheet().getRange(range.getRow(),1,1,7).getValues()[0];
  const m=String(v[2]||'').match(/\[(PRV-[0-9]{4,6}-[0-9]{6})\]/);
  if(!m)return;
  const r=finCoreLock_(()=>finProvSincronizarInterna_(e.source,new Set([m[1]])));
  Logger.log(JSON.stringify({evento:'PROVISAO_EDITADA',...r}));
  return r;
}
/** A edição do cadastro atualiza a agenda imediatamente, usando o onEdit instalado. */
function financeiroAtualizarCadastroProvisoesAoEditarTeste(e){
  if(!e||!e.source||e.source.getId()!==FIN_PROV_TESTE.ID||!e.range)return;
  const r=e.range;
  if(r.getSheet().getName()!==FIN_PROV_TESTE.CADASTRO||r.getRow()<7||
    r.getRow()>500||r.getColumn()>12)return;
  return finCoreLock_(()=>{
    const out=finProvGerarAgendaInterna_(e.source,false);
    Logger.log(JSON.stringify({evento:'CADASTRO_PROVISAO_EDITADO',...out}));
    return out;
  });
}
function financeiroDiagnosticoProvisoesTeste(){
  const ctx=finProvAmbiente_(SpreadsheetApp.getActiveSpreadsheet());
  const a=ctx.ag.getRange(7,1,994,17).getValues(),total={};
  a.forEach(r=>{if(r[0]){const s=String(r[8]||'SEM_SITUACAO');total[s]=(total[s]||0)+1;}});
  const res={ambiente:ctx.ambiente,competencias:a.filter(r=>r[0]).length,porSituacao:total,
    comLancamento:a.filter(r=>r[11]).length,
    comAlerta:a.filter(r=>r[0]&&['VENCIDO'].includes(r[14])).length,
    integridade:ctx.cfg.getRange('B16').getValue()};
  Logger.log(JSON.stringify(res,null,2));return res;
}
