/**
 * CONTROLE FINANCEIRO — MENU, TRANSFERÊNCIAS E ARQUIVAMENTO A:G
 *
 * Destino fixo: arquivo financeiro habilitado em Configurações!B16.
 * Nenhum gatilho e criado ao carregar este arquivo.
 * Os modulos FilaNF e Importacao Diaria complementam este modulo.
 *
 * AVISO: instale apenas UM onOpen() no projeto. Remova/substitua o legado
 * Controle_Financeiro_Arquivamento_Revisado.gs que so arquiva A:F.
 */
const FIN_CORE_TESTE = Object.freeze({
  ID: '1e1Yj7KmtGwI4x6fgOlupJ-4N99C4gToYghqQcbUcMMI',
  LANCAMENTOS: 'Lançamentos',
  CONFIG: 'Configurações',
  TRANSFERENCIAS: 'Transferências',
  FILA: 'Fila de NFs',
  PROPRIEDADE_JORNAL: 'FINANCEIRO_TESTE_ARQUIVAMENTO_V1',
  PRIMEIRA_TRANSF: 7,
  ULTIMA_TRANSF: 206,
  ULTIMA_LINHA_HISTORICO: 5000,
  HEADERS: ['Data da operação','Grupo','Descrição','Conta','Entrada / Saída','Valor','Situação da operação']
});

/** Menu: nao instala gatilhos, nao executa importacao/arquivamento sozinho. */
function onOpen(e) {
  financeiroCriarMenuTeste();
}
function financeiroCriarMenuTeste() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  // Limita o menu ao arquivo financeiro autorizado.
  if (!ss || ss.getId() !== FIN_CORE_TESTE.ID) return;
  const cfg=ss.getSheetByName(FIN_CORE_TESTE.CONFIG);
  const ambiente=cfg?String(cfg.getRange('B16').getValue()).trim():'';
  const teste=ambiente==='TESTE',producao=ambiente==='PRODUÇÃO';
  const menu=SpreadsheetApp.getUi().createMenu(teste?'Financeiro TESTE':'Financeiro');
  menu.addItem('Prévia: importar NFs da Consolidadora',teste?
    'financeiroPreviaImportacaoDiariaTeste':'financeiroPreviaImportacaoProducao');
  if(!teste&&!producao){menu.addToUi();return;}
  menu
    .addItem('Diagnóstico geral (leitura)', 'financeiroDiagnosticoGeralTeste')
    .addSeparator()
    .addItem('Importar NFs agora',teste?'financeiroExecutarImportacaoDiariaTeste':'financeiroImportarNfsProducao');
  if(producao)menu.addItem('Transferir parcela programada', 'financeiroTransferirParcelaSelecionadaProducao');
  menu
    .addSeparator()
    .addItem('Gerar par da transferência selecionada', 'financeiroGerarTransferenciaSelecionadaTeste')
    .addItem('Sincronizar situação das transferências', 'financeiroSincronizarTransferenciasTeste')
    .addSeparator()
    .addItem('Prévia: agenda de provisões (12 meses)', 'financeiroPreviaAgendaProvisoesTeste')
    .addItem('Gerar/atualizar agenda de provisões', 'financeiroAtualizarAgendaProvisoesTeste')
    .addItem('Programar provisão selecionada', 'financeiroProgramarProvisaoSelecionadaTeste')
    .addItem('Sincronizar provisões com lançamentos', 'financeiroSincronizarProvisoesTeste')
    .addItem('Diagnóstico de provisões', 'financeiroDiagnosticoProvisoesTeste')
    .addSeparator()
    .addItem('Prévia: arquivar efetivados', 'financeiroPreviaArquivamentoTeste')
    .addItem('Arquivar somente efetivados', 'financeiroArquivarEfetivadosTeste')
    .addItem('Diagnóstico de arquivamento interrompido', 'financeiroDiagnosticoArquivamentoTeste')
    .addToUi();
}

