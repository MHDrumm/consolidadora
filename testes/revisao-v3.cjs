const assert = require('node:assert/strict');
const {readFileSync, readdirSync} = require('node:fs');
const {join} = require('node:path');
const {createContext, runInContext} = require('node:vm');
const test = require('node:test');

function carregar(pasta, globals = {}, configurar = s=>s) {
  const dir = join(__dirname, '..', pasta);
  const fonte = readdirSync(dir).filter(nome => nome.endsWith('.gs')).sort()
    .map(nome => readFileSync(join(dir, nome), 'utf8')).join('\n');
  const ctx = createContext(globals);
  runInContext(configurar(fonte), ctx);
  return ctx;
}

function habilitarTestesLivres(source) {
  return source.replace(/\b(MODO_TESTES_LIVRES|AUTORIZAR_GATILHO|PERMITIR_XML_FICTICIO|IMPORTAR_XMLS_AUTOMATICO|SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO): false/g, '$1: true');
}

test('Metadados sem observações, antigos e novos, conservam estado ao atualizar', () => {
  const ctx = carregar('pacote');
  const preparado = {versao: 3, tipo: 'NF', xml: {estado: 'PREPARADO'}};
  const concluido = {...preparado, xml: {estado: 'CONCLUIDO'}};
  for (const entrada of ['', '\n[CEV3]' + JSON.stringify(preparado), 'Observação\n[CEV3]' + JSON.stringify(preparado)]) {
    const novo = ctx.ceComMeta_(entrada, concluido);
    const lido = ctx.ceMeta_(novo);
    assert.equal(lido.anterior, entrada.startsWith('Observação') ? 'Observação' : '');
    assert.equal(lido.registro.xml.estado, 'CONCLUIDO');
    assert.equal(novo.match(/\[CEV3\]/g).length, 1);
  }
  assert.throws(() => ctx.ceMeta_('[CEV3]inválido'), /corrompidos/);
});

test('Contenção evita efeitos, confirma flush sob lock e libera em falha', () => {
  let ocupado = true;
  const eventos = [];
  const lock = {
    tryLock() {eventos.push('tentar'); return !ocupado;},
    releaseLock() {eventos.push('liberar');}
  };
  const ctx = carregar('pacote', {
    LockService: {getScriptLock: () => lock},
    SpreadsheetApp: {flush: () => eventos.push('flush')}
  });
  assert.throws(() => ctx.ceLock_(() => eventos.push('gravar')), /andamento/);
  assert.deepEqual(eventos.splice(0), ['tentar']);
  ocupado = false;
  ctx.ceLock_(() => eventos.push('gravar'));
  assert.deepEqual(eventos.splice(0), ['tentar', 'gravar', 'flush', 'liberar']);
  assert.throws(() => ctx.ceLock_(() => {throw Error('falha');}), /falha/);
  assert.deepEqual(eventos, ['tentar', 'liberar']);
});

