/** NF, conferência, faturamento e recebimento usam o mesmo estado e os mesmos vínculos. */
function ceXmlFilho_(p,n) {return p?p.getChildren().find(x=>x.getName()===n)||null:null;}
function ceXmlFilhos_(p,n) {return p?p.getChildren().filter(x=>x.getName()===n):[];}
function ceXmlTexto_(p,n) {const x=ceXmlFilho_(p,n);return x?ceTxt_(x.getText()):'';}
function ceXmlDesc_(p,n) {if(!p)return null;if(p.getName()===n)return p;for(const c of p.getChildren()){const x=ceXmlDesc_(c,n);if(x)return x;}return null;}
function ceCentavosXml_(v) {
  const s=ceTxt_(v);ceAssert_(/^\d{1,12}(?:\.\d{1,2})?$/.test(s),'Valor monetário XML inválido.');
  const a=s.split('.'),n=Number(a[0])*100+Number((a[1]||'').padEnd(2,'0'));ceAssert_(Number.isSafeInteger(n),'Valor monetário fora do limite.');return n;
}
function ceNumeroXml_(v) {ceAssert_(/^\d+(?:\.\d+)?$/.test(ceTxt_(v)),'Número decimal XML inválido.');return ceNum_(Number(v));}
function cePrecoXml_(v) {ceAssert_(/^\d{1,12}(?:\.\d{1,10})?$/.test(ceTxt_(v)),'Preço unitário XML inválido.');const n=Number(v);ceAssert_(Number.isFinite(n)&&n>=0,'Preço unitário XML inválido.');return n;}
function ceChaveNf_(v) {
  ceAssert_(typeof v==='string'&&/^\d{44}$/.test(v),'Chave NF precisa de 44 dígitos em texto.');
  let soma=0,peso=2;for(let i=42;i>=0;i--){soma+=Number(v[i])*peso;peso=peso===9?2:peso+1;}
  const r=soma%11,dig=r<2?0:11-r;ceAssert_(Number(v[43])===dig,'Dígito verificador da chave NF inválido.');return v;
}
/** XML DE SIMULACAO: formato interno CEV3, nunca documento fiscal.
 * Apenas em TESTE e somente quando a raiz traz as marcacoes explicitas.
 * A ausencia de protocolo NAO e aceita para XMLs normais.
 */