function finCoreAmbiente_(ss) {
  const c = FIN_CORE_TESTE;
  if (!ss || ss.getId() !== c.ID) throw new Error('BLOQUEADO: planilha financeira fora do ID autorizado.');
  const cfg = ss.getSheetByName(c.CONFIG), lan = ss.getSheetByName(c.LANCAMENTOS);
  if (!cfg || !lan || !ss.getSheetByName(c.TRANSFERENCIAS) || !ss.getSheetByName(c.FILA))
    throw new Error('BLOQUEADO: faltam abas obrigatorias da planilha financeira.');
  const rotulo=String(cfg.getRange('B16').getValue()).trim();
  if (rotulo!=='TESTE'&&rotulo!=='PRODUÇÃO')
    throw new Error('BLOQUEADO: Configurações!B16 deve ser TESTE ou PRODUÇÃO.');
  if (lan.getMaxColumns() !== 7 || lan.getMaxRows() < c.ULTIMA_LINHA_HISTORICO)
    throw new Error('BLOQUEADO: Lançamentos deve conter A:G e ao menos 5000 linhas.');
  const cab = lan.getRange(9,1,1,7).getValues()[0];
  if (cab.some((x,i) => String(x).trim() !== c.HEADERS[i]))
    throw new Error('BLOQUEADO: cabecalho de Lançamentos!A9:G9 diverge do esperado.');
  return {ss,cfg,lan,ambiente:rotulo==='TESTE'?'TESTE':'PRODUCAO'};
}
function finCoreAtivo_() {return finCoreAmbiente_(SpreadsheetApp.getActiveSpreadsheet());}
function finCoreLock_(fn) {
  const lock = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Outra operacao do financeiro esta em curso. Tente novamente.');
  try {return fn();} finally {lock.releaseLock();}
}
function finCoreOcupada_(r) {return r.some(v => v !== '' && v !== null);}
function finCoreData_(x) {return x instanceof Date && !isNaN(x.getTime());}
function finCoreMesmos_(a,b) {
  return a.length===b.length && a.every((v,i) =>
    finCoreData_(v)&&finCoreData_(b[i]) ? v.getTime()===b[i].getTime() : v===b[i]);
}
function finCoreToken_(v) {return '['+String(v).trim()+']';}
function finCoreCentavos_(n) {return Math.round(Number(n)*100);}
function finCoreDigest_(row) {
  const texto=JSON.stringify(row.map(v=>finCoreData_(v)?v.toISOString():v));
  const dig=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,texto,Utilities.Charset.UTF_8);
  return dig.map(b=>(b&255).toString(16).padStart(2,'0')).join('');
}
function finCorePropriedades_() {
  const p = PropertiesService.getDocumentProperties();
  if (!p) throw new Error('Vincule o projeto à planilha financeira autorizada.');
  return p;
}
function finCoreParametros_(ctx) {
  const vals=ctx.cfg.getRange('B3:B5').getValues().map(r=>Number(r[0]));
  const [inicio,limite,historico]=vals;
  if (![inicio,limite,historico].every(Number.isInteger) ||
      inicio!==10 || limite!==80 || historico!==2)
    throw new Error('Parametros inesperados: Configuracoes!B3:B5 deve ser 10, 80, 2.');
  return {inicio,limite,historico};
}
function finCoreGruposContas_(ctx) {
  return {
    grupos:new Set(ctx.cfg.getRange('H2:H7').getValues().flat().map(String).filter(Boolean)),
    contas:new Set(ctx.cfg.getRange('J2:J5').getValues().flat().map(String).filter(Boolean))
  };
}
function finCoreLancamentoValido_(row,dominios) {
  return finCoreData_(row[0]) && dominios.grupos.has(String(row[1])) &&
    typeof row[2]==='string' && row[2].trim().length>0 &&
    dominios.contas.has(String(row[3])) && ['Entrada','Saida'].includes(row[4]) &&
    typeof row[5]==='number' && Number.isFinite(row[5]) && row[5]>0 &&
    row[6]==='Efetivado';
}
function finCorePlanoArquivo_(ctx) {
  const p=finCoreParametros_(ctx),dom=finCoreGruposContas_(ctx);
  const values=ctx.lan.getRange(p.inicio,1,p.limite,7).getValues();
  const formulas=ctx.lan.getRange(p.inicio,1,p.limite,7).getFormulas();
  const candidates=[],errors=[],mantidos={Programado:0,Cancelado:0,Incompleto:0};
  values.forEach((row,i)=>{
    if (!finCoreOcupada_(row))return;
    const linha=p.inicio+i,st=String(row[6]||'').trim();
    if (st==='Programado') {mantidos.Programado++;return;}
    if (st==='Cancelado') {mantidos.Cancelado++;return;}
    if (st!=='Efetivado') {mantidos.Incompleto++;errors.push({linha,motivo:'Situação ausente ou inválida'});return;}
    if (!finCoreLancamentoValido_(row,dom)||formulas[i].some(Boolean)) {
      errors.push({linha,motivo:'Efetivado com campos inválidos ou fórmulas em A:G'});
      return;
    }
    candidates.push({linha,valores:row});
  });
  let proxima=p.historico;
  const arquivo=finHistorico_(ctx.lan),ultima=arquivo.getLastRow();
  if (ultima>=p.historico) {
    const hist=arquivo.getRange(p.historico,1,ultima-p.historico+1,7).getValues();
    hist.forEach((row,i)=>{if(finCoreOcupada_(row))proxima=p.historico+i+1;});
    for (const reg of candidates){
      const found=String(reg.valores[2]).match(/\[([A-Za-z0-9][A-Za-z0-9._/-]{0,79})\]/);
      if (found && hist.some(row => String(row[2]||'').includes(finCoreToken_(found[1]))))
        errors.push({linha:reg.linha,motivo:'ID da operação já encontrado no histórico: '+found[1]});
    }
  }
  if (candidates.length && proxima+candidates.length-1>Math.min(arquivo.getMaxRows(),4902))
    errors.push({linha:proxima,motivo:'Sem capacidade no histórico (não insere linhas automaticamente)'});
  return {candidates,errors,mantidos,destino:proxima,examinadas:values.length,config:p};
}

