/** Fila de NFs: transferência de parcelas programadas para Lançamentos. */
const FIN_NF_TESTE_CONFIG = Object.freeze({
  spreadsheetId: '1e1Yj7KmtGwI4x6fgOlupJ-4N99C4gToYghqQcbUcMMI',
  fila: 'Fila de NFs',
  lancamentos: 'Lançamentos',
  configuracoes: 'Configurações',
  primeiraParcela: 7,
  ultimaParcela: 306,
  primeiraLinhaAtiva: 10,
  ultimaLinhaAtiva: 89,
  ultimaLinhaPesquisa: 5000,
  funcaoGatilho: 'financeiroAoEditarFilaNfTeste'
});

/** ATIVACAO EXPLICITA. Execute no editor da COPIA; sera solicitada autorizacao. */
function financeiroInstalarGatilhoNfTeste() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const conf = financeiroValidarAmbienteNfTeste_(ss, false);
  const alvo = FIN_NF_TESTE_CONFIG.funcaoGatilho;
  const jaExiste = ScriptApp.getProjectTriggers().some(t =>
    t.getHandlerFunction() === alvo &&
    t.getEventType() === ScriptApp.EventType.ON_EDIT &&
    t.getTriggerSourceId() === FIN_NF_TESTE_CONFIG.spreadsheetId
  );
  if (!jaExiste) {
    ScriptApp.newTrigger(alvo).forSpreadsheet(ss).onEdit().create();
  }
  conf.getRange('B17').setValue('ATIVA_TESTE');
  ss.toast('Gatilho da Fila de NFs ativado SOMENTE nesta copia de TESTE.', 'NF TESTE', 7);
  Logger.log(JSON.stringify({ambiente: 'TESTE', gatilhoInstalado: !jaExiste, id: ss.getId()}));
}

/** DESATIVACAO EXPLICITA. Preserva outras automacoes, gatilhos e menus. */
function financeiroDesativarGatilhoNfTeste() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const conf = financeiroValidarAmbienteNfTeste_(ss, false);
  conf.getRange('B17').setValue('INATIVA');
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === FIN_NF_TESTE_CONFIG.funcaoGatilho &&
                 t.getTriggerSourceId() === FIN_NF_TESTE_CONFIG.spreadsheetId)
    .forEach(t => ScriptApp.deleteTrigger(t));
  ss.toast('Gatilho desativado nesta copia. Nenhum outro gatilho foi alterado.', 'NF TESTE', 7);
}

/**
 * Use como gatilho INSTALAVEL de edicao, nao como funcao onEdit simples.
 * Nao executar pelo botao Executar: nesse contexto nao ha evento de edicao.
 */
