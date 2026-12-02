/** Único onOpen do projeto: não cria gatilhos nem altera células. */
function onOpen(){
  var c=pedConfiguracao_();
  var menu=SpreadsheetApp.getUi().createMenu('📦 Pedidos '+c.idFornecedor);
  menu.addItem('Ver pedido','verPedido')
    .addItem('Conferir numeração (sem gravar)','diagnosticarNumeracaoPedidoF13_2')
    .addItem('Auditoria do pedido / V3 (sem gravar)','diagnosticarPedidosUnificados')
    .addSeparator()
    .addItem('Atualizar abas de contagem','pedAtualizarAbasContagem')
    .addItem('Atualizar montagem com ativos','pedAtualizarMontagemAtivos')
    .addItem('Atualizar estrutura completa','pedAtualizarEstruturaCompleta')
    .addSeparator();
  if(pedConfiguracao_().exportarPdf)menu.addItem('Exportar PDF','gerarPDF');
  if(pedConfiguracao_().exportarXlsx)menu.addItem('Exportar Excel (XLSX)','gerarXLSX');
  if(pedConfiguracao_().exportarPdf&&pedConfiguracao_().exportarXlsx)
    menu.addItem('Exportar PDF + Excel','gerarPDFeXLSX');
  if(pedConfiguracao_().exportarPdf||pedConfiguracao_().exportarXlsx)
    menu.addSeparator();
  menu.addItem('Salvar pedido no histórico','salvarPedido')
    .addToUi();
}
function diagnosticarPedidosUnificados(){ return diagnosticarMultifornecedorF13_7(); }

function diagnosticarConsolidacaoPedidosF13_8() {
  var {ss,pedido}=pedPedido_();
  var q=pedQtdPedida_(pedido);
  var n=pedStr_(pedido.getRange('B5').getDisplayValue());
  var hist=SpreadsheetApp.openById(CONFIG.PLANILHA_HISTORICO_ID);
  var control=pedAba_(hist,'Controle - Numeração');
  var reservas=control.getLastRow()>1?
    control.getRange(2,1,control.getLastRow()-1,5).getDisplayValues():[];
  var indices=pedAba_(hist,CONFIG.ABA_HISTORICO_INDICE);
  var jaSalvos=indices.getLastRow()>3?
    indices.getRange(4,1,indices.getLastRow()-3,1).getDisplayValues():[];
  var gatilhos=ScriptApp.getProjectTriggers();
  var out={fase:'13.8',modo:'SOMENTE_DIAGNOSTICO',
    numeroExibido:n,itensMontagem:q.itens,quantidade:q.quantidade,
    historicosNoIndice:jaSalvos.filter(function(x){return new RegExp('^'+CONFIG.PREFIXO+'-').test(x[0]);}).length,
    reservasRegistradas:reservas.filter(function(x){return x[0];}).length,
    reservasAtivas:reservas.filter(function(x){return x[4]==='RESERVADO';}).map(function(x){return x[0];}),
    gatilhosReserva:gatilhos.filter(function(t){return t.getHandlerFunction()==='f132AoEditarPedido';}).length,
    gatilhosMenuTemporario:gatilhos.filter(function(t){return t.getHandlerFunction()==='f133ConstruirMenu_';}).length,
    validacaoReservaIntegrada:typeof validarNumeroAntesDoPDFF13_2==='function',
    funcaoPDF:typeof gerarPDF==='function',funcaoSalvar:typeof salvarPedido==='function',
    pastaPDFConfigurada:!!pedStr_(CONFIG.PASTA_PDF),
    ambiente:CONFIG.AMBIENTE,perfil:CONFIG.PERFIL_INSTALACAO,
    exportacaoPDFHabilitada:pedConfiguracao_().exportarPdf,
    exportacaoXLSXHabilitada:pedConfiguracao_().exportarXlsx,
    dadosAlterados:0,operacionalAlterado:false,financeiroAlterado:false};
  Logger.log(JSON.stringify(out,null,2));return out;
}