/** Nenhuma alteração. Programado/Cancelado permanecem na área ativa. */
function financeiroPreviaArquivamentoTeste() {
  const ctx=finCoreAtivo_(),p=finCorePlanoArquivo_(ctx);
  const journal=finCorePropriedades_().getProperty(FIN_CORE_TESTE.PROPRIEDADE_JORNAL);
  const r={ambiente:ctx.ambiente,modo:'PREVIA',efetivados:p.candidates.length,
    programadosMantidos:p.mantidos.Programado,canceladosMantidos:p.mantidos.Cancelado,
    abaDestino:"Histórico de Lançamentos",destino:p.destino,erros:p.errors,interrompido:!!journal,
    status:journal?'ARQUIVAMENTO_INTERROMPIDO':p.errors.length?'BLOQUEADO_POR_INTEGRIDADE':'PREVIA_OK'};
  Logger.log(JSON.stringify(r,null,2));return r;
}

/**
 * Arquiva apenas Efetivado, A:G. Antes da escrita cria um jornal de recuperação.
 * Em interrupção, NÃO repetir cegamente: consultar diagnóstico e recuperar.
 */
function financeiroArquivarEfetivadosTeste() {
  return finCoreLock_(()=>{
    const ctx=finCoreAtivo_(),properties=finCorePropriedades_();
    if (properties.getProperty(FIN_CORE_TESTE.PROPRIEDADE_JORNAL))
      throw new Error('Jornal de arquivamento pendente. Execute financeiroDiagnosticoArquivamentoTeste.');
    const p=finCorePlanoArquivo_(ctx);
    if (p.errors.length)throw new Error('Arquivamento bloqueado: '+JSON.stringify(p.errors.slice(0,12)));
    if (!p.candidates.length) return {ambiente:ctx.ambiente,status:'SEM_EFETIVADOS',arquivados:0};
    const dest=finHistorico_(ctx.lan).getRange(p.destino,1,p.candidates.length,7);
    if(dest.getValues().some(finCoreOcupada_)) throw new Error('Destino não vazio. Origem preservada.');
    const linhas=p.candidates.map(x=>x.valores),indexes=p.candidates.map(x=>x.linha);
    const j={versao:2,destino:p.destino,origens:indexes,hashes:linhas.map(finCoreDigest_),inicio:new Date().toISOString()};
    properties.setProperty(FIN_CORE_TESTE.PROPRIEDADE_JORNAL,JSON.stringify(j));
    dest.setValues(linhas);
    SpreadsheetApp.flush();
    if (!dest.getValues().every((r,i)=>finCoreMesmos_(r,linhas[i])))
      throw new Error('Destino não conferiu; jornal preservado e origem não apagada.');
    p.candidates.forEach(rec=>ctx.lan.getRange(rec.linha,1,1,7).clearContent());
    SpreadsheetApp.flush();
    if (p.candidates.some(rec=>finCoreOcupada_(ctx.lan.getRange(rec.linha,1,1,7).getValues()[0])))
      throw new Error('Limpeza parcial da origem; jornal preservado para recuperação.');
    properties.deleteProperty(FIN_CORE_TESTE.PROPRIEDADE_JORNAL);
    // Mesmo arquivados, os pares continuam localizáveis e reconciliáveis pelo ID.
    // Erro na sincronizacao nao invalida um arquivamento ja concluido.
    let sincronizacao;
    try { sincronizacao=finCoreSincronizarTransferencias_(ctx); }
    catch(err) { sincronizacao={aviso:String(err&&err.message||err)};Logger.log('Aviso sincronizacao pos-arquivo: '+sincronizacao.aviso); }
    let sincronizacaoProvisoes;
    if (typeof finProvSincronizarInterna_ === 'function') {
      try { sincronizacaoProvisoes=finProvSincronizarInterna_(ctx.ss); }
      catch(err) { sincronizacaoProvisoes={aviso:String(err&&err.message||err)};Logger.log('Aviso sincronizacao provisões pós-arquivo: '+sincronizacaoProvisoes.aviso); }
    }
    const resultado={ambiente:ctx.ambiente,status:'ARQUIVADO',arquivados:linhas.length,
      historicoInicio:p.destino,programadosPreservados:p.mantidos.Programado,sincronizacaoTransferencias:sincronizacao,sincronizacaoProvisoes};
    Logger.log(JSON.stringify(resultado));ctx.ss.toast(linhas.length+' lançamentos arquivados (A:G).','Financeiro',6);
    return resultado;
  });
}

