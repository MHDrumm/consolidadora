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
    if(r.faturamento){if(r.faturamento.estado!=='CONCLUIDO')incompletas.push({tipo:'FATURAMENTO',id:n.chave});else ceFinanceiroElegivel_(c,n.chave);}
  }));
  c.movimentos.lista.filter(m=>ceTxt_(m.id).startsWith('CEV3|')).forEach(m=>verificar('Movimento '+m.id,()=>ceVerificarMovimento_(c,m)));
  c.recebimentos.lista.filter(r=>ceTxt_(r.id).startsWith('CEV3|')).forEach(r=>verificar('Recebimento '+r.id,()=>{
    const reg=ceRecRegistro_(r);if(reg.estado!=='CONCLUIDO')incompletas.push({tipo:'RECEBIMENTO',id:r.id});
    else reg.plano.linhas.forEach(l=>ceAssert_(c.movimentos.idx.has(ceMovId_('REC',r.id,l.item,l.pedido)),'REC esperado está ausente.'));
  }));
  c.fila.lista.filter(f=>ceTxt_(f.id).startsWith('CEV3|')).forEach(f=>verificar('Financeiro '+f.numero,()=>{
    const e=ceFinanceiroElegivel_(c,f.chave);ceAssert_(e.elegivel,'Fila financeira sem elegibilidade atual.');
    const meta=JSON.parse(f.obs);ceAssert_(meta.hashXml===e.n.nf.hash&&meta.faturamento===e.n.reg.faturamento.hash,'Fila financeira com referência divergente.');
    ceAssert_(f.destino==='NENHUM (TESTE)'&&f.status==='SIMULAÇÃO - NÃO ENVIAR · CEV3','Estado financeiro indevido.');
    ceAssert_(f.total===e.n.nf.total&&f.produtos===e.n.nf.produtos&&f.parcelas===e.parcelas.length,'Valores da fila alterados.');
  }));
  const ts=ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction()),agendados=ts.filter(x=>x==='f135SincronizacaoAgendada').length;
  if(agendados!==1)avisos.push('Esperado um gatilho de sincronização; encontrados '+agendados+'.');
  ts.filter(n=>n!=='f135SincronizacaoAgendada').forEach(n=>avisos.push('Gatilho fora do fluxo V3: '+n));
  const r={versao:CE_CONFIG.VERSAO,ambiente:CE_CONFIG.AMBIENTE,status:erros.length?'INTEGRIDADE_COM_ERROS':incompletas.length?'RETOMADA_NECESSARIA':'INTEGRIDADE_OK',
    tabelas:Object.fromEntries(Object.keys(CE_TABELAS).map(k=>[k,c[k].lista.length])),totalErros:erros.length,erros:erros.slice(0,25),operacoesIncompletas:incompletas.slice(0,25),
    totalAvisos:avisos.length,avisos:avisos.slice(0,25),gatilhos:ts,publicacaoExterna:false,envioFinanceiroExterno:false,dadosAlterados:0};
  Logger.log(JSON.stringify(r,null,2));return r;
}
function diagnosticarConsolidacaoV2() {return diagnosticarConsolidadoraV3();}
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
    const fonte=ceFontesDoCadastro_({lista:[{
      id:'07182774000120',nome:'EuroRoma',cnpj:'07182774000120',ativo:'Sim',
      idFonte:'EUROROMA',montagem:'MONTAGEM',historico:'HISTORICO',
      aba:'Pedido',prefixo:'Pedido_',modo:'SOMENTE PREPARAÇÃO',fonteAtiva:'SIM',obs:'teste'
    }]});
    ceAssert_(fonte.lista.length===1 && fonte.idx.get('EUROROMA').cnpj==='07182774000120' &&
      fonte.idx.get('EUROROMA').historico==='HISTORICO','Projeção da fonte incorreta.');
  });
  teste('Fornecedor sem fonte de pedidos é permitido',()=>ceAssert_(
    ceFontesDoCadastro_({lista:[{id:'12345678901234',nome:'Sem pedidos',cnpj:'12345678901234',ativo:'SIM'}]}).lista.length===0,
    'Fornecedor sem integração foi rejeitado.'));
  teste('Fonte incompleta bloqueada',()=>bloqueia(()=>ceFontesDoCadastro_({lista:[
    {id:'07182774000120',nome:'EuroRoma',idFonte:'EUROROMA',montagem:'MONTAGEM'}]})));
  teste('Publicação externa bloqueada em teste',()=>ceAssert_(CE_CONFIG.AMBIENTE==='TESTE'&&!CE_CONFIG.PUBLICAR_SALDOS&&!CE_CONFIG.ENVIAR_FINANCEIRO,'Modo indevido'));
  const r={modo:'TESTES_EM_MEMORIA',total:testes.length,aprovados:testes.filter(t=>t.ok).length,falhas:testes.filter(t=>!t.ok),dadosAlterados:0};
  Logger.log(JSON.stringify(r,null,2));return r;
}
