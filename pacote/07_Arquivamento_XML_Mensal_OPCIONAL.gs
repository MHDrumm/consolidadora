/**
 * MODULO OPCIONAL - ARQUIVAMENTO MENSAL XML
 * V3.0.5 LAB - nao altera o gatilho f135SincronizacaoAgendada.
 *
 * Requer os modulos 01/03 da Consolidadora V3, inclusive ceContexto_,
 * ceLerXml_, ceMeta_, ceHash_, ceLock_, ceAssert_.
 * A prévia não cria pastas nem move arquivos.
 */
const CE_ARQUIVAMENTO_XML = Object.freeze({
  HABILITADO: true, // O gatilho só é instalado por comando explícito.
  RAIZ_ID: '19bTKlyYiWpedZvyq4ufA4Ou1-BZpNPck', // XML Recebidos
  ENTRADA_ID: '1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF', // Entrada
  FUSO: 'America/Sao_Paulo',
  MAX_INSPECIONAR: 120,
  MAX_MOVER: 30,
  MAX_ARQUIVADOS_INSPECIONAR_POR_MES: 350,
  DIA_MENSAL: 1,
  HORA_MENSAL: 3
});
const CE_ARQ_MESES = Object.freeze([
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'
]);

function ceArqXmlDadosDeTeste_() {
  return CE_CONFIG.AMBIENTE==='TESTE'||CE_CONFIG.MODO_TESTES_LIVRES===true;
}
function ceArqXmlAutomaticoPermitido_() {
  return CE_ARQUIVAMENTO_XML.HABILITADO===true&&
    (ceArqXmlDadosDeTeste_()||CE_CONFIG.ARQUIVAR_XMLS_AUTOMATICO===true);
}
function ceArqXmlGuarda_() {
  ceAssert_((CE_CONFIG.AMBIENTE === 'TESTE'&&
      CE_CONFIG.PLANILHA_ID === CE_ISOLAMENTO.LAB_PLANILHA||
      CE_CONFIG.AMBIENTE === 'PRODUCAO'&&
      CE_CONFIG.PERFIL_INSTALACAO === 'PRODUCAO_ASSISTIDA'&&
      CE_CONFIG.PLANILHA_ID === CE_ISOLAMENTO.PRODUCAO_ASSISTIDA_PLANILHA)&&
    CE_CONFIG.PASTA_XML_ID === CE_ARQUIVAMENTO_XML.ENTRADA_ID &&
    CE_CONFIG.PUBLICAR_SALDOS === false,
    'Arquivamento exige LAB ou produção assistida e pastas autorizadas.');
  const raiz = DriveApp.getFolderById(CE_ARQUIVAMENTO_XML.RAIZ_ID);
  const entrada = DriveApp.getFolderById(CE_ARQUIVAMENTO_XML.ENTRADA_ID);
  const pais = entrada.getParents(), ids = [];
  while (pais.hasNext()) ids.push(pais.next().getId());
  ceAssert_(ids.length === 1 && ids[0] === raiz.getId(),
    'Pasta Entrada nao esta diretamente dentro da raiz XML Recebidos.');
  return {raiz, entrada};
}

function ceArqXmlPastaUnica_(pai, nome, criar) {
  const it = pai.getFoldersByName(nome), encontrados = [];
  while (it.hasNext()) encontrados.push(it.next());
  ceAssert_(encontrados.length <= 1,
    'Pastas duplicadas: ' + nome + ' sob ' + pai.getName() +
    '. Resolver manualmente antes de arquivar.');
  return encontrados[0] || (criar ? pai.createFolder(nome) : null);
}

function ceArqXmlPastaDestino_(raiz, ano, mes, criar) {
  const pastaAno = ceArqXmlPastaUnica_(raiz, ano, criar);
  if (!pastaAno) return null;
  const mesNome = mes + ' - ' + CE_ARQ_MESES[Number(mes)-1];
  return ceArqXmlPastaUnica_(pastaAno, mesNome, criar);
}

/** SHA-256 dos bytes originais do XML, nao apenas dos campos fiscais. */
function ceArqXmlSha256_(blob) {
  const digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,blob.getBytes());
  return digest.map(b=>(b&255).toString(16).padStart(2,'0')).join('');
}