function ceXmlSimulacao_(root,inf,ide,emit,prot,chave,cnpj,numero,serie,data) {
  if(root.getName()!=='CEV3Simulacao')return false;
  ceAssert_(CE_CONFIG.AMBIENTE==='TESTE'||CE_CONFIG.MODO_TESTES_LIVRES===true&&
    CE_CONFIG.PERMITIR_XML_FICTICIO===true,
    'XML ficticio exige ambiente TESTE ou modo livre explicitamente autorizado.');
  const atributo=n=>{const a=root.getAttribute(n);return a?ceTxt_(a.getValue()):'';};
  ceAssert_(atributo('versao')==='1'&&atributo('ambiente')==='TESTE'&&
    atributo('autorizacaoSEFAZ')==='NAO_EXISTE','Marcadores de simulacao CEV3 invalidos.');
  const filhos=root.getChildren(),nfe=filhos.length===1&&filhos[0];
  ceAssert_(nfe&&nfe.getName()==='NFe'&&nfe.getChildren().length===1&&
    nfe.getChildren()[0].getName()==='infNFe','XML de simulacao com estrutura inesperada.');
  ceAssert_(!prot&&!ceXmlDesc_(root,'protNFe')&&!ceXmlDesc_(root,'Signature'),
    'XML de simulacao nao pode conter protocolo ou assinatura SEFAZ.');
  ceAssert_(ceXmlTexto_(ide,'tpAmb')==='2'&&ceXmlTexto_(ide,'tpEmis')==='1'&&serie==='999'&&
    /^99\d{7}$/.test(numero),'XML de simulacao exige ambiente 2, serie 999 e numero ficticio.');
  ceAssert_(ceXmlTexto_(ide,'natOp')==='SIMULACAO INTERNA SEM VALIDADE FISCAL'&&
    ceXmlTexto_(emit,'xNome').includes('SIMULACAO CEV3 SEM AUTORIZACAO SEFAZ')&&
    ceXmlTexto_(ceXmlFilho_(inf,'infAdic'),'infCpl').includes('SIMULACAO_CEV3'),
    'XML nao declara claramente a ausencia de validade fiscal.');
  const uf=ceXmlTexto_(ide,'cUF');
  ceAssert_(/^\d{2}$/.test(uf)&&/^\d{4}-\d{2}-\d{2}/.test(data),
    'UF ou data de simulacao invalida.');
  const base=uf+data.slice(2,4)+data.slice(5,7)+cnpj+'55'+'999'+numero+'1'+numero.slice(-8);
  ceAssert_(base.length===43&&chave.slice(0,43)===base,'Chave ficticia nao corresponde ao modelo CEV3.');
  return true;
}
/** XML fiscal de homologacao (tpAmb=2) nunca ingressa no livro da producao. */
function ceValidarAmbienteFiscal_(ide,simulado) {
  if(CE_CONFIG.PERFIL_INSTALACAO==='PRODUCAO_ASSISTIDA')
    ceAssert_(simulado?
      CE_CONFIG.MODO_TESTES_LIVRES===true&&CE_CONFIG.PERMITIR_XML_FICTICIO===true&&
        ceXmlTexto_(ide,'tpAmb')==='2':
      ceXmlTexto_(ide,'tpAmb')==='1',
      'XML sem autorizacao SEFAZ somente com formato ficticio CEV3 e modo TESTES LIVRES.');
  return true;
}
function ceLerXml_(texto,arquivo) {
  ceAssert_(texto.length<12000000,'XML excede 12 MB de texto.');
  ceAssert_(!/<!\s*(DOCTYPE|ENTITY)\b/i.test(texto),'DTD ou declaração de entidade não permitida.');
  const root=XmlService.parse(texto).getRootElement(),inf=ceXmlDesc_(root,'infNFe');ceAssert_(inf,'infNFe ausente.');
  const chave=ceChaveNf_(ceTxt_(inf.getAttribute('Id')&&inf.getAttribute('Id').getValue()).replace(/^NFe/,''));
  const ide=ceXmlFilho_(inf,'ide'),emit=ceXmlFilho_(inf,'emit'),prot=ceXmlDesc_(root,'infProt');
  ceAssert_(ceXmlTexto_(ide,'mod')==='55'&&chave.slice(20,22)==='55','Somente NF-e modelo 55.');
  const cnpj=ceCnpj_(ceXmlTexto_(emit,'CNPJ')),numero=ceXmlTexto_(ide,'nNF'),serie=ceXmlTexto_(ide,'serie');
  ceAssert_(chave.slice(6,20)===cnpj&&/^\d{1,9}$/.test(numero)&&Number(chave.slice(25,34))===Number(numero)&&Number(chave.slice(22,25))===Number(serie),'CNPJ, número ou série não correspondem à chave.');
  const data=ceXmlTexto_(ide,'dhEmi')||ceXmlTexto_(ide,'dEmi');ceData_(data.slice(0,10));
  const simulado=ceXmlSimulacao_(root,inf,ide,emit,prot,chave,cnpj,numero,serie,data);
  ceValidarAmbienteFiscal_(ide,simulado);
  if(!simulado)ceAssert_(['100','150'].includes(ceXmlTexto_(prot,'cStat'))&&
    ceXmlTexto_(prot,'chNFe')===chave&&ceXmlTexto_(prot,'nProt'),'Protocolo de autorização ausente ou divergente.');
  const total=ceXmlFilho_(ceXmlFilho_(inf,'total'),'ICMSTot');ceAssert_(total,'Totais fiscais ausentes.');
  const valor=ceCentavosXml_(ceXmlTexto_(total,'vNF')),produtos=ceCentavosXml_(ceXmlTexto_(total,'vProd'));
  const fat=ceXmlFilho_(ceXmlFilho_(inf,'cobr'),'fat'),vl=ceXmlTexto_(fat,'vLiq'),liq=vl?ceCentavosXml_(vl):null;
  const ids=new Set(),parcelas=ceXmlFilhos_(ceXmlFilho_(inf,'cobr'),'dup').map(p=>{
    const id=ceXmlTexto_(p,'nDup');ceAssert_(id&&id.length<=30&&!ids.has(id),'Parcela ausente ou repetida.');ids.add(id);
    return {id,data:ceData_(ceXmlTexto_(p,'dVenc')),centavos:ceCentavosXml_(ceXmlTexto_(p,'vDup'))};
  });
  parcelas.sort((a,b)=>a.id.localeCompare(b.id));
  const soma=parcelas.reduce((s,p)=>s+p.centavos,0),cobranca=!parcelas.length?'SEM DUPLICATAS NO XML':liq===null?'SEM VALOR LÍQUIDO DA FATURA':soma!==liq?'DIVERGÊNCIA ENTRE DUPLICATAS E FATURA':'PARCELAS CONFERIDAS';
  const vistos=new Set(),itens=ceXmlFilhos_(inf,'det').map(det=>{
    const n=Number(det.getAttribute('nItem')&&det.getAttribute('nItem').getValue());ceAssert_(Number.isInteger(n)&&n>0&&!vistos.has(n),'nItem inválido/repetido.');vistos.add(n);
    const p=ceXmlFilho_(det,'prod'),codigo=ceXmlTexto_(p,'cProd'),unidade=ceNorm_(ceXmlTexto_(p,'uCom'));
    ceAssert_(codigo&&unidade,'Código/unidade ausente no XML.');
    return {id:chave+'|'+n,chave,nItem:n,numero,data,cnpj,codigo,produto:ceXmlTexto_(p,'xProd'),
      qtd:ceNumeroXml_(ceXmlTexto_(p,'qCom')),unidade,preco:cePrecoXml_(ceXmlTexto_(p,'vUnCom')),valor:ceCentavosXml_(ceXmlTexto_(p,'vProd'))/100,arquivo,
      status:simulado?'SIMULAÇÃO INTERNA · SEM VALIDADE FISCAL · CEV3':ceEtiqueta_('IMPORTADO TESTE · CEV3','IMPORTADO · CEV3')};
  }).sort((a,b)=>a.nItem-b.nItem);
  ceAssert_(itens.length>0&&itens.length<=CE_CONFIG.MAX_ITENS_OPERACAO,'Quantidade de itens XML fora do limite.');
  ceAssert_(itens.reduce((s,i)=>s+Math.round(i.valor*100),0)===produtos,'Soma dos produtos difere do total vProd.');
  if(simulado){
    ceAssert_(valor===produtos&&liq===valor&&soma===liq,'Totais/duplicatas da simulacao divergentes.');
    itens.forEach(i=>ceAssert_(Math.round(i.qtd*i.preco*100)===Math.round(i.valor*100),
      'Quantidade x preco divergente na simulacao: '+i.id));
  }
  const hash=ceHash_([chave,numero,cnpj,valor,produtos,liq,parcelas.map(p=>[p.id,p.data,p.centavos])]);
  const nf={chave,numero,cnpj,razao:ceXmlTexto_(emit,'xNome'),data,total:valor/100,produtos:produtos/100,
    liquido:liq===null?'':liq/100,totalDuplicatas:soma/100,numeroParcelas:parcelas.length,cobranca,arquivo,
    protocolo:simulado?'SEM AUTORIZACAO SEFAZ - SIMULACAO':ceXmlTexto_(prot,'nProt'),
    tipo:simulado?'SIMULACAO INTERNA · NAO E NOTA FISCAL':ceEtiqueta_('XML AUTORIZADO · USO DE TESTE CEV3','XML AUTORIZADO · CEV3'),resumo:parcelas.map(p=>p.id+' '+p.data+' R$ '+(p.centavos/100).toFixed(2)).join(' | '),hash};
  return {nf,itens,parcelas,docHash:ceHash_([hash,itens.map(ceFiscalItem_)]),simulado};
}
function ceFiscalItem_(i) {return ['id','chave','nItem','numero','data','cnpj','codigo','produto','qtd','unidade','preco','valor'].map(k=>i[k]);}
/** Compartilha as mesmas validações entre importação manual e automática. */
function ceXmlArquivosPasta_() {
  const iter=DriveApp.getFolderById(CE_CONFIG.PASTA_XML_ID).getFiles(),arquivos=[];
  while(iter.hasNext()) {
    const f=iter.next();
    if(!/\.xml$/i.test(f.getName()))continue;
    arquivos.push(f);
    ceAssert_(arquivos.length<=CE_CONFIG.MAX_XMLS,
      'Pasta excede limite de XMLs ('+CE_CONFIG.MAX_XMLS+'). Separe o lote.');
  }
  return arquivos.sort((a,b)=>a.getName().localeCompare(b.getName()));
}
function ceImportarXmls_(c) {
  return ceImportarXmlsSelecionados_(c,ceXmlArquivosPasta_(),true);
}
function ceImportarXmlsSelecionados_(c,arquivos,atualizarTransito) {
  ceAssert_(Array.isArray(arquivos)&&arquivos.length<=CE_CONFIG.MAX_XMLS,
    'Lote XML inválido ou excedeu o limite.');
  const docs=new Map();
  for(const f of arquivos.slice().sort((a,b)=>a.getName().localeCompare(b.getName()))) {
    ceAssert_(/\.xml$/i.test(f.getName()),'Arquivo selecionado não é XML.');
    const d=ceLerXml_(f.getBlob().getDataAsString('UTF-8'),f.getName());
    ceFornecedor_(c,d.nf.cnpj,false);
    if(docs.has(d.nf.chave))ceAssert_(docs.get(d.nf.chave).docHash===d.docHash,
      'Mesma chave XML com conteúdo diferente.');
    else docs.set(d.nf.chave,d);
  }
  // Todas as divergências conhecidas são detectadas antes da primeira escrita.
  for(const d of docs.values()) {
    const old=c.nfs.idx.get(d.nf.chave),meta=old&&ceMeta_(old.status).registro;
    if(meta){
      ceAssert_(meta.tipo==='NF'&&meta.ambiente===CE_CONFIG.AMBIENTE&&meta.xml.hash===d.docHash,
        'XML alterado depois de importado.');
      ceAssert_(d.simulado?(meta.simulado===true&&meta.xml.origem==='SIMULACAO_XML_CEV3'):
        (meta.simulado!==true&&meta.xml.origem!=='SIMULACAO_XML_CEV3'),
        'Origem simulada/autorizada da NF mudou entre importacoes.');
    }
    if(old)['numero','cnpj','data','total','produtos','liquido','totalDuplicatas','numeroParcelas','protocolo','hash'].forEach(k=>ceAssert_(ceStable_(old[k])===ceStable_(d.nf[k]),'Metadado fiscal legado diverge: '+k));
    for(const i of d.itens){const oi=c.nfItens.idx.get(i.id);if(oi)ceMesmos_(ceFiscalItem_(oi),ceFiscalItem_(i),'Item XML existente diverge: '+i.id);}
    const existentes=c.nfItens.lista.filter(i=>i.chave===d.nf.chave);ceAssert_(existentes.every(i=>d.itens.some(n=>n.id===i.id)),'NF possui itens extras na planilha.');
    for(const p of d.parcelas){const op=c.parcelas.idx.get(d.nf.chave+'|'+p.id);if(op)ceAssert_(op.chave===d.nf.chave&&op.parcela===p.id&&op.vencimento===p.data&&Math.round(op.valor*100)===p.centavos,'Parcela existente divergente.');}
    ceAssert_(c.parcelas.lista.filter(p=>p.chave===d.nf.chave).every(p=>d.parcelas.some(n=>d.nf.chave+'|'+n.id===p.id)),'Parcelas extras para a NF.');
  }
  let itensNovos=0,nfsNovas=0,filasFinanceiras=0,pendenciasFinanceiras=0;
  for(const d of docs.values()) {
    if(!c.nfs.idx.has(d.nf.chave))nfsNovas++;
    itensNovos+=d.itens.filter(i=>!c.nfItens.idx.has(i.id)).length;
    let row=c.nfs.idx.get(d.nf.chave),meta=row&&ceMeta_(row.status).registro;
    const now=ceAgora_(); if(!meta){
      meta={versao:3,tipo:'NF',ambiente:CE_CONFIG.AMBIENTE,
        xml:{hash:d.docHash,estado:'PREPARADO'},faturamento:null};
      // Só uma importação nova sob o perfil oficial pode liberar uma NF à integração.
      if(!row&&CE_CONFIG.AMBIENTE==='PRODUCAO'&&
          CE_CONFIG.MODO_TESTES_LIVRES!==true&&!d.simulado)meta.dadosDeTeste=false;
      if(d.simulado){meta.simulado=true;meta.xml.origem='SIMULACAO_XML_CEV3';
        meta.nota='XML FICTICIO. SEM ASSINATURA OU PROTOCOLO SEFAZ.';}
    }
    if(!row)row=cePut_(c.nfs,Object.assign({},d.nf,{importado:now,status:ceComMeta_('',meta)}));
    else if(meta.xml.estado!=='CONCLUIDO')ceCell_(c.nfs,row,'status',ceComMeta_(row.status,meta));
    d.itens.forEach(i=>cePut_(c.nfItens,i,['status','arquivo']));
    d.parcelas.forEach(p=>cePut_(c.parcelas,{id:d.nf.chave+'|'+p.id,chave:d.nf.chave,numero:d.nf.numero,cnpj:d.nf.cnpj,parcela:p.id,vencimento:p.data,valor:p.centavos/100,arquivo:d.nf.arquivo,status:d.simulado?'SIMULAÇÃO INTERNA · NÃO É COBRANÇA':ceEtiqueta_('PREPARAÇÃO TESTE · CEV3','PREPARAÇÃO · CEV3'),
      hash:d.nf.hash,importado:now},['status','arquivo','hash','importado']));
    if(meta.xml.estado!=='CONCLUIDO'){
      meta.xml.estado='CONCLUIDO';
      ceCell_(c.nfs,row,'status',ceComMeta_(row.status,meta));
    }
    // A fila financeira interna fica disponível desde a importação, sem FAT/REC.
    const financeiro=ceConciliarFinanceiro_(c,d.nf.chave);
    filasFinanceiras++;
    if(financeiro.status==='FILA_PENDENTE_CONFERENCIA')pendenciasFinanceiras++;
  }
  const transito=atualizarTransito!==false?ceAtualizarTransitoNf_(c):null;
  return {xmls:arquivos.length,notas:docs.size,nfsNovas,itensNovos,transito,filasFinanceiras,pendenciasFinanceiras};
}
/**
 * Seleção baseada no livro fiscal V3 e metadados do Drive. Documentos com
 * mesmo nome e múltiplos arquivos são ambíguos e não são importados.
 * Quando o arquivo foi alterado depois da importação, ele será revalidado.
 * Não usa um segundo histórico para decidir o que já foi importado.
 */
