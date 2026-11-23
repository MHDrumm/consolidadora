/**
 * CONTROLE FINANCEIRO — IMPORTAÇÃO DA CONSOLIDADORA V3
 * v1.2 | LAB e produção assistida em perfis separados
 *
 * Instalar no Apps Script vinculado ao arquivo financeiro validado pelos IDs abaixo.
 * Produção usa prévia e importação manual. As rotinas diárias continuam exclusivas do LAB.
 *
 * Origem (SOMENTE LEITURA):
 *   Financeiro - Fila     : uma linha por NF, com estado de disponibilidade
 *   NF - Parcelas XML     : uma linha por parcela (vencimento, valor e ID)
 *   NF - Financeiro XML   : conferencia do fornecedor, hash e total de duplicatas
 * Destino: Fila de NFs!A:J do arquivo financeiro autorizado.
 *   A = ID normalizado; B = vencimento; C = grupo; D = numero NF/fornecedor;
 *   E = conta EM BRANCO; F = Saida; G = valor; H = Pendente;
 *   I/J = datas programada/efetivada EM BRANCO; K:M sao formulas intocadas.
 *
 * Não efetiva pagamentos, nao movimenta Lançamentos, nao modifica a Consolidadora.
 * A outra rotina (Fila de NFs -> Lançamentos) age somente quando o usuario
 * posteriormente marca H = Programado, e se seu proprio gatilho for instalado.
 *
 * PRIMEIRO: executar financeiroPreviaImportacaoDiariaTeste() (sem gravacao).
 * SEGUNDO: opcional executar financeiroExecutarImportacaoDiariaTeste() manualmente.
 * TERCEIRO: para agendar, executar financeiroInstalarImportacaoDiariaTeste().
 *            A instalacao é EXPLICITA e cria so um gatilho proprio, cerca de 06h.
 * DESATIVAR: financeiroDesativarImportacaoDiariaTeste().
 *
 * COMPATIBILIDADE: o ID original no XML e "chave|parcela", mas a rotina de
 * transferencia para Lançamentos aceita apenas letras/numeros e ._/-.
 * Assim, o ID IMPORTADO fica "XML-<chave>-<parcela>" quando o codigo e seguro;
 * caso contrario, usa um resumo SHA-256 da parcela. O numero original fica
 * registrado na nota da celula. Sem alterar a Consolidadora.
 */
const FIN_IMPORT_DIARIA_TESTE = Object.freeze({
  AMBIENTE: 'TESTE',
  DESTINO_PLANILHA_ID: '1e1Yj7KmtGwI4x6fgOlupJ-4N99C4gToYghqQcbUcMMI',
  // A origem PADRAO é a Consolidadora de LAB. Nao apontar para pre/producao
  // sem migracao e aprovacao explicitas; a checagem de ID bloqueia esse desvio.
  ORIGEM_PLANILHA_ID: '15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0',
  ORIGEM_AUTORIZADA_ID: '15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0',
  ABA_FILA_ORIGEM: 'Financeiro - Fila',
  ABA_PARCELAS_ORIGEM: 'NF - Parcelas XML',
  ABA_NF_ORIGEM: 'NF - Financeiro XML',
  ABA_DESTINO: 'Fila de NFs',
  ABA_CONFIG: 'Configurações',
  ABA_LOG: 'Log Importação NF',
  PRIMEIRA_LINHA_DESTINO: 7,
  ULTIMA_LINHA_DESTINO: 306,
  GRUPO_PADRAO: 'Mercadoria',
  TIPO_PADRAO: 'Saida',
  HORA_EXECUCAO: 6,
  FUSO: 'America/Sao_Paulo',
  FUNCAO_GATILHO: 'financeiroExecutarImportacaoDiariaTeste'
});

const FIN_IMPORT_PRODUCAO = Object.freeze({
  ...FIN_IMPORT_DIARIA_TESTE,
  AMBIENTE: 'PRODUCAO',
  ORIGEM_PLANILHA_ID: '1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA',
  ORIGEM_AUTORIZADA_ID: '1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA'
});