function financeiroDiagnosticoArquivamentoTeste() {
  const ctx=finCoreAtivo_(),str=finCorePropriedades_().getProperty(FIN_CORE_TESTE.PROPRIEDADE_JORNAL);
  if(!str){const r={ambiente:ctx.ambiente,status:'SEM_INTERRUPCAO'};Logger.log(JSON.stringify(r));return r;}
  const j=JSON.parse(str),hist=(j.versao===2?finHistorico_(ctx.lan):ctx.lan).getRange(j.destino,1,j.origens.length,7).getValues();
  const estado=hist.map((row,i)=>({origem:j.origens[i],destino:j.destino+i,
    destinoConferido:finCoreDigest_(row)===j.hashes[i],
    origemVazia:!finCoreOcupada_(ctx.lan.getRange(j.origens[i],1,1,7).getValues()[0])}));
  const r={ambiente:ctx.ambiente,status:'REVISAR_INTERRUPCAO',inicio:j.inicio,estado,
    instrucao:'Não repita o arquivamento. Se TODO destino estiver conferido, execute financeiroRecuperarArquivamentoTeste. Se o destino estiver vazio, use financeiroDescartarJornalSemDestinoTeste.'};
  Logger.log(JSON.stringify(r,null,2));return r;
}

/** Retoma APENAS se todas as linhas do destino conferem exatamente com os hashes. */
function financeiroRecuperarArquivamentoTeste() {
  return finCoreLock_(()=>{
    const ctx=finCoreAtivo_(),prop=finCorePropriedades_(),str=prop.getProperty(FIN_CORE_TESTE.PROPRIEDADE_JORNAL);
    if(!str)return {status:'SEM_INTERRUPCAO'};
    const j=JSON.parse(str),hist=(j.versao===2?finHistorico_(ctx.lan):ctx.lan).getRange(j.destino,1,j.origens.length,7).getValues();
    if(!hist.every((r,i)=>finCoreDigest_(r)===j.hashes[i]))
      throw new Error('Destino do arquivamento não coincide com o jornal: NÃO limpar a origem.');
    let limpas=0;
    for(let i=0;i<j.origens.length;i++){
      const r=ctx.lan.getRange(j.origens[i],1,1,7),vals=r.getValues()[0];
      if(!finCoreOcupada_(vals))continue;
      if(finCoreDigest_(vals)!==j.hashes[i])
        throw new Error('Linha de origem '+j.origens[i]+' mudou: NÃO limpar.');
    }
    for(const row of j.origens){const r=ctx.lan.getRange(row,1,1,7);
      if(finCoreOcupada_(r.getValues()[0])){r.clearContent();limpas++;}}
    SpreadsheetApp.flush();
    if(j.origens.some(x=>finCoreOcupada_(ctx.lan.getRange(x,1,1,7).getValues()[0])))
      throw new Error('Ainda existem linhas de origem preenchidas; o jornal foi preservado.');
    prop.deleteProperty(FIN_CORE_TESTE.PROPRIEDADE_JORNAL);
    const resultado={status:'RECUPERADO',linhasOrigemLimpas:limpas,linhasHistorico:j.origens.length};
    Logger.log(JSON.stringify(resultado));return resultado;
  });
}