function ceXmlAutoSelecionar_(arquivos,nfs) {
  const porNome=new Map(),registros=new Map(),bloqueados=[],candidatos=[];
  arquivos.forEach(f=>{
    const nome=f.getName(),arr=porNome.get(nome)||[];arr.push(f);porNome.set(nome,arr);
  });
  (nfs||[]).forEach(n=>{
    const nome=ceTxt_(n.arquivo);if(!nome)return;
    const arr=registros.get(nome)||[];arr.push(n);registros.set(nome,arr);
  });
  let ignorados=0;
  for(const [nome,lista] of porNome.entries()) {
    if(lista.length!==1) {
      bloqueados.push({arquivo:nome,motivo:'Mais de um arquivo XML com o mesmo nome na pasta.'});
      continue;
    }
    const f=lista[0],old=registros.get(nome)||[];
    let concluido=false;
    if(old.length===1) {
      try {
        const meta=ceMeta_(old[0].status).registro;
        const importado=Date.parse(ceTxt_(old[0].importado));
        const alterado=f.getLastUpdated().getTime();
        concluido=!!(meta&&meta.tipo==='NF'&&meta.ambiente===CE_CONFIG.AMBIENTE&&
          meta.xml&&meta.xml.estado==='CONCLUIDO'&&
          Number.isFinite(importado)&&Number.isFinite(alterado)&&alterado<=importado);
      } catch(e) {concluido=false;}
    }
    if(concluido){ignorados++;continue;}
    candidatos.push(f);
  }
  candidatos.sort((a,b)=>b.getLastUpdated().getTime()-a.getLastUpdated().getTime()||
    a.getName().localeCompare(b.getName()));
  return {candidatos,ignorados,bloqueados,arquivos:arquivos.length};
}
/**
 * A automação prepara os registros XML com a validação fiscal do ambiente. Não homologa
 * pedidos, não cria FAT/REC e não emite NF. Prepara somente a fila financeira interna.
 * Falhas pontuais são isoladas para permitir importar os outros fornecedores.
 */