// Alias para os cabecalhos esperados na Consolidadora e na planilha financeira.
const FIN_IMPORT_CABECALHOS = Object.freeze({
  FILA: [
    'ID Envio','Chave NF','Número NF','CNPJ Fornecedor',
    'Recebimento Completo em','Itens NF','Quantidade Nominal (UM Mistas)',
    'Valor Produtos Referência (R$)','Valor Total NF (R$)','Parcelas',
    'Vencimentos','Status Envio','Destino','ID Lote Gatilho',
    'Observações','Registrado em'
  ],
  PARCELAS: [
    'ID Parcela','Chave NF','Número NF','CNPJ Emitente','Número Parcela',
    'Vencimento','Valor Parcela (R$)','Arquivo XML','Status',
    'Hash Financeiro','Importado em'
  ],
  NFS: [
    'Chave NF','Número NF','CNPJ Emitente','Razão Social Emitente',
    'Data Emissão','Valor Total NF (R$)','Valor Produtos (R$)',
    'Valor Líquido Fatura (R$)','Total Duplicatas (R$)','Número Parcelas',
    'Situação Cobrança','Arquivo XML','Protocolo XML','Tipo Fonte',
    'Status Integração','Resumo Vencimentos','Hash Financeiro','Importado em'
  ],
  DESTINO: [
    'ID da parcela','Vencimento','Grupo','NF / Fornecedor','Conta',
    'Tipo','Valor','Situação','Data programada','Data efetivada',
    'Registros por ID','Conferência','Próxima ação'
  ]
});

/** Prévia sem alteracoes em qualquer planilha. */
function financeiroPreviaImportacaoDiariaTeste() {
  return finImportPrevia_(FIN_IMPORT_DIARIA_TESTE);
}

function financeiroPreviaImportacaoProducao() {
  return finImportPrevia_(FIN_IMPORT_PRODUCAO);
}

function finImportPrevia_(cfg) {
  const resumo = finImportPlanejar_(true,cfg);
  Logger.log(JSON.stringify(resumo, null, 2));
  return resumo;
}

/** Execucao manual ou por gatilho horario. Nao instala nenhum gatilho. */
function financeiroExecutarImportacaoDiariaTeste() {
  return finImportExecutar_(FIN_IMPORT_DIARIA_TESTE);
}

/** Operação manual. O agendamento existente chama apenas o perfil TESTE. */
function financeiroImportarNfsProducao() {
  return finImportExecutar_(FIN_IMPORT_PRODUCAO);
}