/** Desfaz o jornal APENAS se nenhuma linha foi escrita no destino. */
function financeiroDescartarJornalSemDestinoTeste() {
  return finCoreLock_(()=>{
    const ctx=finCoreAtivo_(),prop=finCorePropriedades_(),str=prop.getProperty(FIN_CORE_TESTE.PROPRIEDADE_JORNAL);
    if(!str)return {status:'SEM_INTERRUPCAO'};
    const j=JSON.parse(str),hist=(j.versao===2?finHistorico_(ctx.lan):ctx.lan).getRange(j.destino,1,j.origens.length,7).getValues();
    if(hist.some(finCoreOcupada_))throw new Error('Há dados no destino: não é seguro descartar jornal.');
    if(j.origens.some(x=>!finCoreOcupada_(ctx.lan.getRange(x,1,1,7).getValues()[0])))
      throw new Error('Uma origem já foi limpa: não é seguro descartar jornal.');
    prop.deleteProperty(FIN_CORE_TESTE.PROPRIEDADE_JORNAL);
    return {status:'JORNAL_DESCARTADO_SEM_ESCRITA'};
  });
}

/** Compatibilidade com botões antigos APÓS remover o script de arquivamento A:F. */
function arquivarLancamentos() { return financeiroArquivarEfetivadosTeste(); }
function ciclar30Lancamentos() { return financeiroArquivarEfetivadosTeste(); }

