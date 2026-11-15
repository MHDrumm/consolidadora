/**
 * FASE 11.4 — MENU UNIVERSAL DE SALDOS PARA PLANILHAS DE FORNECEDORES.
 *
 * Pode ser instalado em qualquer planilha de pedidos cadastrada em
 * Consolidadora V2 > "Fontes - Pedidos" e que tenha as abas Pedido e Cadastro,
 * com os campos-padrão identificados por seus CABEÇALHOS, sem posições fixas.
 * A aba atual é identificada pelo ID de planilha, nunca por texto/fornecedor.
 *
 * Fica SOMENTE LEITURA por padrão (PERMITIR_PUBLICACAO=false).
 * NUNCA ative publicação sem homologação real e sem validar em cada fornecedor.
 * Apenas os dados do fornecedor vinculado à planilha atual são examinados.
 *
 * Nota técnica: este arquivo inclui o motor para ser autossuficiente em cada
 * planilha. Para manutenção estritamente centralizada entre fornecedores,
 * uma biblioteca Apps Script compartilhada poderá substituí-lo no futuro.
 */

/** Executar UMA VEZ no Apps Script de cada planilha de fornecedor cadastrada. */
function instalarMenuSaldosF11() {
  var planilha = f11MenuVerificarInstalacao_();
  var criados = ScriptApp.getProjectTriggers().filter(function(t) {
    return t.getHandlerFunction() === 'f11MenuAoAbrirPedido';
  });
  if (!criados.length) {
    ScriptApp.newTrigger('f11MenuAoAbrirPedido')
      .forSpreadsheet(planilha).onOpen().create();
  }
  // A UI nem sempre está disponível quando o editor é aberto diretamente;
  // isso não invalida a instalação do gatilho de abertura.
  var visualizacao='MENU_AO_ABRIR';
  try { f11MenuAoAbrirPedido(); visualizacao='MENU_EXIBIDO'; }
  catch(err) { Logger.log('Menu instalado; exibição ocorrerá ao abrir a planilha: '+err.message); }
  var resultado = {status:'MENU_INSTALADO', gatilhoExistente:criados.length>0,
    visualizacao:visualizacao,
    mensagem:'Atualize a página da planilha para ver o menu Saldos Fábrica.'};
  Logger.log(JSON.stringify(resultado));
  return resultado;
}

/** Gatilho instalável de abertura: não altera funções onOpen preexistentes. */
function f11MenuAoAbrirPedido() {
  f11MenuVerificarInstalacao_();
  SpreadsheetApp.getUi().createMenu('Saldos Fábrica')
    .addItem('Conferir saldos (sem gravar)', 'f11MenuConferirSaldos')
    .addItem('Atualizar saldos F e G', 'f11MenuAtualizarSaldos')
    .addToUi();
}

/** Diagnóstico seguro: não escreve no Pedido e nem na Consolidadora. */
function f11MenuConferirSaldos() {
  f11MenuVerificarInstalacao_();
  var ui=SpreadsheetApp.getUi();
  try {
    var r=f11PedidoMotorDiagnosticar();
    var linhas=['Resultado: '+r.status,
      'Produtos cadastrados: '+r.catalogados,
      'Linhas elegíveis: '+r.linhasElegiveis,
      'Correspondências bloqueadas: '+r.correspondenciasBloqueadas,
      'Células alteradas: '+r.celulasAlteradas];
    if (r.exemplosBloqueios && r.exemplosBloqueios.length)
      linhas.push('Exemplo de bloqueio: '+r.exemplosBloqueios[0].codigo+' — '+r.exemplosBloqueios[0].motivo);
    ui.alert('Diagnóstico de saldos',linhas.join('\n'),ui.ButtonSet.OK);
    return r;
  } catch(e) {
    ui.alert('Erro ao conferir saldos',String(e&&e.message||e),ui.ButtonSet.OK);
    throw e;
  }
}

