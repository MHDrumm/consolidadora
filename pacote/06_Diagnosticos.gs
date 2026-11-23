/** Auditoria somente leitura; testes em memória, sem criar abas ou dados LAB. */
function diagnosticarConsolidadoraV3() {
  const c=ceContexto_(),erros=[],avisos=[],incompletas=[];
  function verificar(rotulo,fn){try{fn();}catch(e){erros.push(rotulo+': '+e.message);}}
  c.fontes.lista.filter(f=>ceNorm_(f.ativo)==='SIM').forEach(f=>verificar('Fonte '+f.id,()=>ceFornecedor_(c,f.cnpj,true)));
  c.lotes.lista.forEach(l=>verificar('Lote '+l.id,()=>{
    const reg=ceMeta_(l.obs).registro;if(!reg)return;
    ceRegistroPedido_(c,l,false);if(reg.estado!=='CONCLUIDO')incompletas.push({tipo:'PEDIDO',id:l.id});
  }));
  c.pedidos.lista.forEach(p=>{
    if(!ceStatus_(p.status)){avisos.push('Pedido legado sem aprovação CEV3: '+p.id);return;}
    verificar('Pedido '+p.id,()=>{const i=c.itens.idx.get(p.id),l=i&&c.lotes.idx.get(i.lote),reg=l&&ceMeta_(l.obs).registro;
      if(reg&&reg.estado==='PREPARADO')return;cePedidoGerenciado_(c,p.id);const saldo=ceSaldoPedido_(c,p.id),s=c.saldos.idx.get(p.id);
      ceAssert_(s,'Projeção de saldo ausente. Use Retomar operações.');ceMesmos_(CE_TABELAS.saldos.keys.map(k=>s[k]),CE_TABELAS.saldos.keys.map(k=>saldo[k]),'Projeção diverge do livro de movimentos.');});
  });
  c.nfs.lista.forEach(n=>verificar('NF '+n.numero,()=>{
    const r=ceMeta_(n.status).registro;if(!r){avisos.push('NF legada: reimportar XML para operar '+n.numero);return;}
    if(r.xml.estado!=='CONCLUIDO'){incompletas.push({tipo:'XML',id:n.chave});return;}
    ceRegistroNf_(c,n.chave,false);
    ceFinanceiroElegivel_(c,n.chave);
    if(!c.fila.idx.has('CEV3|'+CE_CONFIG.AMBIENTE+'|FIN|'+n.chave))
      incompletas.push({tipo:'FILA_FINANCEIRA',id:n.chave});
    if(r.faturamento&&r.faturamento.estado!=='CONCLUIDO')incompletas.push({tipo:'FATURAMENTO',id:n.chave});
  }));
  c.movimentos.lista.filter(m=>ceTxt_(m.id).startsWith('CEV3|')).forEach(m=>verificar('Movimento '+m.id,()=>ceVerificarMovimento_(c,m)));
  c.recebimentos.lista.filter(r=>ceTxt_(r.id).startsWith('CEV3|')).forEach(r=>verificar('Recebimento '+r.id,()=>{
    const reg=ceRecRegistro_(r);if(reg.estado!=='CONCLUIDO')incompletas.push({tipo:'RECEBIMENTO',id:r.id});
    else reg.plano.linhas.forEach(l=>ceAssert_(c.movimentos.idx.has(ceMovId_('REC',r.id,l.item,l.pedido)),'REC esperado está ausente.'));
  }));
  c.fila.lista.filter(f=>ceTxt_(f.id).startsWith('CEV3|')).forEach(f=>verificar('Financeiro '+f.numero,()=>{
    const e=ceFinanceiroElegivel_(c,f.chave);
    const meta=JSON.parse(f.obs);
    ceAssert_(meta.hashXml===e.n.nf.hash,'Fila financeira com referência XML divergente.');
    ceAssert_(f.destino==='LEITURA NA ORIGEM'&&
      f.status===ceStatusFilaFinanceira_(e),'Estado financeiro indevido.');
    ceAssert_(f.total===e.n.nf.total&&f.produtos===e.n.nf.produtos&&f.parcelas===e.parcelas.length,'Valores da fila alterados.');
    ceAssert_(f.vencimentos===e.parcelas.map(p=>p.parcela+' '+p.vencimento+' R$ '+p.valor.toFixed(2)).join(' | '),
      'Parcelas/vencimentos da fila divergem do XML.');
  }));
  const ts=ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction()),agendados=ts.filter(x=>x==='f135SincronizacaoAgendada').length;

  const esperados=CE_CONFIG.AUTORIZAR_GATILHO===true?1:0,
    instalacaoReal=CE_CONFIG.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA',
    livre=CE_CONFIG.MODO_TESTES_LIVRES===true,
    mensalPermitido=typeof arquivarXmlsMensalmenteV3==='function'&&
      (CE_CONFIG.ARQUIVAR_XMLS_AUTOMATICO===true||livre||CE_CONFIG.PERFIL_INSTALACAO==='LAB');
  if(agendados!==esperados)
    (agendados>esperados&&instalacaoReal?erros:avisos).push(
      'Gatilho F135 esperado '+esperados+'; encontrados '+agendados+'.');
  const mensais=ts.filter(n=>n==='arquivarXmlsMensalmenteV3').length;
  if(mensais>1)erros.push('Gatilhos mensais duplicados: '+mensais);
  if(mensalPermitido&&CE_CONFIG.ARQUIVAR_XMLS_AUTOMATICO===true&&!mensais)
    avisos.push('Gatilho mensal de XML previsto e ainda não instalado.');
  ts.filter(n=>n!=='f135SincronizacaoAgendada'&&
    !(mensalPermitido&&n==='arquivarXmlsMensalmenteV3')).forEach(n=>
    (instalacaoReal?erros:avisos).push('Gatilho fora do fluxo V3: '+n));
  const r={versao:CE_CONFIG.VERSAO,ambiente:CE_CONFIG.AMBIENTE,perfilInstalacao:CE_CONFIG.PERFIL_INSTALACAO,gatilhosEsperados:esperados,status:erros.length?'INTEGRIDADE_COM_ERROS':incompletas.length?'RETOMADA_NECESSARIA':'INTEGRIDADE_OK',
    tabelas:Object.fromEntries(Object.keys(CE_TABELAS).map(k=>[k,c[k].lista.length])),totalErros:erros.length,erros:erros.slice(0,25),operacoesIncompletas:incompletas.slice(0,25),
    totalAvisos:avisos.length,avisos:avisos.slice(0,25),gatilhos:ts,gatilhoF135Autorizado:esperados===1,gatilhoMensalXmlAutorizado:mensalPermitido,
    modoTestesLivres:CE_CONFIG.MODO_TESTES_LIVRES===true,
    publicacaoExterna:false,dadosAlterados:0};
  Logger.log(JSON.stringify(r,null,2));return r;
}
function diagnosticarSincronizacaoAutomaticaF13_5() {
  const c=ceContexto_(),ts=ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction());
  const r={modo:'SOMENTE_DIAGNOSTICO',fontesAtivas:c.fontes.lista.filter(f=>ceNorm_(f.ativo)==='SIM').length,
    gatilhosUnificados:ts.filter(x=>x==='f135SincronizacaoAgendada').length,gatilhosDiretosLegados:ts.filter(x=>['sincronizarHistoricoPedidosV2','sincronizarVinculosPedidosF13','importarPedidosHistoricos'].includes(x)),dadosAlterados:0};Logger.log(JSON.stringify(r));return r;
}
function testarRegrasConsolidadoraV3() {
  const testes=[];function teste(nome,fn){try{fn();testes.push({nome,ok:true});}catch(e){testes.push({nome,ok:false,erro:e.message});}}
  function bloqueia(fn){let falhou=false;try{fn();}catch(e){falhou=true;}ceAssert_(falhou,'Regra deveria bloquear.');}
  teste('Quantidade positiva',()=>ceAssert_(ceNum_(1)===1,'Quantidade'));
  teste('Zero não é recebimento',()=>bloqueia(()=>ceNum_(0)));
  teste('Negativo bloqueado',()=>bloqueia(()=>ceNum_(-1)));
  teste('NaN bloqueado',()=>bloqueia(()=>ceNum_(NaN)));
  teste('Quantidade textual não é convertida implicitamente',()=>bloqueia(()=>ceNum_('1')));
  teste('CNPJ conserva zero inicial',()=>ceAssert_(ceCnpj_('07182774000120')==='07182774000120','CNPJ'));
  teste('CNPJ numérico bloqueado',()=>bloqueia(()=>ceCnpj_(7182774000120)));
  teste('Data impossível bloqueada',()=>bloqueia(()=>ceData_('2026-02-30')));
  teste('Arredondamento em quantidades',()=>ceAssert_(ceQtd_(0.1+0.2)===0.3,'Precisão'));
  teste('Centavos exatos',()=>ceAssert_(ceCentavosXml_('327.30')===32730,'Centavos'));
  teste('Moeda com três decimais bloqueada',()=>bloqueia(()=>ceCentavosXml_('1.001')));
  teste('Hash independe da ordem das propriedades',()=>ceAssert_(ceHash_({a:1,b:2})===ceHash_({b:2,a:1}),'Hash'));
  teste('Metadados preservam observação anterior',()=>{const s=ceComMeta_('Observação humana',{versao:3,tipo:'TESTE'});ceAssert_(ceMeta_(s).anterior==='Observação humana','Observação perdida');});
  teste('JSON corrompido bloqueia',()=>bloqueia(()=>ceMeta_('obs\n[CEV3]{')));
  teste('Prévia alterada bloqueia',()=>bloqueia(()=>ceConfirmar_({confirmado:true,token:'outro'},{tipo:'TESTE'})));
  teste('Confirmação explícita obrigatória',()=>bloqueia(()=>ceConfirmar_({token:ceToken_({tipo:'TESTE'})},{tipo:'TESTE'})));
  teste('Fonte derivada do cadastro único',()=>{
    const prod=CE_CONFIG.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA',
      montagem=prod?CE_ISOLAMENTO.FONTES_PRODUCAO.EUROROMA.montagem:'MONTAGEM',
      historico=prod?CE_ISOLAMENTO.FONTES_PRODUCAO.EUROROMA.historico:'HISTORICO';
    const fonte=ceFontesDoCadastro_({lista:[{
      id:'07182774000120',nome:'EuroRoma',cnpj:'07182774000120',ativo:'Sim',
      idFonte:'EUROROMA',montagem,historico,
      aba:'Pedido',prefixo:'Pedido_',modo:'SOMENTE PREPARAÇÃO',fonteAtiva:'SIM',obs:'teste'
    }]});
    ceAssert_(fonte.lista.length===1 && fonte.idx.get('EUROROMA').cnpj==='07182774000120' &&
      fonte.idx.get('EUROROMA').historico===historico,'Projeção da fonte incorreta.');
  });
  teste('Fornecedor sem fonte de pedidos é permitido',()=>ceAssert_(
    ceFontesDoCadastro_({lista:[{id:'12345678901234',nome:'Sem pedidos',cnpj:'12345678901234',ativo:'SIM'}]}).lista.length===0,
    'Fornecedor sem integração foi rejeitado.'));
  teste('Contrato historico: CONCLUIDO, PREPARADO e sem marca',()=>{
    ceAssert_(ceHistoricoLiberado_('CEV3|HISTORICO|CONCLUIDO','Pedido_exemplo')===true,
      'Histórico concluído não foi liberado.');
    ceAssert_(ceHistoricoLiberado_('CEV3|HISTORICO|PREPARADO','Pedido_exemplo')===false,
      'Histórico em escrita não foi bloqueado.');
    if(CE_CONFIG.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA')
      bloqueia(()=>ceHistoricoLiberado_('','Pedido_exemplo'));
  });
  teste('XML fiscal: simulacoes ficticias somente em testes livres',()=>{
    const ide=ambiente=>({getChildren:()=>[{
      getName:()=> 'tpAmb',getText:()=>ambiente
    }]});
    ceValidarAmbienteFiscal_(ide('1'),false);
    if(CE_CONFIG.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA'){
      bloqueia(()=>ceValidarAmbienteFiscal_(ide('2'),false));
      bloqueia(()=>ceValidarAmbienteFiscal_(ide('1'),true));
      bloqueia(()=>ceValidarAmbienteFiscal_(ide(''),false));
      if(CE_CONFIG.MODO_TESTES_LIVRES===true&&CE_CONFIG.PERMITIR_XML_FICTICIO===true)
        ceValidarAmbienteFiscal_(ide('2'),true);
      else bloqueia(()=>ceValidarAmbienteFiscal_(ide('2'),true));
    }
  });
  teste('Fonte incompleta bloqueada',()=>bloqueia(()=>ceFontesDoCadastro_({lista:[
    {id:'07182774000120',nome:'EuroRoma',idFonte:'EUROROMA',montagem:'MONTAGEM'}]})));
  teste('Fila financeira sem mecanismo de envio e publicacao de saldos bloqueada',()=>ceAssert_(
    !Object.prototype.hasOwnProperty.call(CE_CONFIG,'ENVIAR_FINANCEIRO')&&
    typeof enviarFinanceiroConsolidadoraV3==='undefined'&&CE_CONFIG.PUBLICAR_SALDOS===false,
    'Rotina de envio financeiro legada ainda esta presente.'));
  const simLab={
    destinos:[{fornecedor:'CIRCULO',cnpj:'84043009000170',montagem:'MONTAGEM_CI',
      historicoV3:'HIST_CI',historicoMontagem:'HIST_CI'}],
    aprovados:[{ctx:{alvo:{fornecedor:'CIRCULO',montagem:'MONTAGEM_CI'},
      plano:{total:1,prontos:1,fabricaCoberta:6,transporteCoberto:0,
        provisorios:0,linhas:[{sku:'CI-00181',codigo:'360449.2500',
          unidade:'UN',linha:1405,situacao:'COBERTO',fabrica:6,transporte:0}]}},
      tarefas:{alteracoes:[{linha:1405,antes:['',''],notasAntes:['',''],
        depois:[6,0],notasDepois:['CEV3|SALDOS_LAB|F','CEV3|SALDOS_LAB|G']}],
        semCobertura:0,pendentesConciliacao:0}}],
    bloqueados:[]
  };
  teste('Sincronização LAB exige confirmação explícita',()=>bloqueia(()=>
    ceSaldosLabValidarConfirmacao_({token:ceSaldosLabToken_(simLab)},simLab)));
  teste('Sincronização LAB rejeita token adulterado',()=>bloqueia(()=>
    ceSaldosLabValidarConfirmacao_({confirmado:true,token:'INVALIDO'},simLab)));
  teste('Token LAB rejeita alteração da quantidade entre prévia e gravação',()=>{
    const anterior=ceSaldosLabToken_(simLab),alterado=JSON.parse(JSON.stringify(simLab));
    alterado.aprovados[0].tarefas.alteracoes[0].depois[0]=5;
    ceAssert_(anterior!==ceSaldosLabToken_(alterado),'Alteração de F/G não alterou o token.');
    bloqueia(()=>ceSaldosLabValidarConfirmacao_({confirmado:true,token:anterior},alterado));
  });
  teste('Sincronização LAB bloqueia todos se um fornecedor falhar',()=>{
    const bloqueado=JSON.parse(JSON.stringify(simLab));
    bloqueado.destinos.push({fornecedor:'EUROROMA',cnpj:'07182774000120',
      montagem:'MONTAGEM_ER',historicoV3:'HIST_ER',historicoMontagem:'HIST_ER'});
    bloqueado.bloqueados.push({fornecedor:'EUROROMA',motivo:'Cadastro divergente'});
    bloqueia(()=>ceSaldosLabValidarConfirmacao_({
      confirmado:true,token:ceSaldosLabToken_(bloqueado)},bloqueado));
  });
  teste('Sincronizacao LAB exige o perfil LAB para aprovar previa',()=>{
    const confirmar=()=>ceSaldosLabValidarConfirmacao_({
      confirmado:true,token:ceSaldosLabToken_(simLab)},simLab);
    if(CE_CONFIG.PERFIL_INSTALACAO==='LAB')confirmar();else bloqueia(confirmar);
  });
  teste('Sincronização LAB aceita EuroRoma e Círculo somente após prévia conjunta',()=>{
    const ambos=JSON.parse(JSON.stringify(simLab));
    ambos.destinos.push({fornecedor:'EUROROMA',cnpj:'07182774000120',
      montagem:'MONTAGEM_ER',historicoV3:'HIST_ER',historicoMontagem:'HIST_ER'});
    ambos.aprovados.push({ctx:{alvo:{fornecedor:'EUROROMA',montagem:'MONTAGEM_ER'},
      plano:{total:1,prontos:1,fabricaCoberta:12,transporteCoberto:0,
        provisorios:0,linhas:[{sku:'ER-0035',codigo:'400/100',
          unidade:'UN',linha:45,situacao:'COBERTO',fabrica:12,transporte:0}]}},
      tarefas:{alteracoes:[{linha:45,antes:['',''],notasAntes:['',''],
        depois:[12,0],notasDepois:['CEV3|SALDOS_LAB|F','CEV3|SALDOS_LAB|G']}],
        semCobertura:0,pendentesConciliacao:0}});
    const token=ceSaldosLabToken_(ambos);
    if(CE_CONFIG.PERFIL_INSTALACAO==='LAB')
      ceSaldosLabValidarConfirmacao_({confirmado:true,token},ambos);
    else bloqueia(()=>ceSaldosLabValidarConfirmacao_({confirmado:true,token},ambos));
    const alterado=JSON.parse(JSON.stringify(ambos));
    alterado.aprovados[1].tarefas.alteracoes[0].depois[0]=11;
    bloqueia(()=>ceSaldosLabValidarConfirmacao_({confirmado:true,token},alterado));
  });


  teste('Gatilho de saldos respeita perfil de instalacao',()=>{
    if(CE_CONFIG.PERFIL_INSTALACAO==='LAB'){
      ceSaldosLabValidarAutomatico_(simLab);
      ceAssert_(CE_CONFIG.SINCRONIZAR_SALDOS_LAB_AUTOMATICO===true&&
        CE_CONFIG.PUBLICAR_SALDOS===false,
        'Flags de sincronizacao LAB inseguras.');
    }else{
      bloqueia(()=>ceSaldosLabValidarAutomatico_(simLab));
      ceAssert_(CE_CONFIG.GRAVAR_SALDOS_LAB===false&&
        CE_CONFIG.SINCRONIZAR_SALDOS_LAB_AUTOMATICO===false,
        'Perfil sem automacao permite gravacao de saldos.');
    }
  });
  teste('Gatilho LAB automático bloqueia fornecedor divergente',()=>{
    const bloqueado=JSON.parse(JSON.stringify(simLab));
    bloqueado.bloqueados.push({fornecedor:'EUROROMA',motivo:'Código divergente'});
    bloqueia(()=>ceSaldosLabValidarAutomatico_(bloqueado));
  });
  teste('Gatilho LAB automático bloqueia ausência de destinos',()=>{
    bloqueia(()=>ceSaldosLabValidarAutomatico_({destinos:[],aprovados:[],bloqueados:[]}));
  });


  teste('Revisao homologada exibe decisao final coerente',()=>{
    ceAssert_(ceDecisaoRevisaoPedido_({estado:'CONCLUIDO'}).includes('HOMOLOGADO'),
      'Decisao final nao reflete homologacao.');
    ceAssert_(ceDecisaoRevisaoPedido_({estado:'PREPARADO'})==='SOLICITAR HOMOLOGAÇÃO',
      'Decisao em preparacao foi tratada como homologada.');
    ceAssert_(ceDecisaoRevisaoPedido_(null)==='PENDENTE',
      'Lote sem decisao foi aprovado.');
  });
  teste('Marcadores de LAB e producao assistida sao exclusivos',()=>{
    const lab=ceSaldosLabLerNota_(ceSaldosLabNota_('ER-0001','F',7,'LAB'));
    const assistido=ceSaldosLabLerNota_(ceSaldosLabNota_('ER-0001','F',7,'ASSISTIDA'));
    ceAssert_(lab&&assistido&&lab.modo==='LAB'&&assistido.modo==='ASSISTIDA'&&
      lab.sku===assistido.sku&&lab.numero===assistido.numero,
      'Marcadores de F/G nao distinguem sua origem.');
    ceAssert_(ceSaldosLabLerNota_('CEV3|SALDOS_ASSISTIDA|V1|malformada')===null,
      'Marcador malformado aceito.');
  });
  teste('Saldos assistidos exigem perfil correto e confirmacao humana',()=>{
    const req={confirmado:true,token:ceSaldosLabToken_(simLab)};
    if(CE_CONFIG.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA'){
      ceSaldosAssistidosPermissao_();
      ceSaldosAssistidosValidarConfirmacao_(req,simLab);
      bloqueia(()=>ceSaldosAssistidosValidarConfirmacao_({
        confirmado:false,token:req.token},simLab));
    }else bloqueia(()=>ceSaldosAssistidosValidarConfirmacao_(req,simLab));
  });
  teste('Saldos assistidos rejeitam previa desatualizada',()=>{
    const req={confirmado:true,token:'TOKEN_INVALIDO'};
    bloqueia(()=>ceSaldosAssistidosValidarConfirmacao_(req,simLab));
    const alterado=JSON.parse(JSON.stringify(simLab));
    alterado.aprovados[0].tarefas.alteracoes[0].depois[0]=5;
    bloqueia(()=>ceSaldosAssistidosValidarConfirmacao_({
      confirmado:true,token:ceSaldosLabToken_(simLab)},alterado));
  });
  teste('Saldos assistidos bloqueiam fornecedor incompleto e ausencia de mudancas',()=>{
    const p=JSON.parse(JSON.stringify(simLab));
    p.bloqueados.push({fornecedor:'EUROROMA',motivo:'Cadastros divergentes'});
    bloqueia(()=>ceSaldosAssistidosValidarConfirmacao_({
      confirmado:true,token:ceSaldosLabToken_(p)},p));
    const semMudancas=JSON.parse(JSON.stringify(simLab));
    semMudancas.aprovados[0].tarefas.alteracoes=[];
    bloqueia(()=>ceSaldosAssistidosValidarConfirmacao_({
      confirmado:true,token:ceSaldosLabToken_(semMudancas)},semMudancas));
  });
  teste('Saldos assistidos rejeitam fornecedor sem allowlist',()=>{
    const fake={fontes:{lista:[{id:'FORNECEDOR_NAO_AUTORIZADO',
      ativo:'SIM',cnpj:'12345678901234',
      montagem:'ID_MONTAGEM_FALSA',historico:'HIST_FALSO'}]}};
    bloqueia(()=>ceSaldosAssistidosFontes_(fake,'TODOS'));
  });

  const nfXmlTeste={arquivo:'XML_LAB_ANTIGO.xml',
    importado:'2026-11-18T01:00:00.000Z',
    status:ceComMeta_('',{versao:3,tipo:'NF',ambiente:CE_CONFIG.AMBIENTE,
      xml:{hash:'HASH_TESTE',estado:'CONCLUIDO'},faturamento:null})};
  const arquivoXmlTeste=(nome,alterado)=>({
    getName:()=>nome,getLastUpdated:()=>new Date(alterado)
  });
  teste('XML automático ignora arquivo fiscal concluído sem alteração',()=>{
    const s=ceXmlAutoSelecionar_([
      arquivoXmlTeste('XML_LAB_ANTIGO.xml','2026-11-18T00:30:00Z')],[nfXmlTeste]);
    ceAssert_(s.candidatos.length===0&&s.ignorados===1&&s.bloqueados.length===0,
      'Arquivo sem mudanças deveria ser ignorado.');
  });
  teste('XML automático revalida arquivo modificado depois de importar',()=>{
    const s=ceXmlAutoSelecionar_([
      arquivoXmlTeste('XML_LAB_ANTIGO.xml','2026-11-18T01:30:00Z')],[nfXmlTeste]);
    ceAssert_(s.candidatos.length===1,'XML modificado deveria ser revalidado.');
  });
  teste('XML automático aceita novos documentos dos dois fornecedores',()=>{
    const s=ceXmlAutoSelecionar_([
      arquivoXmlTeste('CIRCULO_NOVO.xml','2026-11-18T02:00:00Z'),
      arquivoXmlTeste('EUROROMA_NOVO.xml','2026-11-18T02:01:00Z')],[nfXmlTeste]);
    ceAssert_(s.candidatos.length===2&&s.bloqueados.length===0,
      'XMLs dos dois fornecedores não selecionados.');
  });
  teste('XML automático isola nomes duplicados na pasta',()=>{
    const f=arquivoXmlTeste('DUPLICADO.xml','2026-11-18T02:00:00Z');
    const s=ceXmlAutoSelecionar_([f,f],[]);
    ceAssert_(s.candidatos.length===0&&s.bloqueados.length===1,
      'Arquivos ambíguos não foram bloqueados.');
  });
  teste('XML automático retoma registro que ficou PREPARADO',()=>{
    const preparacao=Object.assign({},nfXmlTeste,{status:ceComMeta_('',{
      versao:3,tipo:'NF',ambiente:CE_CONFIG.AMBIENTE,
      xml:{hash:'HASH_TESTE',estado:'PREPARADO'},faturamento:null})});
    const s=ceXmlAutoSelecionar_([
      arquivoXmlTeste('XML_LAB_ANTIGO.xml','2026-11-18T00:30:00Z')],[preparacao]);
    ceAssert_(s.candidatos.length===1,'XML não concluído deveria ser reprocessado.');
  });
  teste('XML automático prioriza os arquivos mais recentes',()=>{
    const s=ceXmlAutoSelecionar_([
      arquivoXmlTeste('ER.xml','2026-11-18T02:00:00Z'),
      arquivoXmlTeste('CI.xml','2026-11-18T02:10:00Z')],[]);
    ceAssert_(s.candidatos[0].getName()==='CI.xml','Ordem do lote XML incorreta.');
  });
  teste('Limite de XMLs automáticos e bloqueio de publicação',()=>ceAssert_(
    CE_CONFIG.MAX_XMLS_AUTO_POR_EXECUCAO===20&&CE_CONFIG.PUBLICAR_SALDOS===false,
    'Configuração XML automática indevida.'));
  teste('Gatilho F135 exige configuração explícita em perfil autorizado',()=>{
    if(CE_CONFIG.AUTORIZAR_GATILHO===true)ceGatilhoPermitido_(CE_CONFIG);
    else bloqueia(()=>ceGatilhoPermitido_(CE_CONFIG));
    bloqueia(()=>ceGatilhoPermitido_({...CE_CONFIG,AUTORIZAR_GATILHO:false}));
  });
  teste('Produção admite automação e mantém isolamento fiscal',()=>{
    if(CE_CONFIG.PERFIL_INSTALACAO!=='PRODUCAO_ASSISTIDA')return;
    const cfg={...CE_CONFIG,MODO_TESTES_LIVRES:false,PERMITIR_XML_FICTICIO:false,
      AUTORIZAR_GATILHO:true,IMPORTAR_XMLS_AUTOMATICO:true};
    ceGatilhoPermitido_(cfg);
    bloqueia(()=>ceGatilhoPermitido_({...cfg,PERMITIR_XML_FICTICIO:true}));
    bloqueia(()=>ceGatilhoPermitido_({...cfg,PUBLICAR_SALDOS:true}));
  });

  const r={modo:'TESTES_EM_MEMORIA',total:testes.length,aprovados:testes.filter(t=>t.ok).length,falhas:testes.filter(t=>!t.ok),dadosAlterados:0};
  Logger.log(JSON.stringify(r,null,2));return r;
}