test('Gatilho e painel importam o histórico concluído uma única vez e rejeitam o legado', () => {
  const cnpj = '07182774000120';
  const cabecalho = ['COD','COD FORN','PRODUTO','COR','QUANTIDADE','UNIDADE','UN POR PACOTE','NOME COR','$ UN','$'];
  const valores = [cabecalho, ['SKU','120/100','Barbante','100',4,'UN',1,'Cru',10,40]];
  const abas = ['PREPARADO','CONCLUIDO',''].map((estado, i) => ({
    getName: () => 'Pedido_2026-11-16_11-30-0' + i,
    getLastRow: () => valores.length,
    getRange(range) {
      if(range === 'U1')return {getDisplayValue: () => estado ? 'CEV3|HISTORICO|' + estado : ''};
      if(range === 'L1:M1')return {getDisplayValues: () => [['Nº pedido','ER-20261116-00' + i]]};
      return {getValues: () => valores, getDisplayValues: () => valores.map(linha => linha.map(String))};
    }
  }));
  const indice = {getLastRow: () => 6, getRange: () => ({getDisplayValues: () => [['ER-20261116-001'], ['ER-20261116-002'], ['']]})};
  let incluirLegado = true;
  const ctx = carregar('pacote', {
    Logger:{log() {}},
    SpreadsheetApp: {openById: () => ({getSheets: () => incluirLegado ? abas : abas.slice(0,2), getSheetByName: () => indice}), flush() {}},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock() {}})}
  });
  const c = {fontes: {lista: [{id: 'EUROROMA', nome: 'EuroRoma', cnpj, ativo: 'SIM', montagem: 'M', historico: 'H'}]},
    itens: {idx: new Map()}, lotes: {idx: new Map()}};
  ctx.ceContexto_ = () => c;
  ctx.ceFornecedor_ = () => ({cadastro: true});
  ctx.ceCatalogo_ = () => new Set(['120/100|UN']);
  ctx.cePut_ = (t, r) => t.idx.set(r.id, r);
  ctx.ceSS_ = () => ({});
  const etapas=[];
  ctx.ceImportarXmlsAutomaticamente_ = () => {etapas.push('XML');return {nfsNovas:0};};
  ctx.ceSaldosAssistidosSincronizarAutomaticamente_ = () => {etapas.push('F/G');return {linhasAtualizadas:0};};
  const legado=ctx.f135SincronizacaoAgendada();
  assert.match(legado.pedidos.motivo,/Historico nao foi concluido/);
  assert.deepEqual(etapas,['XML','F/G'],'Falha de histórico não deve interromper as etapas independentes.');
  assert.equal(legado.dadosDeTeste,false);
  assert.equal(c.itens.idx.size, 0);
  incluirLegado = false;
  const primeira = ctx.f135SincronizacaoAgendada();
  assert.equal(primeira.lotesNovos, 1);
  assert.equal(primeira.homologacoes, 0);
  assert.equal(primeira.historicosEmPreparacao, 1);
  assert.equal(c.itens.idx.size, 1);
  assert.equal(c.lotes.idx.has('EUROROMA|' + abas[0].getName()), false);
  const segunda = ctx.ceManutencao({acao: 'SINCRONIZAR', confirmado: true});
  assert.equal(segunda.lotesNovos, 0);
  assert.equal(segunda.itensExistentes, 1);
});

test('XML bloqueia DTD antes do parser e mantém importação manual', () => {
  const ctx = carregar('pacote', {XmlService: {parse() {assert.fail('O parser foi acionado');}}});
  assert.throws(() => ctx.ceLerXml_('<!DOCTYPE x><x/>', 'x.xml'), /DTD/);
});

test('Publicação assistida exige confirmação e exportação respeita as opções no LAB', () => {
  const ctx = carregar('pacote');
  assert.throws(() => ctx.ceSaldosLabAplicar_({}, 'PAINEL'), /bloqueada/);
  assert.throws(() => ctx.ceSaldosAssistidosValidarConfirmacao_(undefined,{}), /Confirmação humana/);
  ctx.ceSaldosLabToken_ = () => 'token-da-previa';
  assert.throws(() => ctx.ceSaldosAssistidosValidarConfirmacao_({confirmado:true,token:'errado'},
    {destinos:[{}],aprovados:[{}],bloqueados:[]}), /Prévia expirada/);
  assert.equal(typeof ctx.enviarFinanceiroConsolidadoraV3,'undefined');
  const fornecedor = carregar('pedidos/comum', {}, s=>s.replace("const PED_PERFIL_INSTALACAO = 'PRODUCAO_ASSISTIDA'","const PED_PERFIL_INSTALACAO = 'LAB'"));
  assert.equal(fornecedor.pedPermiteExportacao_({'Permitir exportar PDF':'SIM'},'PDF'),true);
  fornecedor.pedConfiguracao_ = () => ({exportarPdf:false,exportarXlsx:false});
  for (const nome of ['gerarPDF', 'gerarXLSX', 'gerarPDFeXLSX']) {
    assert.throws(() => fornecedor[nome](), /desabilitada em Configurações/);
  }
});