/** Gera movimentos pareados de TRANSFERÊNCIA interna. Não é gatilho. */
function financeiroGerarTransferenciaSelecionadaTeste() {
  return finCoreLock_(()=>{
    const ctx=finCoreAtivo_(),selected=ctx.ss.getActiveRange();
    if(!selected || selected.getSheet().getName()!==FIN_CORE_TESTE.TRANSFERENCIAS ||
       selected.getRow()<FIN_CORE_TESTE.PRIMEIRA_TRANSF ||
       selected.getRow()>FIN_CORE_TESTE.ULTIMA_TRANSF)
      throw new Error('Selecione qualquer célula da linha da transferência (linhas 7:206).');
    return finCoreGerarTransferencia_(ctx,selected.getRow());
  });
}
function finCoreGerarTransferencia_(ctx,row) {
  const sh=ctx.ss.getSheetByName(FIN_CORE_TESTE.TRANSFERENCIAS);
  const [rawId,data,origem,destino,valor,status]=sh.getRange(row,1,1,6).getValues()[0];
  const id=String(rawId||'').trim(),d=finCoreGruposContas_(ctx);
  if(!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/.test(id))throw new Error('ID da transferência deve ser único e sem espaços.');
  if(sh.getRange(FIN_CORE_TESTE.PRIMEIRA_TRANSF,1,
      FIN_CORE_TESTE.ULTIMA_TRANSF-FIN_CORE_TESTE.PRIMEIRA_TRANSF+1,1)
    .getValues().flat().filter(x=>String(x).toUpperCase()===id.toUpperCase()).length!==1)
    throw new Error('ID repetido em Transferências!A7:A206.');
  if(!finCoreData_(data))throw new Error('Data prevista inválida.');
  if(!d.grupos.has('Transferencia'))throw new Error('Grupo Transferencia não está em Configurações.');
  if(!d.contas.has(String(origem))||!d.contas.has(String(destino))||origem===destino)
    throw new Error('Contas de origem/destino inválidas ou iguais.');
  if(typeof valor!=='number'||!Number.isFinite(valor)||valor<=0)throw new Error('Valor deve ser positivo.');
  if(!['Programado','Efetivado','A programar','Cancelado'].includes(status))throw new Error('Situação do par inválida.');
  const marcador=finCoreToken_(id),p=finCoreParametros_(ctx);
  const list=finMovimentos_(ctx.lan);
  const encontrados=[],livres=[];
  list.forEach((r,i)=>{
    const pos=p.inicio+i;
    if(String(r[2]||'').includes(marcador))encontrados.push({linha:pos,valores:r});
    if(pos<=p.inicio+p.limite-1 && !finCoreOcupada_(r))livres.push(pos);
  });
  if(encontrados.length>2)throw new Error('Há mais de dois movimentos com este ID. Duplicidade bloqueada.');
  if(status==='A programar'||status==='Cancelado') {
    if(encontrados.length)throw new Error('Este ID ja possui movimentos; nao e seguro cancelar nem reprogramar pelo cadastro.');
    return {ambiente:ctx.ambiente,id,status:status==='Cancelado'?'CANCELADO_SEM_MOVIMENTOS':'A_PROGRAMAR_SEM_MOVIMENTOS',novos:0};
  }
  const partes=[
    {conta:origem,tipo:'Saida',descricao:'Transferencia '+origem+' → '+destino+' '+marcador},
    {conta:destino,tipo:'Entrada',descricao:'Transferencia '+origem+' → '+destino+' '+marcador}
  ];
  function ladoValido(l,parte){const v=l.valores;
    return finCoreData_(v[0])&&v[0].getTime()===data.getTime()&&
      v[1]==='Transferencia'&&String(v[2]||'').includes(marcador)&&
      v[3]===parte.conta&&v[4]===parte.tipo&&finCoreCentavos_(v[5])===finCoreCentavos_(valor)&&
      v[6]===status;
  }
  let jaPresentes=[];
  for(const e of encontrados){const i=partes.findIndex(p=>ladoValido(e,p));
    if(i===-1)throw new Error('Movimento existente do par diverge dos dados: linha '+e.linha);
    if(jaPresentes.includes(i))throw new Error('Duplicidade no mesmo lado da transferência.');
    jaPresentes.push(i);
  }
  const faltam=partes.map((_,i)=>i).filter(i=>!jaPresentes.includes(i));
  if(livres.length<faltam.length)throw new Error('Não há linhas livres em Lançamentos!A10:G89.');
  for(let i=0;i<faltam.length;i++){
    const parte=partes[faltam[i]],linha=livres[i];
    const reg=[data,'Transferencia',parte.descricao,parte.conta,parte.tipo,valor,status];
    ctx.lan.getRange(linha,1,1,7).setValues([reg]);
  }
  SpreadsheetApp.flush();
  // Confirma ambos os movimentos inclusive quando gerados diretamente Efetivado.
  const resultadoPar=finCoreConferirParTransferencia_([id,data,origem,destino,valor,status],
    finCoreIndexarTransferencias_(ctx).get(id)||[]);
  if(resultadoPar.estado!==status)throw new Error('Par nao conferido ('+resultadoPar.estado+
    '). Nao repita antes de verificar os lançamentos pelo ID.');
  const resultado={status:faltam.length?'PAR_CRIADO_OU_COMPLETADO':'PAR_JA_EXISTENTE',
    situacao:status,id,jaExistentes:jaPresentes.length,novos:faltam.length,ambiente:ctx.ambiente};
  Logger.log(JSON.stringify(resultado));
  ctx.ss.toast('Transferência '+id+': '+resultado.novos+' novo(s) lado(s).','Financeiro',6);
  return resultado;
}