/**
 * Nunca remove duplicatas. Compara TODOS os arquivos com mesmo nome no
 * destino: se um unico deles divergir, trata como conflito de conteudo.
 */
function ceArqXmlPastaDuplicados_(raiz,ano,mes,criar) {
  const pastaDup=ceArqXmlPastaUnica_(raiz,'Duplicados',criar);
  return pastaDup?ceArqXmlPastaDestino_(pastaDup,ano,mes,criar):null;
}

function ceArqXmlChaveNfeTexto_(texto) {
  const t=String(texto||'');
  return (t.match(/<infNFe\b[^>]*\bId\s*=\s*["']NFe(\d{44})["']/)||[])[1]||
    (t.match(/<chNFe>\s*(\d{44})\s*<\/chNFe>/)||[])[1]||'';
}

/** 
 * Indexa o mes uma vez por previa/execucao: evita reler cada XML historico
 * para cada documento de Entrada. Inclui nomes, SHA e chave fiscal.
 * Nao cria pastas e nunca altera o XML historico.
 */
function ceArqXmlIndiceDestino_(pasta,cache) {
  if(!pasta)return {arquivos:[]};
  const id=pasta.getId();
  if(cache&&cache.has(id))return cache.get(id);
  const it=pasta.getFiles(),arquivos=[];
  let lidos=0;
  while(it.hasNext()) {
    const arq=it.next();lidos++;
    ceAssert_(lidos<=CE_ARQUIVAMENTO_XML.MAX_ARQUIVADOS_INSPECIONAR_POR_MES,
      'Pasta historica excedeu o limite de inspecao; revisar capacidade.');
    if(!/\.xml$/i.test(arq.getName()))continue;
    const blob=arq.getBlob();
    arquivos.push({id:arq.getId(),nome:arq.getName(),
      sha256:ceArqXmlSha256_(blob),
      chave:ceArqXmlChaveNfeTexto_(blob.getDataAsString('UTF-8'))});
  }
  const indice={arquivos};
  if(cache)cache.set(id,indice);
  return indice;
}

/**
 * Identifica duplicatas por bytes INDEPENDENTE DO NOME.
 * NFe modelo 55 com mesma chave e hash divergente vira conflito,
 * inclusive se foi renomeada. Nome igual com bytes diferentes bloqueia.
 */
function ceArqXmlCompararDestino_(pasta,nome,shaOrigem,chave,cache) {
  const indice=ceArqXmlIndiceDestino_(pasta,cache);
  const encontrados=indice.arquivos.filter(a=>a.nome===nome||
    a.sha256===shaOrigem||(chave&&a.chave===chave));
  const identicos=encontrados.filter(a=>a.sha256===shaOrigem).length;
  const divergentes=encontrados.length-identicos;
  return {situacao:divergentes?'CONFLITO_CONTEUDO':
    encontrados.length?'DUPLICADO_IDENTICO':'APTO',
    copiasDestino:encontrados.length,identicos,divergentes,
    nomeDiferente:encontrados.some(a=>a.nome!==nome)};
}

function ceArqXmlContarSituacoes_(analises) {
  const porSituacao={};
  analises.forEach(a=>{
    porSituacao[a.situacao]=(porSituacao[a.situacao]||0)+1;
  });
  return porSituacao;
}

function ceArqXmlAnalisarArquivo_(c,f,raiz,competenciaAtual,cache) {
  const nome=f.getName(),id=f.getId(),base={id,nome};
  if(!/\.xml$/i.test(nome))return Object.assign(base,{situacao:'IGNORADO_NAO_XML'});
  try {
    const blob=f.getBlob(),doc=ceLerXml_(blob.getDataAsString('UTF-8'),nome);
    const nf=c.nfs.idx.get(doc.nf.chave),meta=nf&&ceMeta_(nf.status).registro;
    if(!nf||!meta||meta.tipo!=='NF'||meta.ambiente!==CE_CONFIG.AMBIENTE||
      !meta.xml||meta.xml.estado!=='CONCLUIDO')
      return Object.assign(base,{situacao:'AGUARDANDO_IMPORTACAO'});
    if(!ceArqXmlDadosDeTeste_()&&(doc.simulado!==false||meta.simulado===true||
      meta.dadosDeTeste!==false||meta.xml.origem==='SIMULACAO_XML_CEV3'))
      return Object.assign(base,{situacao:'BLOQUEADO',motivo:'Importação fiscal de produção não comprovada.'});
    ceAssert_(nf.arquivo===nome&&nf.chave===doc.nf.chave&&
      meta.xml.hash===doc.docHash&&nf.hash===doc.nf.hash,
      'Arquivo nao corresponde ao XML importado; manter na Entrada.');
    const comp=doc.nf.data.slice(0,7);
    ceAssert_(/^\d{4}-\d{2}$/.test(comp)&&
      Number(comp.slice(5))>=1&&Number(comp.slice(5))<=12,
      'Competencia fiscal invalida.');
    const [ano,mes]=comp.split('-');
    const nomeMes=mes+' - '+CE_ARQ_MESES[Number(mes)-1];
    const destinoHistorico=ano+'/'+nomeMes;
    const destinoDuplicado='Duplicados/'+ano+'/'+nomeMes;
    if(comp>=competenciaAtual)
      return Object.assign(base,{situacao:'MES_ABERTO',
        competencia:comp,destino:destinoHistorico});
    const pastaHistorica=ceArqXmlPastaDestino_(raiz,ano,mes,false);
    const sha256=ceArqXmlSha256_(blob);
    const confronto=ceArqXmlCompararDestino_(
      pastaHistorica,nome,sha256,doc.nf.chave,cache);
    const detalhes={chave:doc.nf.chave,docHash:doc.docHash,sha256,
      competencia:comp,destino:destinoHistorico,destinoHistorico,
      modificado:f.getLastUpdated().getTime(),
      copiasDestino:confronto.copiasDestino,identicos:confronto.identicos,
      divergentes:confronto.divergentes,nomeDiferente:confronto.nomeDiferente};
    if(confronto.situacao==='CONFLITO_CONTEUDO')
      return Object.assign(base,detalhes,{situacao:'CONFLITO_CONTEUDO',
        motivo:'Mesmo nome ou chave NF-e no historico, mas conteudo diferente.'});
    if(confronto.situacao==='DUPLICADO_IDENTICO') {
      // A pasta Duplicados e sua arvore somente serao criadas na execucao.
      const pastaDup=ceArqXmlPastaDuplicados_(raiz,ano,mes,false);
      const anterior=ceArqXmlCompararDestino_(
        pastaDup,nome,sha256,doc.nf.chave,cache);
      if(anterior.situacao!=='APTO')
        return Object.assign(base,detalhes,{situacao:'BLOQUEADO_DUPLICADOS',
          destino:destinoDuplicado,
          motivo:'Arquivo igual ou conflitante ja existe em Duplicados; revisar manualmente.'});
      return Object.assign(base,detalhes,{situacao:'DUPLICADO_IDENTICO',
        destino:destinoDuplicado,
        motivo:'Existe NF identica no historico; mover copia para Duplicados.'});
    }
    return Object.assign(base,detalhes,{situacao:'APTO'});
  } catch(e) {
    return Object.assign(base,{situacao:'BLOQUEADO',
      motivo:String(e.message||e).slice(0,240)});
  }
}

function ceArqXmlPlano_(c, agora) {
  const pastas = ceArqXmlGuarda_();
  const competenciaAtual = Utilities.formatDate(agora, CE_ARQUIVAMENTO_XML.FUSO, 'yyyy-MM');
  const it = pastas.entrada.getFiles(), analises=[],cache=new Map();
  let vistos=0, maisArquivos=false;
  while (it.hasNext()) {
    if (vistos >= CE_ARQUIVAMENTO_XML.MAX_INSPECIONAR) {maisArquivos=true; break;}
    const f=it.next(); vistos++;
    analises.push(ceArqXmlAnalisarArquivo_(c, f, pastas.raiz, competenciaAtual,cache));
  }
  analises.sort((a,b)=>a.nome.localeCompare(b.nome)||a.id.localeCompare(b.id));
  const aptos=analises.filter(a=>a.situacao==='APTO');
  const duplicados=analises.filter(a=>a.situacao==='DUPLICADO_IDENTICO');
  const candidatos=analises.filter(a=>a.situacao==='APTO'||a.situacao==='DUPLICADO_IDENTICO');
  const lote=candidatos.slice(0,CE_ARQUIVAMENTO_XML.MAX_MOVER);
  const token=ceHash_([CE_CONFIG.AMBIENTE,competenciaAtual,pastas.entrada.getId(),
    analises.map(a=>[a.id,a.nome,a.situacao,a.docHash||'',a.sha256||'',a.modificado||'',a.destino||'',a.copiasDestino||0,a.nomeDiferente||false,a.motivo||''])]);
  return {ambiente:CE_CONFIG.AMBIENTE,dadosDeTeste:ceArqXmlDadosDeTeste_(),modo:'PREVIA_SEM_MOVIMENTACAO',
    competenciaAtual, origem:pastas.entrada.getId(), raiz:pastas.raiz.getId(),
    habilitado:CE_ARQUIVAMENTO_XML.HABILITADO, inspecionados:vistos,
    maisArquivos, aptos:aptos.length,duplicadosParaArquivar:duplicados.length,
    candidatos:candidatos.length,planejados:lote.length,
    restantes:candidatos.length-lote.length,token,lote,analises};
}

function previaArquivamentoXmlMensalV3() {
  return ceLock_(()=>{
    const plano=ceArqXmlPlano_(ceContexto_(),new Date());
    const porSituacao=ceArqXmlContarSituacoes_(plano.analises);
    // O Apps Script nao exibe automaticamente o retorno da funcao no
    // registro de execucao. Publicamos um resumo e o detalhe por arquivo.
    // Apenas leitura: nenhuma pasta e criada e nenhum XML e movido.
    Logger.log(JSON.stringify({
      etapa:'PREVIA_ARQUIVAMENTO_XML_MENSAL_V3',
      ambiente:plano.ambiente,modo:plano.modo,
      competenciaAtual:plano.competenciaAtual,
      raiz:plano.raiz,entrada:plano.origem,
      inspecionados:plano.inspecionados,
      porSituacao,aptos:plano.aptos,
      duplicadosParaArquivar:plano.duplicadosParaArquivar,
      candidatos:plano.candidatos,planejados:plano.planejados,
      duplicadosIdenticos:porSituacao.DUPLICADO_IDENTICO||0,
      conflitosConteudo:porSituacao.CONFLITO_CONTEUDO||0,
      aguardandoImportacao:porSituacao.AGUARDANDO_IMPORTACAO||0,
      mesAberto:porSituacao.MES_ABERTO||0,
      bloqueadosValidacao:porSituacao.BLOQUEADO||0,
      restantes:plano.restantes,maisArquivos:plano.maisArquivos,
      habilitado:plano.habilitado,
      token:plano.token,
      pastasCriadas:0,arquivosMovidos:0,dadosAlterados:0
    },null,2));
    plano.analises.forEach(a=>Logger.log(JSON.stringify({
      arquivo:a.nome,situacao:a.situacao,
      destino:a.destino||'',sha256:a.sha256||'',
      copiasDestino:a.copiasDestino||0,nomeDiferente:!!a.nomeDiferente,
      identicos:a.identicos||0,divergentes:a.divergentes||0,
      motivo:a.motivo||''
    })));
    return plano;
  });
}

/**
 * Relatorio final de cada fechamento: inclui os movimentados, os duplicados
 * identicos, conflitos de conteudo e tudo que continuou na Entrada.
 * Nao remove copias nem altera dados da Consolidadora.
 */
function ceArqXmlRelatorioMensal_(plano,movidos,bloqueados,automatico) {
  const porSituacao=ceArqXmlContarSituacoes_(plano.analises);
  const movidosIds=new Set(movidos.map(x=>x.id));
  const duplicadosMovidos=movidos.filter(x=>x.tipo==='DUPLICADO_ARQUIVADO').length;
  const falhas=new Map(bloqueados.map(x=>[x.id,x.motivo]));
  const pendentes=plano.analises.filter(a=>!movidosIds.has(a.id));
  const resumo={
    etapa:'RELATORIO_ARQUIVAMENTO_XML_MENSAL_V3',
    ambiente:CE_CONFIG.AMBIENTE,dadosDeTeste:ceArqXmlDadosDeTeste_(),modo:automatico?'GATILHO_MENSAL':'CONFIRMACAO_MANUAL',
    competenciaAtual:plano.competenciaAtual,
    entrada:plano.origem,raiz:plano.raiz,
    inspecionados:plano.inspecionados,porSituacao,
    aptosNaPrevia:plano.aptos,
    arquivosMovidos:movidos.length,
    duplicadosMovidos,
    arquivosCanonicosMovidos:movidos.length-duplicadosMovidos,
    duplicadosIdenticos:porSituacao.DUPLICADO_IDENTICO||0,
    conflitosConteudo:porSituacao.CONFLITO_CONTEUDO||0,
    bloqueadosValidacao:porSituacao.BLOQUEADO||0,
    bloqueadosExecucao:bloqueados.length,
    aguardandoImportacao:porSituacao.AGUARDANDO_IMPORTACAO||0,
    mesAberto:porSituacao.MES_ABERTO||0,
    pendentesNaEntradaInspecionados:pendentes.length,
    aptosAindaPendentes:plano.candidatos-movidos.length,
    maisArquivosNaoInspecionados:plano.maisArquivos,
    dadosConsolidadoraAlterados:0,
    arquivosExcluidos:0,publicacaoComercial:false
  };
  Logger.log(JSON.stringify(resumo,null,2));
  plano.analises.forEach(a=>{
    const situacao=movidosIds.has(a.id)?
      (a.situacao==='DUPLICADO_IDENTICO'?'DUPLICADO_ARQUIVADO':'ARQUIVADO'):
      falhas.has(a.id)?'BLOQUEADO_EXECUCAO':
      a.situacao==='APTO'?'APTO_PENDENTE':a.situacao;
    Logger.log(JSON.stringify({arquivo:a.nome,id:a.id,situacao,
      destino:a.destino||'',sha256:a.sha256||'',nomeDiferente:!!a.nomeDiferente,
      copiasDestino:a.copiasDestino||0,motivo:falhas.get(a.id)||a.motivo||''}));
  });
  return resumo;
}

/** Segunda conferencia antes de mover; jamais toma o lugar do importador. */
function ceArqXmlExecutar_(plano,automatico) {
  ceAssert_(CE_ARQUIVAMENTO_XML.HABILITADO===true,
    'Modulo opcional desligado. Nenhum arquivo foi movido.');
  const pastas=ceArqXmlGuarda_(),c=ceContexto_();
  const movidos=[],bloqueados=[],cache=new Map();
  for(const item of plano.lote) {
    try {
      const f=DriveApp.getFileById(item.id);
      const parent=f.getParents(),ids=[];
      while(parent.hasNext())ids.push(parent.next().getId());
      ceAssert_(ids.length===1&&ids[0]===pastas.entrada.getId(),
        'Arquivo nao esta mais na Entrada.');
      const revisao=ceArqXmlAnalisarArquivo_(c,f,pastas.raiz,plano.competenciaAtual,cache);
      ceAssert_(revisao.situacao===item.situacao&&
        revisao.docHash===item.docHash&&revisao.sha256===item.sha256&&
        revisao.modificado===item.modificado&&revisao.destino===item.destino,
        'XML mudou desde a previa; nao mover.');
      const [ano,mes]=item.competencia.split('-');
      const duplicado=item.situacao==='DUPLICADO_IDENTICO';
      // Nenhuma copia pode ser movida sem a NF canonica intacta no historico.
      const historico=ceArqXmlPastaDestino_(pastas.raiz,ano,mes,false);
      const validacao=ceArqXmlCompararDestino_(historico,item.nome,
        item.sha256,item.chave,new Map());
      ceAssert_(validacao.situacao===(duplicado?'DUPLICADO_IDENTICO':'APTO'),
        'Historico mudou desde a previa; arquivamento suspenso.');
      const pasta=duplicado?
        ceArqXmlPastaDuplicados_(pastas.raiz,ano,mes,true):
        ceArqXmlPastaDestino_(pastas.raiz,ano,mes,true);
      const conferencia=ceArqXmlCompararDestino_(pasta,item.nome,item.sha256,
        item.chave,new Map());
      ceAssert_(conferencia.situacao==='APTO',
        'Destino passou a conter duplicata ou conflito; nao mover.');
      f.moveTo(pasta);
      const novos=f.getParents(),paisNovos=[];
      while(novos.hasNext())paisNovos.push(novos.next().getId());
      ceAssert_(paisNovos.length===1&&paisNovos[0]===pasta.getId(),
        'Movimentacao nao confirmada no Drive.');
      movidos.push({id:item.id,nome:item.nome,destino:item.destino,
        tipo:duplicado?'DUPLICADO_ARQUIVADO':'ARQUIVADO',sha256:item.sha256});
      cache.clear();
    } catch(e) {
      const motivo=String(e.message||e).slice(0,240);
      bloqueados.push({id:item.id,nome:item.nome,motivo});
      Logger.log('CEV3 arquivamento bloqueado: '+JSON.stringify({id:item.id,motivo}));
    }
  }
  const relatorio=ceArqXmlRelatorioMensal_(plano,movidos,bloqueados,automatico);
  return {ambiente:CE_CONFIG.AMBIENTE,dadosDeTeste:ceArqXmlDadosDeTeste_(),origem:automatico?'GATILHO_MENSAL':'CONFIRMACAO_MANUAL',
    movidos,bloqueados,quantidade:movidos.length,
    restantes:plano.candidatos-movidos.length,maisArquivos:plano.maisArquivos,
    relatorio,publicacaoComercial:false};
}

function confirmarArquivamentoXmlMensalV3(req) {
  return ceLock_(()=>{
    const p=ceArqXmlPlano_(ceContexto_(),new Date());
    ceAssert_(req && req.confirmado===true && req.token===p.token,
      'Previa mudou; confira novamente antes de mover arquivos.');
    return ceArqXmlExecutar_(p,false);
  });
}

/** Gatilho independente, mensal. Instalacao propositalmente NAO automatica. */
function arquivarXmlsMensalmenteV3() {
  return ceLock_(()=>{
    const dia=Utilities.formatDate(new Date(),CE_ARQUIVAMENTO_XML.FUSO,'d');
    if (Number(dia)!==CE_ARQUIVAMENTO_XML.DIA_MENSAL) return {resultado:'FORA_DO_DIA_MENSAL',movidos:0};
    if (!ceArqXmlAutomaticoPermitido_())
      return {resultado:'DESATIVADO',movidos:0,ambiente:CE_CONFIG.AMBIENTE};
    const p=ceArqXmlPlano_(ceContexto_(),new Date());
    const resultado=ceArqXmlExecutar_(p,true);
    Logger.log(JSON.stringify(resultado));
    return resultado;
  });
}

function instalarGatilhoArquivamentoXmlMensalV3() {
  ceAssert_(ceArqXmlAutomaticoPermitido_(),'Habilite o arquivamento mensal na configuração.');
  return ceLock_(()=>{
    ceSS_();
    ceArqXmlGuarda_();
    const atual=ScriptApp.getProjectTriggers().filter(t=>
      t.getHandlerFunction()==='arquivarXmlsMensalmenteV3');
    ceAssert_(atual.length<=1,'Gatilhos mensais duplicados.');
    if(!atual.length)
      ScriptApp.newTrigger('arquivarXmlsMensalmenteV3')
        .timeBased().onMonthDay(CE_ARQUIVAMENTO_XML.DIA_MENSAL)
        .atHour(CE_ARQUIVAMENTO_XML.HORA_MENSAL)
        .inTimezone(CE_ARQUIVAMENTO_XML.FUSO).create();
    const resultado={gatilhos:1,intervalo:'DIA 1 - MENSAL',ambiente:CE_CONFIG.AMBIENTE,
      dadosDeTeste:ceArqXmlDadosDeTeste_()};
    Logger.log(JSON.stringify(resultado));
    return resultado;
  });
}
function desinstalarGatilhoArquivamentoXmlMensalV3() {
  const ts=ScriptApp.getProjectTriggers().filter(t=>
    t.getHandlerFunction()==='arquivarXmlsMensalmenteV3');
  ts.forEach(t=>ScriptApp.deleteTrigger(t));
  return {removidos:ts.length};
}
