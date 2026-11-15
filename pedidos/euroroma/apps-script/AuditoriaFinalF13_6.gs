/**
 * FASE 13.6 — AUDITORIA TECNICA FINAL (SOMENTE LEITURA)
 * Usar uma copia deste arquivo em CADA projeto Apps Script:
 * 1) Pedido EuroRoma (planilha de montagem)
 * 2) Consolidadora V2
 *
 * Executar SOMENTE: diagnosticarInventarioF13_6()
 * NAO cria gatilhos, NAO edita celulas, NAO executa funcoes operacionais.
 * Nao inspeciona o codigo-fonte nem enumera os arquivos .gs do projeto.
 * Para o inventario completo, informar tambem os nomes dos arquivos .gs
 * visiveis na lateral do editor Apps Script.
 */
var F136_AUDITORIA = Object.freeze({
  PEDIDO_ID: '1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU',
  CONSOLIDADORA_ID: '1-9pBa3H7_83azxxPqPssnzkfn3JY-GXLDCtrwME75iU'
});

function diagnosticarInventarioF13_6() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Abra o Apps Script pelo menu Extensoes da planilha correspondente.');
  var id = ss.getId();
  var tipo = id === F136_AUDITORIA.PEDIDO_ID ? 'PEDIDO_EUROROMA' :
    (id === F136_AUDITORIA.CONSOLIDADORA_ID ? 'CONSOLIDADORA_V2' : null);
  if (!tipo) throw new Error('Projeto diferente dos dois previstos para a auditoria F13.6. ID: ' + id);

  var gatilhos = ScriptApp.getProjectTriggers().map(function(t) {
    return {
      funcao: String(t.getHandlerFunction()),
      evento: f136Seguro_(function(){ return String(t.getEventType()); }),
      origem: f136Seguro_(function(){ return String(t.getTriggerSource()); }),
      // O identificador da origem so e relevante se estiver disponivel.
      origemId: f136Seguro_(function(){ return t.getTriggerSourceId() || ''; })
    };
  });
  var frequencias = {};
  gatilhos.forEach(function(t) { frequencias[t.funcao] = (frequencias[t.funcao] || 0) + 1; });
  var avisos = [];
  var criticos = [];
  var funcoes = {};
  var configuracoes = {};
  var planilha = {id: id, titulo: ss.getName()};

  function verificarFuncao(nome, existe, obrigatoria) {
    funcoes[nome] = existe;
    if (obrigatoria && !existe) criticos.push('FUNCAO_OBRIGATORIA_AUSENTE: ' + nome);
  }
  function quantidadeGatilho(nome, esperado) {
    var total = frequencias[nome] || 0;
    if (total !== esperado) criticos.push('GATILHO_' + nome + ': esperado=' + esperado + ', encontrado=' + total);
  }
  function revisarGatilhoAntigo(nome) {
    if (frequencias[nome]) criticos.push('GATILHO_LEGADO: ' + nome + ', quantidade=' + frequencias[nome]);
  }

  if (tipo === 'PEDIDO_EUROROMA') {
    verificarFuncao('onOpen', typeof onOpen === 'function', true);
    verificarFuncao('gerarPDF', typeof gerarPDF === 'function', true);
    verificarFuncao('salvarPedido', typeof salvarPedido === 'function', true);
    verificarFuncao('f132AoEditarPedido', typeof f132AoEditarPedido === 'function', true);
    verificarFuncao('validarNumeroAntesDoPDFF13_2', typeof validarNumeroAntesDoPDFF13_2 === 'function', true);
    verificarFuncao('diagnosticarConsolidacaoEuroRomaF13_4', typeof diagnosticarConsolidacaoEuroRomaF13_4 === 'function', true);
    verificarFuncao('f11MenuAoAbrirPedido', typeof f11MenuAoAbrirPedido === 'function', false);
    verificarFuncao('atualizarNumeroPedidoEuroRoma', typeof atualizarNumeroPedidoEuroRoma === 'function', false);
    quantidadeGatilho('f132AoEditarPedido', 1);
    revisarGatilhoAntigo('f133ConstruirMenu_');

    configuracoes.configPrincipalExiste = typeof CONFIG !== 'undefined';
    if (typeof CONFIG === 'undefined') {
      criticos.push('CONFIG_PRINCIPAL_NAO_ENCONTRADA');
    } else {
      configuracoes.saldosLiberados = CONFIG.SALDOS_LIBERADOS;
      configuracoes.consolidadoraIdPreenchido = !!CONFIG.CONSOLIDADORA_ID;
      configuracoes.pastaPdfConfigurada = !!CONFIG.PASTA_PDF;
      if (CONFIG.SALDOS_LIBERADOS !== false) criticos.push('CONFIG_SALDOS_LIBERADOS_NAO_E_FALSE');
      if (CONFIG.CONSOLIDADORA_ID) avisos.push('CONFIG.CONSOLIDADORA_ID foi preenchido; revisar antes de publicar saldos.');
      if (!CONFIG.PASTA_PDF) avisos.push('CONFIG.PASTA_PDF nao configurada; conferir antes de emitir novo PDF.');
    }
    configuracoes.moduloSaldoF11Existe = typeof RETORNO_SALDOS_MENU_F11 !== 'undefined';
    if (typeof RETORNO_SALDOS_MENU_F11 !== 'undefined') {
      configuracoes.permitirPublicacaoF11 = RETORNO_SALDOS_MENU_F11.PERMITIR_PUBLICACAO;
      if (RETORNO_SALDOS_MENU_F11.PERMITIR_PUBLICACAO !== false)
        criticos.push('F11_PERMITIR_PUBLICACAO_NAO_E_FALSE');
    }
    avisos.push('Conferir visualmente se apenas o menu principal de pedidos aparece na planilha.');
  } else {
    verificarFuncao('sincronizarHistoricoPedidosV2', typeof sincronizarHistoricoPedidosV2 === 'function', true);
    verificarFuncao('sincronizarVinculosPedidosF13', typeof sincronizarVinculosPedidosF13 === 'function', true);
    verificarFuncao('diagnosticarSincronizacaoAutomaticaF13_5', typeof diagnosticarSincronizacaoAutomaticaF13_5 === 'function', true);
    verificarFuncao('f135SincronizacaoAgendada', typeof f135SincronizacaoAgendada === 'function', true);
    verificarFuncao('sincronizarAgoraF13_5', typeof sincronizarAgoraF13_5 === 'function', true);
    verificarFuncao('desinstalarSincronizacaoAutomaticaF13_5', typeof desinstalarSincronizacaoAutomaticaF13_5 === 'function', true);
    quantidadeGatilho('f135SincronizacaoAgendada', 1);
    revisarGatilhoAntigo('sincronizarHistoricoPedidosV2');
    revisarGatilhoAntigo('sincronizarVinculosPedidosF13');
    revisarGatilhoAntigo('importarPedidosHistoricos');

    var fontes = ss.getSheetByName('Fontes - Pedidos');
    var lotes = ss.getSheetByName('Pedidos Fonte - Lotes');
    var itens = ss.getSheetByName('Pedidos Fonte - Itens');
    if (!fontes || !lotes || !itens) {
      criticos.push('ABAS_OBRIGATORIAS_AUSENTES');
    } else {
      var configFonte = fontes.getRange('A1:J2').getDisplayValues();
      configuracoes.modoFonte = configFonte[1] ? configFonte[1][7] : '';
      configuracoes.fonteAtiva = configFonte[1] ? configFonte[1][8] : '';
      planilha.lotes = Math.max(0, lotes.getLastRow() - 1);
      planilha.itensFonte = Math.max(0, itens.getLastRow() - 1);
      if (configFonte[0][0] !== 'ID Fornecedor' || lotes.getRange('Q1').getDisplayValue() !== 'Nº Pedido Loja')
        criticos.push('CABECALHOS_ALTERADOS');
      if (configFonte[1] && configFonte[1][7] !== 'SOMENTE PREPARAÇÃO')
        criticos.push('FONTE_NAO_ESTA_EM_SOMENTE_PREPARACAO');
    }
    configuracoes.fase135 = typeof F135_AUTO_V2 === 'undefined' ? 'NAO_IDENTIFICADA' : {
      intervaloMinutos: F135_AUTO_V2.INTERVALO_MINUTOS,
      funcaoGatilho: F135_AUTO_V2.FUNCAO_GATILHO
    };
  }

  // Sao visiveis apenas os gatilhos da conta executora neste projeto.
  var duplicados = Object.keys(frequencias).filter(function(nome){return frequencias[nome] > 1;});
  duplicados.forEach(function(nome){ avisos.push('MAIS_DE_UM_GATILHO_PARA_FUNCAO: ' + nome + ' (' + frequencias[nome] + ')'); });
  avisos.push('Lista de arquivos .gs, declaracoes duplicadas e codigo dos menus exigem revisao do editor; ScriptApp nao fornece esses dados.');
  avisos.push('Os gatilhos exibidos pertencem a conta que executa o diagnostico; verificar outras contas, se houver.');
  var resultado = {
    fase: '13.6', modo: 'SOMENTE_DIAGNOSTICO', projeto: tipo,
    status: criticos.length ? 'REVISAR_CRITICOS' : 'AUDITORIA_AUTOMATICA_SEM_CRITICOS',
    planilha: planilha, funcoes: funcoes, configuracoes: configuracoes,
    gatilhos: gatilhos, contagemGatilhos: frequencias,
    alertasCriticos: criticos, avisos: avisos,
    dadosAlterados: 0, homologacaoAlterada: false,
    estoqueAlterado: false, financeiroAlterado: false,
    inventarioFontesCompleto: false
  };
  Logger.log(JSON.stringify(resultado, null, 2));
  return resultado;
}

function f136Seguro_(fn) {
  try { return fn(); } catch (e) { return 'NAO_DISPONIVEL'; }
}