test('Importação manual de XML fictício retoma falha e rejeita chave divergente', () => {
  const cnpj = '84043009000170', numero = '990001012';
  const base = '422611' + cnpj + '55999' + numero + '1' + numero.slice(-8);
  const soma = [...base].reverse().reduce((total, digito, i) => total + Number(digito) * (2 + i % 8), 0);
  const chave = base + (soma % 11 < 2 ? 0 : 11 - soma % 11);
  function no(nome, atributos = {}, filhos = [], texto = '') {
    return {
      getName: () => nome, getChildren: () => filhos, getText: () => texto,
      getAttribute: k => atributos[k] === undefined ? null : {getValue: () => atributos[k]}
    };
  }
  const campos = obj => Object.entries(obj).map(([k,v]) => no(k, {}, [], v));
  const grupo = (nome, obj) => no(nome, {}, campos(obj));
  function documento(codigo) {
    return no('CEV3Simulacao', {versao:'1', ambiente:'TESTE', autorizacaoSEFAZ:'NAO_EXISTE'}, [
      no('NFe', {}, [no('infNFe', {Id: 'NFe' + chave}, [
        grupo('ide', {mod:'55', nNF:numero, serie:'999', dhEmi:'2026-11-16', tpAmb:'2', tpEmis:'1',
          natOp:'SIMULACAO INTERNA SEM VALIDADE FISCAL', cUF:'42'}),
        grupo('emit', {CNPJ:cnpj, xNome:'SIMULACAO CEV3 SEM AUTORIZACAO SEFAZ'}),
        grupo('infAdic', {infCpl:'SIMULACAO_CEV3'}),
        no('det', {nItem:'1'}, [grupo('prod', {cProd:codigo,xProd:'Barbante',uCom:'UN',qCom:'2',vUnCom:'5.00',vProd:'10.00'})]),
        no('total', {}, [grupo('ICMSTot', {vNF:'10.00', vProd:'10.00'})]),
        no('cobr', {}, [grupo('fat', {vLiq:'10.00'}), grupo('dup', {nDup:'001',dVenc:'2026-12-16',vDup:'10.00'})])
      ])])
    ]);
  }
  let codigo = '120/100', falharItem = true, escritas = 0;
  const fakeFile = {getName: () => 'simulacao.xml', getBlob: () => ({getDataAsString: () => '<CEV3Simulacao/>'})};
  const ctx = carregar('pacote', {
    XmlService: {parse: () => ({getRootElement: () => documento(codigo)})},
    DriveApp: {getFolderById: () => ({getFiles() {
      let pendente = true;
      return {hasNext: () => pendente, next() {pendente = false; return fakeFile;}};
    }})},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock() {}})},
    SpreadsheetApp: {flush() {}}
  }, habilitarTestesLivres);
  const tabela = () => ({idx:new Map(), lista:[]});
  const c = {nfs:tabela(), nfItens:tabela(), parcelas:tabela(), movimentos:tabela(), fila:tabela()};
  const {createHash} = require('node:crypto');
  ctx.ceHash_ = v => createHash('sha256').update(ctx.ceStable_(v)).digest('hex');
  ctx.ceContexto_ = () => c;
  ctx.ceFornecedor_ = (c, recebido) => assert.equal(recebido, cnpj);
  ctx.cePut_ = (t,r) => {
    if(t === c.nfItens && falharItem)throw Error('interrupção entre a NF e o item');
    const id = r.id || r.chave;
    if(t.idx.has(id))return t.idx.get(id);
    t.idx.set(id,r);
    t.lista.push(r);
    escritas++;
    return r;
  };
  ctx.ceCell_ = (t,r,k,v) => {r[k]=v; escritas++;};
  ctx.ceAtualizarTransitoNf_ = c => ctx.ceTransitoNfs_(c).length;
  const importar = () => ctx.ceManutencao({acao:'XML', confirmado:true});
  assert.throws(importar, /interrupção/);
  assert.equal(ctx.ceMeta_(c.nfs.idx.get(chave).status).registro.xml.estado, 'PREPARADO');
  falharItem = false;
  assert.equal(importar().transito, 1);
  assert.equal(ctx.ceMeta_(c.nfs.idx.get(chave).status).registro.xml.estado, 'CONCLUIDO');
  assert.equal(c.parcelas.idx.size, 1);
  assert.equal(c.movimentos.lista.length, 0);
  const antes = escritas;
  assert.equal(importar().itensNovos, 0);
  assert.equal(escritas, antes);
  codigo = 'OUTRO';
  assert.throws(importar, /XML alterado/);
  assert.equal(escritas, antes);
});