function finImportExecutar_(cfg) {
  const lock = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Importacao em andamento: lock indisponivel.');
  try {
    const plano = finImportPlanejar_(false,cfg);
    const ss = SpreadsheetApp.openById(cfg.DESTINO_PLANILHA_ID);
    const sh = ss.getSheetByName(cfg.ABA_DESTINO);
    if (!sh) throw new Error('Aba de destino nao encontrada.');
    const novos = plano._novos;
    if (novos.length > plano._livres.length) {
      throw new Error('Fila de NFs sem espaco. Precisaria de '+novos.length+
        ' linhas; livres: '+plano._livres.length+'. Nenhum dado foi gravado.');
    }
    for (let i = 0; i < novos.length; i++) {
      const row = plano._livres[i];
      const p = novos[i];
      // Preserva as colunas K:M de conferencia e as datas I:J.
      sh.getRange(row, 1, 1, 8).setValues([p.campos]);
      sh.getRange(row, 1).setNote(
        'Importado da Consolidadora V3 ('+cfg.AMBIENTE+') em '+new Date().toISOString()+'\n'+
        'ID original: '+p.origemId+'\nChave: '+p.chave+'\n'+
        'ID da fila: '+p.filaId+'\nHash XML: '+p.hash+'\n'+
        'A conta e a programação bancária são preenchidas manualmente.');
    }
    if (novos.length) SpreadsheetApp.flush();
    // Confirmar cada ID escrito antes de registrar sucesso.
    for (let i=0; i<novos.length; i++) {
      const gravado = String(sh.getRange(plano._livres[i],1).getValue() || '');
      if (gravado !== novos[i].id) throw new Error(
        'Gravacao incompleta/inesperada na Fila linha '+plano._livres[i]+
        '. Reexecute somente depois de conferir os IDs; nao duplicar manualmente.');
    }
    const resultado = {
      versao:'1.2', compatibilidade:'CEV3.1.4', ambiente:cfg.AMBIENTE, origem:cfg.ORIGEM_PLANILHA_ID,
      destino:cfg.DESTINO_PLANILHA_ID,
      data:new Date().toISOString(), status:plano.bloqueados.length?'IMPORTACAO_COM_PENDENCIAS':'IMPORTACAO_OK',
      filasLidas:plano.filasLidas, nfsHabilitadas:plano.nfsHabilitadas,
      parcelasElegiveis:plano.parcelasElegiveis, inseridas:novos.length,
      jaExistentes:plano.jaExistentes, bloqueadas:plano.bloqueados.length,
      motivos:plano.bloqueados.slice(0,20),
      totalNaFilaAntes:plano.totalNaFila
    };
    // Reutiliza o gatilho diário instalado para gerar previsões, SEM programar pagamentos.
    // Falha da agenda não invalida a importação fiscal já concluída.
    if (cfg.AMBIENTE==='TESTE'&&typeof finProvGerarAgendaInterna_ === 'function') {
      try {
        resultado.agendaProvisoes=finProvGerarAgendaInterna_(ss,false);
        if (typeof finProvSincronizarInterna_ === 'function')
          resultado.sincronizacaoProvisoes=finProvSincronizarInterna_(ss);
      } catch (err) {
        resultado.avisoAgendaProvisoes=String(err&&err.message||err);
        Logger.log('Aviso agenda provisões (NF preservada): '+resultado.avisoAgendaProvisoes);
      }
    }
    finImportRegistrarLog_(ss, resultado);
    Logger.log(JSON.stringify(resultado,null,2));
    return resultado;
  } finally {
    lock.releaseLock();
  }
}

/** Cria um gatilho HORARIO diario apenas por acao explicita do responsavel. */
function financeiroInstalarImportacaoDiariaTeste() {
  finImportChecarAmbiente_();
  if (FIN_IMPORT_DIARIA_TESTE.HORA_EXECUCAO<0 || FIN_IMPORT_DIARIA_TESTE.HORA_EXECUCAO>23)
    throw new Error('Hora do gatilho invalida.');
  const proprio = ScriptApp.getProjectTriggers().filter(t =>
    t.getHandlerFunction()===FIN_IMPORT_DIARIA_TESTE.FUNCAO_GATILHO &&
    t.getEventType()===ScriptApp.EventType.CLOCK);
  if (proprio.length>1) throw new Error('Gatilhos diarios duplicados deste modulo. Diagnosticar antes de instalar.');
  if (!proprio.length) {
    ScriptApp.newTrigger(FIN_IMPORT_DIARIA_TESTE.FUNCAO_GATILHO)
      .timeBased().everyDays(1).atHour(FIN_IMPORT_DIARIA_TESTE.HORA_EXECUCAO)
      .inTimezone(FIN_IMPORT_DIARIA_TESTE.FUSO).create();
  }
  const resultado={ambiente:'TESTE',instalado:!proprio.length,
    totalGatilhosDesteModulo:1,periodicidade:'DIARIA',horaAproximada:'06:00',
    origem:FIN_IMPORT_DIARIA_TESTE.ORIGEM_PLANILHA_ID};
  Logger.log(JSON.stringify(resultado));
  return resultado;
}