/** Atualização manual pelo menu — bloqueada até homologação e liberação explícita. */
function f11MenuAtualizarSaldos() {
  f11MenuVerificarInstalacao_();
  var ui=SpreadsheetApp.getUi();
  if (RETORNO_SALDOS_MENU_F11.PERMITIR_PUBLICACAO!==true) {
    var bloqueio={status:'BLOQUEADO_POR_CONFIGURACAO',celulasAlteradas:0,
      mensagem:'A publicação ainda está desligada. Use Conferir saldos; homologue primeiro os pedidos e movimentações.'};
    ui.alert('Atualização bloqueada',bloqueio.mensagem,ui.ButtonSet.OK);
    Logger.log(JSON.stringify(bloqueio));
    return bloqueio;
  }
  try {
    var prev=f11PedidoMotorDiagnosticar();
    if (!prev.linhasElegiveis) {
      ui.alert('Nenhum saldo autorizado',
        'Este fornecedor não possui saldos homologados elegíveis. Nenhuma célula foi alterada.',
        ui.ButtonSet.OK);
      return {status:'SEM_SALDOS_AUTORIZADOS',celulasAlteradas:0,previa:prev};
    }
    if(prev.fornecedores.some(function(x){return x.status==='ERRO_VALIDACAO';}))
      throw new Error('Existem fornecedores com erro de validação; nenhuma atualização iniciada.');
    var resposta=ui.alert('Confirmar atualização',
      'Existem '+prev.linhasElegiveis+' linhas elegíveis. Atualizar APENAS F e G dos produtos homologados?',
      ui.ButtonSet.YES_NO);
    if(resposta!==ui.Button.YES)return {status:'CANCELADO_PELO_USUARIO',celulasAlteradas:0};
    var pub=f11PedidoMotorPublicar();
    ui.alert('Atualização concluída',
      'Status: '+pub.status+'\nLinhas atualizadas: '+pub.linhasAtualizadas+
      '\nCélulas alteradas: '+pub.celulasAlteradas+
      '\nItens bloqueados: '+pub.correspondenciasBloqueadas,
      ui.ButtonSet.OK);
    return pub;
  }catch(e){
    ui.alert('Atualização não concluída',String(e&&e.message||e),ui.ButtonSet.OK);
    throw e;
  }
}

function f11MenuVerificarInstalacao_() {
  var ativa=SpreadsheetApp.getActiveSpreadsheet();
  if(!ativa) throw new Error('Abra Extensões > Apps Script A PARTIR da planilha de Pedido.');
  if(ativa.getId()===RETORNO_SALDOS_MENU_F11.CONSOLIDADORA_ID)
    throw new Error('Este MENU deve ficar na planilha do fornecedor, não na Consolidadora.');
  var central=SpreadsheetApp.openById(RETORNO_SALDOS_MENU_F11.CONSOLIDADORA_ID);
  var aba=central.getSheetByName('Fontes - Pedidos');
  if(!aba) throw new Error('Aba Fontes - Pedidos ausente da Consolidadora.');
  var dados=aba.getDataRange().getDisplayValues();
  rsm11Cab_(dados[0],{0:'ID Fornecedor',3:'ID Planilha Montagem',8:'Ativo'},'Fontes - Pedidos');
  var match=[];
  for(var i=1;i<dados.length;i++) {
    if(rsm11Id_(dados[i][3])===ativa.getId()) match.push(dados[i]);
  }
  if(match.length!==1) throw new Error('Planilha atual deve estar cadastrada EXATAMENTE uma vez em Fontes - Pedidos. Encontrado: '+match.length);
  if(rsm11Chave_(match[0][8])!=='SIM') throw new Error('Fornecedor inativo em Fontes - Pedidos.');
  // Testa a estrutura sem acessar qualquer célula de saldo no destino.
  rsm11DescobrirPerfil_(ativa);
  return ativa;
}

// MOTOR DE VALIDAÇÃO E PUBLICAÇÃO — cópia testada, com nomes próprios.

var RETORNO_SALDOS_MENU_F11 = {
  CONSOLIDADORA_ID: '1-9pBa3H7_83azxxPqPssnzkfn3JY-GXLDCtrwME75iU',
  PERMITIR_PUBLICACAO: false,
  MODO_FONTE_HOMOLOGADO: 'SALDOS HOMOLOGADOS',
  STATUS_PEDIDOS_HOMOLOGADOS: ['HOMOLOGADO'],
  ORIGENS_MOVIMENTOS_HOMOLOGADAS: ['OPERACIONAL HOMOLOGADO', 'NF-E AUTORIZADA'],
  MARCA_AUTOMATICA: 'RETORNO_SALDOS_F11',
  LIMITE_EXEMPLOS: 16,
  // A estrutura do fornecedor é detectada por cabeçalhos da planilha.
  // Não é necessário adicionar perfis por nome de fornecedor.
  PERFIS: {}

};