/** Pesquisa transferencias no movimento ativo E no historico A10:G999. */
function finCoreIndexarTransferencias_(ctx) {
  const primeiro=finCoreParametros_(ctx).inicio;
  const dados=finMovimentos_(ctx.lan);
  const index=new Map();
  dados.forEach((row,i)=>{
    if(row[1]!=='Transferencia')return;
    const m=String(row[2]||'').match(/\[([A-Za-z0-9][A-Za-z0-9._/-]{0,79})\]$/);
    if(!m)return;
    const registros=index.get(m[1])||[];
    registros.push({linha:primeiro+i,valores:row});index.set(m[1],registros);
  });
  return index;
}
/** Só um par COMPLETO, com dados idênticos e ambos Efetivado, libera sincronizar F. */
function finCoreConferirParTransferencia_(r,registros) {
  const [id,data,origem,destino,valor]=r;
  if(!id||!finCoreData_(data)||!origem||!destino||origem===destino||
     typeof valor!=='number'||!Number.isFinite(valor)||valor<=0)return {estado:'DADOS_INVALIDOS'};
  if(registros.length!==2)return {estado:registros.length>2?'DUPLICIDADE':'PAR_INCOMPLETO'};
  const partes=[{conta:origem,tipo:'Saida'},{conta:destino,tipo:'Entrada'}];
  const encontrados=new Set(),statuses=[];
  for(const registro of registros){
    const v=registro.valores;
    const j=partes.findIndex(x=>x.conta===v[3]&&x.tipo===v[4]);
    if(j<0||encontrados.has(j)||!finCoreData_(v[0])||v[0].getTime()!==data.getTime()||
       v[1]!=='Transferencia'||!String(v[2]||'').includes(finCoreToken_(id))||
       finCoreCentavos_(v[5])!==finCoreCentavos_(valor)||
       !['Programado','Efetivado'].includes(v[6]))return {estado:'MOVIMENTOS_DIVERGENTES'};
    encontrados.add(j);statuses.push(v[6]);
  }
  return {estado:statuses.every(s=>s==='Efetivado')?'Efetivado':
    statuses.every(s=>s==='Programado')?'Programado':'MISTO'};
}
/** Nunca muda a situação de um Lançamento, apenas o cadastro do par já confirmado. */
function finCoreSincronizarTransferencias_(ctx,ids) {
  const sh=ctx.ss.getSheetByName(FIN_CORE_TESTE.TRANSFERENCIAS),
    rows=sh.getRange(FIN_CORE_TESTE.PRIMEIRA_TRANSF,1,
      FIN_CORE_TESTE.ULTIMA_TRANSF-FIN_CORE_TESTE.PRIMEIRA_TRANSF+1,6).getValues(),
    idx=finCoreIndexarTransferencias_(ctx);
  const vistos=new Set(),repetidos=new Set();
  rows.forEach(r=>{const k=String(r[0]||'').trim().toUpperCase();if(k){if(vistos.has(k))repetidos.add(k);vistos.add(k);}});
  const res={ambiente:ctx.ambiente,avaliadas:0,atualizadas:0,jaCoerentes:0,pendentes:[]};
  rows.forEach((r,i)=>{
    const id=String(r[0]||'').trim();
    if(!id||(ids&&!ids.has(id)))return;
    res.avaliadas++;
    if(repetidos.has(id.toUpperCase())){res.pendentes.push({id,motivo:'ID_DUPLICADO'});return;}
    const check=finCoreConferirParTransferencia_(r,idx.get(id)||[]);
    if(check.estado==='Efetivado'&&r[5]==='Programado'){
      sh.getRange(FIN_CORE_TESTE.PRIMEIRA_TRANSF+i,6).setValue('Efetivado');
      res.atualizadas++;
    } else if((check.estado==='Efetivado'&&r[5]==='Efetivado')||
              (check.estado==='Programado'&&r[5]==='Programado')){
      res.jaCoerentes++;
    } else {
      res.pendentes.push({id,motivo:check.estado,situacaoDeclarada:r[5]});
    }
  });
  if(res.atualizadas)SpreadsheetApp.flush();
  return res;
}
/** Reconciliacao manual, inclusive para pares ja arquivados (sem novo gatilho). */
function financeiroSincronizarTransferenciasTeste() {
  return finCoreLock_(()=>{
    const r=finCoreSincronizarTransferencias_(finCoreAtivo_());
    Logger.log(JSON.stringify(r,null,2));
    return r;
  });
}
/** Invocado pelo gatilho existente do modulo 01, apenas em Lançamentos!G. */
function financeiroSincronizarStatusTransferenciaAoEditarTeste(e) {
  if(!e||!e.range||!e.source||e.source.getId()!==FIN_CORE_TESTE.ID)return;
  const r=e.range;
  if(r.getSheet().getName()!==FIN_CORE_TESTE.LANCAMENTOS||r.getColumn()!==7||
     r.getNumColumns()!==1||r.getNumRows()!==1||r.getRow()<10||r.getRow()>5000)return;
  const ctx=finCoreAmbiente_(e.source),reg=ctx.lan.getRange(r.getRow(),1,1,7).getValues()[0];
  if(reg[1]!=='Transferencia')return;
  const m=String(reg[2]||'').match(/\[([A-Za-z0-9][A-Za-z0-9._/-]{0,79})\]$/);
  if(!m){Logger.log('TESTE: transferencia sem token na linha '+r.getRow());return;}
  return finCoreLock_(()=>{
    const out=finCoreSincronizarTransferencias_(ctx,new Set([m[1]]));
    Logger.log(JSON.stringify({evento:'TRANSFERENCIA_EDITADA',...out}));
    return out;
  });
}