/** Remove EXCLUSIVAMENTE o gatilho proprio, sem tocar no script da NF por edicao. */
function financeiroDesativarImportacaoDiariaTeste() {
  finImportChecarAmbiente_();
  let removidos=0;
  ScriptApp.getProjectTriggers().filter(t=>
    t.getHandlerFunction()===FIN_IMPORT_DIARIA_TESTE.FUNCAO_GATILHO &&
    t.getEventType()===ScriptApp.EventType.CLOCK
  ).forEach(t=>{ScriptApp.deleteTrigger(t);removidos++;});
  Logger.log(JSON.stringify({ambiente:'TESTE',gatilhosRemovidos:removidos}));
  return {ambiente:'TESTE',gatilhosRemovidos:removidos};
}

/** Diagnostico sem gravacao; nao abre a Consolidadora. */
function financeiroDiagnosticoImportacaoDiariaTeste() {
  finImportChecarAmbiente_();
  const triggers=ScriptApp.getProjectTriggers().filter(t=>
    t.getHandlerFunction()===FIN_IMPORT_DIARIA_TESTE.FUNCAO_GATILHO &&
    t.getEventType()===ScriptApp.EventType.CLOCK);
  const r={ambiente:'TESTE',origem:FIN_IMPORT_DIARIA_TESTE.ORIGEM_PLANILHA_ID,
    destino:FIN_IMPORT_DIARIA_TESTE.DESTINO_PLANILHA_ID,
    gatilhosDesteModulo:triggers.length,
    status:triggers.length===1?'GATILHO_DIARIO_INSTALADO':'NAO_INSTALADO_OU_DUPLICADO'};
  Logger.log(JSON.stringify(r));
  return r;
}