function ceImportarXmlsAutomaticamente_(c) {
  ceAssert_(['LAB','PRODUCAO_ASSISTIDA'].includes(CE_CONFIG.PERFIL_INSTALACAO)&&
    CE_CONFIG.IMPORTAR_XMLS_AUTOMATICO===true&&
    CE_CONFIG.PUBLICAR_SALDOS===false&&
    c.ss.getId()===CE_CONFIG.PLANILHA_ID,
    'Importação automática de XMLs não autorizada nesta instalação.');
  const selecao=ceXmlAutoSelecionar_(ceXmlArquivosPasta_(),c.nfs.lista);
  const limite=CE_CONFIG.MAX_XMLS_AUTO_POR_EXECUCAO;
  ceAssert_(Number.isInteger(limite)&&limite>0&&limite<=CE_CONFIG.MAX_XMLS,
    'Limite de XMLs automáticos inválido.');
  const lote=selecao.candidatos.slice(0,limite),bloqueados=selecao.bloqueados.slice();
  let nfsNovas=0,itensNovos=0,processados=0,filasFinanceiras=0,pendenciasFinanceiras=0;
  for(const f of lote) {
    try {
      const r=ceImportarXmlsSelecionados_(c,[f],false);
      nfsNovas+=r.nfsNovas;itensNovos+=r.itensNovos;filasFinanceiras+=r.filasFinanceiras;pendenciasFinanceiras+=r.pendenciasFinanceiras;processados++;
    } catch(e) {
      const motivo=String(e&&e.message||e).slice(0,400);
      bloqueados.push({arquivo:f.getName(),motivo});
      Logger.log('CEV3 XML automático bloqueado: '+JSON.stringify({arquivo:f.getName(),motivo}));
    }
  }
  // A importação automática salta XML concluído. Recupera a fila se uma gravação
  // foi interrompida após concluir o XML e antes de registrar a cobrança.
  let filasRecuperadas=0;
  for(const nf of c.nfs.lista) {
    if(filasRecuperadas>=limite)break;
    try {
      const meta=ceMeta_(nf.status).registro;
      if(!meta||meta.tipo!=='NF'||meta.ambiente!==CE_CONFIG.AMBIENTE||meta.xml.estado!=='CONCLUIDO')continue;
      if(c.fila.idx.has('CEV3|'+CE_CONFIG.AMBIENTE+'|FIN|'+nf.chave))continue;
      const financeiro=ceConciliarFinanceiro_(c,nf.chave);
      filasRecuperadas++;
      if(financeiro.status==='FILA_PENDENTE_CONFERENCIA')pendenciasFinanceiras++;
    } catch(e) {
      const motivo=String(e&&e.message||e).slice(0,400);
      bloqueados.push({arquivo:'FILA FINANCEIRA '+nf.numero,motivo});
      Logger.log('CEV3 recuperação financeira bloqueada: '+motivo);
    }
  }
  let transito=null;
  if(processados>0) {
    try {transito=ceAtualizarTransitoNf_(c);}
    catch(e) {
      const motivo=String(e&&e.message||e).slice(0,400);
      bloqueados.push({arquivo:'NF - Em Trânsito',motivo});
      Logger.log('CEV3 projeção de trânsito bloqueada: '+motivo);
    }
  }
  const pendentes=selecao.candidatos.length-lote.length;
  const resultado=bloqueados.length?
    (processados>0?'PARCIAL_COM_BLOQUEIOS':'BLOQUEADO'):
    pendentes>0?'LOTE_PENDENTE':
    nfsNovas>0?'IMPORTADOS':
    processados>0?'VERIFICADOS_SEM_NOVIDADES':'SEM_ALTERACOES';
  return {
    etapa:'IMPORTACAO_XML_AUTOMATICA_V3',origem:'GATILHO_F135',
    ambiente:CE_CONFIG.AMBIENTE,dadosDeTeste:CE_CONFIG.AMBIENTE==='TESTE'||CE_CONFIG.MODO_TESTES_LIVRES===true,
    resultado,arquivosNaPasta:selecao.arquivos,
    ignorados:selecao.ignorados,candidatos:selecao.candidatos.length,
    processados,pendentes,nfsNovas,itensNovos,filasFinanceiras,filasRecuperadas,pendenciasFinanceiras,
    bloqueadosTotal:bloqueados.length,bloqueados:bloqueados.slice(0,20),
    transito,homologacoesAutomaticas:0,faturamentosAutomaticos:0,
    recebimentosAutomaticos:0,publicacaoComercial:false
  };
}
function ceRegistroNf_(c,chave,exigirFat) {
  const nf=c.nfs.idx.get(chave);ceAssert_(nf,'Metadados financeiros da NF ausentes.');const r=ceMeta_(nf.status).registro;
  ceAssert_(r&&r.tipo==='NF'&&r.ambiente===CE_CONFIG.AMBIENTE&&r.xml.estado==='CONCLUIDO','Reimporte o XML pelo fluxo unificado antes de operar esta NF.');
  const itens=c.nfItens.lista.filter(i=>i.chave===chave).sort((a,b)=>a.nItem-b.nItem);
  const parcelas=c.parcelas.lista.filter(p=>p.chave===chave).sort((a,b)=>ceTxt_(a.parcela).localeCompare(ceTxt_(b.parcela)));
  const financeiroHash=ceHash_([chave,nf.numero,nf.cnpj,ceValorCentavos_(nf.total),ceValorCentavos_(nf.produtos),typeof nf.liquido==='number'?ceValorCentavos_(nf.liquido):null,
    parcelas.map(p=>[p.parcela,ceData_(p.vencimento),ceValorCentavos_(p.valor)])]);
  ceAssert_(financeiroHash===nf.hash,'Metadados financeiros/parcelas alterados depois da importação.');
  ceAssert_(r.xml.hash===ceHash_([nf.hash,itens.map(ceFiscalItem_)]),'Itens NF foram alterados depois da importação.');
  ceFornecedor_(c,nf.cnpj,false);
  if(exigirFat)ceAssert_(r.faturamento&&r.faturamento.estado==='CONCLUIDO','NF ainda não faturada pelo fluxo CEV3.');
  if(r.faturamento)ceAssert_(r.faturamento.hash===ceHash_(r.faturamento.plano),'Registro de faturamento alterado.');
  return {nf,reg:r,itens};
}
const CE_COMPRA_SEM_PEDIDO = 'SEM_PEDIDO_LEGADO';
const CE_EXCEDENTE_SEM_PEDIDO = 'EXCEDENTE_SEM_PEDIDO';

function ceMotivoSemPedido_(id) {
  if(id===CE_COMPRA_SEM_PEDIDO)return 'COMPRA_ANTERIOR_IMPLANTACAO';
  if(id===CE_EXCEDENTE_SEM_PEDIDO)return 'EXCEDENTE_SEM_PEDIDO';
  return '';
}

function ceReservasFaturamento_(c,excluirChave) {
  const reservas=new Map();
  for(const nf of c.nfs.lista) {
    if(nf.chave===excluirChave)continue;
    const meta=ceMeta_(nf.status).registro,fat=meta&&meta.faturamento;
    if(!fat)continue;
    ceAssert_(meta.ambiente===CE_CONFIG.AMBIENTE&&fat.hash===ceHash_(fat.plano),'Reserva de faturamento inválida.');
    for(const l of fat.plano.linhas) {
      const qtd=ceNum_(l.qtd);
      if(!ceMotivoSemPedido_(l.pedido))reservas.set(l.pedido,ceQtd_((reservas.get(l.pedido)||0)+qtd));
    }
  }
  return reservas;
}