/** Primeira função a executar: analisa sem gravar em qualquer arquivo. */
function f11PedidoMotorDiagnosticar() {
  var relatorio = rsm11Executar_(false);
  Logger.log(JSON.stringify(relatorio, null, 2));
  return relatorio;
}

/** Só permite gravação quando habilitado E todas as travas passam. */
function f11PedidoMotorPublicar() {
  if (!RETORNO_SALDOS_MENU_F11.PERMITIR_PUBLICACAO) {
    var bloqueio = {
      status: 'BLOQUEADO_POR_CONFIGURACAO',
      mensagem: 'PERMITIR_PUBLICACAO=false. Execute f11PedidoMotorDiagnosticar().',
      celulasAlteradas: 0,
      financeiroAlterado: false
    };
    Logger.log(JSON.stringify(bloqueio, null, 2));
    return bloqueio;
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw new Error('Há outra sincronização em execução.');
  try {
    var relatorio = rsm11Executar_(true);
    Logger.log(JSON.stringify(relatorio, null, 2));
    return relatorio;
  } finally { lock.releaseLock(); }
}

function rsm11Executar_(gravar) {
  var cfg = RETORNO_SALDOS_MENU_F11;
  f11MenuVerificarInstalacao_();
  var central = SpreadsheetApp.openById(cfg.CONSOLIDADORA_ID);
  var fontes = rsm11Dados_(central, 'Fontes - Pedidos');
  var pedidos = rsm11Dados_(central, 'Pedidos');
  var saldos = rsm11Dados_(central, 'Saldo Fábrica');
  var movs = rsm11Dados_(central, 'Movimentações');
  var lotesFonte = rsm11Dados_(central, 'Pedidos Fonte - Lotes');
  rsm11Cab_(fontes[0], {0:'ID Fornecedor',2:'CNPJ',3:'ID Planilha Montagem',7:'Modo Integração',8:'Ativo'}, 'Fontes - Pedidos');
  rsm11Cab_(pedidos[0], {0:'ID Linha Pedido',1:'ID Pedido',2:'ID Fornecedor',5:'Código NF',7:'Quantidade Pedida',8:'Unidade',9:'Status'}, 'Pedidos');
  rsm11Cab_(saldos[0], {0:'ID Linha Pedido',1:'ID Fornecedor',2:'Código NF',8:'Pendente Fábrica',9:'Em Transporte'}, 'Saldo Fábrica');
  rsm11Cab_(movs[0], {0:'ID Movimento',2:'ID Fornecedor',3:'ID Linha Pedido',5:'Tipo',6:'Quantidade',7:'Origem'}, 'Movimentações');
  rsm11Cab_(lotesFonte[0], {0:'ID Lote Fonte',11:'Status'}, 'Pedidos Fonte - Lotes');

  var pedidosPorId = Object.create(null), saldosPorId = Object.create(null);
  var movimentosPorId = Object.create(null), lotesPorId = Object.create(null);
  for (var i=1; i<lotesFonte.length; i++) {
    var l=lotesFonte[i], lid=rsm11Texto_(l[0]);
    if (lid) lotesPorId[lid] = rsm11Chave_(l[11]);
  }
  for (var p=1; p<pedidos.length; p++) {
    var pe=pedidos[p], pid=rsm11Texto_(pe[0]);
    if (!pid) continue;
    if (pedidosPorId[pid]) throw new Error('ID Linha Pedido duplicado em Pedidos: '+pid);
    pedidosPorId[pid] = {row:p+1, id:pid, lote:rsm11Texto_(pe[1]), cnpj:rsm11Cnpj_(pe[2]),
      codigo:rsm11Chave_(pe[5]), quantidade:rsm11Numero_(pe[7]), unidade:rsm11Chave_(pe[8]),
      status:rsm11Chave_(pe[9])};
  }
  for (var s=1; s<saldos.length; s++) {
    var sl=saldos[s], sid=rsm11Texto_(sl[0]);
    if (!sid) continue;
    if (saldosPorId[sid]) throw new Error('ID duplicado em Saldo Fábrica: '+sid);
    saldosPorId[sid]={row:s+1,id:sid,cnpj:rsm11Cnpj_(sl[1]),codigo:rsm11Chave_(sl[2]),
      pedido:rsm11Numero_(sl[4]),fat:rsm11Numero_(sl[5]),rec:rsm11Numero_(sl[6]),
      can:rsm11Numero_(sl[7]),fabrica:rsm11Numero_(sl[8]),transporte:rsm11Numero_(sl[9])};
  }
  for (var m=1;m<movs.length;m++) {
    var mo=movs[m], idMov=rsm11Texto_(mo[3]);
    if (!idMov) continue;
    if (!movimentosPorId[idMov]) movimentosPorId[idMov]=[];
    movimentosPorId[idMov].push({id:rsm11Texto_(mo[0]),cnpj:rsm11Cnpj_(mo[2]),
      tipo:rsm11Chave_(mo[5]),qtd:rsm11Numero_(mo[6]),origem:rsm11Chave_(mo[7]),obs:rsm11Chave_(mo[8])});
  }

  var resultado={
    fase:11, modo:gravar?'PUBLICACAO_CONTROLADA':'SOMENTE_DIAGNOSTICO',
    fonte:'Consolidadora V2', fonteSaldos:'Saldo Fábrica + Pedidos + Movimentações',
    fornecedores:[], catalogados:0, linhasElegiveis:0, linhasAtualizadas:0,
    unidadesSemCadastro:0, correspondenciasBloqueadas:0, saldoDeTesteBloqueado:0,
    celulasAlteradas:0, financeiroAlterado:false, historicoAlterado:false,
    novosRegistros:0, exemplosBloqueios:[]
  };
  var fontesAtivas=0;
  var idPlanilhaAtual=SpreadsheetApp.getActiveSpreadsheet().getId();
  var planilhasVistas=Object.create(null);
  for (var f=1;f<fontes.length;f++) {
    var fr=fontes[f], fornecedor=rsm11Chave_(fr[0]);
    // Nunca processa outro fornecedor ao instalar o mesmo script em várias planilhas.
    if(rsm11Id_(fr[3])!==idPlanilhaAtual) continue;
    if (rsm11Chave_(fr[8])!=='SIM') continue;
    fontesAtivas++;
    var frRes={fornecedor:fornecedor, status:'', sku:0, unidadeAusente:0,
      correspondentes:0, elegiveis:0, bloqueados:0, atualizados:0, motivo:''};
    resultado.fornecedores.push(frRes);
    try {
      var cnpj=rsm11Cnpj_(fr[2]), idPlanilha=rsm11Id_(fr[3]), idHistorico=rsm11Id_(fr[4]);
      var modo=rsm11Chave_(fr[7]);
      if (!cnpj||!idPlanilha||!idHistorico) throw new Error('ID/CNPJ/montagem/histórico incompleto na fonte.');
      if (idPlanilha===idHistorico||idPlanilha===cfg.CONSOLIDADORA_ID||idHistorico===cfg.CONSOLIDADORA_ID)
        throw new Error('IDs de arquivos inválidos ou coincidentes.');
      if (planilhasVistas[idPlanilha]) throw new Error('A mesma planilha montagem está registrada em dois fornecedores.');
      planilhasVistas[idPlanilha]=true;

      var montagem=SpreadsheetApp.openById(idPlanilha);
      var perfil=rsm11DescobrirPerfil_(montagem);
      var cadastroAba=rsm11Aba_(montagem,perfil.abaCadastro), pedidoAba=rsm11Aba_(montagem,perfil.abaPedido);
      var catalogo=cadastroAba.getDataRange().getDisplayValues();
      var skuMapa=Object.create(null), codigoMapa=Object.create(null), unidades=Object.create(null);
      for (var c=perfil.linhaInicialCadastro-1;c<catalogo.length;c++) {
        var ca=catalogo[c], sku=rsm11Texto_(ca[perfil.colSkuCadastro-1]);
        if (!sku) continue;
        if (['NÃO','NAO','INATIVO'].indexOf(rsm11Chave_(ca[perfil.colAtivoCadastro-1]))>=0) continue;
        frRes.sku++;resultado.catalogados++;
        var cod=rsm11Chave_(ca[perfil.colCodigoCadastro-1]), un=rsm11Chave_(ca[perfil.colUnidadeCadastro-1]);
        if (!un) {frRes.unidadeAusente++;resultado.unidadesSemCadastro++;}
        if (!cod||!un) continue;
        var ck=cnpj+'|'+cod+'|'+un;
        if (skuMapa[ck]) skuMapa[ck].duplicado=true;
        else skuMapa[ck]={codigo:cod,unidade:un,duplicado:false};
        codigoMapa[cod]=true;unidades[cod+'|'+un]=true;
      }

      var operacionais=Object.create(null), unidadeOperacionalDivergente=Object.create(null);
      for (var opId in pedidosPorId) {
        var op=pedidosPorId[opId];
        if(op.cnpj!==cnpj||!codigoMapa[op.codigo]) continue;
        if(!unidades[op.codigo+'|'+op.unidade]) unidadeOperacionalDivergente[op.codigo]=true;
        var chave=cnpj+'|'+op.codigo+'|'+op.unidade;
        if (!operacionais[chave]) operacionais[chave]=[];
        operacionais[chave].push(rsm11ValidarOperacional_(op,saldosPorId[op.id],movimentosPorId[op.id]||[],lotesPorId,cfg));
      }
      var linhas=Math.max(0,pedidoAba.getLastRow()-perfil.linhaInicialPedido+1);
      var maiorCol=Math.max(perfil.colUnidadePedido,perfil.colCodigoPedido,perfil.colFabricaPedido,perfil.colTransportePedido);
      var pedidoDados=linhas?pedidoAba.getRange(perfil.linhaInicialPedido,1,linhas,maiorCol).getDisplayValues():[];
      var destinoAtual=linhas?pedidoAba.getRange(perfil.linhaInicialPedido,perfil.colFabricaPedido,linhas,2).getValues():[];
      var destinoNotas=linhas?pedidoAba.getRange(perfil.linhaInicialPedido,perfil.colFabricaPedido,linhas,2).getNotes():[];
      var candidatos=[];
      for (var pi=0;pi<pedidoDados.length;pi++) {
        var row=pedidoDados[pi], codPedido=rsm11Chave_(row[perfil.colCodigoPedido-1]);
        if (!codPedido) continue;
        var unPedido=rsm11Chave_(row[perfil.colUnidadePedido-1]);
        var itemKey=cnpj+'|'+codPedido+'|'+unPedido;
        var skuCadastro=skuMapa[itemKey];
        if (!skuCadastro||skuCadastro.duplicado) {
          frRes.bloqueados++; resultado.correspondenciasBloqueadas++;
          rsm11Bloqueio_(resultado,fornecedor,codPedido,'UNIDADE/CODIGO AUSENTE, INATIVO OU DUPLICADO');
          continue;
        }
        frRes.correspondentes++;
        var lista=operacionais[itemKey]||[];
        if (!lista.length) continue; // Não confundir produto sem pedido com saldo zero.
        var problemas=[], fab=0, tra=0;
        if(unidadeOperacionalDivergente[codPedido]) problemas.push('UNIDADE_OPERACIONAL_DIVERGENTE');
        for (var oi=0;oi<lista.length;oi++) {
          if (!lista[oi].ok) problemas=problemas.concat(lista[oi].problemas);
          else {fab+=lista[oi].fabrica;tra+=lista[oi].transporte;}
        }
        if (modo!==rsm11Chave_(cfg.MODO_FONTE_HOMOLOGADO)) problemas.push('FONTE_SOMENTE_PREPARACAO');
        if (problemas.length) {
          var motivos=rsm11Unicos_(problemas);
          frRes.bloqueados++;resultado.correspondenciasBloqueadas++;
          if(motivos.some(function(x){return x.indexOf('TESTE')>=0||x.indexOf('LAB')>=0;})) resultado.saldoDeTesteBloqueado++;
          rsm11Bloqueio_(resultado,fornecedor,codPedido,motivos.join(', '));
          continue;
        }
        var atuais=destinoAtual[pi], notas=destinoNotas[pi];
        var protegido=false;
        for(var col=0;col<2;col++) {
          var temValor=atuais[col]!=='' && atuais[col]!==null;
          var nota=rsm11Texto_(notas[col]);
          if(temValor&&nota.indexOf(cfg.MARCA_AUTOMATICA)!==0) protegido=true;
          if(!temValor&&nota&&nota.indexOf(cfg.MARCA_AUTOMATICA)!==0) protegido=true;
        }
        if(protegido){
          frRes.bloqueados++;resultado.correspondenciasBloqueadas++;
          rsm11Bloqueio_(resultado,fornecedor,codPedido,'F/G EXISTENTE SEM MARCA DE AUTOMAÇÃO');
          continue;
        }
        frRes.elegiveis++;resultado.linhasElegiveis++;
        candidatos.push({linha:perfil.linhaInicialPedido+pi,codigo:codPedido,fabrica:fab,transporte:tra});
      }
      if(gravar) {
        for(var u=0;u<candidatos.length;u++) {
          var cand=candidatos[u], alvo=pedidoAba.getRange(cand.linha,perfil.colFabricaPedido,1,2);
          // Revalida valores e notas no exato momento da atualização.
          var v2=alvo.getValues()[0], n2=alvo.getNotes()[0];
          var livre=true;
          for(var t=0;t<2;t++){
            if((v2[t]!==''&&v2[t]!==null)&&rsm11Texto_(n2[t]).indexOf(cfg.MARCA_AUTOMATICA)!==0) livre=false;
            if((v2[t]===''||v2[t]===null)&&n2[t]&&rsm11Texto_(n2[t]).indexOf(cfg.MARCA_AUTOMATICA)!==0) livre=false;
          }
          if(!livre){rsm11Bloqueio_(resultado,fornecedor,cand.codigo,'CONFLITO F/G ANTES DA ESCRITA');continue;}
          // Evita reescrever números idênticos em execuções sucessivas.
          if(v2[0]===cand.fabrica && v2[1]===cand.transporte && n2.every(function(x){return rsm11Texto_(x).indexOf(cfg.MARCA_AUTOMATICA)===0;})) continue;
          var marca=cfg.MARCA_AUTOMATICA+' | fornecedor='+fornecedor+' | codigo='+cand.codigo+' | '+new Date().toISOString();
          alvo.setValues([[cand.fabrica,cand.transporte]]);
          alvo.setNotes([[marca,marca]]);
          frRes.atualizados++;resultado.linhasAtualizadas++;resultado.celulasAlteradas+=2;
        }
      }
      frRes.status=candidatos.length ? (gravar?'PUBLICACAO_CONCLUÍDA':'PREVIA_ELEGIVEL') : 'SEM_LINHAS_AUTORIZADAS';
      frRes.motivo=modo!==rsm11Chave_(cfg.MODO_FONTE_HOMOLOGADO)?'Fonte ainda em SOMENTE PREPARAÇÃO; nenhum saldo foi liberado.':'';
    } catch(err){
      frRes.status='ERRO_VALIDACAO';frRes.motivo=String(err&&err.message||err);
      rsm11Bloqueio_(resultado,fornecedor,'-',frRes.motivo);
    }
  }
  resultado.fornecedoresAtivos=fontesAtivas;
  if(fontesAtivas!==1) throw new Error('Esperado 1 fornecedor ativo cadastrado para esta planilha; encontrado '+fontesAtivas+'.');
  resultado.status=gravar ? (resultado.linhasAtualizadas?'PUBLICACAO_PARCIAL_OU_COMPLETA':'NENHUMA_ALTERACAO')
                           : (resultado.linhasElegiveis?'PREVIA_DISPONIVEL':'SEM_SALDOS_HOMOLOGADOS_PARA_PUBLICAR');
  return resultado;
}

/** Descobre colunas e linha de cabeçalho sem depender do fornecedor. */
function rsm11DescobrirPerfil_(planilha) {
  var pedido=rsm11Aba_(planilha,'Pedido'), cadastro=rsm11Aba_(planilha,'Cadastro');
  var cabPedido=rsm11LocalizarCabecalho_(pedido,{
    CODIGO:['COD FORN','CÓD FORNECEDOR','CODIGO FORNECEDOR'],
    FABRICA:['SALDO FÁBRICA','SALDO FABRICA'],
    TRANSITO:['EM TRANSPORTE'],UNIDADE:['UNIDADE','UM']
  },50);
  var cabCad=rsm11LocalizarCabecalho_(cadastro,{
    SKU:['SKU'], CODIGO:['CÓD FORNECEDOR','COD FORNECEDOR','CODIGO FORNECEDOR'],
    UNIDADE:['UNIDADE','UM'], ATIVO:['ATIVO']
  },20);
  if(cabPedido.cols.FABRICA+1!==cabPedido.cols.TRANSITO)
    throw new Error('Fábrica e Transporte não são colunas adjacentes no Pedido.');
  return {
    abaCadastro:'Cadastro',abaPedido:'Pedido',
    linhaCabecalhoPedido:cabPedido.row,linhaInicialPedido:cabPedido.row+1,
    linhaInicialCadastro:cabCad.row+1,
    colSkuCadastro:cabCad.cols.SKU,colCodigoCadastro:cabCad.cols.CODIGO,
    colUnidadeCadastro:cabCad.cols.UNIDADE,colAtivoCadastro:cabCad.cols.ATIVO,
    colCodigoPedido:cabPedido.cols.CODIGO,colFabricaPedido:cabPedido.cols.FABRICA,
    colTransportePedido:cabPedido.cols.TRANSITO,colUnidadePedido:cabPedido.cols.UNIDADE
  };
}
function rsm11LocalizarCabecalho_(aba,aliases,maxLinhas){
  var altura=Math.min(aba.getLastRow(),maxLinhas);
  if(!altura) throw new Error('Aba vazia: '+aba.getName());
  var valores=aba.getRange(1,1,altura,Math.min(aba.getLastColumn(),60)).getDisplayValues();
  for(var i=0;i<valores.length;i++){
    var mapa=Object.create(null), duplicado=false;
    for(var c=0;c<valores[i].length;c++){
      var titulo=rsm11Rotulo_(valores[i][c]);
      if(!titulo) continue;
      if(mapa[titulo]) duplicado=true;
      mapa[titulo]=c+1;
    }
    var cols={},completo=true;
    Object.keys(aliases).forEach(function(campo){
      for(var k=0;k<aliases[campo].length;k++){
        var teste=mapa[rsm11Rotulo_(aliases[campo][k])];
        if(teste){cols[campo]=teste;break;}
      }
      if(!cols[campo]) completo=false;
    });
    if(completo){
      var array=Object.keys(cols).map(function(k){return cols[k];});
      if(array.filter(function(v,i,a){return a.indexOf(v)!==i;}).length)
        throw new Error('Colunas obrigatórias ambíguas em '+aba.getName());
      return {row:i+1,cols:cols};
    }
  }
  throw new Error('Não encontrei cabeçalhos obrigatórios em '+aba.getName()+': '+Object.keys(aliases).join(', '));
}

function rsm11ValidarOperacional_(p,s,movimentos,lotes,cfg) {
  var problemas=[];
  if(p.id.toUpperCase().indexOf('TESTE')>=0||p.id.toUpperCase().indexOf('LAB')>=0||
     p.lote.toUpperCase().indexOf('TESTE')>=0||p.lote.toUpperCase().indexOf('LAB')>=0||
     p.status.indexOf('TESTE')>=0||p.status.indexOf('LAB')>=0) problemas.push('PEDIDO_TESTE_LAB');
  if(cfg.STATUS_PEDIDOS_HOMOLOGADOS.map(rsm11Chave_).indexOf(p.status)<0) problemas.push('PEDIDO_NAO_HOMOLOGADO');
  if(!Number.isFinite(p.quantidade)||p.quantidade<0) problemas.push('QUANTIDADE_PEDIDO_INVALIDA');
  if(!s) problemas.push('SEM_LINHA_SALDO_OPERACIONAL');
  if(s&&(s.cnpj!==p.cnpj||s.codigo!==p.codigo)) problemas.push('SALDO_DIVERGE_FORNECEDOR_CODIGO');
  // Se a linha veio de lote importado, também exige homologação do lote.
  if(Object.prototype.hasOwnProperty.call(lotes,p.lote) && lotes[p.lote]!=='HOMOLOGADO')
    problemas.push('LOTE_FONTE_NAO_HOMOLOGADO');
  if(p.lote.indexOf('|Pedido_')>=0 && !Object.prototype.hasOwnProperty.call(lotes,p.lote))
    problemas.push('LOTE_FONTE_NAO_LOCALIZADO');
  var soma={FAT:0,REC:0,CAN:0};
  for(var i=0;i<movimentos.length;i++) {
    var mo=movimentos[i];
    if(mo.cnpj!==p.cnpj) problemas.push('MOVIMENTO_CNPJ_DIVERGENTE');
    if(mo.id.toUpperCase().indexOf('TESTE')>=0||mo.id.toUpperCase().indexOf('LAB')>=0||
       mo.origem.indexOf('SIMULA')>=0||mo.origem.indexOf('TESTE')>=0||mo.origem.indexOf('LAB')>=0||
       mo.obs.indexOf('NÃO CONTABILIZAR')>=0||mo.obs.indexOf('NAO CONTABILIZAR')>=0) problemas.push('MOVIMENTO_TESTE_LAB');
    if(cfg.ORIGENS_MOVIMENTOS_HOMOLOGADAS.map(rsm11Chave_).indexOf(mo.origem)<0)
      problemas.push('MOVIMENTO_ORIGEM_NAO_HOMOLOGADA');
    if(!Object.prototype.hasOwnProperty.call(soma,mo.tipo)||!Number.isFinite(mo.qtd)||mo.qtd<0)
      problemas.push('MOVIMENTO_TIPO_OU_QTD_INVALIDA');
    else soma[mo.tipo]+=mo.qtd;
  }
  var fab=null,tra=null;
  if(Number.isFinite(p.quantidade)) {
    fab=p.quantidade-soma.FAT-soma.CAN;
    tra=soma.FAT-soma.REC;
    if(fab<0||tra<0) problemas.push('SALDO_CALCULADO_NEGATIVO');
  }
  if(s){
    if(![s.pedido,s.fat,s.rec,s.can,s.fabrica,s.transporte].every(Number.isFinite))
      problemas.push('SALDO_OPERACIONAL_NAO_NUMERICO');
    else if(Math.abs(s.pedido-p.quantidade)>0.00001||Math.abs(s.fat-soma.FAT)>0.00001||
            Math.abs(s.rec-soma.REC)>0.00001||Math.abs(s.can-soma.CAN)>0.00001||
            Math.abs(s.fabrica-fab)>0.00001||Math.abs(s.transporte-tra)>0.00001)
      problemas.push('SALDO_DIVERGE_MOVIMENTOS');
  }
  return {ok:!problemas.length,problemas:rsm11Unicos_(problemas),fabrica:fab,transporte:tra};
}

function rsm11Dados_(arquivo,aba){
  var sh=rsm11Aba_(arquivo,aba);
  return sh.getDataRange().getValues();
}
function rsm11Aba_(arquivo,nome){
  var sh=arquivo.getSheetByName(nome);
  if(!sh) throw new Error('Aba não encontrada: '+nome+' em '+arquivo.getName());
  return sh;
}
function rsm11Texto_(v){return String(v===undefined||v===null?'':v).trim();}
function rsm11Chave_(v){return rsm11Texto_(v).toUpperCase();}
function rsm11Cnpj_(v){var n=rsm11Texto_(v).replace(/\D/g,'');return n?n.padStart(14,'0'):'';}
function rsm11Id_(v){var t=rsm11Texto_(v),m=t.match(/\/d\/([\w-]+)/);return m?m[1]:t;}
function rsm11Numero_(v){if(typeof v==='number'&&isFinite(v)&&v>=0)return v;return null;}
function rsm11Rotulo_(v){return rsm11Chave_(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]/g,'');}
function rsm11Cab_(cab,campos,aba){
  if(!cab) throw new Error('Cabeçalho vazio: '+aba);
  Object.keys(campos).forEach(function(i){
    if(rsm11Rotulo_(cab[+i])!==rsm11Rotulo_(campos[i]))
      throw new Error('Cabeçalho divergente em '+aba+' coluna '+(+i+1)+': '+rsm11Texto_(cab[+i])+'; esperado '+campos[i]);
  });
}
function rsm11Unicos_(a){return a.filter(function(v,i){return a.indexOf(v)===i;});}
function rsm11Bloqueio_(resultado,fornecedor,codigo,motivo){
  if(resultado.exemplosBloqueios.length<RETORNO_SALDOS_MENU_F11.LIMITE_EXEMPLOS)
    resultado.exemplosBloqueios.push({fornecedor:fornecedor,codigo:codigo,motivo:motivo});
}