function finImportChecarAmbiente_(c=FIN_IMPORT_DIARIA_TESTE,previa=false) {
  if (c.ORIGEM_PLANILHA_ID!==c.ORIGEM_AUTORIZADA_ID ||
      c.ORIGEM_PLANILHA_ID===c.DESTINO_PLANILHA_ID)
    throw new Error('Bloqueado: origem ou destino fora do perfil autorizado.');
  if(c.AMBIENTE==='PRODUCAO'){
    const vinculo=SpreadsheetApp.getActiveSpreadsheet();
    if(!vinculo||vinculo.getId()!==c.DESTINO_PLANILHA_ID)
      throw new Error('Execute no Apps Script vinculado ao Controle Financeiro autorizado.');
  }
  const ss=SpreadsheetApp.openById(c.DESTINO_PLANILHA_ID);
  const cfg=ss.getSheetByName(c.ABA_CONFIG);
  const ambiente=cfg?finImportNormalizar_(cfg.getRange('B16').getValue()):'';
  if(ambiente!==c.AMBIENTE&&!(previa&&c.AMBIENTE==='PRODUCAO'&&ambiente==='PREPARACAO'))
    throw new Error('Configurações!B16 precisa corresponder ao perfil '+c.AMBIENTE+'.');
  return ss;
}
function finImportNormalizar_(v) {
  return String(v===null||v===undefined?'':v).normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toUpperCase();
}
function finImportTexto_(v) {return v===null||v===undefined?'':String(v).trim();}
function finImportCentavos_(v) {
  if (typeof v==='number' && Number.isFinite(v)) return Math.round(v*100);
  if (typeof v!=='string'||!v.trim()) return null;
  let x=v.replace(/R\$/gi,'').replace(/\s/g,'').replace(/[^0-9,.-]/g,'');
  if (x.includes(',')) x=x.replace(/\./g,'').replace(',','.');
  const n=Number(x);
  return x && Number.isFinite(n)?Math.round(n*100):null;
}
function finImportData_(v) {
  if (v instanceof Date && !isNaN(v.getTime())) return new Date(v.getTime());
  if (typeof v==='string') {
    const m=v.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/);
    if (m) {
      const y=Number(m[1]),mes=Number(m[2]),d=Number(m[3]);
      // Ancorar ao meio-dia de Brasilia: independe do fuso do projeto Apps Script.
      const dt=new Date(Date.UTC(y,mes-1,d,15));
      if(dt.getUTCFullYear()===y&&dt.getUTCMonth()===mes-1&&dt.getUTCDate()===d)return dt;
    }
  }
  return null;
}
function finImportDia_(date) {
  return date instanceof Date && !isNaN(date.getTime())?
    Utilities.formatDate(date,FIN_IMPORT_DIARIA_TESTE.FUSO,'yyyy-MM-dd'):'';
}
function finImportId_(original) {
  const t=finImportTexto_(original);
  // CEV3.1.2 aceita nDup de ate 30 caracteres, sem restringir os caracteres.
  const m=t.match(/^([0-9]{44})\|([^\r\n]{1,30})$/);
  if(!m)throw new Error('ID Parcela nao segue o formato chave|parcela (ate 30 caracteres): '+t.slice(0,90));
  let codigo=m[2];
  if(!/^[A-Za-z0-9._/-]+$/.test(codigo)) {
    // Representacao deterministica, segura para a regra de ID do modulo de
    // transferencia para Lançamentos. Numero original fica na nota da celula.
    const digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,codigo,Utilities.Charset.UTF_8);
    codigo='H'+digest.slice(0,12).map(b=>(b&255).toString(16).padStart(2,'0')).join('');
  }
  const id='XML-'+m[1]+'-'+codigo;
  if(id.length>80 || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/.test(id))
    throw new Error('ID de parcela incompativel com o gatilho financeiro: '+id);
  return id;
}
function finImportLer_(ss,nome,cabecalhos) {
  const sh=ss.getSheetByName(nome);
  if(!sh)throw new Error('Aba obrigatoria nao encontrada: '+nome);
  if(sh.getMaxColumns()<cabecalhos.length)throw new Error('Poucas colunas em '+nome);
  const cab=sh.getRange(1,1,1,cabecalhos.length).getValues()[0];
  for(let i=0;i<cabecalhos.length;i++)if(finImportNormalizar_(cab[i])!==finImportNormalizar_(cabecalhos[i]))
    throw new Error('Cabeçalho inesperado em '+nome+'!'+(i+1)+'. Esperado "'+cabecalhos[i]+'". Importacao bloqueada.');
  const last=Math.min(sh.getLastRow(),10001);
  if(sh.getLastRow()>10001)throw new Error('Mais de 10000 linhas na origem '+nome+'; revisar limite.');
  const linhas=last<2?[]:sh.getRange(2,1,last-1,cabecalhos.length).getValues();
  return linhas.filter(r=>r.some(v=>v!==''&&v!==null));
}
/** Status da fila conforme Consolidadora V3.1.2, isolada em TESTE.
 * Importante: uma simulacao interna nao e uma NF-e autorizada.
 * O status legado "SIMULACAO - NAO ENVIAR · CEV3" era usado pelo LAB
 * indistintamente; so e permitido com comprovacao adicional de XML autorizado.
 */
function finImportStatusAceito_(s,ambiente) {
  const n=finImportNormalizar_(s);
  if(ambiente==='PRODUCAO')return n==='DISPONIVEL PARA CONFERENCIA';
  if(!n || /PENDENTE|BLOQUEAD|CANCELAD|ERRO|NAO PROCESSAR/.test(n))return false;
  if(n==='SIMULACAO - NAO ENVIAR · CEV3')return true; // legado: segunda verificacao fiscal obrigatoria
  if(/SIMULACAO/.test(n))return false;
  // 3.1.2: "DISPONIVEL PARA CONFERENCIA · TESTE";
  // 3.1.1: "DISPONIVEL PARA CONFERENCIA · TESTE · NAO ENVIAR".
  return n.includes('DISPONIVEL PARA CONFERENCIA') && n.includes('TESTE');
}
/** Checagem de origem fiscal antes de trazer qualquer parcela ao financeiro.
 * Não exige FAT nem recebimento: a fila nasce na importacao do XML.
 */