function ceValidarVinculos_(c,chave,vinculos,operacao,autorizarCompraAntiga) {
  const n=ceRegistroNf_(c,chave,false),ids=new Set();
  ceAssert_(Array.isArray(vinculos)&&vinculos.length>0&&vinculos.length<=CE_CONFIG.MAX_ITENS_OPERACAO,'Informe os vínculos da NF.');
  const linhas=vinculos.map(v=>{
    const item=n.itens.find(i=>i.id===v.item),pedidoId=ceTxt_(v.pedido),qtd=ceNum_(v.qtd);
    ceAssert_(item,'Item não pertence à NF.');
    const id=item.id+'|'+pedidoId;ceAssert_(!ids.has(id),'Par item/pedido repetido.');ids.add(id);
    if(pedidoId===CE_COMPRA_SEM_PEDIDO) {
      ceAssert_(autorizarCompraAntiga===true,'Selecione a opção de recebimento de compra antiga sem pedido.');
      return {item:item.id,pedido:pedidoId,qtd};
    }
    if(pedidoId===CE_EXCEDENTE_SEM_PEDIDO)return {item:item.id,pedido:pedidoId,qtd};
    ceAssert_(pedidoId,'Escolha o pedido ou classifique a quantidade sem pedido para '+item.codigo+'.');
    const pedido=cePedidoGerenciado_(c,pedidoId);
    ceAssert_(ceCnpj_(pedido.lote.cnpj)===ceCnpj_(n.nf.cnpj),'Fornecedor do pedido difere da NF.');
    ceAssert_(item.codigo===pedido.pedido.codigo&&ceNorm_(item.unidade)===pedido.pedido.unidade,'Código/unidade divergentes. Não há conversão automática.');
    ceAssert_(ceData_(ceTxt_(item.data).slice(0,10))>=pedido.pedido.data,'NF é anterior ao pedido. Vínculo bloqueado.');
    return {item:item.id,pedido:pedido.pedido.id,qtd};
  }).sort((a,b)=>(a.item+'|'+a.pedido).localeCompare(b.item+'|'+b.pedido));
  n.itens.forEach(i=>ceAssert_(ceSomar_(linhas.filter(v=>v.item===i.id),v=>v.qtd)===i.qtd,
    'As quantidades vinculadas ou classificadas sem pedido precisam somar '+i.qtd+' '+i.unidade+' no item '+i.codigo+'.'));
  const pedidos=[...new Set(linhas.map(v=>v.pedido).filter(id=>!ceMotivoSemPedido_(id)))];
  const reservas=pedidos.length?ceReservasFaturamento_(c,chave):new Map();
  pedidos.forEach(id=>{
    const p=cePedidoGerenciado_(c,id).pedido,proposto=ceSomar_(linhas.filter(v=>v.pedido===id),v=>v.qtd);
    const movs=ceMovimentosPedido_(c,id),outros=reservas.get(id)||0;
    const efetivados=ceSomar_(movs.filter(m=>m.tipo==='FAT'&&!ceMovDaOperacao_(m,operacao)),m=>ceNum_(m.qtd));
    const cancelado=ceTotalCanceladoPedido_(c,movs);
    ceAssert_(efetivados<=outros,'FAT existente sem reserva compatível.');
    ceAssert_(ceQtd_(outros+proposto+cancelado)<=p.qtd,
      cancelado?'Faturamento excede o saldo do pedido depois dos cancelamentos.':'Faturamento excede a quantidade aprovada do pedido.');
  });return linhas;
}
function ceMovId_(tipo,op,item,pedido) {return 'CEV3|'+CE_CONFIG.AMBIENTE+'|'+tipo+'|'+ceHash_([op,item,pedido]);}
function ceMovDaOperacao_(m,op) {try{return JSON.parse(m.obs).operacao===op;}catch(e){return false;}}
function ceMovimentosPedido_(c,id) {
  const lista=c.movimentos.lista.filter(m=>m.pedido===id);
  ceAssert_(lista.every(m=>ceTxt_(m.id).startsWith('CEV3|'+CE_CONFIG.AMBIENTE+'|')&&['FAT','REC','CAN'].includes(m.tipo)),'Pedido contém movimentações legadas/incompatíveis; não misturar fluxos.');return lista;
}
function ceTotalCanceladoPedido_(c,movs) {
  return ceSomar_(movs.filter(m=>m.tipo==='CAN'),m=>{ceVerificarMovimento_(c,m);return ceNum_(m.qtd);});
}
function ceMovimento_(c,tipo,op,l,data) {
  const motivo=ceMotivoSemPedido_(l.pedido);
  const fornecedor=motivo?
    ceFornecedor_(c,c.nfs.idx.get(c.nfItens.idx.get(l.item).chave).cnpj,false).cadastro.nome:
    cePedidoGerenciado_(c,l.pedido).pedido.fornecedor;
  return {id:ceMovId_(tipo,op,l.item,l.pedido),data,fornecedor,pedido:l.pedido,item:l.item,tipo,qtd:l.qtd,origem:ceEtiqueta_('TESTE · CEV3','PRODUÇÃO · CEV3'),obs:JSON.stringify(motivo?{versao:3,operacao:op,motivo}:{versao:3,operacao:op})};
}
function cePlanejarFaturamento_(c,dados,autorizarCompraAntiga) {
  const chave=ceChaveNf_(dados.chave),n=ceRegistroNf_(c,chave,false),op=ceOperador_(dados);
  ceAssert_(dados.situacaoFiscalConferida===true,'Ateste a verificação da situação fiscal; o script não consulta cancelamentos na SEFAZ.');
  const linhas=ceValidarVinculos_(c,chave,dados.vinculos,'FAT|'+chave,autorizarCompraAntiga);
  const p={tipo:'FATURAMENTO',ambiente:CE_CONFIG.AMBIENTE,chave,xmlHash:n.reg.xml.hash,linhas,responsavel:op.responsavel,documento:op.documento,situacaoFiscalConferida:true};
  if(linhas.some(l=>l.pedido===CE_COMPRA_SEM_PEDIDO))p.motivo='COMPRA_ANTERIOR_IMPLANTACAO';
  if(n.reg.faturamento)ceMesmos_(p,n.reg.faturamento.plano,'NF já possui faturamento com outra proposta.');return p;
}
function ceAplicarFaturamento_(c,p,registro,projetar=true) {
  const n=ceRegistroNf_(c,p.chave,false),op='FAT|'+p.chave;
  ceAssert_(n.reg.xml.hash===p.xmlHash,'XML mudou depois da prévia.');ceValidarVinculos_(c,p.chave,p.linhas,op,p.motivo==='COMPRA_ANTERIOR_IMPLANTACAO');
  const fat=registro||n.reg.faturamento||{estado:'PREPARADO',plano:p,hash:ceHash_(p),data:ceAgora_()};
  ceAssert_(fat.hash===ceHash_(p),'Registro de faturamento inválido.');
  if(n.reg.faturamento)ceAssert_(n.reg.faturamento.hash===fat.hash,'Faturamento conflitante.');
  // Valida conflitos em todas as linhas antes de escrever qualquer FAT.
  const movimentos=p.linhas.map(l=>ceMovimento_(c,'FAT',op,l,fat.data));
  movimentos.forEach(m=>{const old=c.movimentos.idx.get(m.id);if(old)ceMesmos_(CE_TABELAS.movimentos.keys.map(k=>old[k]),CE_TABELAS.movimentos.keys.map(k=>m[k]),'Movimento FAT alterado.');});
  const conferencias=p.linhas.map(l=>({item:l.item,pedido:l.pedido,qtdNF:c.nfItens.idx.get(l.item).qtd,qtdVinculada:l.qtd,diferenca:0,status:ceEtiqueta_('CONFERIDO TESTE · CEV3','CONFERIDO · CEV3'),
    decisao:l.pedido===CE_COMPRA_SEM_PEDIDO?'COMPRA ANTIGA SEM PEDIDO':
      l.pedido===CE_EXCEDENTE_SEM_PEDIDO?'EXCEDENTE SEM PEDIDO':'VÍNCULO EXPLÍCITO',data:fat.data,obs:p.responsavel+' | '+p.documento}));
  const relevantes=c.conferencia.lista.filter(r=>n.itens.some(i=>i.id===r.item));
  ceAssert_(relevantes.every(r=>conferencias.some(e=>e.item===r.item&&e.pedido===r.pedido)),'Conferência anterior contém vínculos fora da proposta.');
  conferencias.forEach(row=>{const old=c.conferencia.idx.get(row.item+'|'+row.pedido);if(old)ceMesmos_(CE_TABELAS.conferencia.keys.map(k=>old[k]),CE_TABELAS.conferencia.keys.map(k=>row[k]),'Conferência anterior incompatível.');});
  n.reg.faturamento=fat;ceCell_(c.nfs,n.nf,'status',ceComMeta_(n.nf.status,n.reg));
  conferencias.forEach(row=>cePut_(c.conferencia,row));movimentos.forEach(m=>cePut_(c.movimentos,m));
  fat.estado='CONCLUIDO';ceCell_(c.nfs,n.nf,'status',ceComMeta_(n.nf.status,n.reg));
  if(projetar){ceAtualizarSaldos_(c);ceAtualizarTransitoNf_(c);}
  return {status:ceEtiqueta_('NF_FATURADA_EM_TESTE','NF_FATURADA'),chave:p.chave,vinculos:p.linhas.length,protocolo:fat.hash};
}
function ceRecRegistro_(r) {
  let reg;try{reg=ceUnpack_(r.detalhes);}catch(e){throw new Error('Recebimento CEV3 com JSON inválido.');}
  ceAssert_(reg.versao===3&&reg.tipo==='RECEBIMENTO'&&reg.ambiente===CE_CONFIG.AMBIENTE&&reg.hash===ceHash_(reg.plano),'Registro de recebimento inválido.');
  ceAssert_(r.id===reg.plano.id&&r.chave===reg.plano.chave&&r.referencia===reg.plano.referencia&&r.responsavel===reg.plano.responsavel&&r.data===reg.data,'Cabeçalho do protocolo de recebimento alterado.');return reg;
}
function ceRecebido_(c,item,pedido,excluir) {
  return ceSomar_(c.movimentos.lista.filter(m=>m.tipo==='REC'&&m.item===item&&m.pedido===pedido&&!ceMovDaOperacao_(m,excluir)),m=>ceNum_(m.qtd));
}
function cePlanejarRecebimento_(c,dados) {
  const chave=ceChaveNf_(dados.chave),n=ceRegistroNf_(c,chave,true),op=ceOperador_(dados),referencia=ceTxt_(dados.referencia);
  ceConferirFaturamento_(c,n);
  ceAssert_(/^[A-Za-z0-9][A-Za-z0-9_.\/-]{2,79}$/.test(referencia),'Referência deve ter 3 a 80 caracteres, sem espaços.');
  const id='CEV3|'+CE_CONFIG.AMBIENTE+'|REC|'+ceHash_([chave,referencia]),old=c.recebimentos.idx.get(id),reg=old&&ceRecRegistro_(old);
  const fat=n.reg.faturamento.plano,seen=new Set();
  ceAssert_(Array.isArray(dados.linhas)&&dados.linhas.length>0&&dados.linhas.length<=CE_CONFIG.MAX_ITENS_OPERACAO,'Informe as quantidades recebidas, dentro do limite de itens.');
  const linhas=dados.linhas.map(v=>{
    const key=v.item+'|'+v.pedido;ceAssert_(!seen.has(key),'Vínculo repetido no recebimento.');seen.add(key);const l=fat.linhas.find(l=>l.item===v.item&&l.pedido===v.pedido);ceAssert_(l,'Vínculo fora do faturamento.');
    if(ceMotivoSemPedido_(l.pedido)) {
      c.movimentos.lista.filter(m=>m.item===l.item&&m.pedido===l.pedido).forEach(m=>ceVerificarMovimento_(c,m));
    } else {
      ceMovimentosPedido_(c,l.pedido).forEach(m=>ceVerificarMovimento_(c,m));
    }
    const qtd=ceNum_(v.qtd);
    const reservados=ceSomar_(c.recebimentos.lista.filter(r=>r.chave===chave&&r.id!==id&&ceTxt_(r.id).startsWith('CEV3|')),r=>ceSomar_(ceRecRegistro_(r).plano.linhas.filter(x=>x.item===l.item&&x.pedido===l.pedido),x=>ceNum_(x.qtd)));
    ceAssert_(ceRecebido_(c,l.item,l.pedido,id)<=reservados,'REC existente sem reserva compatível.');
    ceAssert_(ceQtd_(reservados+qtd)<=l.qtd,'Recebimento excede o saldo em transporte ou está reservado por outro protocolo pendente.');return {item:l.item,pedido:l.pedido,qtd};
  }).sort((a,b)=>(a.item+'|'+a.pedido).localeCompare(b.item+'|'+b.pedido));
  const p={tipo:'RECEBIMENTO',ambiente:CE_CONFIG.AMBIENTE,id,chave,referencia,faturamentoHash:n.reg.faturamento.hash,linhas,responsavel:op.responsavel,documento:op.documento};
  ceJson_(p);if(reg)ceMesmos_(p,reg.plano,'Referência de recebimento reutilizada com conteúdo diferente.');return p;
}
function ceMovimentosRecebimentoPendentes_(c,p,reg) {
  return p.linhas.map(l=>ceMovimento_(c,'REC',p.id,l,reg.data)).filter(m=>{
    const anterior=c.movimentos.idx.get(m.id);
    if(!anterior)return true;
    ceMesmos_(CE_TABELAS.movimentos.keys.map(k=>anterior[k]),
      CE_TABELAS.movimentos.keys.map(k=>m[k]),'Movimento REC alterado.');
    return false;
  });
}
function ceAplicarRecebimento_(c,p,registro,projetar=true) {
  const n=ceRegistroNf_(c,p.chave,true),old=c.recebimentos.idx.get(p.id),reg=registro||(old?ceRecRegistro_(old):{versao:3,tipo:'RECEBIMENTO',ambiente:CE_CONFIG.AMBIENTE,estado:'PREPARADO',plano:p,hash:ceHash_(p),data:ceAgora_()});
  ceAssert_(reg.hash===ceHash_(p),'Plano de recebimento alterado.');
  ceAssert_(n.reg.faturamento.hash===p.faturamentoHash,'Faturamento mudou antes do recebimento.');
  cePlanejarRecebimento_(c,{chave:p.chave,referencia:p.referencia,linhas:p.linhas,responsavel:p.responsavel,documento:p.documento});
  const pendentes=ceMovimentosRecebimentoPendentes_(c,p,reg);
  let row=old;if(!row)row=cePut_(c.recebimentos,{id:p.id,chave:p.chave,numero:n.nf.numero,cnpj:n.nf.cnpj,referencia:p.referencia,data:reg.data,responsavel:p.responsavel,itens:p.linhas.length,qtd:ceSomar_(p.linhas,l=>l.qtd),detalhes:ceJson_(reg),status:'PREPARADO · CEV3',completo:'NÃO',fila:'BLOQUEADO',origem:ceEtiqueta_('TESTE · CEV3','PRODUÇÃO · CEV3'),obs:p.documento,atualizado:reg.data});
  pendentes.forEach(m=>cePut_(c.movimentos,m));
  const estadoMudou=reg.estado!=='CONCLUIDO';
  if(estadoMudou){
    reg.estado='CONCLUIDO';
    ceCell_(c.recebimentos,row,'detalhes',ceJson_(reg));
  }
  const completo=ceNotaCompleta_(c,p.chave),situacao=completo?'SIM':'NÃO';
  if(estadoMudou||pendentes.length||row.status!=='CONCLUÍDO · CEV3'||row.completo!==situacao){
    if(row.completo!==situacao)ceCell_(c.recebimentos,row,'completo',situacao);
    ceCell_(c.recebimentos,row,'atualizado',ceAgora_());
    // O status visível marca a conclusão da linha após os demais campos.
    if(row.status!=='CONCLUÍDO · CEV3')ceCell_(c.recebimentos,row,'status','CONCLUÍDO · CEV3');
  }
  let financeiro=null;
  if(projetar){
    ceAtualizarSaldos_(c);ceAtualizarTransitoNf_(c);
    financeiro=ceConciliarFinanceiro_(c,p.chave);
  }
  return {status:completo?ceEtiqueta_('RECEBIMENTO_INTEGRAL_TESTE','RECEBIMENTO_INTEGRAL'):ceEtiqueta_('RECEBIMENTO_PARCIAL_TESTE','RECEBIMENTO_PARCIAL'),id:p.id,financeiro};
}
function ceNotaCompleta_(c,chave) {
  const n=ceRegistroNf_(c,chave,true);
  return n.reg.faturamento.plano.linhas.every(l=>ceRecebido_(c,l.item,l.pedido,'')===l.qtd);
}
function ceRetomar_(c) {
  const resultado=[],recebimentosRetomados=[];
  for(const lote of c.lotes.lista){const reg=ceMeta_(lote.obs).registro;if(reg&&reg.tipo==='PEDIDO'&&reg.estado==='PREPARADO')resultado.push(ceAplicarPedido_(c,reg.plano,reg,false));}
  for(const nf of c.nfs.lista){const reg=ceMeta_(nf.status).registro;
    if(reg&&reg.tipo==='NF'&&reg.xml.estado!=='CONCLUIDO')throw new Error('Importação XML interrompida: importe novamente os mesmos XMLs antes de retomar.');
    if(reg&&reg.faturamento&&reg.faturamento.estado==='PREPARADO')resultado.push(ceAplicarFaturamento_(c,reg.faturamento.plano,reg.faturamento,false));}
  const recebimentos=c.recebimentos.lista.filter(r=>ceTxt_(r.id).startsWith('CEV3|'));
  const faturamentosConferidos=new Map();
  for(const r of recebimentos){
    const reg=ceRecRegistro_(r),p=reg.plano;
    if(reg.estado==='CONCLUIDO'&&r.status==='CONCLUÍDO · CEV3'&&
        ceMovimentosRecebimentoPendentes_(c,p,reg).length===0){
      if(!faturamentosConferidos.has(p.chave)){
        const n=ceRegistroNf_(c,p.chave,true);
        ceConferirFaturamento_(c,n);
        faturamentosConferidos.set(p.chave,n.reg.faturamento.hash);
      }
      ceAssert_(faturamentosConferidos.get(p.chave)===p.faturamentoHash,'Faturamento mudou antes do recebimento.');
      continue;
    }
    recebimentosRetomados.push({chave:p.chave,resultado:ceAplicarRecebimento_(c,p,reg,false)});
  }
  ceAtualizarSaldos_(c);
  ceAtualizarTriagem_(c);
  ceAtualizarTransitoNf_(c);
  const financeiros=new Map();
  for(const nf of c.nfs.lista){
    const reg=ceMeta_(nf.status).registro;
    if(reg&&reg.tipo==='NF'&&reg.ambiente===CE_CONFIG.AMBIENTE&&reg.xml.estado==='CONCLUIDO')
      financeiros.set(nf.chave,ceConciliarFinanceiro_(c,nf.chave));
  }
  for(const r of recebimentos){
    const completo=financeiros.get(r.chave).recebimentoCompleto?'SIM':'NÃO';
    if(r.completo!==completo){
      ceCell_(c.recebimentos,r,'atualizado',ceAgora_());
      ceCell_(c.recebimentos,r,'completo',completo);
    }
  }
  for(const {chave,resultado:out} of recebimentosRetomados){
    out.financeiro=financeiros.get(chave);
    resultado.push(out);
  }
  return {retomadas:resultado.length,resultados:resultado};
}