function financeiroAoEditarFilaNfTeste(e) {
  return financeiroAoEditarFilaNf_(e,false);
}
function financeiroAoEditarFilaNfProducao(e) {
  return financeiroAoEditarFilaNf_(e,true);
}
function financeiroAoEditarFilaNf_(e,producao) {
  if(!e||!e.range||!e.source||e.source.getId()!==FIN_NF_TESTE_CONFIG.spreadsheetId)return;
  const ambiente=producao?'PRODUÇÃO':'TESTE',ativo=producao?'ATIVA_PRODUCAO':'ATIVA_TESTE';
  const conf=e.source.getSheetByName(FIN_NF_TESTE_CONFIG.configuracoes);
  const ambienteValido=()=>conf&&String(conf.getRange('B16').getValue()).trim()===ambiente;
  const ativa=()=>String(conf.getRange('B17').getValue())===ativo;
  if(!ambienteValido()||(producao&&!ativa()))return;

  const callbacks=[
    typeof financeiroSincronizarStatusTransferenciaAoEditarTeste==='function'&&financeiroSincronizarStatusTransferenciaAoEditarTeste,
    typeof financeiroSincronizarProvisaoAoEditarTeste==='function'&&financeiroSincronizarProvisaoAoEditarTeste,
    typeof financeiroAtualizarCadastroProvisoesAoEditarTeste==='function'&&financeiroAtualizarCadastroProvisoesAoEditarTeste
  ];
  for(const callback of callbacks.filter(Boolean)){
    try { callback(e); }
    catch(err){Logger.log(ambiente+' '+callback.name+': '+String(err&&err.stack||err));}
  }
  const r=e.range;
  if(r.getSheet().getName()!==FIN_NF_TESTE_CONFIG.fila||
      r.getColumn()!==8||r.getNumRows()!==1||r.getNumColumns()!==1||
      r.getRow()<FIN_NF_TESTE_CONFIG.primeiraParcela||
      r.getRow()>FIN_NF_TESTE_CONFIG.ultimaParcela||
      String(e.value||'')!=='Programado'||!ativa())return;

  const lock=LockService.getDocumentLock()||LockService.getScriptLock();
  if(!lock.tryLock(30000)){
    r.setNote('Não transferido: bloqueio indisponível. Revise e use o menu Financeiro.');
    return;
  }
  try {
    if(!ambienteValido()||!ativa()||String(r.getValue())!=='Programado')return;
    const res=financeiroTransferirParcelaNf_(e.source,r.getRow(),conf);
    r.setNote('Parcela '+res.id+' vinculada a Lançamentos, linha '+res.row+
      (res.reutilizado?' (registro existente).':'.'));
    e.source.toast('Parcela vinculada a Lançamentos, linha '+res.row+'.','Financeiro '+ambiente,7);
    Logger.log(JSON.stringify({acao:'NF_TRANSFERIDA',ambiente,...res}));
  }catch(err){
    r.setNote('NÃO TRANSFERIDA: '+String(err&&err.message||err));
    e.source.toast('Verifique a nota na célula da situação.','Financeiro '+ambiente,10);
    Logger.log('NF '+ambiente+' linha '+r.getRow()+': '+String(err&&err.stack||err));
  }finally{
    lock.releaseLock();
  }
}

function financeiroInstalarGatilhoNfProducao() {
  return finCoreLock_(()=>{
    const {ss,cfg}=finNfContextoProducao_(),ts=finNfGatilhosProducao_(ss);
    if(ts.length>1)throw new Error('Acionadores de edição de produção duplicados.');
    if(!ts.length)ScriptApp.newTrigger('financeiroAoEditarFilaNfProducao')
      .forSpreadsheet(ss).onEdit().create();
    cfg.getRange('B17').setValue('ATIVA_PRODUCAO');
    return financeiroDiagnosticoGatilhoNfProducao();
  });
}
function financeiroDesativarGatilhoNfProducao() {
  return finCoreLock_(()=>{
    const {ss,cfg}=finNfContextoProducao_(),ts=finNfGatilhosProducao_(ss);
    cfg.getRange('B17').setValue('INATIVA');
    SpreadsheetApp.flush();
    ts.forEach(t=>ScriptApp.deleteTrigger(t));
    return financeiroDiagnosticoGatilhoNfProducao();
  });
}
function financeiroDiagnosticoGatilhoNfProducao() {
  const {ss,cfg}=finNfContextoProducao_(),total=finNfGatilhosProducao_(ss).length;
  const automacao=String(cfg.getRange('B17').getValue());
  const r={ambiente:'PRODUCAO',automacao,gatilhosDestaRotina:total,
    status:total===1&&automacao==='ATIVA_PRODUCAO'?'ATIVO':'INATIVO_OU_INCOMPLETO'};
  Logger.log(JSON.stringify(r));
  return r;
}
function finNfContextoProducao_() {
  const ss=SpreadsheetApp.getActiveSpreadsheet(),ctx=finCoreAmbiente_(ss);
  if(ctx.ambiente!=='PRODUCAO')throw new Error('Configurações!B16 deve ser PRODUÇÃO.');
  return {ss,cfg:ctx.cfg};
}
function finNfGatilhosProducao_(ss) {
  return ScriptApp.getProjectTriggers().filter(t=>
    t.getHandlerFunction()==='financeiroAoEditarFilaNfProducao'&&
    t.getEventType()===ScriptApp.EventType.ON_EDIT&&t.getTriggerSourceId()===ss.getId());
}