test('Montagem grava histórico de teste, publica marcador após índice e limpa apenas depois', () => {
  const eventos = [];
  const range = () => ({
    getDisplayValues: () => [], getDisplayValue: () => '',
    getValue: () => 1, setValue() {}, setValues() {},
    setNumberFormat() {}, setFontWeight() {return this;}, setBackground() {},
    setFormula() {eventos.push('indice');}
  });
  const indice = {getLastRow: () => 3, getRange: range};
  const aba = {
    getRange(celula) {
      return celula === 'U1' ? {setValue: estado => eventos.push(estado.split('|').pop())} : range();
    },
    getSheetId: () => 5, setFrozenRows() {}, setColumnWidth() {}
  };
  const pedido = {
    getRange(...args) {
      if(args[3] === 18)return {getValues: () => [['','','','','','','','',4]]};
      if(args[1] === 9)return {clearContent: () => eventos.push('limpeza')};
      return range();
    }
  };
  const historico = {getSheets: () => [], getSheetByName: nome => nome === 'Índice' ? indice : null, insertSheet: () => aba};
  const ctx = carregar('pedidos/comum', {
    SpreadsheetApp: {
      openById(id) {
        if(id==='H')return historico;
        assert.equal(id,'CENTRAL');
        return {getSheetByName:()=>({getDataRange:()=>({getDisplayValues:()=>[
          [],['','','12345678000199','','','M','H']
        ]})})};
      },
      flush: () => eventos.push('flush'),
      getUi: () => ({alert() {}, ButtonSet:{OK:'OK'}})
    },
    Utilities: {formatDate: () => '2026-11-16_11-30-00'},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock: () => eventos.push('liberar')})}
  });
  ctx.pedConfiguracao_ = () => ({idHistorico:'H',idMontagem:'M',cnpj:'12345678000199',idConsolidadoraV3:'CENTRAL', primeiraLinha:11, ultimaLinha:11});
  ctx.pedPedido_ = () => ({ss:{getSheetByName: () => ({})}, pedido});
  ctx.pedSs_ = () => ({});
  ctx.pedNumero_ = () => 'CI-20261116-002';
  ctx.pedValidarReservaF13_4_ = () => eventos.push('reserva');
  ctx.pedSnapshot_ = () => [['SKU','120/100','Barbante','100',4,'UN',1,'Cru',10,40]];
  ctx.pedAssinaturaPedidoF13_4_ = () => ({hash:'fixture'});
  ctx.pedPastaPDF_ = () => 'PASTA';
  ctx.pedPDFConferido_ = (pasta, numero, hash) => {
    assert.deepEqual([pasta,numero,hash],['PASTA','CI-20261116-002','fixture']);
    eventos.push('pdf');
  };
  ctx.pedLimparContagens_ = () => {
    eventos.push('contagens');
    return {celulasLimpas:2,avisos:[]};
  };
  ctx.pedEmitir_ = payload => payload;
  ctx.conciliarReservasSalvasF13_2 = () => eventos.push('conciliar');
  const resposta = ctx.salvarPedido();
  assert.equal(resposta.numero, 'CI-20261116-002');
  assert.equal(resposta.limpezaContagens.celulasLimpas,2);
  assert.deepEqual(eventos, ['reserva','pdf','PREPARADO','flush','indice','flush','CONCLUIDO','flush','limpeza','contagens','flush','liberar','conciliar']);
});