/** CEV3 — sugere o saldo coberto quando há um único pedido compatível.
 * Não cria vínculos, FAT, REC ou qualquer lançamento nesta consulta.
 */
function ceSugerirVinculosNf_(c,chave) {
  const n=ceRegistroNf_(c,chave,false);
  if(n.reg.faturamento)return {itens:[],automaticos:0,pendentes:0};
  const reservas=ceReservasFaturamento_(c,chave);
  const candidatos=[];
  for(const p of c.pedidos.lista.filter(p=>ceStatus_(p.status))) {
    const g=cePedidoGerenciado_(c,p.id);
    if(ceCnpj_(g.lote.cnpj)!==ceCnpj_(n.nf.cnpj))continue;
    // Saldo para NOVO faturamento: pedido homologado menos reservas de outras NFs,
    // incluindo operações FAT em PREPARADO. Não confundir com saldo físico recebido.
    const cancelado=ceTotalCanceladoPedido_(c,ceMovimentosPedido_(c,p.id));
    const disponivel=ceQtd_(p.qtd-(reservas.get(p.id)||0)-cancelado);
    if(disponivel>0)candidatos.push({id:p.id,codigo:p.codigo,unidade:p.unidade,data:p.data,
      disponivel,numero:g.reg.plano.numeroLoja,produto:p.produto});
  }
  // A sugestão automática consome uma cópia temporária dos saldos durante a prévia;
  // o menu deve continuar mostrando a disponibilidade original para divisões manuais.
  const opcoes=candidatos.map(p=>Object.assign({},p));
  const itens=[];
  for(const i of n.itens) {
    // Um segundo pedido com saldo parcial também torna o vínculo ambíguo.
    const mesmoCodigo=candidatos.filter(p=>p.codigo===i.codigo&&
      ceData_(ceTxt_(i.data).slice(0,10))>=ceData_(ceTxt_(p.data).slice(0,10)));
    const aptos=mesmoCodigo.filter(p=>ceNorm_(p.unidade)===ceNorm_(i.unidade));
    const unidadesDivergentes=aptos.length?[]:[...new Set(mesmoCodigo.map(p=>p.unidade))];
    if(aptos.length===1&&aptos[0].disponivel>0) {
      const escolhido=aptos[0],qtd=Math.min(i.qtd,escolhido.disponivel),restante=ceQtd_(i.qtd-qtd);
      escolhido.disponivel=ceQtd_(escolhido.disponivel-qtd);
      itens.push({item:i.id,pedido:escolhido.id,qtd,estado:restante?'PARCIAL':'UNICO',
        motivo:restante?'Saldo de '+qtd+' '+i.unidade+' sugerido em '+escolhido.numero+
          '. Classifique as '+restante+' '+i.unidade+' restantes.':'Código, unidade, data e saldo disponível conferidos'});
    } else {
      itens.push({item:i.id,pedido:'',qtd:i.qtd,estado:'REVISAR',unidadeDivergente:unidadesDivergentes.length>0,
        motivo:unidadesDivergentes.length?'Pedido com saldo em '+unidadesDivergentes.join(' / ')+'; NF em '+i.unidade+'. Confira a unidade do pedido.':
          aptos.length>1?'Há mais de um pedido compatível. Distribua as quantidades conforme os saldos e separe o excedente.':
            aptos.length?'O saldo já foi sugerido em outra linha da NF. Confira a distribuição.':'Nenhum pedido compatível com saldo disponível.'});
    }
  }
  return {itens,automaticos:itens.filter(x=>x.estado==='UNICO').length,
    pendentes:itens.filter(x=>x.estado!=='UNICO').length,candidatos:opcoes};
}

