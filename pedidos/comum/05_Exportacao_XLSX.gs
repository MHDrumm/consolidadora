/**
 * PEDIDOS UNIFICADOS V1 — exportação comercial XLSX em produção assistida.
 * A aba "Pedido PDF" é a única origem visual. O Excel contém somente a área
 * A:F e as linhas usadas no PDF, sem fórmulas ou outras abas internas.
 * Não grava histórico, não homologa, não altera pedidos nem saldos.
 */
function pedNomeArquivoXLSX_(numero) {
  return 'Pedido_'+CONFIG.ID_FORNECEDOR+'_'+numero+'.xlsx';
}
function pedMarcaXLSX_(numero, hash) {
  return 'PEDIDO_XLSX_V1|'+CONFIG.ID_FORNECEDOR+'|'+numero+'|SHA256='+hash;
}
function pedXLSXNaPasta_(pasta, numero) {
  var arquivos=pasta.getFilesByName(pedNomeArquivoXLSX_(numero)), encontrado=null;
  while (arquivos.hasNext()) {
    if (encontrado) throw new Error('Mais de um XLSX com o número '+numero+' na pasta. Conferir manualmente.');
    encontrado=arquivos.next();
  }
  return encontrado;
}
/** Impede que texto literal começando por = se transforme em fórmula. */
function pedValoresXLSX_(valores) {
  return valores.map(function(linha) {
    return linha.map(function(v) {
      return typeof v==='string' && v.charAt(0)==='=' ? "'"+v : v;
    });
  });
}
/**
 * Prepara a cópia integral da planilha, preservando imagens sobre as células.
 * Materializa valores linha a linha, restaura mesclagens e elimina as abas
 * internas ANTES de exportar o Excel. A origem nunca é alterada.
 * A cópia temporária é descartada pelo chamador em caso de sucesso ou erro.
 */