test('A homologação aceita 327 itens e mantém o limite de NF independente', () => {
  const crypto=require('node:crypto'), zlib=require('node:zlib');
  const ctx=carregar('pacote',{Utilities:{
    DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'UTF-8'},
    computeDigest:(alg,texto)=>[...crypto.createHash(alg).update(texto).digest()],
    newBlob:texto=>({getBytes:()=>Buffer.from(texto)}),
    gzip:blob=>({getBytes:()=>zlib.gzipSync(blob.getBytes())}),
    base64Encode:dados=>Buffer.from(dados).toString('base64'),
    base64Decode:texto=>Buffer.from(texto,'base64'),
    ungzip:blob=>({getDataAsString:()=>zlib.gunzipSync(blob.getBytes()).toString('utf8')})
  }});
  const cnpj='07182774000120', id='EUROROMA|Pedido_2026-11-21_15-00-00';
  ctx.ceFornecedor_=()=>({fonte:{historico:'H'},cadastro:{id:cnpj}});
  const lote={id,cnpj,historico:'H',numeroLoja:'ER-20261121-001',data:'2026-11-21',obs:'',itens:327};
  const itens=Array.from({length:351},(_,i)=>({
    id:id+'|'+(i+2),lote:id,cnpj,linha:i+2,codigoHistorico:'621/'+(i+101),
    unidade:'UN',qtd:1,produto:'Barbante EuroRoma N6 600 g '+(i+1),nomeCor:'Cor '+(i+1)
  }));
  ctx.ceCatalogo_=()=>new Set(itens.map(r=>r.codigoHistorico+'|UN'));
  const c={lotes:{idx:new Map([[id,lote]])},revisoes:{idx:new Map()},itens:{lista:itens.slice(0,327),idx:new Map(itens.map(r=>[r.id,r]))},pedidos:{idx:new Map()}};
  const dados={lote:id,oficial:'PEDIDO TESTE',responsavel:'Operador Teste',documento:'Documento de teste',
    itens:itens.slice(0,327).map(r=>({id:r.id,codigo:r.codigoHistorico,unidade:r.unidade,qtd:r.qtd}))};
  const retirado=dados.itens[0];
  retirado.resolvido=true;
  retirado.justificativa='Produto fora de fabricação';
  for(const invalida of [null,'',-1]) {
    retirado.qtd=invalida;
    assert.throws(()=>ctx.cePlanejarPedido_(c,dados),/Quantidade inválida/);
  }
  retirado.qtd=0;
  retirado.resolvido=false;
  assert.throws(()=>ctx.cePlanejarPedido_(c,dados),/resolução expressa/);
  retirado.resolvido=true;
  const plano=ctx.cePlanejarPedido_(c,dados);
  assert.equal(plano.linhas.length,327);
  const gravacoes=[];
  ctx.cePut_=(t,p)=>{t.idx.set(p.id,p);gravacoes.push(p);};
  ctx.ceCell_=(_t,r,k,v)=>r[k]=v;
  ctx.ceAtualizarSaldos_=()=>{};
  ctx.ceAtualizarTriagem_=()=>{};
  const resultado=ctx.ceAplicarPedido_(c,plano,null);
  assert.equal(resultado.itens,327);
  assert.equal(gravacoes.length,326);
  assert.equal(c.pedidos.idx.has(retirado.id),false);
  assert.equal(itens[0].qtd,1);
  assert.equal(itens[0].qtdConfirmada,0);
  assert.equal(ctx.ceRegistroPedido_(c,lote,true).plano.linhas.find(i=>i.id===retirado.id).justificativa,retirado.justificativa);
  assert.match(lote.obs,/CEV3_GZIP/);
  lote.itens=350;
  c.itens.lista=itens.slice(0,350);
  dados.itens=c.itens.lista.map(r=>({id:r.id,codigo:r.codigoHistorico,unidade:r.unidade,qtd:r.qtd}));
  assert.equal(ctx.cePlanejarPedido_(c,dados).linhas.length,350);
  lote.itens=351;
  c.itens.lista=itens;
  assert.throws(()=>ctx.cePlanejarPedido_(c,dados),/350 linhas/);
  assert.equal(runInContext('CE_CONFIG.MAX_ITENS_OPERACAO',ctx),300);
});