function finImportDocumentoAutorizado_(nf,obs) {
  const tipo=finImportNormalizar_(nf[13]);
  const protocolo=finImportNormalizar_(nf[12]);
  const statusTecnico=finImportNormalizar_(nf[14]);
  if(!tipo.startsWith('XML AUTORIZADO') || !protocolo ||
      /SIMULACAO|SEM AUTORIZACAO|SEM VALIDADE FISCAL/.test(tipo+' '+protocolo+' '+statusTecnico))return false;
  if(obs.origem && obs.origem!=='IMPORTACAO_XML')return false;
  if(obs.cobranca && finImportNormalizar_(obs.cobranca)!=='PARCELAS CONFERIDAS')return false;
  return true;
}
function finImportPlanejar_(previa,cfg=FIN_IMPORT_DIARIA_TESTE) {
  const ss=finImportChecarAmbiente_(cfg,previa);
  const origem=SpreadsheetApp.openById(cfg.ORIGEM_PLANILHA_ID);
  if(origem.getId()!==cfg.ORIGEM_AUTORIZADA_ID)throw new Error('Origem nao autorizada.');
  const filas=finImportLer_(origem,cfg.ABA_FILA_ORIGEM,FIN_IMPORT_CABECALHOS.FILA);
  const parcelas=finImportLer_(origem,cfg.ABA_PARCELAS_ORIGEM,FIN_IMPORT_CABECALHOS.PARCELAS);
  const nfs=finImportLer_(origem,cfg.ABA_NF_ORIGEM,FIN_IMPORT_CABECALHOS.NFS);
  const destino=ss.getSheetByName(cfg.ABA_DESTINO);
  if(!destino)throw new Error('Aba de destino nao encontrada.');
  if(destino.getMaxColumns()<13 || destino.getMaxRows()<cfg.ULTIMA_LINHA_DESTINO)
    throw new Error('Layout ou numero de linhas incorreto na Fila de NFs.');
  const destCab=destino.getRange(6,1,1,13).getValues()[0];
  FIN_IMPORT_CABECALHOS.DESTINO.forEach((h,i)=>{
    if(finImportNormalizar_(destCab[i])!==finImportNormalizar_(h))
      throw new Error('Cabecalho da Fila de NFs alterado na coluna '+(i+1)+'.');
  });
  const grupoConfig=ss.getSheetByName(cfg.ABA_CONFIG).getRange('H2:H7').getValues().flat();
  if(!grupoConfig.some(v=>finImportTexto_(v)===cfg.GRUPO_PADRAO))
    throw new Error('Grupo Mercadoria ausente de Configuracoes!H2:H7.');
  const qtd=cfg.ULTIMA_LINHA_DESTINO-cfg.PRIMEIRA_LINHA_DESTINO+1;
  const destVals=destino.getRange(cfg.PRIMEIRA_LINHA_DESTINO,1,qtd,10).getValues();
  const kFormulas=destino.getRange(cfg.PRIMEIRA_LINHA_DESTINO,11,qtd,3).getFormulas();
  const existentes=new Map(),livres=[];
  for(let i=0;i<destVals.length;i++){
    const d=destVals[i],id=finImportTexto_(d[0]),linha=cfg.PRIMEIRA_LINHA_DESTINO+i;
    if(id){
      if(existentes.has(id))throw new Error('ID duplicado no destino: '+id);
      existentes.set(id,{linha,v:d});
    } else if(d.every(x=>x===''||x===null)){
      if(kFormulas[i].some(x=>!x))throw new Error('Conferencia K:M ausente na linha '+linha+'; nao preencher automaticamente.');
      livres.push(linha);
    }
  }
  const nfMap=new Map(),partMap=new Map(),filaIds=new Set();
  nfs.forEach(n=>{const ch=finImportTexto_(n[0]);if(!ch)return;
    if(nfMap.has(ch))throw new Error('Chave repetida na aba NF - Financeiro XML: '+ch);
    nfMap.set(ch,n);
  });
  parcelas.forEach(p=>{
    const id=finImportTexto_(p[0]),ch=finImportTexto_(p[1]);if(!id||!ch)return;
    const a=partMap.get(ch)||[];a.push(p);partMap.set(ch,a);
  });
  const novos=[],bloqueados=[],idsNoLote=new Set();
  let habilitadas=0,totalElegiveis=0,jaExistentes=0;
  for(const linha of filas){
    const idFila=finImportTexto_(linha[0]);const chave=finImportTexto_(linha[1]);
    if(!idFila||!chave)continue;
    if(filaIds.has(idFila)){bloqueados.push({nf:chave,motivo:'ID Fila duplicado'});continue;}
    filaIds.add(idFila);
    if(!/^[0-9]{44}$/.test(chave)||idFila!=='CEV3|'+cfg.AMBIENTE+'|FIN|'+chave){
      bloqueados.push({nf:chave,motivo:'Fila CEV3 fora do ambiente autorizado ou chave divergente'});continue;
    }
    if(!finImportStatusAceito_(linha[11],cfg.AMBIENTE)){
      bloqueados.push({nf:chave,motivo:'Status nao disponivel para importar: '+finImportTexto_(linha[11]).slice(0,90)});continue;
    }
    let obs;
    try{obs=JSON.parse(String(linha[14]||''));}catch(e){bloqueados.push({nf:chave,motivo:'Metadados da fila invalidos'});continue;}
    if(!obs||obs.ambiente!==cfg.AMBIENTE||!finImportTexto_(obs.hashXml)){
      bloqueados.push({nf:chave,motivo:'Metadados de outro ambiente ou sem hash'});continue;
    }
    if(cfg.AMBIENTE==='PRODUCAO'&&
      (obs.versao!==3||obs.dadosDeTeste!==false||obs.origem!=='IMPORTACAO_XML'||
        finImportNormalizar_(obs.cobranca)!=='PARCELAS CONFERIDAS')){
      bloqueados.push({nf:chave,motivo:'NF sem confirmação de origem na produção assistida'});continue;
    }
    const nf=nfMap.get(chave);const ps=partMap.get(chave)||[];
    if(!nf){bloqueados.push({nf:chave,motivo:'NF nao encontrada em NF - Financeiro XML'});continue;}
    if(!finImportDocumentoAutorizado_(nf,obs)){
      bloqueados.push({nf:chave,motivo:'NF simulada, sem autorizacao ou metadados de XML invalidos; importar bloqueado'});continue;
    }
    // Evita cruzar parcelas de emitente ou documento diferentes com a mesma chave.
    if(finImportTexto_(nf[1])!==finImportTexto_(linha[2]) ||
       finImportTexto_(nf[2])!==finImportTexto_(linha[3]) ||
       finImportTexto_(nf[0])!==chave){
      bloqueados.push({nf:chave,motivo:'Numero, emitente ou chave divergente entre Fila e NF XML'});continue;
    }
    if(!ps.length){bloqueados.push({nf:chave,motivo:'Sem parcelas detalhadas no XML'});continue;}
    const total=finImportCentavos_(nf[8]),liq=finImportCentavos_(nf[7]);
    const contagem=Number(nf[9]),countFila=Number(linha[9]);
    const soma=ps.reduce((acc,p)=>acc+(finImportCentavos_(p[6])||0),0);
    if(finImportNormalizar_(nf[10])!=='PARCELAS CONFERIDAS' ||
       !Number.isInteger(contagem)||contagem!==ps.length||countFila!==ps.length||
       liq===null||total===null||liq<=0||liq!==soma||total!==soma||
       finImportCentavos_(linha[8])!==finImportCentavos_(nf[5])||
       String(nf[16])!==obs.hashXml){
       bloqueados.push({nf:chave,motivo:'Conferencia financeira de parcelas/total/hash nao aprovada'});continue;
    }
    let valida=true;const locais=[];
    for(const p of ps){
      const parcId=finImportTexto_(p[0]);let id;
      try{id=finImportId_(parcId);}catch(e){bloqueados.push({nf:chave,motivo:String(e.message)});valida=false;break;}
      const vence=finImportData_(p[5]),centavos=finImportCentavos_(p[6]);
      if(!vence||centavos===null||centavos<=0||
        finImportTexto_(p[1])!==chave||finImportTexto_(p[2])!==finImportTexto_(nf[1])||
        finImportTexto_(p[3])!==finImportTexto_(nf[2])||
        !parcId.startsWith(chave+'|')||finImportTexto_(p[4])!==parcId.slice(45)||
        finImportTexto_(p[9])!==obs.hashXml ||
        idsNoLote.has(id)||ps.filter(x=>finImportTexto_(x[0])===parcId).length!==1){
        bloqueados.push({nf:chave,motivo:'Inconsistencia no ID, valor, vencimento, hash ou identificacao da parcela'});
        valida=false;break;
      }
      idsNoLote.add(id);
      const fornecedor=finImportTexto_(nf[3])||('CNPJ '+finImportTexto_(nf[2]));
      const descricao='NF '+finImportTexto_(nf[1])+' - '+fornecedor;
      const campos=[id,vence,cfg.GRUPO_PADRAO,descricao,'',cfg.TIPO_PADRAO,centavos/100,'Pendente'];
      locais.push({id,origemId:parcId,chave,filaId:idFila,hash:obs.hashXml,campos,centavos});
    }
    if(!valida)continue;
    habilitadas++;
    totalElegiveis+=locais.length;
    for(const p of locais){
      const antigo=existentes.get(p.id);
      if(!antigo)novos.push(p);
      else {
        const d=antigo.v;
        const dia=finImportDia_(d[1]);
        if(dia!==finImportDia_(p.campos[1])||finImportCentavos_(d[6])!==p.centavos){
          bloqueados.push({nf:chave,parcela:p.id,motivo:'Parcela ja existente com vencimento/valor divergente; nao sobrescrita'});
        } else jaExistentes++;
      }
    }
  }
  // Se o lote precisa de mais vagas do que ha, abortar SEM escrever parcialmente.
  if(novos.length>livres.length)throw new Error('Fila sem capacidade para '+novos.length+' novas parcelas. Livres: '+livres.length+'.');
  const resultado={versao:'1.2',compatibilidade:'CEV3.1.4',modo:previa?'SOMENTE_PREVIA':'IMPORTAR',ambiente:cfg.AMBIENTE,
    origem:cfg.ORIGEM_PLANILHA_ID,destino:cfg.DESTINO_PLANILHA_ID,
    filasLidas:filas.length,nfsHabilitadas:habilitadas,parcelasElegiveis:totalElegiveis,
    novas:novos.length,jaExistentes,bloqueados,livres:livres.length,totalNaFila:existentes.size,
    exemplosNovos:novos.slice(0,10).map(x=>({id:x.id,vencimento:finImportDia_(x.campos[1]),valor:x.centavos/100}))};
  // Campos internos nao devem aparecer no Logger ou no retorno da previa.
  Object.defineProperty(resultado,'_novos',{value:novos,enumerable:false});
  Object.defineProperty(resultado,'_livres',{value:livres,enumerable:false});
  return resultado;
}
function finImportRegistrarLog_(ss,resultado) {
  try {
    let sh=ss.getSheetByName(FIN_IMPORT_DIARIA_TESTE.ABA_LOG);
    if(!sh){
      sh=ss.insertSheet(FIN_IMPORT_DIARIA_TESTE.ABA_LOG);
      sh.getRange(1,1,1,8).setValues([[
        'Execucao','Ambiente','Status','Filas lidas','Parcelas inseridas',
        'Ja existentes','Bloqueadas','Resumo pendencias'
      ]]);
      sh.setFrozenRows(1);
    }
    sh.appendRow([new Date(),resultado.ambiente,resultado.status,resultado.filasLidas,
      resultado.inseridas,resultado.jaExistentes,resultado.bloqueadas,
      JSON.stringify(resultado.motivos).slice(0,35000)]);
  }catch(err){Logger.log('Falha somente no log de importacao: '+String(err));}
}