function financeiroValidarAmbienteNfTeste_(ss, exigirAtivo) {
  if (!ss || ss.getId() !== FIN_NF_TESTE_CONFIG.spreadsheetId) {
    throw new Error('Bloqueado: este codigo so pode operar na COPIA DE TESTE especificada.');
  }
  const conf = ss.getSheetByName(FIN_NF_TESTE_CONFIG.configuracoes);
  if (!conf || String(conf.getRange('B16').getValue()) !== 'TESTE') {
    throw new Error('Ambiente nao esta marcado como TESTE. Nenhuma operacao permitida.');
  }
  if (exigirAtivo && String(conf.getRange('B17').getValue()) !== 'ATIVA_TESTE') {
    throw new Error('Gatilho de NFs nao ativado em Configuracoes!B17.');
  }
  return conf;
}

/** Transfere a parcela selecionada por solicitação do operador. */
function financeiroTransferirParcelaSelecionadaProducao() {
  return finCoreLock_(()=>{
    const ss=SpreadsheetApp.getActiveSpreadsheet();
    const ctx=finCoreAmbiente_(ss);
    if(ctx.ambiente!=='PRODUCAO')throw new Error('Configurações!B16 deve ser PRODUÇÃO.');
    const r=ss.getActiveRange(),cfg=FIN_NF_TESTE_CONFIG;
    if(!r||r.getSheet().getName()!==cfg.fila||r.getNumRows()!==1||
        r.getRow()<cfg.primeiraParcela||r.getRow()>cfg.ultimaParcela)
      throw new Error('Selecione uma única parcela na Fila de NFs.');
    const res=financeiroTransferirParcelaNf_(ss,r.getRow(),ctx.cfg);
    ss.toast('Parcela registrada como Programado em Lançamentos, linha '+res.row+'.','Financeiro',7);
    return res;
  });
}

function financeiroTransferirParcelaNfTeste_(ss, row) {
  return financeiroTransferirParcelaNf_(ss,row,financeiroValidarAmbienteNfTeste_(ss,true));
}