/** Verifica montagem, gatilhos (sem instalar) e pendências gerais. */
function financeiroDiagnosticoGeralTeste() {
  const ctx=finCoreAtivo_(),p=finCorePlanoArquivo_(ctx);
  const nf=ctx.ss.getSheetByName(FIN_CORE_TESTE.FILA);
  const fila=nf.getRange(7,1,300,13).getValues(),tipos={};
  fila.forEach(r=>{if(r[0])tipos[String(r[7]||'SEM_SITUACAO')]=(tipos[String(r[7]||'SEM_SITUACAO')]||0)+1;});
  const gatilhos=ScriptApp.getProjectTriggers().map(t=>({funcao:t.getHandlerFunction(),tipo:String(t.getEventType())}));
  const r={ambiente:ctx.ambiente,planilha:ctx.ss.getId(),fila:{total:fila.filter(x=>x[0]).length,porSituacao:tipos},
    lancamentos:{efetivadosArquivaveis:p.candidates.length,programados:p.mantidos.Programado,
      erros:p.errors.slice(0,20)},
    arquivoInterrompido:!!finCorePropriedades_().getProperty(FIN_CORE_TESTE.PROPRIEDADE_JORNAL),
    importadorPresente:typeof financeiroPreviaImportacaoDiariaTeste==='function',
    gatilhoNfPresente:typeof financeiroAoEditarFilaNfTeste==='function',gatilhos,
    observacao:'Diagnóstico sem escrita.'};
  Logger.log(JSON.stringify(r,null,2));return r;
}

function finHistorico_(lan) {
  const sh = lan.getParent().getSheetByName('Histórico de Lançamentos');
  if (!sh || sh.getRange(1,1,1,7).getValues()[0].some((v,i) => v !== FIN_CORE_TESTE.HEADERS[i])) throw Error('Confira o cabeçalho do Histórico de Lançamentos.');
  return sh;
}

function finMovimentos_(lan) {
  const ativos = lan.getRange(10,1,80,7).getValues();
  const hist = finHistorico_(lan), quantidade = hist.getLastRow()-1;
  return quantidade ? ativos.concat(hist.getRange(2,1,quantidade,7).getValues()) : ativos;
}
