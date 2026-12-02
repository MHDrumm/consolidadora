/** Pedidos: fonte configurável, sincronização, F12 + aprovação/liberação F14. */
function ceCatalogo_(fonte) {
  const ss=SpreadsheetApp.openById(ceId_(fonte.montagem)),sh=ss.getSheetByName(CE_CONFIG.LAYOUT.cadastro);
  if (CE_CONFIG.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA') {
    const cfg=cePublicacaoConfiguracoes_(ss.getSheetByName('Configurações'));
    ceAssert_(ceCnpj_(cfg.cnpj)===ceCnpj_(fonte.cnpj) &&
      ceId_(cfg.idMontagem)===ss.getId() && ceId_(cfg.historico)===ceId_(fonte.historico) &&
      ceId_(cfg.consolidadora)===CE_CONFIG.PLANILHA_ID,'Cadastro da fonte diverge da montagem: '+fonte.nome);
  }
  ceAssert_(sh,'Cadastro ausente na montagem de '+fonte.nome);
  ceAssert_(sh.getLastRow()<=CE_CONFIG.MAX_LINHAS,'Cadastro excede limite.');
  const rows=sh.getDataRange().getDisplayValues(),h=rows.shift().map(ceNorm_);
  const cod=h.indexOf('COD FORNECEDOR'),um=h.indexOf('UNIDADE'),ativo=h.indexOf('ATIVO');
  ceAssert_(cod>=0&&um>=0&&ativo>=0,'Cadastro requer CÓD FORNECEDOR, UNIDADE e ATIVO.');
  const pares=new Set(); rows.forEach(r=>{if(!['NAO','INATIVO'].includes(ceNorm_(r[ativo]))&&ceTxt_(r[cod])&&ceTxt_(r[um]))pares.add(ceTxt_(r[cod])+'|'+ceNorm_(r[um]));});
  return pares;
}
function ceOriginaisItem_(r) {
  // Unidades dos registros legados podem ter sido gravadas como 'un', 'Un' etc.
  // Normalize ambas as pontas da comparação, sem afrouxar a verificação
  // de código, quantidade, produto, preço e demais campos originais.
  return ['id','lote','cnpj','aba','linha','codigoInterno','codigoHistorico','produto','cor','nomeCor','qtd','unidade','unPacote','preco','valor']
    .map(k => k === 'unidade' ? ceNorm_(r[k]) : (r[k] ?? ''));
}
function ceNumeroHistorico_(book,aba) {
  const meta=aba.getRange(CE_CONFIG.LAYOUT.numeroHistorico).getDisplayValues()[0];
  if(ceNorm_(meta[0]).replace(/[^A-Z0-9]/g,'')!=='NPEDIDO')return '';
  const numero=ceTxt_(meta[1]);if(!numero)return '';
  ceAssert_(/^[A-Za-z0-9][A-Za-z0-9_.\/-]{3,79}$/.test(numero),'Número da loja inválido.');
  const sh=book.getSheetByName(CE_CONFIG.LAYOUT.indice);ceAssert_(sh,'Índice do histórico ausente.');
  const n=sh.getLastRow()-CE_CONFIG.LAYOUT.indiceInicio+1;
  const values=n>0?sh.getRange(CE_CONFIG.LAYOUT.indiceInicio,1,n,1).getDisplayValues():[];
  ceAssert_(values.filter(r=>ceTxt_(r[0])===numero).length===1,'Número da loja ausente ou duplicado no Índice.');return numero;
}
/** Contrato de fechamento entre salvarPedido() na montagem e a importacao V3. */
function ceHistoricoLiberado_(estado,nome) {
  if(estado==='CEV3|HISTORICO|PREPARADO')return false;
  if(CE_CONFIG.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA')
    ceAssert_(estado==='CEV3|HISTORICO|CONCLUIDO',
      'Historico nao foi concluido pelo script de montagem: '+nome+'. Nao importar.');
  return true;
}
function ceSincronizar_(c) {
  const novosI=[],novosL=[],vinculos=[],vistos=new Map(),esperado=['COD','COD FORN','PRODUTO','COR','QUANTIDADE','UNIDADE','UN POR PACOTE','NOME COR','$ UN','$'];
  let fontes=0,existentes=0,historicosEmPreparacao=0;
  for(const f of c.fontes.lista.filter(r=>ceNorm_(r.ativo)==='SIM')) {
    const fornecedor=ceFornecedor_(c,f.cnpj,true);ceAssert_(ceTxt_(f.id)&&ceId_(f.historico)&&ceId_(f.montagem),'Fonte incompleta.');fontes++;
    ceAssert_(/^[A-Za-z0-9_-]+$/.test(ceTxt_(f.id)),'ID da fonte deve usar letras, números, hífen ou sublinhado.');
    const book=SpreadsheetApp.openById(ceId_(f.historico)),prefixo=ceTxt_(f.prefixo)||'Pedido_';
    const regex=new RegExp('^'+prefixo.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(\\d{4}-\\d{2}-\\d{2})_(\\d{2}-\\d{2}-\\d{2})$');
    const catalogo=ceCatalogo_(f);
    for(const sh of book.getSheets().filter(s=>s.getName().startsWith(prefixo))) {
      const nome=sh.getName(),match=nome.match(regex);ceAssert_(match,'Nome de histórico incompatível: '+nome);ceData_(match[1]);
      const estado=sh.getRange('U1').getDisplayValue();
      if(!ceHistoricoLiberado_(estado,nome)){historicosEmPreparacao++;continue;}
      ceAssert_(sh.getLastRow()<=CE_CONFIG.MAX_LINHAS,'Histórico excede limite.');if(sh.getLastRow()<2)continue;
      const raw=sh.getRange(1,1,sh.getLastRow(),10).getValues(),display=sh.getRange(1,1,sh.getLastRow(),10).getDisplayValues();
      ceAssert_(esperado.every((h,i)=>ceNorm_(display[0][i])===h),'Layout do histórico incompatível em '+nome);
      const lote=f.id+'|'+nome,lista=[];let semCod=0,semUM=0,atipica=0;
      for(let i=1;i<raw.length;i++) {
        const b=raw[i],d=display[i];if(!ceTxt_(d[0]))continue;ceNum_(b[4]);
        const cod=ceTxt_(d[1]),um=ceNorm_(d[5]),alertas=[];
        if(!cod){semCod++;alertas.push('SEM CÓDIGO HISTÓRICO');}if(!um){semUM++;alertas.push('SEM UNIDADE HISTÓRICA');}
        if(b[4]>CE_CONFIG.QTD_ATIPICA){atipica++;alertas.push('QUANTIDADE ATÍPICA');}
        if(!catalogo.has(cod+'|'+um))alertas.push('CONFERIR CÓDIGO/UNIDADE NO CADASTRO');
        const item={id:lote+'|'+(i+1),lote,fornecedor:ceTxt_(f.nome),cnpj:ceCnpj_(f.cnpj),aba:nome,linha:i+1,
          codigoInterno:ceTxt_(d[0]),codigoHistorico:cod,codigoSugerido:catalogo.has(cod+'|'+um)?cod:'',
          produto:ceTxt_(d[2]),cor:ceTxt_(d[3]),nomeCor:ceTxt_(d[7]),qtd:b[4],unidade:um,
          unPacote:typeof b[6]==='number'?b[6]:'',preco:typeof b[8]==='number'?b[8]:'',valor:typeof b[9]==='number'?b[9]:'',
          alertas:alertas.join(' | '),status:'PENDENTE CONFERÊNCIA'};
        lista.push(item);const old=c.itens.idx.get(item.id);
        if(old){ceMesmos_(ceOriginaisItem_(old),ceOriginaisItem_(item),'Histórico foi alterado após importação: '+item.id);existentes++;}
        else novosI.push(item);
      }
      if(!lista.length)continue;
      const numero=ceNumeroHistorico_(book,sh),lk=ceCnpj_(f.cnpj)+'|'+numero;
      if(numero){ceAssert_(!vistos.has(lk),'Número da loja repetido entre históricos.');vistos.set(lk,lote);}
      const obj={id:lote,fornecedor:ceTxt_(f.nome),cnpj:ceCnpj_(f.cnpj),aba:nome,data:match[1]+' '+match[2].replace(/-/g,':'),
        itens:lista.length,qtd:ceSomar_(lista,x=>x.qtd),semCodigo:semCod,semUnidade:semUM,atipica,divergente:0,
        status:'NÃO HOMOLOGADO',historico:ceId_(f.historico),origem:'HISTÓRICO DA MONTAGEM',obs:'Importação CEV3. Preparação; não autoriza operação.',
        numeroLoja:numero,vinculo:numero?'REFERÊNCIA IDENTIFICADA · NÃO HOMOLOGADO':''};
      const old=c.lotes.idx.get(lote);
      if(old){
        ceAssert_(ceCnpj_(old.cnpj)===obj.cnpj&&ceId_(old.historico)===obj.historico&&ceTxt_(old.aba)===nome&&Number(old.itens)===lista.length,'Lote existente diverge do histórico: '+lote);
        ceAssert_(!ceTxt_(old.numeroLoja)||old.numeroLoja===numero,'Número da loja mudou/desapareceu no histórico.');
        if(numero&&!old.numeroLoja)vinculos.push({old,numero});
      }else novosL.push(obj);
    }
    ceAssert_(fornecedor.cadastro,'Fornecedor não encontrado.');
  }
  novosI.forEach(r=>cePut_(c.itens,r));
  novosL.forEach(r=>cePut_(c.lotes,r));
  vinculos.forEach(({old,numero})=>{
    ceCell_(c.lotes,old,'numeroLoja',numero);
    ceCell_(c.lotes,old,'vinculo','REFERÊNCIA IDENTIFICADA · NÃO HOMOLOGADO');
  });
  return {fontesAtivas:fontes,itensNovos:novosI.length,lotesNovos:novosL.length,itensExistentes:existentes,historicosEmPreparacao,vinculosNovos:vinculos.length,homologacoes:0};
}
function cePedidoBase_(lote,item,linha) {
  return {id:item.id,lote:lote.id,fornecedor:linha.fornecedor,data:linha.data,linha:item.linha,
    codigo:linha.codigo,produto:linha.produto,qtd:linha.qtd,unidade:linha.unidade,status:ceEtiqueta_('APROVADO TESTE · CEV3','APROVADO · CEV3')};
}
function cePlanejarPedido_(c,dados) {
  const lote=c.lotes.idx.get(ceTxt_(dados.lote));ceAssert_(lote,'Lote não encontrado.');
  const revisao=c.revisoes.idx.get(lote.id);ceAssert_(!revisao||ceNorm_(revisao.decisao)!=='DESCARTAR','Lote descartado na revisão F12. Reabra a revisão antes de aprovar.');
  ceAssert_(!CE_CONFIG.LOTES_LEGADO_BLOQUEADOS.includes(lote.id),'Lote legado de testes bloqueado. Use um histórico novo para homologação.');
  const f=ceFornecedor_(c,lote.cnpj,true),op=ceOperador_(dados),cat=ceCatalogo_(f.fonte);
  ceAssert_(ceId_(lote.historico)===ceId_(f.fonte.historico),'Histórico do lote difere da fonte.');
  ceAssert_(ceTxt_(lote.numeroLoja),'Pedido sem número da loja vinculado ao histórico.');
  const oficial=ceTxt_(dados.oficial);ceAssert_(oficial,'Informe o pedido oficial do fornecedor.');
  const itens=c.itens.lista.filter(r=>r.lote===lote.id),entradas=dados.itens||[];
  ceAssert_(itens.length<=CE_CONFIG.MAX_ITENS_HOMOLOGACAO_PEDIDO,
    'Pedido excede o limite de '+CE_CONFIG.MAX_ITENS_HOMOLOGACAO_PEDIDO+' linhas para homologação.');
  ceAssert_(itens.length>0&&itens.length===Number(lote.itens)&&entradas.length===itens.length,
    'A revisão deve abranger exatamente todos os itens do lote.');
  const itensPorId=new Map(itens.map(item=>[item.id,item]));
  const ids=new Set();const linhas=entradas.map(e=>{
    ceAssert_(!ids.has(e.id),'Item repetido na revisão.');ids.add(e.id);const r=itensPorId.get(e.id);ceAssert_(r,'Item estranho ao lote.');
    ceAssert_(ceCnpj_(r.cnpj)===ceCnpj_(lote.cnpj),'CNPJ do item difere do lote.');
    const codigo=ceTxt_(e.codigo),unidade=ceNorm_(e.unidade),qtd=ceNum_(e.qtd,true),justificativa=ceTxt_(e.justificativa);
    ceAssert_(cat.has(codigo+'|'+unidade),'Código/unidade não ativos no cadastro: '+codigo+'/'+unidade);
    ceAssert_(CE_CONFIG.UNIDADES.includes(unidade),'Unidade não suportada.');
    const diferente=qtd===0||codigo!==ceTxt_(r.codigoHistorico)||unidade!==ceNorm_(r.unidade)||qtd!==r.qtd||qtd>CE_CONFIG.QTD_ATIPICA;
    ceAssert_(!diferente||(e.resolvido===true&&justificativa.length>=12),'Divergência, ausência ou quantidade atípica exige resolução expressa e justificativa: '+r.id);
    ceAssert_(ceTxt_(r.produto)&&Number.isInteger(r.linha)&&r.linha>=2,'Produto/linha histórica inválidos.');
    return {id:r.id,codigo,unidade,qtd,justificativa,resolvido:e.resolvido===true,
      fornecedor:ceTxt_(f.cadastro.id),produto:ceTxt_(r.produto)+(r.nomeCor?' / '+r.nomeCor:''),data:ceData_(ceTxt_(lote.data).slice(0,10)),originais:ceHash_(ceOriginaisItem_(r))};
  }).sort((a,b)=>a.id.localeCompare(b.id));
  const p={tipo:'PEDIDO',ambiente:CE_CONFIG.AMBIENTE,lote:lote.id,cnpj:ceCnpj_(lote.cnpj),numeroLoja:ceTxt_(lote.numeroLoja),oficial,
    responsavel:op.responsavel,documento:op.documento,linhas};
  ceJson_(p);return p;
}
function ceRegistroPedido_(c,lote,exigirCompleto) {
  const r=ceMeta_(lote.obs).registro;ceAssert_(r&&r.tipo==='PEDIDO'&&r.ambiente===CE_CONFIG.AMBIENTE,'Pedido ainda não aprovado pela fase 14 CEV3.');
  ceAssert_(r.hash===ceHash_(r.plano),'Registro de aprovação foi alterado.');
  ceAssert_(r.plano.lote===lote.id&&r.plano.cnpj===ceCnpj_(lote.cnpj),'Identidade da aprovação divergente.');
  if(exigirCompleto)ceAssert_(r.estado==='CONCLUIDO','Aprovação incompleta. Retome a operação.');
  return r;
}
function cePedidoGerenciado_(c,id) {
  const pedido=c.pedidos.idx.get(id),item=c.itens.idx.get(id);ceAssert_(pedido&&item,'Pedido operacional sem origem homologada CEV3.');
  const lote=c.lotes.idx.get(item.lote);ceAssert_(lote,'Lote do pedido não encontrado.');
  const reg=ceRegistroPedido_(c,lote,true),linha=reg.plano.linhas.find(x=>x.id===id);ceAssert_(linha,'Pedido fora do registro de homologação.');
  ceMesmos_(cePedidoCampos_(pedido),cePedidoCampos_(cePedidoBase_(lote,item,linha)),'Pedido operacional alterado após aprovação.');
  ceAssert_(ceHash_(ceOriginaisItem_(item))===linha.originais,'Origem alterada após aprovação.');
  ceAssert_(item.codigoConfirmado===linha.codigo&&item.unidadeConfirmada===linha.unidade&&item.qtdConfirmada===linha.qtd&&item.oficial===reg.plano.oficial,'Confirmações do item alteradas após aprovação.');
  ceFornecedor_(c,lote.cnpj,true);return {pedido,item,lote,reg,linha};
}
function cePedidoCampos_(p) {return CE_TABELAS.pedidos.keys.map(k=>p[k]);}
function ceAplicarPedido_(c,p,registro,projetar=true) {
  const lote=c.lotes.idx.get(p.lote);ceAssert_(lote,'Lote não encontrado na retomada.');
  const reg=registro||ceMeta_(lote.obs).registro||{versao:3,tipo:'PEDIDO',ambiente:CE_CONFIG.AMBIENTE,estado:'PREPARADO',plano:p,hash:ceHash_(p),data:ceAgora_()};
  ceAssert_(reg.hash===ceHash_(p)&&reg.ambiente===CE_CONFIG.AMBIENTE,'Registro de aprovação incompatível.');
  const cat=ceCatalogo_(ceFornecedor_(c,p.cnpj,true).fonte);
  p.linhas.forEach(l=>{
    const i=c.itens.idx.get(l.id);ceAssert_(i&&i.lote===p.lote&&ceHash_(ceOriginaisItem_(i))===l.originais,'Fonte mudou; retomada bloqueada.');
    ceAssert_(cat.has(l.codigo+'|'+l.unidade),'Cadastro mudou; aprovação requer revisão.');
    const old=c.pedidos.idx.get(l.id);if(old)ceMesmos_(cePedidoCampos_(old),cePedidoCampos_(cePedidoBase_(lote,i,l)),'Linha operacional anterior incompatível.');
  });
  const prior=ceMeta_(lote.obs).registro;
  if(prior)ceAssert_(prior.hash===reg.hash,'Lote já possui outra decisão registrada.');
  else ceCell_(c.lotes,lote,'obs',ceComMeta_(lote.obs,reg)); // registro durável antes de qualquer liberação
  p.linhas.forEach(l=>{
    const i=c.itens.idx.get(l.id);
    if(l.qtd>0)cePut_(c.pedidos,cePedidoBase_(lote,i,l));
    [['codigoConfirmado',l.codigo],['unidadeConfirmada',l.unidade],['qtdConfirmada',l.qtd],['oficial',p.oficial],['status',l.qtd===0?'ZERADO NA HOMOLOGAÇÃO · CEV3':ceEtiqueta_('HOMOLOGADO TESTE · CEV3','HOMOLOGADO · CEV3')]].forEach(([k,v])=>ceCell_(c.itens,i,k,v));
  });
  ceCell_(c.lotes,lote,'oficial',p.oficial);ceCell_(c.lotes,lote,'status',ceEtiqueta_('HOMOLOGADO TESTE · CEV3','HOMOLOGADO · CEV3'));
  reg.estado='CONCLUIDO';ceCell_(c.lotes,lote,'obs',ceComMeta_(lote.obs,reg));
  ceCell_(c.lotes,lote,'vinculo',ceDecisaoRevisaoPedido_(reg));
  if(projetar){ceAtualizarSaldos_(c);ceAtualizarTriagem_(c);}
  return {status:ceEtiqueta_('PEDIDO_HOMOLOGADO_E_LIBERADO_EM_TESTE','PEDIDO_HOMOLOGADO_E_LIBERADO'),lote:p.lote,itens:p.linhas.length,protocolo:reg.hash};
}
function ceTriagem_(c,lote) {
  const itens=c.itens.lista.filter(r=>r.lote===lote.id),rv=c.revisoes.idx.get(lote.id),motivos=[];
  if(CE_CONFIG.LOTES_LEGADO_BLOQUEADOS.includes(lote.id))motivos.push('LOTE LEGADO BLOQUEADO');
  try {ceFornecedor_(c,lote.cnpj,true);}catch(e){motivos.push(e.message);}
  if(itens.length!==Number(lote.itens)||!itens.length)motivos.push('CONTAGEM DE ITENS DIVERGENTE');
  if(!lote.numeroLoja)motivos.push('SEM NÚMERO DA LOJA');
  if(!rv||!rv.oficial||!rv.documento||!rv.responsavel)motivos.push('FALTA REVISÃO DOCUMENTAL');
  if(!rv||ceNorm_(rv.decisao)!=='SOLICITAR HOMOLOGACAO')motivos.push('REVISÃO NÃO SOLICITOU HOMOLOGAÇÃO');
  if(itens.some(i=>!i.codigoConfirmado||!i.unidadeConfirmada||!(typeof i.qtdConfirmada==='number'&&i.qtdConfirmada>0)||!rv||i.oficial!==rv.oficial))motivos.push('CONFIRMAÇÕES DOS ITENS PENDENTES');
  const reg=ceMeta_(lote.obs).registro;
  if(reg){ceRegistroPedido_(c,lote,false);return {lote:lote.id,itens:itens.length,status:reg.estado==='CONCLUIDO'?ceEtiqueta_('HOMOLOGADO TESTE · CEV3','HOMOLOGADO · CEV3'):'APROVAÇÃO INCOMPLETA',motivos:reg.estado==='CONCLUIDO'?[]:['RETOMAR APROVAÇÃO']};}
  return {lote:lote.id,itens:itens.length,status:reg?(reg.estado==='CONCLUIDO'?ceEtiqueta_('HOMOLOGADO TESTE · CEV3','HOMOLOGADO · CEV3'):'APROVAÇÃO INCOMPLETA'):motivos.length?'PENDENTE / BLOQUEADO':'PRONTO PARA ANÁLISE',motivos};
}
function ceDecisaoRevisaoPedido_(reg) {
  return reg&&reg.estado==='CONCLUIDO'?
    ceEtiqueta_('HOMOLOGADO TESTE · CEV3','HOMOLOGADO · CEV3'):
    reg?'SOLICITAR HOMOLOGAÇÃO':'PENDENTE';
}
function ceAtualizarTriagem_(c) {
  c.lotes.lista.forEach(l=>{
    const t=ceTriagem_(c,l),reg=ceMeta_(l.obs).registro,pl=reg&&reg.plano;
    let r=c.revisoes.idx.get(l.id);
    const homologado=!!(reg&&reg.estado==='CONCLUIDO');
    const decisao=ceDecisaoRevisaoPedido_(reg);
    if(homologado&&l.vinculo!==decisao)ceCell_(c.lotes,l,'vinculo',decisao);
    if(!r)r=cePut_(c.revisoes,{id:l.id,fornecedor:l.fornecedor,cnpj:l.cnpj,itens:t.itens,status:t.status,motivos:t.motivos.join('; '),oficial:pl?pl.oficial:'',documento:pl?pl.documento:'',decisao,responsavel:pl?pl.responsavel:'',data:l.data,qtd:l.qtd,semCodigo:l.semCodigo,semUnidade:l.semUnidade,atipica:l.atipica,divergente:l.divergente,statusOrigem:l.status,atualizado:ceAgora_()});
    else {
      if(pl){['oficial','documento','responsavel'].forEach(k=>ceCell_(c.revisoes,r,k,pl[k]));ceCell_(c.revisoes,r,'decisao',decisao);}
      [['status',t.status],['motivos',t.motivos.join('; ')],['statusOrigem',l.status],['atualizado',ceAgora_()]].forEach(([k,v])=>ceCell_(c.revisoes,r,k,v));
    }
  });
}

/** Ciclo periódico de preparação. As três etapas compartilham o lock. */
function f135SincronizacaoAgendada() {
  ceGatilhoPermitido_(CE_CONFIG);
  return ceLock_(()=>{
    ceSS_();
    const lab=CE_CONFIG.PERFIL_INSTALACAO==='LAB';
    function etapa(nome,ativa,executar) {
      if(!ativa)return {resultado:'DESATIVADO'};
      try {
        const resultado=executar(ceContexto_());
        SpreadsheetApp.flush();
        return resultado;
      }catch(e){
        const motivo=String(e&&e.message||e);
        Logger.log('CEV3 F135 '+nome+' bloqueado: '+motivo);
        return {resultado:'BLOQUEADO',motivo};
      }
    }
    const pedidos=etapa('historicos',lab||CE_CONFIG.SINCRONIZAR_HISTORICOS_AUTOMATICO===true,
      ceSincronizar_);
    const xmlsAuto=etapa('XML',CE_CONFIG.IMPORTAR_XMLS_AUTOMATICO===true,
      ceImportarXmlsAutomaticamente_);
    const saldosFG=etapa('saldos F/G',lab?CE_CONFIG.SINCRONIZAR_SALDOS_LAB_AUTOMATICO===true:
      CE_CONFIG.SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO===true,
      lab?ceSaldosLabSincronizarAutomaticamente_:ceSaldosAssistidosSincronizarAutomaticamente_);
    const resultado={...pedidos,pedidos,versao:CE_CONFIG.VERSAO,ambiente:CE_CONFIG.AMBIENTE,
      dadosDeTeste:CE_CONFIG.MODO_TESTES_LIVRES===true||CE_CONFIG.AMBIENTE==='TESTE',
      xmlsAuto,xmlsImportadosPeloGatilho:xmlsAuto.nfsNovas||0,
      saldosFG,saldosLab:saldosFG,publicacaoComercial:false};
    Logger.log(JSON.stringify(resultado));
    return resultado;
  });
}

/**
 * Sincroniza manualmente apenas pedidos ja salvos no historico do fornecedor.
 * Na producao assistida nao importa XML, nao sincroniza F/G e nao cria gatilhos.
 */
function ceSincronizarHistoricosManualV3(confirmado) {
  ceAssert_(confirmado===true,'Confirme a sincronizacao manual dos historicos.');
  return ceLock_(()=>{
    ceAssert_(CE_CONFIG.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA',
      'Sincronizacao manual de pedidos indisponivel neste perfil.');
    const modo='MANUAL_PRODUCAO_ASSISTIDA';
    const resultado=ceSincronizar_(ceContexto_());
    Logger.log(JSON.stringify({modo,...resultado}));
    return {modo,ambiente:CE_CONFIG.AMBIENTE,...resultado,dadosExternosAlterados:0};
  });
}

function instalarSincronizacaoAutomaticaF13_5() {
  ceGatilhoPermitido_(CE_CONFIG);
  return ceLock_(()=>{ceSS_();const gatilhos=ScriptApp.getProjectTriggers(),legados=['sincronizarHistoricoPedidosV2','sincronizarVinculosPedidosF13','importarPedidosHistoricos'];
    ceAssert_(!gatilhos.some(t=>legados.includes(t.getHandlerFunction())),'Remova os gatilhos diretos antigos antes de instalar.');
    const atuais=gatilhos.filter(t=>t.getHandlerFunction()==='f135SincronizacaoAgendada');ceAssert_(atuais.length<=1,'Gatilhos duplicados.');
    if(!atuais.length)ScriptApp.newTrigger('f135SincronizacaoAgendada').timeBased().everyMinutes(CE_CONFIG.INTERVALO_MINUTOS).create();
    return {gatilhos:1,intervaloConfigurado:CE_CONFIG.INTERVALO_MINUTOS};});
}
function desinstalarSincronizacaoAutomaticaF13_5() {return ceLock_(()=>{ceSS_();const ts=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='f135SincronizacaoAgendada');ts.forEach(t=>ScriptApp.deleteTrigger(t));return {removidos:ts.length};});}
