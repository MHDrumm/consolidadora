/** Controle de estoques e recebimentos — V3.1.4 — 21/11/2026.
 * Seis módulos, uma interface. Produção assistida combina operações manuais e rotinas agendadas.
 * Não há efeitos colaterais ao carregar o código. Os dados antigos são preservados.
 */
const CE_CONFIG = Object.freeze({
  VERSAO: '3.1.4', AMBIENTE: 'PRODUCAO',
  // Perfil controla os IDs e as operacoes permitidas.
  // Nunca copiar esta configuracao para LAB nem trocar os IDs sem atualizar as validacoes.
  PERFIL_INSTALACAO: 'PRODUCAO_ASSISTIDA',
  // Controles independentes da automação de produção.
  MODO_TESTES_LIVRES: false,
  AUTORIZAR_GATILHO: true,
  SINCRONIZAR_HISTORICOS_AUTOMATICO: true,
  ARQUIVAR_XMLS_AUTOMATICO: true,
  PERMITIR_XML_FICTICIO: false,
  IMPORTAR_XMLS_AUTOMATICO: true,
  SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO: true,
  PLANILHA_ID: '1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA',
  PASTA_XML_ID: '1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF',
  INTERVALO_MINUTOS: 15, MAX_LINHAS: 10000, MAX_ITENS_OPERACAO: 300, MAX_ITENS_HOMOLOGACAO_PEDIDO: 350,
  MAX_XMLS: 200, MAX_XMLS_AUTO_POR_EXECUCAO: 20, MAX_CELULA_JSON: 45000, QTD_ATIPICA: 1000,
  UNIDADES: ['UN','NV','CN','PT','CX','PC','KG','MT','RL'],
  // Cadastro da fonte e do fornecedor nas abas; não duplicar funções por marca.
  LAYOUT: {historicoCabecalho: 1, historicoInicio: 2, cadastro: 'Cadastro',
    indice: 'Índice', indiceInicio: 4, numeroHistorico: 'L1:M1'},
  LOTES_LEGADO_BLOQUEADOS: [
    'EUROROMA|Pedido_2026-10-28_18-14-58','EUROROMA|Pedido_2026-10-28_12-57-53',
    'EUROROMA|Pedido_2026-10-28_11-30-34','EUROROMA|Pedido_2026-10-30_12-59-52',
    'EUROROMA|Pedido_2026-11-05_12-23-19'
  ],
  // Pelo painel com confirmação ou no ciclo F135, quando habilitado.
  // Grava exclusivamente F/G nas montagens já autorizadas, jamais outros dados.
  GRAVAR_SALDOS_MONTAGENS_ASSISTIDO: true,
  GRAVAR_SALDOS_LAB: false, SINCRONIZAR_SALDOS_LAB_AUTOMATICO: false,
  PUBLICAR_SALDOS: false, // O canal seguro de F/G e a sincronizacao assistida, nunca publica sem validacao.
});

/**
 * Referencias fixas para BLOQUEAR mistura entre as instalacoes.
 * PRODUCAO_ASSISTIDA: Consolidadora propria, pedidos e historicos reais
 * dos dois fornecedores e a pasta Entrada XML original acordada.
 * LAB: planilha separada. PRE_PRODUCAO: perfil legado de testes.
 * Nenhum gatilho automatico. F/G somente pela operacao assistida manual autorizada.
 */
const CE_ISOLAMENTO = Object.freeze({
  LAB_PLANILHA: '15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0',
  LAB_XML_ENTRADA: '1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF',
  LAB_XML_RAIZ: '19bTKlyYiWpedZvyq4ufA4Ou1-BZpNPck',
  PRE_PRODUCAO_PLANILHA: '1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA',
  PRODUCAO_ASSISTIDA_PLANILHA: '1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA',
  // Entrada historica da pasta XML Recebidos, compartilhada com LAB; manter sem XMLs ficticios na raiz de leitura.
  PRODUCAO_ASSISTIDA_XML: '1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF',
  FONTES_PRODUCAO: Object.freeze({
    EUROROMA: Object.freeze({montagem:'1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU',
      historico:'1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY'}),
    CIRCULO: Object.freeze({montagem:'17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0',
      historico:'1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w'})
  }),
  FONTES_NAO_USAR_EM_PRE_PRODUCAO: Object.freeze([
    '1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU', // pedido EuroRoma
    '17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0', // pedido Circulo
    '1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY', // historico EuroRoma
    '1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w', // historico Circulo
    '1XaoaRV8_UvGi9lG20onLyF5i1yxu_DNie0vSR54A35o'  // historico LAB alternativo
  ])
});