/** PEDIDOS UNIFICADOS V1 — auditoria F13.7 revisada para V3.
 * 100% SOMENTE LEITURA. Nenhum saldo, número, PDF, histórico ou gatilho é criado.
 */
/**
 * FASE 13.7 — AUDITORIA MULTIFORNECEDOR, 100% LEITURA
 * Incluir com os quatro arquivos do pacote, sem versões antigas, em cada planilha
 * de pedidos (EuroRoma e Círculo). Execute apenas:
 *   diagnosticarMultifornecedorF13_7()
 * Não altera células, não cria pedidos, PDFs, gatilhos ou movimentações.
 * Os dois fornecedores são identificados a partir de Configurações!A:B.
 * Lê a Consolidadora V3 a partir da aba Configurações.
 */
function pedConsolidadoraId_(){ return pedConfiguracao_().idConsolidadoraV3; }

/** Projeção em memória de uma linha do cadastro único Fornecedores da V3. */
function pedFonteCadastroV3_(r) {
  if (!Array.isArray(r) || r.length < 12)
    throw new Error('Linha de Fornecedores V3 incompleta.');
  return {
    idFornecedor:r[0], nome:r[1], cnpj:r[2], ativoFornecedor:r[3],
    idFonte:r[4], montagem:r[5], historico:r[6], abaMontagem:r[7],
    prefixoHistorico:r[8], modo:r[9], fonteAtiva:r[10], observacoes:r[11]
  };
}