/** CEV3 — prévia única para FAT isolado (em trânsito) ou FAT + REC (chegou junto).
 * Preserva os planos existentes e o token de prévia/confirmacão.
 */
function cePlanejarFluxoNf_(c,dados) {
  const modo=ceNorm_(dados.modo);
  ceAssert_(['EM_TRANSITO','RECEBIDO_JUNTO'].includes(modo),'Escolha Em trânsito ou Mercadoria recebida junto.');
  const fat=cePlanejarFaturamento_(c,dados,modo==='RECEBIDO_JUNTO'&&dados.compraAntigaSemPedido===true);
  const p={tipo:'FLUXO_NF',ambiente:CE_CONFIG.AMBIENTE,chave:fat.chave,modo,faturamento:fat,recebimento:null};
  if(modo==='RECEBIDO_JUNTO') {
    const referencia=ceTxt_(dados.referencia);
    ceAssert_(/^[A-Za-z0-9][A-Za-z0-9_.\/-]{2,79}$/.test(referencia),'Informe referência única do recebimento (3 a 80 caracteres, sem espaços).');
    const entradas=dados.recebimentos;
    ceAssert_(Array.isArray(entradas)&&entradas.length===fat.linhas.length,'Informe a quantidade recebida de cada vínculo faturado.');
    const mapa=new Map();
    for(const e of entradas) {
      const key=ceTxt_(e.item)+'|'+ceTxt_(e.pedido),qtd=Number(e.qtd);
      ceAssert_(!mapa.has(key),'Item/pedido repetido no recebimento.');
      ceAssert_(Number.isFinite(qtd)&&qtd>=0,'Quantidade recebida inválida.');
      mapa.set(key,qtd);
    }
    const linhas=[];
    for(const l of fat.linhas) {
      const key=l.item+'|'+l.pedido;
      ceAssert_(mapa.has(key),'Vínculo faltante na conferência física.');
      const qtd=mapa.get(key);
      ceAssert_(qtd<=l.qtd,'Recebimento excede a quantidade faturada.');
      if(qtd>0)linhas.push({item:l.item,pedido:l.pedido,qtd:ceNum_(qtd)});
    }
    ceAssert_(linhas.length>0,'Nenhum item recebido nesta conferência física.');
    p.recebimento={chave:fat.chave,referencia,responsavel:fat.responsavel,documento:fat.documento,linhas};
  }
  ceJson_(p);return p;
}