const CE_TABELAS = Object.freeze({
  "fornecedores": {
    "aba": "Fornecedores",
    "keys": [
      "id", "nome", "cnpj", "ativo",
      "idFonte", "montagem", "historico", "aba",
      "prefixo", "modo", "fonteAtiva", "obs"
    ],
    "id": ["id"],
    "headers": [
      "ID Fornecedor", "Nome", "CNPJ", "Ativo",
      "ID Fonte Pedidos", "ID Planilha Montagem", "ID Planilha Histórico",
      "Aba Montagem", "Prefixo Histórico", "Modo Integração",
      "Fonte Pedidos Ativa", "Observações"
    ]
  },
  "lotes": {
    "aba": "Pedidos Fonte - Lotes",
    "keys": [
      "id",
      "fornecedor",
      "cnpj",
      "aba",
      "data",
      "itens",
      "qtd",
      "semCodigo",
      "semUnidade",
      "atipica",
      "divergente",
      "status",
      "oficial",
      "historico",
      "origem",
      "obs",
      "numeroLoja",
      "vinculo"
    ],
    "id": [
      "id"
    ],
    "headers": [
      "ID Lote Fonte",
      "Fornecedor",
      "CNPJ",
      "Aba Histórico",
      "Data/Hora (nome da aba)",
      "Linhas",
      "Qtd Nominal (UM MISTAS)",
      "Código Forn. Faltante",
      "UM Faltante",
      "Qtd Atípica (>1000)",
      "Cód Divergente",
      "Status",
      "Número Pedido Fornecedor",
      "ID Planilha Histórico",
      "Origem",
      "Observações",
      "Nº Pedido Loja",
      "Vínculo Nº Pedido"
    ]
  },
  "itens": {
    "aba": "Pedidos Fonte - Itens",
    "keys": [
      "id",
      "lote",
      "fornecedor",
      "cnpj",
      "aba",
      "linha",
      "codigoInterno",
      "codigoHistorico",
      "codigoSugerido",
      "produto",
      "cor",
      "nomeCor",
      "qtd",
      "unidade",
      "unPacote",
      "preco",
      "valor",
      "alertas",
      "status",
      "codigoConfirmado",
      "unidadeConfirmada",
      "qtdConfirmada",
      "oficial",
      "obs"
    ],
    "id": [
      "id"
    ],
    "headers": [
      "ID Linha Fonte",
      "ID Lote Fonte",
      "Fornecedor",
      "CNPJ",
      "Aba Histórico",
      "Linha Histórico",
      "Cód Interno (Histórico)",
      "Cód Fornecedor (Histórico)",
      "Cód Fornecedor (Catálogo Atual)",
      "Produto (Histórico)",
      "Código Cor",
      "Nome Cor",
      "Quantidade (Histórico)",
      "UM (Histórico)",
      "UN Por Pacote",
      "Preço Unitário",
      "Valor Linha",
      "Alertas",
      "Status Conferência",
      "Cód Fornecedor Confirmado",
      "UM Confirmada",
      "Qtd Confirmada",
      "Pedido Oficial Fornecedor",
      "Observações"
    ]
  },
  "revisoes": {
    "aba": "Homologação - Pedidos",
    "keys": [
      "id",
      "fornecedor",
      "cnpj",
      "itens",
      "status",
      "motivos",
      "oficial",
      "documento",
      "decisao",
      "responsavel",
      "obs",
      "data",
      "qtd",
      "semCodigo",
      "semUnidade",
      "atipica",
      "divergente",
      "statusOrigem",
      "atualizado"
    ],
    "id": [
      "id"
    ],
    "headers": [
      "ID Lote",
      "Fornecedor",
      "CNPJ",
      "Itens",
      "Situação da triagem",
      "Motivos / bloqueios",
      "Nº pedido oficial",
      "Evidência / documento",
      "Decisão da revisão",
      "Responsável",
      "Observações da revisão",
      "Data do histórico",
      "Qtd histórica",
      "Códigos faltantes",
      "Unidades faltantes",
      "Qtd atípica",
      "Códigos divergentes",
      "Status na origem",
      "Atualizado em"
    ]
  },
  "pedidos": {
    "aba": "Pedidos",
    "keys": [
      "id",
      "lote",
      "fornecedor",
      "data",
      "linha",
      "codigo",
      "produto",
      "qtd",
      "unidade",
      "status"
    ],
    "id": [
      "id"
    ],
    "headers": [
      "ID Linha Pedido",
      "ID Pedido",
      "ID Fornecedor",
      "Data Pedido",
      "Linha Origem",
      "Código NF",
      "Produto",
      "Quantidade Pedida",
      "Unidade",
      "Status"
    ]
  },
  "nfItens": {
    "aba": "Itens NF",
    "keys": [
      "id",
      "chave",
      "nItem",
      "numero",
      "data",
      "cnpj",
      "codigo",
      "produto",
      "qtd",
      "unidade",
      "preco",
      "valor",
      "arquivo",
      "status"
    ],
    "id": [
      "id"
    ],
    "headers": [
      "ID Item NF",
      "Chave NF",
      "nItem XML",
      "Número NF",
      "Data Emissão",
      "CNPJ Fornecedor",
      "Código NF",
      "Produto NF",
      "Quantidade NF",
      "Unidade NF",
      "Valor Unitário",
      "Valor Total",
      "Arquivo XML",
      "Status Importação"
    ]
  },
  "conferencia": {
    "aba": "Conferência",
    "keys": [
      "item",
      "pedido",
      "qtdNF",
      "qtdVinculada",
      "diferenca",
      "status",
      "decisao",
      "data",
      "obs"
    ],
    "id": [
      "item",
      "pedido"
    ],
    "headers": [
      "ID Item NF",
      "ID Linha Pedido",
      "Quantidade NF",
      "Quantidade Vinculada",
      "Diferença",
      "Status",
      "Decisão",
      "Data Aprovação",
      "Observação"
    ]
  },
  "movimentos": {
    "aba": "Movimentações",
    "keys": [
      "id",
      "data",
      "fornecedor",
      "pedido",
      "item",
      "tipo",
      "qtd",
      "origem",
      "obs"
    ],
    "id": [
      "id"
    ],
    "headers": [
      "ID Movimento",
      "Data",
      "ID Fornecedor",
      "ID Linha Pedido",
      "ID Item NF",
      "Tipo",
      "Quantidade",
      "Origem",
      "Observação"
    ]
  },
  "saldos": {
    "aba": "Saldo Fábrica",
    "keys": [
      "id",
      "fornecedor",
      "codigo",
      "produto",
      "pedido",
      "faturado",
      "recebido",
      "cancelado",
      "fabrica",
      "transporte",
      "total"
    ],
    "id": [
      "id"
    ],
    "headers": [
      "ID Linha Pedido",
      "ID Fornecedor",
      "Código NF",
      "Produto",
      "Pedido",
      "Faturado",
      "Recebido",
      "Cancelado",
      "Pendente Fábrica",
      "Em Transporte",
      "Total a Receber"
    ]
  },
  "recebimentos": {
    "aba": "Recebimentos NF - Lotes",
    "keys": [
      "id",
      "chave",
      "numero",
      "cnpj",
      "referencia",
      "data",
      "responsavel",
      "itens",
      "qtd",
      "detalhes",
      "status",
      "completo",
      "fila",
      "origem",
      "obs",
      "atualizado"
    ],
    "id": [
      "id"
    ],
    "headers": [
      "ID Lote Recebimento",
      "Chave NF",
      "Número NF",
      "CNPJ Fornecedor",
      "Referência Recebimento",
      "Data/Hora Confirmação",
      "Operador",
      "Itens Confirmados",
      "Quantidade Nominal (UM Mistas)",
      "Detalhes JSON",
      "Status Lote",
      "NF Recebida Integralmente?",
      "Situação Fila Financeira",
      "Origem",
      "Observações",
      "Última Atualização"
    ]
  },
  "fila": {
    "aba": "Financeiro - Fila",
    "keys": [
      "id",
      "chave",
      "numero",
      "cnpj",
      "dataCompleto",
      "itens",
      "qtd",
      "produtos",
      "total",
      "parcelas",
      "vencimentos",
      "status",
      "destino",
      "recebimento",
      "obs",
      "data"
    ],
    "id": [
      "id"
    ],
    "headers": [
      "ID Envio",
      "Chave NF",
      "Número NF",
      "CNPJ Fornecedor",
      "Recebimento Completo em",
      "Itens NF",
      "Quantidade Nominal (UM Mistas)",
      "Valor Produtos Referência (R$)",
      "Valor Total NF (R$)",
      "Parcelas",
      "Vencimentos",
      "Status Envio",
      "Destino",
      "ID Lote Gatilho",
      "Observações",
      "Registrado em"
    ]
  },
  "nfs": {
    "aba": "NF - Financeiro XML",
    "keys": [
      "chave",
      "numero",
      "cnpj",
      "razao",
      "data",
      "total",
      "produtos",
      "liquido",
      "totalDuplicatas",
      "numeroParcelas",
      "cobranca",
      "arquivo",
      "protocolo",
      "tipo",
      "status",
      "resumo",
      "hash",
      "importado"
    ],
    "id": [
      "chave"
    ],
    "headers": [
      "Chave NF",
      "Número NF",
      "CNPJ Emitente",
      "Razão Social Emitente",
      "Data Emissão",
      "Valor Total NF (R$)",
      "Valor Produtos (R$)",
      "Valor Líquido Fatura (R$)",
      "Total Duplicatas (R$)",
      "Número Parcelas",
      "Situação Cobrança",
      "Arquivo XML",
      "Protocolo XML",
      "Tipo Fonte",
      "Status Integração",
      "Resumo Vencimentos",
      "Hash Financeiro",
      "Importado em"
    ]
  },
  "parcelas": {
    "aba": "NF - Parcelas XML",
    "keys": [
      "id",
      "chave",
      "numero",
      "cnpj",
      "parcela",
      "vencimento",
      "valor",
      "arquivo",
      "status",
      "hash",
      "importado"
    ],
    "id": [
      "id"
    ],
    "headers": [
      "ID Parcela",
      "Chave NF",
      "Número NF",
      "CNPJ Emitente",
      "Número Parcela",
      "Vencimento",
      "Valor Parcela (R$)",
      "Arquivo XML",
      "Status",
      "Hash Financeiro",
      "Importado em"
    ]
  }
});