function financeiroTransferirParcelaNf_(ss, row, conf) {
  const cfg = FIN_NF_TESTE_CONFIG;
  const fila = ss.getSheetByName(cfg.fila);
  const lanc = ss.getSheetByName(cfg.lancamentos);
  if (!fila || !lanc || lanc.getMaxColumns() !== 7 || lanc.getMaxRows() < cfg.ultimaLinhaPesquisa) {
    throw new Error('Layout inesperado: a Fila e Lançamentos A:G sao obrigatorios.');
  }
  const c = fila.getRange(row,1,1,10).getValues()[0];
  const [idBruto, vencimento, grupo, descricao, conta, tipo, valor, situacao, dataProgramada] = c;
  const id = String(idBruto || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/.test(id)) {
    throw new Error('ID da parcela ausente ou invalido. Use letras, numeros, ponto, traco, barra ou sublinhado.');
  }
  if (String(situacao) !== 'Programado') throw new Error('Situacao da parcela deve ser Programado.');
  if (!(vencimento instanceof Date) || Number.isNaN(vencimento.getTime())) throw new Error('Data de vencimento invalida.');
  if (!(dataProgramada instanceof Date) || Number.isNaN(dataProgramada.getTime())) throw new Error('Informe uma Data programada valida na coluna I.');
  if (!String(descricao || '').trim()) throw new Error('Preencha NF e fornecedor na coluna D.');
  if (tipo !== 'Saida' && tipo !== 'Entrada') throw new Error('Tipo invalido na coluna F.');
  if (typeof valor !== 'number' || !(valor > 0) || !Number.isFinite(valor)) throw new Error('Valor deve ser numerico, positivo, na coluna G.');

  const todosIds = fila.getRange(cfg.primeiraParcela,1,cfg.ultimaParcela-cfg.primeiraParcela+1,1)
    .getValues().flat().map(v => String(v || '').trim().toUpperCase());
  if (todosIds.filter(outro => outro === id.toUpperCase()).length !== 1) {
    throw new Error('ID nao e unico no cadastro da Fila de NFs.');
  }
  const contas = conf.getRange('J2:J5').getValues().flat().map(String);
  const grupos = conf.getRange('H2:H7').getValues().flat().map(String);
  if (!String(conta||'').trim() || !contas.includes(String(conta))) throw new Error('Conta invalida: selecione em Configuracoes!J2:J5.');
  if (!String(grupo||'').trim() || !grupos.includes(String(grupo))) throw new Error('Grupo invalido: selecione em Configuracoes!H2:H7.');

  const marcador = `[${id}]`;
  const valores = lanc.getRange(cfg.primeiraLinhaAtiva,1,cfg.ultimaLinhaPesquisa-cfg.primeiraLinhaAtiva+1,7).getValues();
  const existentes = [];
  let primeiraVazia = null;
  for (let i=0; i<valores.length; i++) {
    const itens = valores[i];
    const pos = cfg.primeiraLinhaAtiva + i;
    if (String(itens[2] || '').includes(marcador)) existentes.push({row:pos, data:itens});
    if (pos <= cfg.ultimaLinhaAtiva && primeiraVazia === null &&
        itens.every(v => v === '' || v === null)) primeiraVazia = pos;
  }
  if (existentes.length > 1) throw new Error('ID duplicado em Lançamentos. Conferir manualmente.');
  if (existentes.length === 1) {
    const anterior = existentes[0];
    const a = anterior.data;
    const ok = a[1] === grupo && a[3] === conta && a[4] === tipo &&
      Math.abs(Number(a[5]) - valor) < 0.005 &&
      (a[6] === 'Programado' || a[6] === 'Efetivado') &&
      a[0] instanceof Date &&
      a[0].getTime() === dataProgramada.getTime();
    if (!ok) throw new Error('Ja existe um lancamento com este ID, mas os dados divergem. Nao foi duplicado.');
    fila.getRange(row,8).setValue('Transferido');
    return {id, row:anterior.row, reutilizado:true};
  }
  if (primeiraVazia === null) throw new Error('Sem espaco em Lançamentos!A10:G89. Arquivamento legado nao deve ser executado.');
  const registro = [new Date(dataProgramada.getTime()),grupo,`${String(descricao).trim()} ${marcador}`,conta,tipo,valor,'Programado'];
  lanc.getRange(primeiraVazia,1,1,7).setValues([registro]);
  SpreadsheetApp.flush();
  const gravado = lanc.getRange(primeiraVazia,1,1,7).getValues()[0];
  if (gravado[2] !== registro[2] || gravado[3] !== conta || Number(gravado[5]) !== valor || gravado[6] !== 'Programado') {
    throw new Error('Registro gravado mas nao conferido. Verifique o ID antes de tentar novamente.');
  }
  fila.getRange(row,8).setValue('Transferido');
  return {id, row:primeiraVazia, reutilizado:false};
}

/** Diagnostico sem qualquer gravacao. Pode executar no editor do Script. */
function financeiroDiagnosticoGatilhoNfTeste() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const conf = financeiroValidarAmbienteNfTeste_(ss, false);
  const triggers = ScriptApp.getProjectTriggers().filter(t =>
    t.getHandlerFunction() === FIN_NF_TESTE_CONFIG.funcaoGatilho &&
    t.getTriggerSourceId() === FIN_NF_TESTE_CONFIG.spreadsheetId);
  const diagnostico = {
    ambiente: conf.getRange('B16').getValue(),
    automacao: conf.getRange('B17').getValue(),
    gatilhosDestaRotina: triggers.length,
    planilha: ss.getId(),
    status: conf.getRange('B17').getValue() === 'ATIVA_TESTE' && triggers.length === 1 ? 'PRONTA_PARA_TESTES' : 'INATIVA_OU_INCOMPLETA'
  };
  Logger.log(JSON.stringify(diagnostico,null,2));
  return diagnostico;
}