/** Executa sob o ceLock_ do painel. Se interromper após FAT, FAT permanece
 * registrado na fila interna e o recebimento pode ser retomado normalmente.
 */
function ceAplicarFluxoNf_(c,p) {
  ceAssert_(p&&p.tipo==='FLUXO_NF'&&p.ambiente===CE_CONFIG.AMBIENTE,'Plano do fluxo NF inválido.');
  const receber=p.modo==='RECEBIDO_JUNTO';
  ceAssert_(p.modo==='EM_TRANSITO'||receber,'Modo da operação NF inválido.');
  // Preflight do recibo ANTES do primeiro FAT. Evita gravar um vínculo se
  // a referência do recebimento já pertence a outra conferência.
  if(receber){
    const r=p.recebimento;
    ceAssert_(r&&r.chave===p.chave&&Array.isArray(r.linhas)&&r.linhas.length>0,
      'Recebimento conjunto ausente ou divergente.');
    const id='CEV3|'+CE_CONFIG.AMBIENTE+'|REC|'+ceHash_([p.chave,r.referencia]);
    const existente=c.recebimentos.idx.get(id);
    if(existente){
      const plano={tipo:'RECEBIMENTO',ambiente:CE_CONFIG.AMBIENTE,id,chave:p.chave,
        referencia:r.referencia,faturamentoHash:ceHash_(p.faturamento),linhas:r.linhas,
        responsavel:r.responsavel,documento:r.documento};
      ceMesmos_(ceRecRegistro_(existente).plano,plano,
        'Referência de recebimento reutilizada com conteúdo diferente.');
    }
  }
  const faturamento=ceAplicarFaturamento_(c,p.faturamento);
  if(!receber)return {status:ceEtiqueta_('NF_EM_TRANSITO_TESTE','NF_EM_TRANSITO'),faturamento};
  const rec=cePlanejarRecebimento_(c,p.recebimento);
  const recebimento=ceAplicarRecebimento_(c,rec);
  const status=recebimento.status===ceEtiqueta_('RECEBIMENTO_INTEGRAL_TESTE','RECEBIMENTO_INTEGRAL')?
    ceEtiqueta_('NF_FATURADA_E_RECEBIDA_TESTE','NF_FATURADA_E_RECEBIDA'):ceEtiqueta_('NF_FATURADA_COM_RECEBIMENTO_PARCIAL_TESTE','NF_FATURADA_COM_RECEBIMENTO_PARCIAL');
  return {status,faturamento,recebimento};
}