function ceAssert_(ok, mensagem) { if (!ok) throw new Error('BLOQUEADO: '+mensagem); }
function ceTxt_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function ceNorm_(v) { return ceTxt_(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' '); }
function ceNum_(v, zero) {
  ceAssert_(typeof v === 'number' && Number.isFinite(v) && (zero ? v >= 0 : v > 0), 'Quantidade inválida. Use um número '+(zero?'não negativo.':'positivo.'));
  ceAssert_(Number.isSafeInteger(Math.round(v*1000000)), 'Quantidade excede a precisão segura.');
  ceAssert_(Math.abs(v*1000000-Math.round(v*1000000)) < 0.00001, 'Quantidade com mais de seis casas decimais.');
  return v;
}
function ceQtd_(v) { return Math.round(v*1000000)/1000000; }
function ceCnpj_(v) {
  ceAssert_(typeof v !== 'number', 'CNPJ deve estar armazenado como texto.');
  const s=ceTxt_(v).replace(/[.\/\-\s]/g,''); ceAssert_(/^\d{14}$/.test(s),'CNPJ inválido.'); return s;
}
function ceId_(v) { const s=ceTxt_(v), m=s.match(/\/d\/([\w-]+)/); return m?m[1]:s; }
function ceData_(v) {
  const s=ceTxt_(v); ceAssert_(/^\d{4}-\d{2}-\d{2}$/.test(s),'Data deve ser AAAA-MM-DD.');
  const d=new Date(s+'T12:00:00Z'); ceAssert_(!isNaN(d.getTime())&&d.toISOString().slice(0,10)===s,'Data inválida.'); return s;
}
function ceAgora_() { return new Date().toISOString(); }
function ceStable_(v) {
  if (v instanceof Date) return JSON.stringify(v.toISOString());
  if (Array.isArray(v)) return '['+v.map(ceStable_).join(',')+']';
  if (v && typeof v === 'object') return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+ceStable_(v[k])).join(',')+'}';
  return JSON.stringify(v);
}
function ceHash_(v) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,ceStable_(v),Utilities.Charset.UTF_8)
    .map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
}
function ceJson_(v) {
  const s=JSON.stringify(v);ceAssert_(s.length<=2000000,'Operação excede 2 MB de registro lógico.');
  if(s.length<=CE_CONFIG.MAX_CELULA_JSON)return s;
  const compactado=Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(s,'application/json')).getBytes());
  const envelope=JSON.stringify({formato:'CEV3_GZIP',dados:compactado});
  ceAssert_(envelope.length<=CE_CONFIG.MAX_CELULA_JSON,'Registro excede limite de célula mesmo compactado. Reduza o lote antes de confirmar.');return envelope;
}
function ceUnpack_(s) {
  const v=JSON.parse(s);if(!v||v.formato!=='CEV3_GZIP')return v;
  const texto=Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(v.dados))).getDataAsString('UTF-8');
  ceAssert_(texto.length<=2000000,'Registro expandido excede limite.');return JSON.parse(texto);
}
function ceMeta_(texto) {
  const s=ceTxt_(texto), marker='\n[CEV3]';
  const pos=s.lastIndexOf(marker), inicio=pos>=0?pos+marker.length:s.startsWith('[CEV3]')?6:-1;
  if(inicio<0) return {anterior:s,registro:null};
  let r; try {r=ceUnpack_(s.slice(inicio));} catch(e) {throw new Error('Metadados CEV3 corrompidos; restaurar antes de continuar.');}
  ceAssert_(r.versao===3,'Versão de registro incompatível.'); return {anterior:pos>=0?s.slice(0,pos):'',registro:r};
}
function ceComMeta_(anterior,registro) { const obs=ceMeta_(anterior).anterior; return ceJsonTexto_((obs?obs+'\n':'')+'[CEV3]'+ceJson_(registro)); }
function ceJsonTexto_(s) {ceAssert_(s.length<=CE_CONFIG.MAX_CELULA_JSON,'Registro técnico excede limite de célula.');return s;}
/**
 * LAB e PRODUCAO_ASSISTIDA sao perfis tecnicos. No MODO_TESTES_LIVRES os dados continuam ficticios.
 * O perfil legado PRE_PRODUCAO permanece reconhecido apenas para testes antigos.
 * Atualizar o codigo nunca instala gatilhos. Acionamentos manuais e instalacao de gatilhos sao explicitos. Fila financeira somente leitura externa.
 */
