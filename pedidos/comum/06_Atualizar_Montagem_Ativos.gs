/**
 * Atualizacao manual da montagem a partir do Cadastro ativo.
 * Modulo 06 - PRODUCAO_ASSISTIDA - mesmo arquivo para EuroRoma e Circulo.
 * Nao altera cadastro, abas de contagem, historicos, pedidos salvos, gatilhos,
 * numeracao, financeiras, saldos da Consolidadora ou publicacao.
 *
 * Operacao sobre Pedido!11:ultimaLinha:
 *   - recompõe somente SKUs ativos na ordem do Cadastro, sem linhas inativas;
 *   - reconstitui a formula de Contagem (E) de cada SKU / familia;
 *   - EuroRoma: recompõe A:D, K e P com o Cadastro (outras formulas ficam);
 *   - Circulo: A:D, J:P e R ja sao formulas dependentes de Q e sao preservadas.
 * Protecao: recusa enquanto houver quantidade de pedido ou dados em F/G.
 */
function pedMontagemTxt_(x) { return String(x===null||x===undefined?'':x).trim(); }
function pedMontagemNorm_(x) {
  return pedMontagemTxt_(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toUpperCase().replace(/\s+/g,' ');
}
function pedMontagemAbaFormula_(nome) {
  return "'" + pedMontagemTxt_(nome).replace(/'/g,"''") + "'";
}
function pedMontagemCatalogoAtivo_(dados) {
  var esperado=['SKU','COD INTERNO','COD FORNECEDOR','PRODUTO','FAMILIA',
    'COD COR','NOME DA COR','UN/PACOTE','UNIDADE','ESTOQUE MIN','ESTOQUE MAX',
    'PRECO UNIT. (R$)','ATIVO'];
  if(!dados.length || dados[0].length<13 ||
      esperado.some(function(h,i){
        return pedMontagemNorm_(dados[0][i]).replace(/[^A-Z0-9]/g,'') !==
          pedMontagemNorm_(h).replace(/[^A-Z0-9]/g,'');
      }))throw new Error('Cabecalho de Cadastro!A1:M1 incompativel. Nenhuma alteracao realizada.');
  var ativos=[],vistos=Object.create(null),total=0;
  for(var i=1;i<dados.length;i++) {
    var r=dados[i],sku=pedMontagemTxt_(r[0]),ativo=pedMontagemNorm_(r[12]);
    if(!sku){if(ativo==='SIM')throw new Error('Cadastro ativo sem SKU na linha '+(i+1));continue;}total++;
    if(ativo!=='SIM')continue;
    if(vistos[sku])throw new Error('SKU ativo duplicado no Cadastro: '+sku+'.');
    vistos[sku]=true;
    if(!r[1]||!r[2]||!r[3]||!r[4]||!r[8])
      throw new Error('Cadastro ativo incompleto: '+sku+' (codigo, produto, familia ou unidade).');
    ativos.push({sku:sku,codigoInterno:pedMontagemTxt_(r[1]),
      codigoFornecedor:pedMontagemTxt_(r[2]),produto:pedMontagemTxt_(r[3]),
      familia:pedMontagemTxt_(r[4]),cor:pedMontagemTxt_(r[5]),
      nomeCor:pedMontagemTxt_(r[6]),unPacote:r[7]||'',unidade:pedMontagemTxt_(r[8])});
  }
  return {ativos:ativos,total:total,inativos:total-ativos.length};
}
function pedMontagemFormulaCirculoR1C1_(familia,limite) {
  if(!Number.isInteger(limite)||limite<3)throw new Error('Limite de contagem invalido: '+familia);
  var sh=pedMontagemAbaFormula_(familia);
  var faixaE=sh+'!R3C5:R'+limite+'C5',faixaF=sh+'!R3C6:R'+limite+'C6';
  return '=IF(RC17="";"";IFNA(IF(INDEX('+faixaE+';MATCH(RC17;'+faixaF+';0))="";"";'+
    'INDEX('+faixaE+';MATCH(RC17;'+faixaF+';0)));""))';
}
function pedMontagemChaveTemplate_(item) {
  return [pedMontagemNorm_(item.familia),pedMontagemNorm_(item.codigoInterno),
    pedMontagemNorm_(item.produto)].join('|');
}
function pedMontagemModeloEuroRoma_(itens,formulasR1C1) {
  var templates=Object.create(null);
  itens.forEach(function(item){
    var formula=formulasR1C1[item.linha]||'';
    if(!formula)return;
    var chave=pedMontagemChaveTemplate_(item),t=templates[chave];
    if(!t)templates[chave]={formula:formula,unico:true};
    else if(t.formula!==formula)t.unico=false;
  });
  return templates;
}
function pedMontagemConferirFamiliasCirculo_(ss,ativos) {
  var familias=Object.create(null),out={formulaPorFamilia:Object.create(null),ausentes:[]};
  ativos.forEach(function(item){
    if(!familias[item.familia])familias[item.familia]=[];
    familias[item.familia].push(item.sku);
  });
  Object.keys(familias).forEach(function(nome){
    var sh=ss.getSheetByName(nome);
    if(!sh)throw new Error('Aba de contagem ausente: '+nome+'. Nenhuma alteracao realizada.');
    if(sh.getMaxColumns()<6)throw new Error('Aba '+nome+' precisa da coluna F (SKU).');
    var limite=sh.getMaxRows();
    if(limite<3)throw new Error('Aba de contagem sem linhas: '+nome);
    var n=Math.max(0,sh.getLastRow()-2),skus=n?sh.getRange(3,6,n,1).getDisplayValues():[];
    var ocorrencias=Object.create(null);
    skus.forEach(function(r){
      var sku=pedMontagemTxt_(r[0]);if(sku)ocorrencias[sku]=(ocorrencias[sku]||0)+1;
    });
    familias[nome].forEach(function(sku){
      if((ocorrencias[sku]||0)>1)
        throw new Error('SKU '+sku+' duplicado na aba de contagem '+nome+'.');
      if(!ocorrencias[sku])out.ausentes.push({sku:sku,familia:nome});
    });
    out.formulaPorFamilia[nome]=pedMontagemFormulaCirculoR1C1_(nome,limite);
  });
  return out;
}

/**
 * Reconstitui as formulas de apoio por SKU. Isso corrige "buracos" de formula
 * em linhas vazias da Círculo quando a lista de ativos e compactada.
 * H (SUGERIDO) e excepcional: alguns produtos são comprados em pacote (PT),
 * e a formula com ROUNDUP precisa acompanhar o SKU, nunca o numero da linha.
 */
function pedMontagemFormulasApoio_(config,ativos,existentes,formulas,valores,skus) {
  var cols=config.idFornecedor==='CIRCULO'?
    [0,1,2,3,7,9,10,11,12,13,14,15,17]:[7];
  var modelos=Object.create(null),modelosH=Object.create(null),saida=Object.create(null);
  cols.forEach(function(col){saida[col]=[];});
  // A coluna H (indice 7) usa um modelo especifico por familia e unidade,
  // apenas para SKUs novos sem formula anterior.
  skus.forEach(function(r,i){
    var sku=pedMontagemTxt_(r[0]);if(!sku)return;
    var chave=pedMontagemNorm_(valores[i][17])+'|'+pedMontagemNorm_(valores[i][9]);
    var f=pedMontagemTxt_(formulas[i][7]);
    if(!f)return;
    if(!modelosH[chave])modelosH[chave]={formula:f,unico:true};
    else if(modelosH[chave].formula!==f)modelosH[chave].unico=false;
  });
  // Outras colunas usam formula de referencia ao Cadastro, sem variacao por familia.
  cols.filter(function(c){return c!==7;}).forEach(function(col){
    var f='';
    for(var i=0;i<formulas.length;i++)
      if(formulas[i][col]){f=formulas[i][col];break;}
    if(!f)throw new Error('Nao ha formula-modelo na coluna '+(col+1)+'.');
    modelos[col]=f;
  });
  ativos.forEach(function(a){
    var i=existentes[a.sku],temOrigem=i!==undefined;
    cols.forEach(function(col){
      var f=temOrigem?pedMontagemTxt_(formulas[i][col]):'';
      if(!f&&temOrigem&&pedMontagemTxt_(valores[i][col]))
        throw new Error('Valor manual na coluna '+(col+1)+' do SKU '+a.sku+
          '. Atualizacao bloqueada para nao sobrescrever.');
      if(!f&&col===7){
        var chave=pedMontagemNorm_(a.familia)+'|'+pedMontagemNorm_(a.unidade);
        var modelo=modelosH[chave];
        if(modelo&&modelo.unico)f=modelo.formula;
      }
      if(!f&&col!==7)f=modelos[col];
      if(!f)throw new Error('Sem formula H confiavel para SKU '+a.sku+
        ' (familia/unidade: '+a.familia+'/'+a.unidade+').');
      saida[col].push([f]);
    });
  });
  return saida;
}

function pedMontagemPlanejarAtivos_() {
  var c=pedConfiguracao_(),ss=SpreadsheetApp.getActiveSpreadsheet();
  if(ss.getId()!==c.idMontagem)throw new Error('Montagem incorreta.');
  var pedido=ss.getSheetByName('Pedido'),cad=ss.getSheetByName('Cadastro');
  if(!pedido||!cad)throw new Error('Aba Pedido ou Cadastro ausente.');
  if(c.primeiraLinha!==11||c.ultimaLinha>pedido.getMaxRows())
    throw new Error('Limite do Pedido nao corresponde a Configuracoes.');
  var totalLinhas=c.ultimaLinha-c.primeiraLinha+1;
  var base=pedMontagemCatalogoAtivo_(cad.getRange(1,1,cad.getLastRow(),13).getDisplayValues());
  if(!base.ativos.length)throw new Error('Nenhum SKU ativo no Cadastro.');
  if(base.ativos.length>totalLinhas)
    throw new Error('Ha '+base.ativos.length+' ativos, mas somente '+totalLinhas+
      ' linhas de montagem. Amplie a estrutura antes.');
  var q=pedido.getRange(c.primeiraLinha,17,totalLinhas,1).getDisplayValues();
  var valoresAntigos=pedido.getRange(c.primeiraLinha,1,totalLinhas,18).getDisplayValues();
  var todasFormulas=pedido.getRange(c.primeiraLinha,1,totalLinhas,18).getFormulasR1C1();
  var e=todasFormulas.map(function(r){return [r[4]];});
  var quantidades=pedido.getRange(c.primeiraLinha,9,totalLinhas,1).getValues();
  var fg=pedido.getRange(c.primeiraLinha,6,totalLinhas,2);
  var dadosFg=fg.getValues(),formulasFg=fg.getFormulasR1C1();
  var existentes=Object.create(null),formulasPorSku=Object.create(null);
  for(var i=0;i<totalLinhas;i++){
    var sku=pedMontagemTxt_(q[i][0]);
    if(sku){
      if(existentes[sku]!==undefined)throw new Error('SKU duplicado na montagem: '+sku);
      existentes[sku]=i;formulasPorSku[sku]=todasFormulas[i];
    }
    var qtd=quantidades[i][0];
    if(qtd!==''&&qtd!==null&&qtd!==0&&qtd!=='0')
      throw new Error('Existe QTD PEDIR preenchida em I'+(c.primeiraLinha+i)+
        '. Salve/conclua ou limpe a montagem antes de atualizar os SKUs.');
    if(dadosFg[i].some(function(v){return v!==''&&v!==null;}) ||
       formulasFg[i].some(function(v){return !!v;}))
      throw new Error('F/G tem saldo ou formula em '+(c.primeiraLinha+i)+
        '. Atualizacao bloqueada para nao deslocar dados por SKU.');
  }
  var formulasApoio=pedMontagemFormulasApoio_(
    c,base.ativos,existentes,todasFormulas,valoresAntigos,q);
  var contagem=[],ausentes=[],semFormula=[],mapa=null,templates=null;
  if(c.idFornecedor==='CIRCULO'){
    mapa=pedMontagemConferirFamiliasCirculo_(ss,base.ativos);
    ausentes=mapa.ausentes;
    contagem=base.ativos.map(function(a){return [mapa.formulaPorFamilia[a.familia]];});
  }else if(c.idFornecedor==='EUROROMA'){
    var antigos=Object.keys(existentes).map(function(sku){
      var r=existentes[sku],old=valoresAntigos[r];
      return {sku:sku,familia:old[17],codigoInterno:old[15],produto:old[1],linha:r};
    });
    var porIndice=e.map(function(z){return z[0];});
    templates=pedMontagemModeloEuroRoma_(antigos,porIndice);
    contagem=base.ativos.map(function(a){
      var f=formulasPorSku[a.sku]&&formulasPorSku[a.sku][4];
      if(!f){
        var template=templates[pedMontagemChaveTemplate_(a)];
        if(template&&template.unico&&/MATCH\(|SUMIFS\(/i.test(template.formula))
          f=template.formula;
      }
      if(!f)semFormula.push(a.sku);
      return [f||''];
    });
  }else throw new Error('Fornecedor nao autorizado: '+c.idFornecedor);
  if(semFormula.length)
    throw new Error('Sem modelo confiavel de CONTAGEM na EuroRoma para: '+
      semFormula.slice(0,12).join(', ')+'. Vincule a familia manualmente antes de atualizar.');
  var novas=base.ativos.filter(function(a){return existentes[a.sku]===undefined;}).length,
      removidas=Object.keys(existentes).filter(function(sku){return !base.ativos.some(function(a){return a.sku===sku;});}).length,
      novaOrdem=base.ativos.filter(function(a,i){return pedMontagemTxt_(q[i][0])!==a.sku;}).length;
  var res={fornecedor:c.idFornecedor,pedido:pedido,cadastro:cad,config:c,
    ativos:base.ativos,contagem:contagem,apoio:formulasApoio,ausentes:ausentes,
    anteriores:Object.keys(existentes).length,novos:novas,removidos:removidas,
    reposicionados:novaOrdem,capacidade:totalLinhas,
    inicio:c.primeiraLinha,limite:c.ultimaLinha,planilha:ss};
  res.assinatura=Utilities.base64Encode(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify({ativo:base.ativos,antes:q,formulas:e,quantidades:quantidades,
      fg:dadosFg,formulasFg:formulasFg,contagem:contagem,formulas:todasFormulas,apoio:formulasApoio})));
  return res;
}
function pedMontagemResumo_(p) {
  return 'Fornecedor: '+p.fornecedor+'\nAtivos no Cadastro: '+p.ativos.length+
    '\nItens atuais na montagem: '+p.anteriores+
    '\nNovos: '+p.novos+' | Inativos/removidos: '+p.removidos+
    '\nPosicoes alteradas: '+p.reposicionados+
    '\nSKUs sem linha na aba da familia: '+p.ausentes.length+
    (p.ausentes.length?'\nExemplos: '+p.ausentes.slice(0,8).map(function(x){
      return x.sku+' ('+x.familia+')';}).join(', '):'')+
    '\n\nEsta operacao altera apenas linhas da aba Pedido, preservando as contagens nas familias.'+
    '\nNao cria pedidos nem importa na Consolidadora.';
}
function pedPreviaAtualizarMontagemAtivos() {
  var p=pedMontagemPlanejarAtivos_();
  var out={status:'PREVIA_SEM_GRAVACAO',fornecedor:p.fornecedor,
    cadastroAtivo:p.ativos.length,montagemAnterior:p.anteriores,
    novos:p.novos,removidos:p.removidos,reposicionados:p.reposicionados,
    contagensSemSkuNaFamilia:p.ausentes,dadosAlterados:0};
  Logger.log(JSON.stringify(out,null,2));return out;
}
function pedAtualizarMontagemAtivos(){
  var previa=pedMontagemPlanejarAtivos_(),ui=SpreadsheetApp.getUi();
  var decisao=ui.alert('Atualizar montagem pelos produtos ativos?',
    pedMontagemResumo_(previa)+'\n\nConfirmar a atualizacao?',ui.ButtonSet.YES_NO);
  if(decisao!==ui.Button.YES)return {status:'CANCELADO',dadosAlterados:0};
  var lock=LockService.getDocumentLock()||LockService.getScriptLock();
  if(!lock.tryLock(30000))throw new Error('Outra operacao esta em andamento.');
  try{
    var p=pedMontagemPlanejarAtivos_();
    if(p.assinatura!==previa.assinatura)
      throw new Error('Cadastro ou montagem mudaram durante a confirmacao. Gere nova previa.');
    var n=p.capacidade,a=p.ativos.length,inicio=p.inicio;
    var skus=Array.from({length:n},function(_,i){return [i<a?p.ativos[i].sku:''];});
    // Grava somente colunas necessarias; as formulas de apoio H/J/R ficam intactas.
    if(p.fornecedor==='EUROROMA'){
      var abcd=Array.from({length:n},function(_,i){
        if(i>=a)return ['','','',''];
        var x=p.ativos[i];return [x.codigoFornecedor,x.produto,x.cor,x.nomeCor];
      });
      var un=Array.from({length:n},function(_,i){return [i<a?p.ativos[i].unPacote:''];});
      var internos=Array.from({length:n},function(_,i){return [i<a?p.ativos[i].codigoInterno:''];});
      p.pedido.getRange(inicio,1,n,4).setValues(abcd);
      p.pedido.getRange(inicio,11,n,1).setValues(un);
      p.pedido.getRange(inicio,16,n,1).setValues(internos);
    }
    p.pedido.getRange(inicio,17,n,1).setValues(skus);
    // Restaura as formulas de apoio por SKU, mesmo ao compactar linhas vazias.
    var apoio=p.apoio;
    p.pedido.getRange(inicio,8,a,1).setFormulasR1C1(apoio[7]);
    if(p.fornecedor==='CIRCULO'){
      var blocoABCD=Array.from({length:a},function(_,i){
        return [apoio[0][i][0],apoio[1][i][0],apoio[2][i][0],apoio[3][i][0]];
      });
      var blocoJP=Array.from({length:a},function(_,i){
        return [apoio[9][i][0],apoio[10][i][0],apoio[11][i][0],
          apoio[12][i][0],apoio[13][i][0],apoio[14][i][0],apoio[15][i][0]];
      });
      p.pedido.getRange(inicio,1,a,4).setFormulasR1C1(blocoABCD);
      p.pedido.getRange(inicio,10,a,7).setFormulasR1C1(blocoJP);
      p.pedido.getRange(inicio,18,a,1).setFormulasR1C1(apoio[17]);
    }
    // Uma unica escrita substitui E pelas formulas de cada SKU e esvazia o excedente.
    var formulasE=Array.from({length:n},function(_,i){return [i<a?p.contagem[i][0]:''];});
    p.pedido.getRange(inicio,5,n,1).setFormulasR1C1(formulasE);
    SpreadsheetApp.flush();
    var gravados=p.pedido.getRange(inicio,17,n,1).getDisplayValues();
    if(gravados.some(function(r,i){return r[0]!==skus[i][0];}))
      throw new Error('Verificacao de SKU falhou. Inspecione a montagem antes de repetir.');
    var resultado={status:'MONTAGEM_ATUALIZADA',fornecedor:p.fornecedor,
      ativos:a,removidos:p.removidos,novos:p.novos,
      semSkuContagem:p.ausentes,importadosNaConsolidadora:0,
      gatilhosCriados:0,saldosExternosAlterados:0};
    Logger.log(JSON.stringify(resultado,null,2));
    ui.alert('Atualizacao concluida',pedMontagemResumo_(p),ui.ButtonSet.OK);
    return resultado;
  }finally{lock.releaseLock();}
}