function diagnosticarMultifornecedorF13_7() {
  var erros = [], pendencias = [], observacoes = [];
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Abra o Apps Script pelo menu Extensões da planilha de pedidos.');

  function exigir(condicao, mensagem) { if (!condicao) erros.push(mensagem); }
  function avisar(condicao, mensagem) { if (!condicao) pendencias.push(mensagem); }
  function texto(v) { return String(v === null || v === undefined ? '' : v).trim(); }
  function rotulo(v) {
    return texto(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  function idPlanilha(v) {
    var a = texto(v), match = a.match(/\/spreadsheets\/d\/([\w-]+)/);
    return match ? match[1] : a;
  }
  function cnpj(v) { var digitos = texto(v).replace(/\D/g, ''); return digitos ? digitos.padStart(14, '0') : ''; }
  function aba(arquivo, nome) {
    var sh = arquivo.getSheetByName(nome);
    if (!sh) throw new Error('Aba não encontrada: ' + nome + ' em ' + arquivo.getName());
    return sh;
  }
  function limite(v, descricao) {
    var n = Number(v);
    if (!Number.isInteger(n) || n < 1) throw new Error('Configuração inválida: ' + descricao);
    return n;
  }

  var cfgAba = aba(ss, 'Configurações');
  var cfgDados = cfgAba.getRange(1, 1, Math.max(15, Math.min(cfgAba.getLastRow(), 80)), 2).getDisplayValues();
  var cfg = {};
  cfgDados.forEach(function(r) { if (texto(r[0])) cfg[rotulo(r[0])] = texto(r[1]); });
  function ler(nome) { return cfg[rotulo(nome)] || ''; }
  var fornecedor = ler('ID fornecedor');
  var prefixo = ler('Prefixo pedido');
  var montagemId = idPlanilha(ler('ID planilha montagem'));
  var historicoId = idPlanilha(ler('ID histórico pedidos'));
  var cnpjCfg = cnpj(ler('CNPJ fornecedor'));
  var primeira = limite(ler('Primeira linha de itens'), 'Primeira linha de itens');
  var ultima = limite(ler('Última linha de itens'), 'Última linha de itens');
  var colunaQtd = limite(ler('Coluna quantidade'), 'Coluna quantidade');
  exigir(!!fornecedor && !!prefixo && !!historicoId && !!cnpjCfg, 'IDENTIFICACAO_FORNECEDOR_INCOMPLETA');
  exigir(montagemId === ss.getId(), 'ID_MONTAGEM_DIVERGE_DA_PLANILHA_ABERTA');
  exigir(montagemId !== historicoId, 'MONTAGEM_E_HISTORICO_COM_MESMO_ID');
  exigir(primeira === 11 && ultima >= primeira, 'LIMITES_DE_LINHAS_INCOMPATIVEIS');
  exigir(colunaQtd === 9, 'COLUNA_QUANTIDADE_NAO_E_I');
  exigir(/^[A-Z]{2,6}$/.test(prefixo), 'PREFIXO_INCOMPATIVEL');

  var pedido = aba(ss, 'Pedido');
  var pdf = aba(ss, 'Pedido PDF');
  var cadastro = aba(ss, 'Cadastro');
  var cab = pedido.getRange('A10:R10').getDisplayValues()[0];
  var esperado = {0:'COD FORN', 5:'SALDO FÁBRICA', 6:'EM TRANSPORTE', 8:'QTD PEDIR', 9:'UNIDADE', 15:'COD INTERNO', 16:'SKU'};
  Object.keys(esperado).forEach(function(x) {
    if (rotulo(cab[+x]) !== rotulo(esperado[x])) erros.push('CABECALHO_PEDIDO_DIVERGENTE_' + (+x + 1));
  });
  var codigoFormula = pedido.getRange('B5').getFormula();
  exigir(!!codigoFormula, 'FORMULA_NUMERO_PEDIDO_B5_AUSENTE');
  if (codigoFormula) exigir(codigoFormula.indexOf('"' + prefixo + '-"') >= 0, 'PREFIXO_NAO_CONFERE_COM_FORMULA_B5');
  avisar(!!pdf.getRange('A1').getFormula(), 'PDF_A1_SEM_FORMULA_DE_CABECALHO');
  avisar(!!pdf.getRange('A11').getFormula(), 'PDF_A11_SEM_FORMULA_DE_ITENS');
  exigir(ultima <= pedido.getMaxRows(), 'ULTIMA_LINHA_EXCEDE_GRID_PEDIDO');
  avisar(ultima <= pdf.getMaxRows(), 'PDF_PODE_NAO_COMPORTAR_TODOS_OS_ITENS');

  var hist = SpreadsheetApp.openById(historicoId);
  var indice = aba(hist, 'Índice');
  var controle = aba(hist, 'Controle - Numeração');
  exigir(indice.getRange('A3').getDisplayValue() === 'Nº PEDIDO', 'INDICE_A3_INVALIDO');
  var cc = controle.getRange('A1:L1').getDisplayValues()[0];
  exigir(cc[0] === 'Número Pedido' && cc[4] === 'Status' && cc[5] === 'ID Planilha Montagem', 'CONTROLE_NUMERACAO_INVALIDO');
  var registros = controle.getLastRow() > 1 ? controle.getRange(2, 1, controle.getLastRow() - 1, 12).getDisplayValues() : [];
  var reservas = registros.filter(function(r) { return r[4] === 'RESERVADO' && idPlanilha(r[5]) === montagemId; });
  if (reservas.length > 1) erros.push('MAIS_DE_UMA_RESERVA_ATIVA:' + reservas.length);

  var cadCab = cadastro.getRange('A1:M1').getDisplayValues()[0];
  exigir(rotulo(cadCab[0]) === 'SKU' && rotulo(cadCab[2]) === 'CODFORNECEDOR' && rotulo(cadCab[8]) === 'UNIDADE' && rotulo(cadCab[12]) === 'ATIVO', 'CABECALHOS_CADASTRO_INVALIDOS');
  var cad = cadastro.getLastRow() > 1 ? cadastro.getRange(2, 1, cadastro.getLastRow() - 1, 13).getDisplayValues() : [];
  var total = 0, ativos = 0, semCodigoInterno = 0, inativosSemCodigo = 0, ativosSemCodigo = 0, ativosSemUnidade = 0;
  var chaves = Object.create(null), duplicacoes = [], cadastroPorSku = Object.create(null);
  cad.forEach(function(r, i) {
    if (!texto(r[0])) return;
    total++;
    cadastroPorSku[texto(r[0])] = r;
    var ativo = rotulo(r[12]) === 'SIM';
    if (!texto(r[1])) semCodigoInterno++;
    if (!ativo) { if (!texto(r[2])) inativosSemCodigo++; return; }
    ativos++;
    if (!texto(r[2])) { ativosSemCodigo++; return; }
    if (!texto(r[8])) { ativosSemUnidade++; return; }
    var chave = rotulo(r[2]) + '|' + rotulo(r[8]);
    if (chaves[chave]) duplicacoes.push({primeira:chaves[chave], outra:i+2, chave:chave});
    else chaves[chave] = i+2;
  });
  exigir(!ativosSemCodigo, 'PRODUTOS_ATIVOS_SEM_COD_FORNECEDOR:' + ativosSemCodigo);
  exigir(!ativosSemUnidade, 'PRODUTOS_ATIVOS_SEM_UNIDADE:' + ativosSemUnidade);
  exigir(!duplicacoes.length, 'COD_FORNECEDOR_E_UNIDADE_DUPLICADOS:' + duplicacoes.length);
  if (semCodigoInterno) observacoes.push('Cód interno ausente em '+semCodigoInterno+' SKU(s); o script antigo da EuroRoma bloqueia o salvamento desses itens.');
  if (inativosSemCodigo) observacoes.push(inativosSemCodigo+' SKU(s) inativos sem código do fornecedor (não devem ser encomendados).');

  var qtd = pedido.getRange(primeira, colunaQtd, ultima - primeira + 1, 1).getValues();
  var itensPedindo = 0, qtyInvalida = 0, itensSemCodigoInterno = 0, itensInvalidos = [];
  var montagemLinhas = pedido.getRange(primeira, 1, ultima - primeira + 1, 17).getDisplayValues();
  qtd.forEach(function(row, i) {
    var v = row[0]; if (v === '' || v == null) return;
    if (typeof v !== 'number' || !isFinite(v) || v < 0) { qtyInvalida++; return; }
    if (v <= 0) return;
    itensPedindo++;
    var item = montagemLinhas[i], sku = texto(item[16]), doCadastro = cadastroPorSku[sku];
    if (!texto(item[15])) itensSemCodigoInterno++;
    if (!sku || !doCadastro) itensInvalidos.push('LINHA_' + (primeira+i) + '_SKU_NAO_CADASTRADO');
    else if (rotulo(doCadastro[12]) !== 'SIM') itensInvalidos.push('LINHA_' + (primeira+i) + '_SKU_INATIVO');
    else if (!texto(item[0]) || rotulo(item[0]) !== rotulo(doCadastro[2])) itensInvalidos.push('LINHA_' + (primeira+i) + '_COD_FORNECEDOR_DIVERGENTE');
    else if (!texto(item[9]) || rotulo(item[9]) !== rotulo(doCadastro[8])) itensInvalidos.push('LINHA_' + (primeira+i) + '_UNIDADE_DIVERGENTE');
  });
  exigir(!qtyInvalida, 'QUANTIDADES_INVALIDAS_NA_MONTAGEM:' + qtyInvalida);
  if (itensInvalidos.length) erros.push('ITENS_PEDIDOS_INCOMPATIVEIS_COM_CADASTRO:' + itensInvalidos.slice(0,10).join(','));
  if (itensSemCodigoInterno) observacoes.push('Pedido em montagem contém '+itensSemCodigoInterno+' item(ns) sem cód interno; script F13.4 original bloquearia o salvamento.');
  var trig = ScriptApp.getProjectTriggers().map(function(t) {
    return {funcao:t.getHandlerFunction(), evento:String(t.getEventType())};
  });
  var tReservas = trig.filter(function(t) { return t.funcao === 'f132AoEditarPedido'; }).length;
  var tAntigos=trig.filter(function(t){ return t.funcao==='f11MenuAoAbrirPedido'||t.funcao==='f133ConstruirMenu_'; });
  avisar(tAntigos.length===0, 'GATILHOS_LEGADOS_A_REVISAR_'+tAntigos.map(function(t){return t.funcao;}).join('_'));
  avisar(tReservas === 1, 'GATILHO_RESERVA_F132_ESPERADO_1_ENCONTRADO_' + tReservas);
  avisar(typeof gerarPDF === 'function' && typeof salvarPedido === 'function', 'MOTOR_PDF_OU_HISTORICO_NAO_INSTALADO');
  avisar(typeof validarNumeroAntesDoPDFF13_2 === 'function', 'VALIDADOR_F132_NAO_INSTALADO');
  if (typeof CONFIG !== 'undefined' && CONFIG.SALDOS_LIBERADOS === true) erros.push('PUBLICACAO_DE_SALDOS_NAO_AUTORIZADA');
  exigir(rotulo(ler('Publicação de saldos'))==='DESATIVADA', 'PUBLICACAO_COMERCIAL_DEVE_FICAR_DESATIVADA');
  if (typeof RETORNO_SALDOS_MENU_F11 !== 'undefined' && RETORNO_SALDOS_MENU_F11.PERMITIR_PUBLICACAO === true) erros.push('PUBLICACAO_LEGADA_F11_NAO_AUTORIZADA');

  var centralId=pedConsolidadoraId_();
  exigir(!!centralId, 'ID_CONSOLIDADORA_V3_AUSENTE');
  if (!centralId) throw new Error('Informe ID Consolidadora V3 em Configurações antes de auditar.');
  var central = SpreadsheetApp.openById(centralId);
  exigir(central.getId()===centralId, 'CONSOLIDADORA_V3_ID_DIVERGENTE');

  // V3: a fonte de pedidos está no cadastro único Fornecedores (A:L).
  // A antiga aba "Fontes - Pedidos" foi eliminada e não deve ser recriada.
  var fornecedoresAba = aba(central, 'Fornecedores');
  var cabV3 = fornecedoresAba.getRange(1, 1, 1, 12).getDisplayValues()[0];
  var esperadoV3 = ['ID Fornecedor','Nome','CNPJ','Ativo','ID Fonte Pedidos',
    'ID Planilha Montagem','ID Planilha Histórico','Aba Montagem',
    'Prefixo Histórico','Modo Integração','Fonte Pedidos Ativa','Observações'];
  var esquemaV3Valido = esperadoV3.every(function(t, i) {
    return rotulo(cabV3[i]) === rotulo(t);
  });
  exigir(esquemaV3Valido, 'CABECALHOS_FORNECEDORES_V3_DIVERGENTES');
  var fornecedores = esquemaV3Valido && fornecedoresAba.getLastRow() > 1 ?
    fornecedoresAba.getRange(2, 1, fornecedoresAba.getLastRow() - 1, 12).getDisplayValues() : [];
  var registrosFonte = fornecedores.map(pedFonteCadastroV3_).filter(function(r) {
    return idPlanilha(r.montagem) === montagemId;
  });
  avisar(registrosFonte.length === 1, 'FONTE_CENTRAL_CADASTROS_ENCONTRADOS_' + registrosFonte.length);
  if (registrosFonte.length === 1) {
    var r = registrosFonte[0];
    exigir((rotulo(r.idFonte) === rotulo(fornecedor) || rotulo(r.idFornecedor) === rotulo(fornecedor)), 'FONTE_CENTRAL_ID_FORNECEDOR_DIVERGENTE');
    exigir(cnpj(r.cnpj) === cnpjCfg, 'FONTE_CENTRAL_CNPJ_DIVERGENTE');
    exigir(idPlanilha(r.historico) === historicoId, 'FONTE_CENTRAL_HISTORICO_DIVERGENTE');
    avisar(rotulo(r.ativoFornecedor) === 'SIM', 'FORNECEDOR_CENTRAL_AINDA_INATIVO_NA_IMPLANTACAO');
    avisar(rotulo(r.fonteAtiva) === 'SIM', 'FONTE_CENTRAL_INATIVA');
    avisar(rotulo(r.modo) === 'SOMENTEPREPARACAO', 'MODO_FONTE_FORA_DE_SOMENTE_PREPARACAO_REVISAR');
    avisar(rotulo(r.abaMontagem) === 'PEDIDO', 'FONTE_CENTRAL_ABA_MONTAGEM_DIVERGENTE');
    avisar(texto(r.prefixoHistorico) === 'Pedido_', 'FONTE_CENTRAL_PREFIXO_HISTORICO_DIVERGENTE');
  }

  var saida = {
    fase:'13.7', modo:'SOMENTE_DIAGNOSTICO', ambiente:CONFIG.AMBIENTE, perfil:CONFIG.PERFIL_INSTALACAO,
    status:erros.length ? 'CORRIGIR_CRITICOS' : (pendencias.length ? 'PREPARADA_COM_PENDENCIAS' : 'ESTRUTURA_PRONTA_PARA_PRODUCAO_ASSISTIDA'),
    fornecedor:fornecedor, prefixo:prefixo, cnpj:cnpjCfg,
    ids:{montagem:montagemId,historico:historicoId,consolidadoraV3:centralId},
    linhas:{inicio:primeira,fim:ultima,colunaQuantidade:colunaQtd},
    catalogo:{sku:total,ativos:ativos,semCodigoInterno:semCodigoInterno,inativosSemCodigoFornecedor:inativosSemCodigo,ativosSemCodigoFornecedor:ativosSemCodigo,ativosSemUnidade:ativosSemUnidade,duplicatasCodigoUnidade:duplicacoes.slice(0,10)},
    montagem:{itensComQuantidade:itensPedindo,quantidadesInvalidas:qtyInvalida,itensSemCodigoInterno:itensSemCodigoInterno,itensInvalidos:itensInvalidos.slice(0,10),numeroAtual:pedido.getRange('B5').getDisplayValue()},
    historico:{reservasAtivas:reservas.map(function(r){return r[0];}),qtdAbasPedido:hist.getSheets().filter(function(sh){return /^Pedido_\d{4}-\d\d-\d\d_/.test(sh.getName());}).length},
    central:{fontesEncontradas:registrosFonte.length,modoFonte:registrosFonte[0]?registrosFonte[0].modo:'SEM_CADASTRO'},
    rotinas:{gerarPDF:typeof gerarPDF==='function',salvarPedido:typeof salvarPedido==='function',f132AoEditarPedido:typeof f132AoEditarPedido==='function'},
    gatilhos:trig, errosCriticos:erros, pendencias:pendencias, observacoes:observacoes,
    celulasAlteradas:0, pedidosCriados:0, pdfsCriados:0, gatilhosCriados:0, homologacaoAlterada:false,
    financeiroAlterado:false, saldosAlterados:false
  };
  Logger.log(JSON.stringify(saida, null, 2));
  return saida;
}
/** Inventário rápido das rotinas e gatilhos sem qualquer alteração. */
function diagnosticarGatilhosPedidosUnificados(){
  var ss=SpreadsheetApp.getActiveSpreadsheet(),cfg=pedConfiguracao_();
  var triggers=ScriptApp.getProjectTriggers().map(function(t){return {
    funcao:t.getHandlerFunction(),evento:String(t.getEventType()),origem:t.getTriggerSourceId()||''
  };});
  var f132=triggers.filter(function(t){return t.funcao==='f132AoEditarPedido';});
  var antigos=triggers.filter(function(t){return ['f11MenuAoAbrirPedido','f133ConstruirMenu_'].includes(t.funcao);});
  var saida={versao:'PEDIDOS_UNIFICADOS_V1',ambiente:CONFIG.AMBIENTE,perfil:CONFIG.PERFIL_INSTALACAO,fornecedor:cfg.idFornecedor,
    montagem:ss.getId(),numGatilhosF132:f132.length,gatilhosAntigos:antigos,
    gatilhos:triggers,avisos:[],dadosAlterados:0};
  if(f132.length!==1)saida.avisos.push('Deve existir UM gatilho f132AoEditarPedido; instale somente se ausente.');
  if(antigos.length)saida.avisos.push('Remova manualmente gatilhos obsoletos F11/F13.3 após migrar os arquivos.');
  Logger.log(JSON.stringify(saida,null,2)); return saida;
}

function diagnosticarConsolidacaoEuroRomaF13_4(){ return diagnosticarConsolidacaoPedidosF13_8(); }