function ceValidarInstalacao_(cfg,planilhaVinculada) {
  const c=cfg||CE_CONFIG,perfil=ceTxt_(c.PERFIL_INSTALACAO),
    planilha=ceId_(c.PLANILHA_ID),xml=ceId_(c.PASTA_XML_ID),
    assistida=perfil==='PRODUCAO_ASSISTIDA';
  ceAssert_(c.AMBIENTE===(assistida?'PRODUCAO':'TESTE'),
    'Perfil e ambiente incompativeis: LAB/PRE_PRODUCAO operam exclusivamente em TESTE.');
  ceAssert_(c.PUBLICAR_SALDOS===false,
    'Publicacao externa de saldos deve permanecer bloqueada.');
  if(perfil==='LAB'){
    ceAssert_(planilha===CE_ISOLAMENTO.LAB_PLANILHA&&
      xml===CE_ISOLAMENTO.LAB_XML_ENTRADA,
      'Perfil LAB: planilha e pasta XML devem ser as originais do laboratorio.');
  }else if(perfil==='PRE_PRODUCAO'){
    ceAssert_(planilha===CE_ISOLAMENTO.PRE_PRODUCAO_PLANILHA,
      'Perfil PRE_PRODUCAO: ID de planilha diferente da copia segregada.');
    ceAssert_(/^[A-Za-z0-9_-]{20,}$/.test(xml)&&
      xml!==CE_ISOLAMENTO.LAB_XML_ENTRADA&&
      xml!==CE_ISOLAMENTO.LAB_XML_RAIZ,
      'Perfil PRE_PRODUCAO exige uma pasta XML propria, ainda nao configurada.');
  }else if(assistida){
    ceAssert_(planilha===CE_ISOLAMENTO.PRODUCAO_ASSISTIDA_PLANILHA&&
      xml===CE_ISOLAMENTO.PRODUCAO_ASSISTIDA_XML,
      'PRODUCAO_ASSISTIDA exige IDs exatos da Consolidadora e pasta XML de producao.');
  }else{
    ceAssert_(false,'Perfil de instalacao desconhecido: '+perfil);
  }
  if(perfil!=='LAB'){
    ceAssert_(c.GRAVAR_SALDOS_LAB===false&&c.SINCRONIZAR_SALDOS_LAB_AUTOMATICO===false,
      'Somente a instalacao LAB pode usar as rotinas legadas de escrita F/G.');
    if(!assistida)
      ceAssert_([c.IMPORTAR_XMLS_AUTOMATICO,c.AUTORIZAR_GATILHO,
        c.SINCRONIZAR_HISTORICOS_AUTOMATICO,c.ARQUIVAR_XMLS_AUTOMATICO,
        c.SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO].every(v=>v!==true),
        'Gatilhos e automatizacoes nao autorizados neste perfil.');
    if(assistida){
      ceAssert_(c.MODO_TESTES_LIVRES===true||c.PERMITIR_XML_FICTICIO!==true,
        'XML ficticio exige modo de testes livres.');
      ceAssert_(!(c.SINCRONIZAR_SALDOS_MONTAGENS_AUTOMATICO===true||
        c.MODO_TESTES_LIVRES===true)||c.GRAVAR_SALDOS_MONTAGENS_ASSISTIDO===true,
        'Ciclo F/G exige rotina assistida habilitada.');
    }
  }
  if(planilhaVinculada!==undefined){
    ceAssert_(ceId_(planilhaVinculada)===planilha,
      'Projeto Apps Script vinculado a outra planilha; nenhuma operacao permitida.');
  }
  return {perfil,planilha,pastaXml:xml,gatilhoAutorizado:c.AUTORIZAR_GATILHO===true};
}
function ceFontePreProducaoSegura_(cfg,montagem,historico,idFonte) {
  if(cfg.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA'){
    const esperado=CE_ISOLAMENTO.FONTES_PRODUCAO[ceNorm_(idFonte)],
      m=ceId_(montagem),h=ceId_(historico);
    ceAssert_(esperado&&m===esperado.montagem&&h===esperado.historico,
      'PRODUCAO_ASSISTIDA: fonte precisa corresponder ao par montagem/historico autorizado.');
    return true;
  }
  if(cfg.PERFIL_INSTALACAO!=='PRE_PRODUCAO')return true;
  const m=ceId_(montagem),h=ceId_(historico),
    proibidos=CE_ISOLAMENTO.FONTES_NAO_USAR_EM_PRE_PRODUCAO;
  ceAssert_(m&&h&&m!==h&&m!==ceId_(cfg.PLANILHA_ID)&&
    h!==ceId_(cfg.PLANILHA_ID)&&
    m!==CE_ISOLAMENTO.LAB_PLANILHA&&h!==CE_ISOLAMENTO.LAB_PLANILHA&&
    !proibidos.includes(m)&&!proibidos.includes(h),
    'PRE_PRODUCAO: fonte referencia montagem/historico original ou LAB. Use copias isoladas.');
  return true;
}
function ceGatilhoPermitido_(cfg) {
  ceValidarInstalacao_(cfg);
  ceAssert_(cfg.AUTORIZAR_GATILHO===true&&
    (cfg.PERFIL_INSTALACAO==='LAB'||cfg.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA'),
    'Instalacao de gatilho exige habilitacao explicita em LAB ou producao assistida.');
  return true;
}
function ceAmbiente_() {
  // O perfil de instalacao e o ambiente sao controles independentes.
  ceValidarInstalacao_(CE_CONFIG);
}
function ceSS_() {
  ceAmbiente_();
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  ceAssert_(ss,'Execute no Apps Script vinculado a planilha correta.');
  ceValidarInstalacao_(CE_CONFIG,ss.getId());
  return ss;
}
function ceLock_(fn) {
  ceAmbiente_(); const lock=LockService.getScriptLock(); ceAssert_(lock.tryLock(30000),'Outra operação está em andamento.');
  try {
    const resultado=fn();
    SpreadsheetApp.flush();
    return resultado;
  } finally {lock.releaseLock();}
}
function ceTabela_(ss,chave) {
  const def=CE_TABELAS[chave]; ceAssert_(def,'Tabela desconhecida: '+chave);
  const sh=ss.getSheetByName(def.aba); ceAssert_(sh,'Aba ausente: '+def.aba);
  const n=sh.getLastRow(); ceAssert_(n<=CE_CONFIG.MAX_LINHAS,'Limite de linhas excedido em '+def.aba);
  const head=sh.getRange(1,1,1,def.headers.length).getDisplayValues()[0];
  ceAssert_(def.headers.every((h,i)=>head[i]===h),'Cabeçalho divergente em '+def.aba+'. Nenhuma migração automática.');
  const rows=n>1?sh.getRange(2,1,n-1,def.keys.length).getValues():[];
  const idx=new Map(), lista=[];
  rows.forEach((vals,i)=>{
    if(!ceTxt_(vals[0])) {ceAssert_(vals.every(v=>!ceTxt_(v)),'Linha sem ID em '+def.aba);return;}
    const r={_linha:i+2}; def.keys.forEach((k,j)=>r[k]=vals[j]);
    const id=def.id.map(k=>ceTxt_(r[k])).join('|'); ceAssert_(!idx.has(id),'ID duplicado em '+def.aba+': '+id);
    idx.set(id,r);lista.push(r);
  }); return {ss,sh,def,idx,lista,chave};
}
/**
 * Cadastro único de fornecedores e de fontes de pedidos.
 * c.fontes é uma projeção em memória, não uma segunda aba.
 */
function ceFontesDoCadastro_(cadastro) {
  const idx=new Map(), lista=[];
  cadastro.lista.forEach(r=>{
    const campos=[r.idFonte,r.montagem,r.historico,r.aba,r.prefixo,r.modo,r.fonteAtiva];
    if(campos.every(v=>!ceTxt_(v)))return;
    // A copia de PRE_PRODUCAO nasce com fornecedores inteiramente
    // desativados e sem IDs externos. Esse placeholder nao e uma fonte.
    if(['PRE_PRODUCAO','PRODUCAO_ASSISTIDA'].includes(CE_CONFIG.PERFIL_INSTALACAO)&&
      ceNorm_(r.ativo)==='NAO'&&ceNorm_(r.fonteAtiva)==='NAO'&&
      !ceTxt_(r.montagem)&&!ceTxt_(r.historico))return;
    ceAssert_(campos.every(v=>!!ceTxt_(v)),'Fonte de pedidos incompleta para '+ceTxt_(r.nome)+'.');
    const id=ceTxt_(r.idFonte),ativo=ceNorm_(r.fonteAtiva);
    ceFontePreProducaoSegura_(CE_CONFIG,r.montagem,r.historico,r.idFonte);
    ceAssert_(/^[A-Za-z0-9_-]+$/.test(id),'ID da fonte deve usar letras, números, hífen ou sublinhado.');
    ceAssert_(['SIM','NAO'].includes(ativo),'Fonte Pedidos Ativa deve ser SIM ou NÃO para '+id+'.');
    ceAssert_(!idx.has(id),'ID Fonte Pedidos duplicado: '+id);
    const fonte={
      id, nome:r.nome, cnpj:r.cnpj, montagem:r.montagem,
      historico:r.historico, aba:r.aba, prefixo:r.prefixo,
      modo:r.modo, ativo:r.fonteAtiva, obs:r.obs
    };
    idx.set(id,fonte); lista.push(fonte);
  });
  return {idx,lista,chave:'fontes'};
}
function ceContexto_() {
  const ss=ceSS_(), c={ss};
  Object.keys(CE_TABELAS).forEach(k=>c[k]=ceTabela_(ss,k));
  c.fontes=ceFontesDoCadastro_(c.fornecedores);
  return c;
}
function ceCell_(t,r,key,valor) {
  const col=t.def.keys.indexOf(key)+1; ceAssert_(col>0,'Campo desconhecido: '+key);
  ceAssert_(!r._linha || t.sh.getRange(r._linha,1).getDisplayValue()===ceTxt_(r[t.def.keys[0]]),'Linha movida durante operação; recarregue.');
  const range=t.sh.getRange(r._linha,col); ceEscrever_(range,[[valor]], [key]); r[key]=valor;
}
function ceEscrever_(range,values,keys) {
  // Identificadores são formatados como TEXTO nas colunas do Sheets.
  // Não aplicar @ ao intervalo inteiro: quantidade, preço e valor permanecem numéricos.
  const escaped=values.map(row=>row.map(v=>typeof v==='string'&&/^[=+\-@]/.test(v)?"'"+v:v));
  range.setValues(escaped); SpreadsheetApp.flush();
  const actual=range.getValues();
  ceAssert_(actual.length===values.length && actual.every((row,i)=>row.every((v,j)=>ceStable_(v)===ceStable_(values[i][j]))),'Gravação não confirmada. Retome a mesma operação; não crie outro protocolo.');
}
function cePut_(t,obj,ignore) {
  const id=t.def.id.map(k=>ceTxt_(obj[k])).join('|'),old=t.idx.get(id);const skip=new Set(ignore||[]);
  if(old) {
    t.def.keys.filter(k=>!skip.has(k)).forEach(k=>ceAssert_(ceStable_(old[k]??'')===ceStable_(obj[k]??''),'Conflito em '+t.def.aba+'/'+id+'/'+k)); return old;
  }
  const row=t.sh.getLastRow()+1;ceAssert_(row<=CE_CONFIG.MAX_LINHAS,'Limite de linhas atingido em '+t.def.aba+'. Reveja capacidade antes de retomar.');
  if(row>t.sh.getMaxRows())t.sh.insertRowsAfter(t.sh.getMaxRows(),row-t.sh.getMaxRows());
  const vals=t.def.keys.map(k=>obj[k]??''); ceEscrever_(t.sh.getRange(row,1,1,vals.length),[vals],t.def.keys);
  const r=Object.assign({_linha:row},obj); t.def.keys.forEach(k=>{if(r[k]===undefined)r[k]='';});t.idx.set(id,r);t.lista.push(r);return r;
}
function ceFornecedor_(c,cnpj,exigirFonte) {
  const id=ceCnpj_(cnpj), fs=c.fornecedores.lista.filter(r=>ceCnpj_(r.cnpj)===id);
  ceAssert_(fs.length===1 && ceNorm_(fs[0].ativo)==='SIM','Fornecedor ausente, duplicado ou inativo.');
  const fontes=c.fontes.lista.filter(r=>ceCnpj_(r.cnpj)===id && ceNorm_(r.ativo)==='SIM');
  ceAssert_(!exigirFonte||fontes.length===1,'Fornecedor precisa de exatamente uma fonte ativa.');
  if(fontes.length)ceAssert_(fontes.length===1&&ceNorm_(fontes[0].modo)==='SOMENTE PREPARACAO','Fonte não está em SOMENTE PREPARAÇÃO.');
  return {cadastro:fs[0],fonte:fontes[0]||null};
}
function ceOperador_(dados) {
  const nome=ceTxt_(dados.responsavel),doc=ceTxt_(dados.documento);
  ceAssert_(nome.length>=3&&doc.length>=5,'Informe responsável e evidência/documento.');
  return {responsavel:nome,documento:doc};
}
function ceToken_(p) { const clean=Object.assign({},p);delete clean.token;return ceHash_(clean); }
function ceConfirmar_(dados,p) {ceAssert_(dados.confirmado===true,'Marque a confirmação explícita.');ceAssert_(dados.token===ceToken_(p),'Prévia desatualizada ou ausente. Gere a prévia novamente.');}
function ceEtiqueta_(teste,producao) {return CE_CONFIG.AMBIENTE==='PRODUCAO'?producao:teste;}
function ceResultado_(p) {return {ok:true,previa:p,token:ceToken_(p),
  aviso:ceEtiqueta_('TESTE: fila financeira interna, sem publicacao comercial.',
    'TESTES LIVRES: conferir antes de confirmar. F/G pode ser enviado manualmente ou por gatilho instalado; fila financeira nao e enviada.')};}
function ceStatus_(texto) {return ceNorm_(texto).includes('CEV3');}
function ceSomar_(lista,fn) {return ceQtd_(lista.reduce((s,x)=>s+fn(x),0));}
function ceMesmos_(a,b,msg) {ceAssert_(ceStable_(a)===ceStable_(b),msg);}
