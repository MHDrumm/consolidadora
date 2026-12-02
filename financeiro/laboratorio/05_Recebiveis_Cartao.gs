/** A coluna J solicita uma operação explícita para uma única parcela. */
function onEdit(e) {
  if (!e || !e.range) return;
  const cell = e.range, sh = cell.getSheet();
  if (sh.getName() !== 'Recebíveis de Cartão' || cell.getColumn() !== 10 || cell.getRow() < 6 || cell.getNumColumns() !== 1 || cell.getNumRows() !== 1) return;
  const row = cell.getRow();
  try {
    finCoreLock_(() => {
      const action = cell.getValue();
      if (!action || (e.value && action !== e.value)) return;
      const ctx = finCoreAmbiente_(e.source);
      if (finCorePropriedades_().getProperty(FIN_CORE_TESTE.PROPRIEDADE_JORNAL)) throw Error('Conclua o arquivamento pendente.');
      const status = finCartaoProcessar_(ctx, sh, row, action);
      sh.getRange(row, 11).setValue(status);
      cell.clearContent();
      SpreadsheetApp.flush();
    });
  } catch (err) {
    sh.getRange(row, 11).setValue('Revisar · ' + err.message);
    cell.clearContent();
  }
}

function finCartaoProcessar_(ctx, sh, row, action) {
  const [op, tipo, ref, parcela, conta, prevista, liquido, credito, recebido] = sh.getRange(row, 1, 1, 9).getValues()[0];
  const confirmar = action === 'Confirmar';
  if (!confirmar && action !== 'Programar') throw Error('Escolha Programar ou Confirmar.');
  if (!['Vero','Stone'].includes(op) || !['Crédito à vista','Crédito parcelado','Débito','Banricompras'].includes(tipo)) throw Error('Confira operadora e modalidade.');
  if (tipo === 'Banricompras' && op !== 'Vero') throw Error('Confira a operadora do Banricompras.');
  if (!String(ref).trim() || !Number.isInteger(parcela) || parcela < 1) throw Error('Informe referência e número da parcela.');
  if (!finCoreGruposContas_(ctx).contas.has(conta) || !finCoreData_(prevista) || typeof liquido !== 'number' || liquido <= 0) throw Error('Confira conta, data e líquido previsto.');
  if (confirmar && (!finCoreData_(credito) || credito > new Date() || typeof recebido !== 'number' || recebido <= 0)) throw Error('Informe data já ocorrida e valor positivo do crédito.');
  const chave = '[CARTAO:' + op + ':' + encodeURIComponent(String(ref).trim().toUpperCase()) + ':' + parcela + ']';
  const vinculo = sh.getRange(row, 13), anterior = vinculo.getValue();
  if (anterior && anterior !== chave) throw Error('Restaure a operadora, referência e parcela originais.');
  if (sh.getRange(6, 13, sh.getMaxRows()-5, 1).getValues().some((r,i) => i+6 !== row && r[0] === chave)) throw Error('Parcela vinculada em outra linha.');
  const p = finCoreParametros_(ctx);
  const lista = finMovimentos_(ctx.lan);
  const indices = [];
  lista.forEach((r,i) => { if (String(r[2]).endsWith(chave)) indices.push(i); });
  if (indices.length > 1) throw Error('Referência duplicada em Lançamentos.');
  let i = indices[0];
  if (i === undefined && (confirmar || anterior)) throw Error('Lançamento vinculado ausente. Confira a programação.');
  const movimento = [confirmar ? credito : prevista, 'Venda', op+' · '+tipo+' · '+ref+' · parcela '+parcela+' '+chave, conta, 'Entrada', confirmar ? recebido : liquido, confirmar ? 'Efetivado' : 'Programado'];
  if (i !== undefined && lista[i][6] === 'Efetivado') {
    if (!confirmar || !finCoreMesmos_(lista[i], movimento)) throw Error('Já efetivado. Confira o lançamento original.');
  } else {
    if (i === undefined) i = lista.slice(0,p.limite).findIndex(r => !finCoreOcupada_(r));
    if (i < 0) throw Error('Área de lançamentos cheia. Arquive os efetivados.');
    if (indices.length && (lista[i][6] !== 'Programado' || i >= p.limite)) throw Error('Confira a situação do lançamento original.');
    ctx.lan.getRange(p.inicio+i, 1, 1, 7).setValues([movimento]);
  }
  vinculo.setValue(chave);
  return movimento[6];
}