function pedMontarAbaXLSX_(origem, temporaria, linhas) {
  if (origem.getMaxRows() < linhas || origem.getMaxColumns() < 6) {
    throw new Error('Aba Pedido PDF não comporta a área A1:F' + linhas);
  }

  const faixa = origem.getRange(1, 1, linhas, 6);
  const valores = pedValoresXLSX_(faixa.getValues());
  const exibidos = faixa.getDisplayValues();
  const mesclagens = faixa.getMergedRanges();

  mesclagens.forEach(function(r) {
    if (r.getLastRow() > linhas || r.getLastColumn() > 6) {
      throw new Error('Mesclagem fora da área: ' + r.getA1Notation());
    }
  });

  const copia = temporaria.getSheetByName(origem.getName());
  if (!copia) {
    throw new Error('A aba Pedido PDF não foi encontrada na cópia temporária.');
  }

  const imagensOriginais = origem.getImages().length;
  const imagensCopiadas = copia.getImages().length;
  Logger.log('Imagens no original: ' + imagensOriginais +
    ' | Imagens na cópia: ' + imagensCopiadas);
  if (imagensCopiadas < imagensOriginais) {
    throw new Error('O logotipo não foi preservado na cópia temporária.');
  }

  copia.setName('Pedido comercial');
  const outrasAbas = temporaria.getSheets().filter(function(s) {
    return s.getSheetId() !== copia.getSheetId();
  });

  const destino = copia.getRange(1, 1, linhas, 6);
  destino.breakApart();
  destino.clearContent();
  SpreadsheetApp.flush();

  // A escrita linha por linha evita a falha de serviço no setValues em bloco
  // observada na planilha EuroRoma; informa o intervalo se voltar a falhar.
  for (let i = 0; i < linhas; i++) {
    const numeroLinha = i + 1;
    const dadosLinha = valores[i].map(function(v, coluna) {
      if (v === null || v === undefined) return '';
      if (v instanceof Date) return v;
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        return v;
      }
      return exibidos[i][coluna] || '';
    });
    const possuiConteudo = dadosLinha.some(function(v) { return v !== ''; });
    if (!possuiConteudo) continue;

    try {
      copia.getRange(numeroLinha, 1, 1, 6).setValues([dadosLinha]);
    } catch (erro) {
      throw new Error('XLSX: falha ao gravar A' + numeroLinha +
        ':F' + numeroLinha + ' — ' + String(erro));
    }
  }

  SpreadsheetApp.flush();

  mesclagens.forEach(function(r) {
    try {
      copia.getRange(r.getA1Notation()).merge();
    } catch (erro) {
      throw new Error('XLSX: falha na mesclagem ' +
        r.getA1Notation() + ' — ' + String(erro));
    }
  });

  outrasAbas.forEach(function(s) { temporaria.deleteSheet(s); });

  if (copia.getMaxRows() > linhas) {
    copia.deleteRows(linhas + 1, copia.getMaxRows() - linhas);
  }
  if (copia.getMaxColumns() > 6) {
    copia.deleteColumns(7, copia.getMaxColumns() - 6);
  }
  SpreadsheetApp.flush();
  return copia;
}
/** Exporta um pedido numerado, sem exigir PDF prévio e sem duplicar XLSX. */
function gerarXLSX(semAlerta) {
  pedExigirExportacao_('XLSX');
  var lock=LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Outro pedido está sendo emitido. Tente novamente.');
  var saida;
  try {
    const contexto=pedPedido_(), ss=contexto.ss, pedido=contexto.pedido;
    const situa=pedQtdPedida_(pedido);
    if (!situa.itens) throw new Error('Nenhum produto com quantidade maior que zero em Pedido!I.');
    const numero=pedNumero_(pedido);
    const aba=pedAba_(ss,CONFIG.ABA_PDF);
    pedValidarReservaF13_4_(pedido,aba);
    const prova=pedAssinaturaPedidoF13_4_(pedido,numero);
    if (prova.itens!==situa.itens) throw new Error('Snapshot e quantidades não conferem.');
    const pasta=pedPastaPDF_(ss);
    const existente=pedXLSXNaPasta_(pasta,numero);
    if (existente) {
      if (pedStr_(existente.getDescription())!==pedMarcaXLSX_(numero,prova.hash))
        throw new Error('XLSX já existente diverge da montagem. Não foi criado outro arquivo.');
      saida=pedEmitir_({status:'XLSX_JA_EXISTENTE',numero:numero,arquivo:existente.getName(),
        url:existente.getUrl(),itens:situa.itens});
    } else {
      var temporaria=null, arquivoTemporario=null;
      try {
        SpreadsheetApp.flush();
        const linhas=11+situa.itens; // Mesma delimitação do PDF atual (A:F).
        arquivoTemporario = DriveApp.getFileById(ss.getId())
          .makeCopy('TEMP_XLSX_' + CONFIG.ID_FORNECEDOR + '_' + numero);
        temporaria = SpreadsheetApp.openById(arquivoTemporario.getId());
        pedMontarAbaXLSX_(aba,temporaria,linhas);
        SpreadsheetApp.flush();
        const url='https://docs.google.com/spreadsheets/d/'+temporaria.getId()+'/export?format=xlsx';
        const resposta=UrlFetchApp.fetch(url,{
          headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},
          muteHttpExceptions:true
        });
        if (resposta.getResponseCode()!==200)
          throw new Error('Falha ao exportar XLSX ('+resposta.getResponseCode()+'): '+
            resposta.getContentText().slice(0,200));
        const blob=resposta.getBlob(), bytes=blob.getBytes();
        if (bytes.length<4 || bytes[0]!==80 || bytes[1]!==75)
          throw new Error('Exportação XLSX não retornou um arquivo Excel válido.');
        const depois=pedAssinaturaPedidoF13_4_(pedido,numero);
        if (depois.hash!==prova.hash)
          throw new Error('Pedido alterado durante a exportação. XLSX não foi salvo.');
        const arquivo=pasta.createFile(blob.setName(pedNomeArquivoXLSX_(numero)));
        arquivo.setDescription(pedMarcaXLSX_(numero,prova.hash));
        saida=pedEmitir_({status:'XLSX_GERADO',numero:numero,arquivo:arquivo.getName(),
          url:arquivo.getUrl(),itens:situa.itens,pasta:pasta.getName()});
      } finally {
        const idTemporario = temporaria ? temporaria.getId() :
          (arquivoTemporario ? arquivoTemporario.getId() : null);
        if (idTemporario) {
          try {
            DriveApp.getFileById(idTemporario).setTrashed(true);
          } catch (erroLimpeza) {
            Logger.log('ATENÇÃO: revisar temporário XLSX ' + idTemporario +
              ': ' + String(erroLimpeza));
          }
        }
      }
    }
  } finally {
    lock.releaseLock();
  }
  if (!semAlerta) SpreadsheetApp.getUi().alert(
    saida.status==='XLSX_JA_EXISTENTE'?'Excel já disponível':'Excel gerado',
    saida.arquivo+'\n'+saida.url,SpreadsheetApp.getUi().ButtonSet.OK);
  return saida;
}
/**
 * Uma opção de menu, duas exportações, um único aviso.
 * A regra original do histórico continua exigindo PDF assinado.
 */
function gerarPDFeXLSX() {
  pedExigirExportacao_('XLSX');
  const pdf=gerarPDF(true);
  const excel=gerarXLSX(true);
  if (pdf.numero!==excel.numero) throw new Error('Os arquivos não correspondem ao mesmo pedido.');
  const contexto=pedPedido_();
  const numero=pedNumero_(contexto.pedido);
  const assinatura=pedAssinaturaPedidoF13_4_(contexto.pedido,numero);
  pedPDFConferido_(pedPastaPDF_(contexto.ss),numero,assinatura.hash);
  if (excel.numero!==numero) throw new Error('Pedido alterado durante a exportação combinada.');
  SpreadsheetApp.getUi().alert('Pedido exportado em PDF + Excel',
    'PDF: '+pdf.url+'\nExcel: '+excel.url,SpreadsheetApp.getUi().ButtonSet.OK);
  return pedEmitir_({status:'PDF_XLSX_DISPONIVEIS',numero:numero,pdf:pdf,excel:excel});
}
