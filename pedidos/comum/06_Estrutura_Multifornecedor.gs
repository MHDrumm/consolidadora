/**
 * ESTRUTURA MULTIFORNECEDOR V1 (Apps Script vinculado a uma montagem).
 *
 * CONTRATO:
 * Cadastro!A:M: SKU, COD INTERNO, COD FORNECEDOR, PRODUTO, FAMILIA,
 *                COD COR, NOME COR, UN/PACOTE, UNIDADE, MIN, MAX, PRECO, ATIVO
 * Cadastro: coluna Destaque (Sim/Não), localizada pelo cabeçalho.
 * Cadastro: coluna opcional Ordem no catálogo, com posições de apresentação.
 * Abas de contagem: A COD FORN, B PRODUTO, C COR/VARIANTE,
 *                   D NOME DA COR, E CONTAGEM, F SKU (cabecalho na linha 2).
 * Pedido: mesma estrutura padronizada A:R, linha de cabecalho 10;
 *         SKU em Q, familia em R, contagem em E, quantidade solicitada em I.
 *
 * Opcional: aba "Familias - Contagem" com colunas A=FAMILIA e B=ABA CONTAGEM.
 * Na ausencia de mapeamento, usa o nome exato da familia como aba.
 *
 * Nenhum fornecedor, familia, produto ou codigo é tratado por excecao.
 * Abas legadas fora do padrao sao RECUSADAS sem gravacao: migrar separadamente.
 * Nao cria gatilhos, nao reserva numeros, nao grava historicos, nao publica saldos.
 */
const PED_ESTRUTURA_ = Object.freeze({
  ABA_CADASTRO:'Cadastro', ABA_PEDIDO:'Pedido', ABA_MAPA:'Familias - Contagem',
  CABECALHO_ORDEM:'Ordem no catálogo',
  PRIMEIRA_CONTAGEM:3, CABECALHO_PEDIDO:10,
  CABECALHOS_CONTAGEM:['CÓD FORNECEDOR','PRODUTO / APRESENTAÇÃO',
    'COR / TAMANHO','NOME DA COR','CONTAGEM','SKU'],
  COLUNAS_PEDIDO:['COD FORN','PRODUTO','COR','NOME COR','CONTAGEM',
    'SALDO FÁBRICA','EM TRANSPORTE','SUGERIDO','QTD PEDIR','UNIDADE',
    'UN/PACOTE','ESTOQUE MÍN.','ESTOQUE MÁX.','PREÇO UN (R$)',
    'TOTAL (R$)','COD INTERNO','SKU','FAMÍLIA']
});
function pedEstrTexto_(v) {return String(v===null||v===undefined?'':v).trim();}
function pedEstrNorm_(v) {
  return pedEstrTexto_(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toUpperCase().replace(/[^A-Z0-9]/g,'');
}
function pedEstrAba_(nome) {return "'"+pedEstrTexto_(nome).replace(/'/g,"''")+"'";}
function pedEstrErr_(msg){throw new Error('Estrutura de pedidos: '+msg);}
function pedEstrContemValor_(v){return v!==''&&v!==null&&v!==undefined;}
function pedEstrIgual_(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function pedEstrChave_(x){return pedEstrNorm_(x);}
function pedEstrOrdenarCatalogo_(familias,ordem){
  const primeiraPosicao=new Map();
  ordem.forEach(function(chave){
    const familia=familias[chave];
    const ultimaPorProduto=new Map();
    let primeira=Infinity;
    familia.itens.forEach(function(item){
      if(item.ordemCatalogo===null)return;
      const produto=pedEstrChave_(item.produto);
      const ultima=ultimaPorProduto.get(produto)||0;
      ultimaPorProduto.set(produto,Math.max(ultima,item.ordemCatalogo));
      primeira=Math.min(primeira,item.ordemCatalogo);
    });
    primeiraPosicao.set(chave,primeira);
    const posicao=function(item){
      return item.ordemCatalogo??ultimaPorProduto.get(pedEstrChave_(item.produto))??Infinity;
    };
    // SKUs novos sem posição ficam depois das cores ordenadas do próprio produto.
    familia.itens.sort(function(a,b){
      return posicao(a)-posicao(b)||
        Number(a.ordemCatalogo===null)-Number(b.ordemCatalogo===null);
    });
  });
  ordem.sort(function(a,b){return primeiraPosicao.get(a)-primeiraPosicao.get(b)||0;});
}
function pedEstrCatalogo_(display,raw) {
  if(!display.length||display[0].length<13)
    pedEstrErr_('Cadastro precisa das colunas A:M.');
  const nomes=['SKU','COD INTERNO','COD FORNECEDOR','PRODUTO','FAMILIA',
    'COD COR','NOME DA COR','UN/PACOTE','UNIDADE','ESTOQUE MIN','ESTOQUE MAX',
    'PRECO UNIT. (R$)','ATIVO'];
  nomes.forEach(function(h,i){
    if(pedEstrNorm_(display[0][i])!==pedEstrNorm_(h))
      pedEstrErr_('Cabecalho do Cadastro divergente em '+String.fromCharCode(65+i)+'.');
  });
  const ativos=[], vistos=Object.create(null),familias=Object.create(null),ordem=[],avisos=[];
  const colunaOrdem=display[0].findIndex(function(titulo){
    return pedEstrNorm_(titulo)===pedEstrNorm_(PED_ESTRUTURA_.CABECALHO_ORDEM);
  });
  let total=0;
  for(let i=1;i<display.length;i++){
    const v=display[i],r=raw[i]||[],sku=pedEstrTexto_(v[0]),ativ=pedEstrNorm_(v[12]);
    if(!sku) {
      if(ativ==='SIM')pedEstrErr_('Produto ativo sem SKU na linha '+(i+1)+'.');
      continue;
    }
    total++;
    if(ativ!=='SIM')continue;
    if(vistos[sku])pedEstrErr_('SKU duplicado entre ativos: '+sku+'.');
    vistos[sku]=true;
    if(!pedEstrTexto_(v[2])||!pedEstrTexto_(v[3])||
      !pedEstrTexto_(v[4])||!pedEstrTexto_(v[8]))
      pedEstrErr_('SKU ativo incompleto (codigo/produto/familia/unidade): '+sku+'.');
    const item={sku:sku,interno:pedEstrTexto_(v[1]),
      fornecedor:pedEstrTexto_(v[2]),produto:pedEstrTexto_(v[3]),
      familia:pedEstrTexto_(v[4]),cor:pedEstrTexto_(v[5]),
      nomeCor:pedEstrTexto_(v[6]),unPacote:r[7]===undefined?'':r[7],
      unidade:pedEstrTexto_(v[8]),min:r[9]===undefined?'':r[9],
      max:r[10]===undefined?'':r[10],preco:r[11]===undefined?'':r[11]};
    const posicao=colunaOrdem<0?null:Number(pedEstrTexto_(r[colunaOrdem]));
    item.ordemCatalogo=Number.isFinite(posicao)&&posicao>0?posicao:null;
    if(!item.interno)avisos.push('Codigo interno ausente: '+sku);
    ativos.push(item);
    const chave=pedEstrChave_(item.familia);
    if(!familias[chave]){familias[chave]={nome:item.familia,itens:[]};ordem.push(chave);}
    familias[chave].itens.push(item);
  }
  if(!ativos.length)pedEstrErr_('Nenhum SKU ativo para montar.');
  const ordenado=ativos.some(function(item){return item.ordemCatalogo!==null;});
  if(ordenado)pedEstrOrdenarCatalogo_(familias,ordem);
  return {ativos:ordenado?ordem.flatMap(function(chave){return familias[chave].itens;}):ativos,
    total:total,inativos:total-ativos.length,familias:familias,ordem:ordem,
    ordenado:ordenado,avisos:avisos};
}
function pedEstrValidarNomeAba_(nome){
  const n=pedEstrTexto_(nome);
  if(!n||n.length>100||/[\\\/\?\*\[\]\:]/.test(n))
    pedEstrErr_('Nome de aba invalido: '+n+'. Ajuste o mapeamento de familias.');
  if(['CADASTRO','PEDIDO','PEDIDOPDF','CONFIGURACOES','RESUMO',
       'FAMILIASCONTAGEM'].includes(pedEstrNorm_(n)))
    pedEstrErr_('Aba de contagem nao pode usar nome reservado: '+n);
  return n;
}
function pedEstrMapeamento_(ss,catalogo) {
  const aba=ss.getSheetByName(PED_ESTRUTURA_.ABA_MAPA);
  const mapa=Object.create(null),novas=[],destinos=Object.create(null);
  if(aba){
    const last=aba.getLastRow(),v=last?aba.getRange(1,1,last,2).getDisplayValues():[];
    if(!v.length||pedEstrNorm_(v[0][0])!=='FAMILIA'||
      pedEstrNorm_(v[0][1])!=='ABACONTAGEM')
      pedEstrErr_('Aba "'+PED_ESTRUTURA_.ABA_MAPA+'" com cabecalho invalido.');
    for(let i=1;i<v.length;i++){
      if(!pedEstrTexto_(v[i][0])&&!pedEstrTexto_(v[i][1]))continue;
      const k=pedEstrChave_(v[i][0]),nome=pedEstrValidarNomeAba_(v[i][1]);
      if(!k||mapa[k])pedEstrErr_('Mapeamento de familia duplicado/incompleto na linha '+(i+1));
      mapa[k]=nome;
    }
  }
  catalogo.ordem.forEach(function(chave){
    const familia=catalogo.familias[chave].nome;
    if(!mapa[chave]){mapa[chave]=pedEstrValidarNomeAba_(familia);novas.push([familia,mapa[chave]]);}
    const sheetKey=pedEstrNorm_(mapa[chave]);
    if(destinos[sheetKey]&&destinos[sheetKey]!==chave)
      pedEstrErr_('Duas familias usam a mesma aba de contagem: '+mapa[chave]);
    destinos[sheetKey]=chave;
  });
  return {aba:aba,mapa:mapa,novas:novas};
}
function pedEstrContagemFormatoValido_(cab) {
  // A estrutura e posicional; aceita rotulos semanticamente equivalentes
  // como COD COR/TAMANHO, COR/NOME DA COR e CONTAGEM (UN AVULSAS).
  // Nunca aceita aba sem SKU em F ou contagem em E.
  const n=cab.map(pedEstrNorm_);
  return n.length>=6 && n[0]==='CODFORNECEDOR' &&
    n[1].indexOf('PRODUTO')===0 && !!n[2] && !!n[3] &&
    n[4].indexOf('CONTAGEM')===0 && n[5]==='SKU';
}
/** Limpa apenas entradas de contagem associadas a um SKU da família. */
function pedEstrLimparContagensSalvas_(ss){
  const cadastro=ss.getSheetByName(PED_ESTRUTURA_.ABA_CADASTRO);
  if(!cadastro||cadastro.getLastRow()<2)pedEstrErr_('Cadastro indisponível para limpar contagens.');
  const familias=Object.create(null),ordem=[],skus=new Map();
  const dados=cadastro.getRange(1,1,cadastro.getLastRow(),5).getDisplayValues();
  if(pedEstrNorm_(dados[0][0])!=='SKU'||pedEstrNorm_(dados[0][4])!=='FAMILIA')
    pedEstrErr_('Cabeçalho do Cadastro incompatível com a limpeza de contagens.');
  dados.slice(1).forEach(function(r){
    const sku=pedEstrTexto_(r[0]),nome=pedEstrTexto_(r[4]),chave=pedEstrChave_(nome);
    if(!sku||!chave)return;
    if(!familias[chave]){familias[chave]={nome:nome};ordem.push(chave);}
    skus.set(sku,skus.has(sku)?null:chave);
  });
  const {mapa}=pedEstrMapeamento_(ss,{familias,ordem});
  const avisos=[];
  let celulasLimpas=0;
  ordem.forEach(function(chave){
    const nome=mapa[chave],aba=ss.getSheetByName(nome);
    try {
      if(!aba||aba.isSheetHidden()||aba.getMaxColumns()<6||aba.getLastRow()<2||
        !pedEstrContagemFormatoValido_(aba.getRange(2,1,1,6).getDisplayValues()[0])){
        avisos.push(nome+': aba ausente, oculta ou fora do padrão.');
        return;
      }
      const quantidade=aba.getLastRow()-2;
      if(!quantidade)return;
      const valores=aba.getRange(3,5,quantidade,2).getValues();
      const formulas=aba.getRange(3,5,quantidade,1).getFormulas();
      const alvos=[];
      let preservadas=0;
      valores.forEach(function(r,i){
        const valor=r[0],sku=pedEstrTexto_(r[1]);
        if(!pedEstrContemValor_(valor)&&!formulas[i][0])return;
        if(formulas[i][0]||skus.get(sku)!==chave||
          typeof valor!=='number'||!Number.isFinite(valor)||valor<0){
          preservadas++;
          return;
        }
        alvos.push('E'+(i+3));
      });
      if(alvos.length){
        aba.getRangeList(alvos).clearContent();
        celulasLimpas+=alvos.length;
      }
      if(preservadas)avisos.push(nome+': '+preservadas+' célula(s) preservada(s) para conferência.');
    } catch(erro) {
      avisos.push(nome+': falha ao limpar. '+String(erro.message||erro));
    }
  });
  return {celulasLimpas,avisos};
}
function pedEstrPlanejarContagem_(ss,catalogo,mapeamento){
  const planos=[],indiceGlobal=Object.create(null);
  catalogo.ordem.forEach(function(chave){
    const fam=catalogo.familias[chave],nome=mapeamento.mapa[chave];
    const aba=ss.getSheetByName(nome);
    const ativos=Object.create(null);
    fam.itens.forEach(function(it){ativos[it.sku]=true;});
    let valores=[],formulas=[],antigos=Object.create(null),orfaos=[],semAtivoComContagem=[];
    if(aba){
      if(aba.getMaxColumns()<6||aba.getLastRow()<2||
        !pedEstrContagemFormatoValido_(aba.getRange(2,1,1,6).getDisplayValues()[0]))
        pedEstrErr_('Aba "'+nome+'" usa modelo antigo ou divergente. '+
          'Converter com conferencia antes de atualizar; nada foi alterado.');
      const n=Math.max(0,aba.getLastRow()-2);
      if(n){
        valores=aba.getRange(3,1,n,6).getValues();
        formulas=aba.getRange(3,5,n,1).getFormulasR1C1();
      }
      valores.forEach(function(r,i){
        const sku=pedEstrTexto_(r[5]),quantidade=r[4];
        if(formulas[i]&&formulas[i][0])
          pedEstrErr_('Formula na celula de contagem '+nome+'!E'+(i+3)+'; preservar manualmente.');
        if(!sku){
          if(r.some(function(v){return pedEstrContemValor_(v);}))
            orfaos.push(i+3);
          return;
        }
        if(antigos[sku])pedEstrErr_('SKU repetido em '+nome+': '+sku);
        if(indiceGlobal[sku])pedEstrErr_('SKU duplicado em abas de contagem: '+sku);
        indiceGlobal[sku]=nome;
        antigos[sku]={qtd:quantidade,linha:i+3};
        if(!ativos[sku]&&pedEstrContemValor_(quantidade))
          semAtivoComContagem.push(sku);
      });
    }
    if(orfaos.length)pedEstrErr_('Linhas de contagem sem SKU em '+nome+
      ': '+orfaos.slice(0,10).join(', '));
    if(semAtivoComContagem.length)
      pedEstrErr_('Produtos inativos/com outra familia possuem contagens em '+nome+
        ': '+semAtivoComContagem.slice(0,10).join(', ')+'. Arquivar/conferir antes.');
    const novas=fam.itens.map(function(it){
      const antigo=antigos[it.sku];
      return [it.fornecedor,it.produto,it.cor,it.nomeCor,antigo?antigo.qtd:'',it.sku];
    });
    const ausentes=fam.itens.filter(function(it){return !antigos[it.sku];}).length;
    const removidos=Object.keys(antigos).filter(function(sku){return !ativos[sku];}).length;
    // Preserva contagens por SKU, inclusive 0; exclui apenas itens sem contagem
    // que nao fazem mais parte dos ativos desta familia.
    const limite=Math.max(valores.length,novas.length);
    const gravar=Array.from({length:limite},function(_,i){
      return i<novas.length?novas[i]:['','','','','',''];
    });
    const mudou=!aba||!pedEstrIgual_(valores,gravar);
    planos.push({familia:fam.nome,aba:nome,existente:aba,
      linhas:gravar,quantidadeAtivos:fam.itens.length,
      adicionados:ausentes,removidos:removidos,
      mudou:mudou,linhasNecessarias:Math.max(3,limite+2),
      alcanceFormula:Math.max(3,limite+2,aba?aba.getMaxRows():0)});
  });
  return {planos:planos,
    criar:planos.filter(function(p){return !p.existente;}).length,
    alterar:planos.filter(function(p){return p.mudou;}).length,
    adicionados:planos.reduce(function(n,p){return n+p.adicionados;},0),
    removidos:planos.reduce(function(n,p){return n+p.removidos;},0)};
}
function pedEstrFormulaContagem_(aba,limite) {
  const a=pedEstrAba_(aba),e=a+'!R3C5:R'+limite+'C5',f=a+'!R3C6:R'+limite+'C6';
  return '=IF(RC17="";"";IFNA(IF(INDEX('+e+';MATCH(RC17;'+f+';0))="";"";'+
    'INDEX('+e+';MATCH(RC17;'+f+';0)));""))';
}
function pedEstrFormulasCadastro_(linha) {
  const sku='$Q'+linha;
  // Colunas J:N do Pedido correspondem a I, H, J, K e L do Cadastro.
  return ['I','H','J','K','L'].map(function(coluna){
    const ref='INDEX(Cadastro!$'+coluna+'$2:$'+coluna+';MATCH('+sku+';Cadastro!$A$2:$A;0))';
    return '=IF('+sku+'="";"";IFNA(IF(ISBLANK('+ref+');"";'+ref+');""))';
  });
}
function pedEstrFormulaSugerido_() {
  // Para PT, contagem, saldos e limites ja estao em pacotes.
  // Nas demais unidades, a embalagem pode definir o multiplo de compra.
  return '=IF(OR(RC[4]="";RC[5]="";RC[-3]="";RC[-2]="";RC[-1]="";'+
    'RC[5]<RC[4]);"";IF(SUM(RC[-3]:RC[-1])<RC[4];'+
    'ROUNDUP(MAX(0;RC[5]-SUM(RC[-3]:RC[-1]))/'+
    'IF(OR(RC[2]="PT";RC[3]="";RC[3]<=1);1;RC[3]);0);0))';
}
function pedEstrFormulaTotal_() {
  return '=IF(OR(RC[-6]="";RC[-1]="");"";RC[-6]*RC[-1])';
}
function pedEstrPlanejarMontagem_(ss,cfg,catalogo,mapeamento,contagens){
  const pedido=ss.getSheetByName(PED_ESTRUTURA_.ABA_PEDIDO);
  if(!pedido)pedEstrErr_('Aba Pedido ausente.');
  const ini=cfg.primeiraLinha,fim=cfg.ultimaLinha,cap=fim-ini+1;
  if(!Number.isInteger(ini)||!Number.isInteger(fim)||ini!==11||fim<ini||
     fim>pedido.getMaxRows()||pedido.getMaxColumns()<18)
    pedEstrErr_('Limites/layout de Pedido incompatíveis com Configuracoes.');
  const hdr=pedido.getRange(10,1,1,18).getDisplayValues()[0];
  PED_ESTRUTURA_.COLUNAS_PEDIDO.forEach(function(h,i){
    if(pedEstrNorm_(hdr[i])!==pedEstrNorm_(h))
      pedEstrErr_('Cabecalho do Pedido divergente na coluna '+(i+1));
  });
  if(catalogo.ativos.length>cap)
    pedEstrErr_('Pedido comporta '+cap+' produtos; Cadastro tem '+
      catalogo.ativos.length+' ativos. Ampliar limites e PDF antes.');
  const v=pedido.getRange(ini,1,cap,18).getValues();
  const f=pedido.getRange(ini,1,cap,18).getFormulasR1C1();
  const skus=Object.create(null);
  const notas=pedido.getRange(ini,6,cap,2).getNotes();
  const posicao=new Map(catalogo.ativos.map((item,i)=>[item.sku,i]));
  const saldosZeradosSemSkuAtivo=[];
  let reposicionarSaldos=false;
  for(let i=0;i<cap;i++){
    const sku=pedEstrTexto_(v[i][16]);
    if(sku){
      if(skus[sku]!==undefined)pedEstrErr_('SKU duplicado no Pedido: '+sku);
      skus[sku]=i;
    }
    if(pedEstrContemValor_(v[i][8])&&v[i][8]!==0&&v[i][8]!=='0')
      pedEstrErr_('Pedido com quantidade preenchida em I'+(ini+i)+
        '. Finalize/limpe antes de atualizar a estrutura.');
    if(f[i][5]||f[i][6])
      pedEstrErr_('Fórmula em F/G na linha '+(ini+i)+'. Confira o saldo antes de montar.');
    if(!posicao.has(sku)){
      const saldos=v[i].slice(5,7);
      if(saldos.some(saldo=>saldo!==0&&pedEstrContemValor_(saldo))||notas[i].some(Boolean))
        pedEstrErr_('Saldo ou nota em F/G sem SKU ativo na linha '+(ini+i)+
          (sku?' ('+sku+')':'')+'. Confira antes de retirar a linha.');
      if(saldos.some(saldo=>saldo===0))
        saldosZeradosSemSkuAtivo.push('F'+(ini+i)+':G'+(ini+i));
    }
    if(posicao.has(sku)&&posicao.get(sku)!==i)reposicionarSaldos=true;
  }
  // Cada SKU existente ocupa seu destino. Linhas disponíveis preenchem os demais lugares.
  let ordem=null;
  if(reposicionarSaldos){
    const destinosLivres=[];
    for(let i=0;i<cap;i++){
      if(i>=catalogo.ativos.length||skus[catalogo.ativos[i].sku]===undefined)destinosLivres.push(i);
    }
    let livre=0;
    ordem=v.map(function(linha){
      const sku=pedEstrTexto_(linha[16]);
      return [posicao.has(sku)?posicao.get(sku):destinosLivres[livre++]];
    });
  }
  // Preserva regras especificas de H/O por SKU. A sugestao em PT usa pacotes em toda a linha.
  const contar=[],a4=[],jn=[],pr=[],h=[],o=[];
  const alcances=Object.create(null);
  contagens.planos.forEach(function(p){alcances[p.aba]=p.alcanceFormula;});
  catalogo.ativos.forEach(function(it,indice){
    const n=mapeamento.mapa[pedEstrChave_(it.familia)];
    contar.push([pedEstrFormulaContagem_(n,alcances[n])]);
    a4.push([it.fornecedor,it.produto,it.cor,it.nomeCor]);
    jn.push(pedEstrFormulasCadastro_(ini+indice));
    pr.push([it.interno,it.sku,it.familia]);
    const old=skus[it.sku],hExist=old===undefined?'':f[old][7];
    h.push([pedEstrNorm_(it.unidade)==='PT'?pedEstrFormulaSugerido_():hExist||pedEstrFormulaSugerido_()]);
    const oExist=old===undefined?'':f[old][14];
    o.push([oExist||pedEstrFormulaTotal_()]);
  });
  const total=catalogo.ativos.length;
  const add=catalogo.ativos.filter(function(it){return skus[it.sku]===undefined;}).length;
  const activeSet=Object.create(null);
  catalogo.ativos.forEach(function(it){activeSet[it.sku]=true;});
  const remove=Object.keys(skus).filter(function(s){return !activeSet[s];}).length;
  const realocados=catalogo.ativos.reduce(function(n,it,i){
    return n+(pedEstrTexto_(v[i][16])!==it.sku?1:0);
  },0);
  return {pedido:pedido,ini:ini,cap:cap,total:total,
    add:add,remove:remove,realocados:realocados,ordem:ordem,
    saldosZeradosSemSkuAtivo:saldosZeradosSemSkuAtivo,
    a4:a4,jn:jn,pr:pr,contar:contar,h:h,o:o,
    validacao:{skuAntes:Object.keys(skus).length,quantidadesPreenchidas:0}};
}
function pedEstrPlanejarResumo_(ss,cfg,contagens){
  const aba=ss.getSheetByName('Resumo');
  if(!aba||aba.getMaxColumns()<8)
    pedEstrErr_('Aba Resumo ausente ou sem o layout A:H.');
  const cab=aba.getRange(4,5,1,4).getDisplayValues()[0].map(pedEstrNorm_);
  if(!pedEstrIgual_(cab,['FAMILIA','SKUS','CONTADOS','NOPEDIDO']))
    pedEstrErr_('Cabeçalho de famílias do Resumo incompatível em E4:H4.');
  const destino=aba.getRange(5,5,Math.max(1,aba.getLastRow()-4),4);
  const valores=destino.getDisplayValues(),formulas=destino.getFormulas();
  const reservadas=new Set();
  aba.getRange(5,5,aba.getMaxRows()-4,4).getMergedRanges().forEach(function(merge){
    for(let linha=merge.getRow();linha<=merge.getLastRow();linha++)reservadas.add(linha);
  });
  const familias=new Map(contagens.planos.map(p=>[pedEstrChave_(p.familia),p]));
  const ordem=[],vagas=[],linhasAntigas=[];
  valores.forEach(function(row,i){
    const linha=i+5;
    if(reservadas.has(linha))return;
    const f=formulas[i];
    const eraFamilia=/^=COUNTIF\(/i.test(f[1])&&
      /^=SUMPRODUCT\(/i.test(f[2])&&/^=COUNTIFS\(/i.test(f[3]);
    if(eraFamilia){
      linhasAntigas.push(linha);
      const chave=pedEstrChave_(row[0]);
      if(familias.has(chave)){ordem.push(familias.get(chave));familias.delete(chave);}
    }else if(row.some(pedEstrContemValor_)||f.some(Boolean))return;
    vagas.push(linha);
  });
  ordem.push(...familias.values());
  let proxima=valores.length+5;
  while(vagas.length<ordem.length){
    if(!reservadas.has(proxima))vagas.push(proxima);
    proxima++;
  }
  return {aba:aba,linhasAntigas:linhasAntigas,linhas:ordem.map((p,i)=>
    ({linha:vagas[i],familia:p.familia,aba:p.aba})),
    inicio:cfg.primeiraLinha};
}
function pedEstrAplicarResumo_(ss,plano){
  const sh=plano.aba;
  const ultima=Math.max(4,...plano.linhas.map(x=>x.linha));
  if(ultima>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),ultima-sh.getMaxRows());
  // O mesmo rótulo que o núcleo lê em Configurações controla a faixa aberta.
  const limite=`INDEX('Configurações'!$B$1:$B$45;MATCH("Última linha de itens";'Configurações'!$A$1:$A$45;0))`;
  const faixa=col=>'Pedido!$'+col+'$'+plano.inicio+
    ':INDEX(Pedido!$'+col+':$'+col+';'+limite+')';
  const sku=faixa('Q'),contagem=faixa('E'),pedido=faixa('I'),familia=faixa('R');
  const sugestao=faixa('H'),preco=faixa('N'),total=faixa('O');
  const indicadores=[
    '=COUNTA('+sku+')',
    '=COUNT('+contagem+')',
    '=B5-B6',
    '=COUNTIF('+sugestao+';">0")',
    '=COUNTIF('+pedido+';">0")',
    '=SUM('+pedido+')',
    '=SUM('+total+')',
    '=B9-COUNTIFS('+pedido+';">0";'+preco+';">0")'
  ];
  const linhas=new Map(plano.linhasAntigas.map(n=>[n,['','','','']]));
  plano.linhas.forEach(function(item){
    const aba=ss.getSheetByName(item.aba);
    if(!aba)pedEstrErr_('Aba de contagem não encontrada para o Resumo: '+item.aba);
    const ref='$E'+item.linha;
    // COUNTIF interpreta asteriscos e interrogações; o critério deve ser literal.
    const criterio='"="&SUBSTITUTE(SUBSTITUTE(SUBSTITUTE('+ref+';"~";"~~");"*";"~*");"?";"~?")';
    linhas.set(item.linha,[
      '=HYPERLINK("#gid='+aba.getSheetId()+'";"'+item.familia.replace(/"/g,'""')+'")',
      '=COUNTIF('+familia+';'+criterio+')',
      '=SUMPRODUCT(('+familia+'='+ref+')*ISNUMBER('+contagem+'))',
      '=COUNTIFS('+familia+';'+criterio+';'+pedido+';">0")'
    ]);
  });
  sh.getRange(5,2,indicadores.length,1).setFormulas(indicadores.map(f=>[f]));
  const atualizacoes=[...linhas].sort((a,b)=>a[0]-b[0]);
  for(let i=0;i<atualizacoes.length;){
    const inicio=atualizacoes[i][0],bloco=[];
    do{bloco.push(atualizacoes[i][1]);i++;}
    while(i<atualizacoes.length&&atualizacoes[i][0]===inicio+bloco.length);
    sh.getRange(inicio,5,bloco.length,4).setFormulas(bloco);
  }
}
function pedEstrObterPlano_(tipo){
  const ss=SpreadsheetApp.getActiveSpreadsheet(),cfg=pedConfiguracao_();
  if(!ss||ss.getId()!==cfg.idMontagem)
    pedEstrErr_('Apps Script deve ser executado a partir da planilha de montagem.');
  const cad=ss.getSheetByName(PED_ESTRUTURA_.ABA_CADASTRO);
  if(!cad||cad.getLastRow()<2)pedEstrErr_('Cadastro ausente ou vazio.');
  const cabecalhos=cad.getRange(1,1,1,cad.getLastColumn()).getDisplayValues()[0];
  const colunaOrdem=cabecalhos.findIndex(function(titulo){
    return pedEstrNorm_(titulo)===pedEstrNorm_(PED_ESTRUTURA_.CABECALHO_ORDEM);
  });
  const tamanho=cad.getLastRow(),range=cad.getRange(1,1,tamanho,Math.max(13,colunaOrdem+1));
  const catalogo=pedEstrCatalogo_(range.getDisplayValues(),range.getValues());
  const mapa=pedEstrMapeamento_(ss,catalogo);
  const contagens=pedEstrPlanejarContagem_(ss,catalogo,mapa);
  const montagem=tipo==='CONTAGEM'?null:
    pedEstrPlanejarMontagem_(ss,cfg,catalogo,mapa,contagens);
  if(tipo==='MONTAGEM'&&(contagens.criar||contagens.adicionados))
    pedEstrErr_('Abas de contagem incompletas: execute Atualizar abas de contagem primeiro.');
  const resumo=tipo==='COMPLETO'?pedEstrPlanejarResumo_(ss,cfg,contagens):null;
  const assinatura=Utilities.base64Encode(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,JSON.stringify({
      ativos:catalogo.ativos, mapa:mapa.mapa,
      contagens:contagens.planos.map(function(p){return [p.aba,p.linhas,p.mudou];}),
      montagem:montagem?[montagem.ini,montagem.cap,montagem.a4,montagem.jn,montagem.pr,
        montagem.contar,montagem.h,montagem.o,montagem.realocados,montagem.ordem]:null,
      resumo:resumo?[resumo.aba.getSheetId(),resumo.linhas,resumo.linhasAntigas]:null
    })));
  return {ss:ss,cfg:cfg,catalogo:catalogo,mapa:mapa,
    contagens:contagens,montagem:montagem,resumo:resumo,assinatura:assinatura};
}
function pedEstrResumo_(p,tipo) {
  return 'Fornecedor: '+p.cfg.idFornecedor+
    '\nProdutos ativos: '+p.catalogo.ativos.length+
    ' | Inativos: '+p.catalogo.inativos+
    '\nFamilias: '+p.catalogo.ordem.length+
    '\nAbas novas: '+p.contagens.criar+
    ' | Abas a atualizar: '+p.contagens.alterar+
    '\nSKUs a incluir nas contagens: '+p.contagens.adicionados+
    ' | Remocoes seguras: '+p.contagens.removidos+
    '\nMontagem: '+(p.montagem?p.montagem.add+' novos, '+p.montagem.remove+
    ' retirados, '+p.montagem.realocados+' reposicionados':'nao alterada')+
    (p.resumo?'\nResumo: '+p.resumo.linhas.length+' famílias com links para contagem':'')+
    '\nAvisos de cadastro: '+p.catalogo.avisos.length+
    '\n\nAcao selecionada: '+tipo+
    '\nNenhum historico, pedido salvo, gatilho ou saldo externo sera alterado.';
}
function pedPreviaEstruturaMultifornecedor(){
  const p=pedEstrObterPlano_('COMPLETO'),out={
    status:'SOMENTE_PREVIA',fornecedor:p.cfg.idFornecedor,
    ativos:p.catalogo.ativos.length,inativos:p.catalogo.inativos,
    familias:p.catalogo.ordem.length,
    abasNovas:p.contagens.criar,abasAtualizaveis:p.contagens.alterar,
    adicionadosContagem:p.contagens.adicionados,
    removidosContagem:p.contagens.removidos,
    novosPedido:p.montagem.add,inativosPedido:p.montagem.remove,
    reposicionadosPedido:p.montagem.realocados,
    familiasResumo:p.resumo.linhas.length,
    avisos:p.catalogo.avisos.slice(0,30),dadosAlterados:0};
  Logger.log(JSON.stringify(out,null,2));return out;
}
function pedPreviaAbasContagem(){
  const p=pedEstrObterPlano_('CONTAGEM'),out={
    status:'SOMENTE_PREVIA',fornecedor:p.cfg.idFornecedor,
    ativos:p.catalogo.ativos.length,familias:p.catalogo.ordem.length,
    abasNovas:p.contagens.criar,abasAtualizaveis:p.contagens.alterar,
    adicionadosContagem:p.contagens.adicionados,
    removidosContagem:p.contagens.removidos,
    dadosAlterados:0};
  Logger.log(JSON.stringify(out,null,2));return out;
}
function pedEstrAplicarMapa_(p){
  let sh=p.mapa.aba;
  if(!sh){
    sh=p.ss.insertSheet(PED_ESTRUTURA_.ABA_MAPA);
    sh.getRange(1,1,1,2).setValues([['FAMÍLIA','ABA CONTAGEM']]);
    sh.setFrozenRows(1);
  }
  if(p.mapa.novas.length)
    sh.getRange(sh.getLastRow()+1,1,p.mapa.novas.length,2).setValues(p.mapa.novas);
}
function pedEstrAplicarContagens_(p){
  pedEstrAplicarMapa_(p);
  p.contagens.planos.forEach(function(item){
    if(!item.mudou)return;
    let sh=p.ss.getSheetByName(item.aba);
    if(!sh){
      sh=p.ss.insertSheet(item.aba);
      sh.getRange('A1').setValue('CONTAGEM - '+item.familia);
      sh.getRange(2,1,1,6).setValues([PED_ESTRUTURA_.CABECALHOS_CONTAGEM]);
      sh.setFrozenRows(2);
    }
    if(sh.getMaxRows()<item.linhasNecessarias)
      sh.insertRowsAfter(sh.getMaxRows(),item.linhasNecessarias-sh.getMaxRows());
    if(item.linhas.length)
      sh.getRange(3,1,item.linhas.length,6).setValues(item.linhas);
    // Confirma preservacao pela chave SKU (coluna F) e contagem correspondente (E).
    if(item.linhas.length){
      const conferido=sh.getRange(3,5,item.linhas.length,2).getValues();
      item.linhas.forEach(function(esperada,i){
        if(pedEstrTexto_(conferido[i][1])!==pedEstrTexto_(esperada[5])||
          !pedEstrIgual_(conferido[i][0],esperada[4]))
          pedEstrErr_('Falha ao conferir contagem do SKU '+esperada[5]+
            ' na aba '+item.aba+'. Interrompido.');
      });
    }
  });
}
function pedEstrPosicionarAbasContagem_(p){
  const ss=p.ss,original=ss.getActiveSheet();
  let anterior=ss.getSheetByName('Pedido PDF')||ss.getSheetByName(PED_ESTRUTURA_.ABA_PEDIDO);
  try{
    p.contagens.planos.forEach(function(item){
      const aba=ss.getSheetByName(item.aba);
      if(aba.isSheetHidden())return;
      const indice=aba.getIndex(),referencia=anterior?anterior.getIndex():0;
      const destino=indice<referencia?referencia:referencia+1;
      if(indice!==destino){
        ss.setActiveSheet(aba);
        ss.moveActiveSheet(destino);
      }
      anterior=aba;
    });
  }finally{
    ss.setActiveSheet(original);
  }
}
function pedEstrBlocoPreencher_(linhas,cap,colunas){
  return Array.from({length:cap},function(_,i){
    return i<linhas.length?linhas[i]:Array(colunas).fill('');
  });
}
function pedEstrPrepararDestaque_(cadastro){
  const ultimaColuna=cadastro.getLastColumn();
  const cabecalhos=cadastro.getRange(1,1,1,ultimaColuna).getDisplayValues()[0];
  const indice=cabecalhos.findIndex(function(nome){return pedEstrNorm_(nome)==='DESTAQUE';});
  const coluna=indice<0?ultimaColuna+1:indice+1;
  if(indice<0){
    if(coluna>cadastro.getMaxColumns())cadastro.insertColumnAfter(ultimaColuna);
    const cabecalho=cadastro.getRange(1,coluna);
    cadastro.getRange(1,ultimaColuna).copyTo(cabecalho,SpreadsheetApp.CopyPasteType.PASTE_FORMAT,false);
    cabecalho.setValue('Destaque').setHorizontalAlignment('center');
    cadastro.setColumnWidth(coluna,104);
    const total=cadastro.getLastRow()-1;
    const padrao=cadastro.getRange(2,1,total,1).getDisplayValues().map(function(linha){
      return [pedEstrTexto_(linha[0])?'Não':''];
    });
    cadastro.getRange(2,coluna,total,1).setValues(padrao);
  }
  const validacao=SpreadsheetApp.newDataValidation().requireValueInList(['Sim','Não'],true)
    .setAllowInvalid(false).build();
  cadastro.getRange(2,coluna,cadastro.getMaxRows()-1,1).setDataValidation(validacao);
  return cadastro.getRange(1,coluna).getA1Notation().replace(/\d+$/,'');
}
function pedEstrRegraDestaque_(aba,linha,skuColuna,destaqueColuna){
  const fundo='#d9d2e9';
  const sku='$'+skuColuna+linha;
  const ref='Cadastro!$'+destaqueColuna+'$2:$'+destaqueColuna;
  const formula='=IF('+sku+'="";FALSE;COUNTIFS(INDIRECT("Cadastro!$A$2:$A");'+sku+
    ';INDIRECT("'+ref+'");"Sim")>0)';
  const faixa=aba.getRange(linha,1,aba.getMaxRows()-linha+1,4);
  const regras=aba.getConditionalFormatRules();
  const indice=regras.findIndex(function(regra){
    const condicao=regra.getBooleanCondition();
    if(!condicao||condicao.getCriteriaType()!==SpreadsheetApp.BooleanCriteria.CUSTOM_FORMULA)return false;
    const expressao=String(condicao.getCriteriaValues()[0]).replace(/,/g,';');
    return expressao.includes('("Cadastro!$A$2:$A")')&&expressao.endsWith(';"Sim")>0)');
  });
  if(indice>=0){
    const atual=regras[indice];
    const condicao=atual.getBooleanCondition();
    const expressao=String(condicao.getCriteriaValues()[0])
      .replace(/,/g,';').replace(/^=SE\(/,'=IF(').replace(/;FALSO;/,';FALSE;')
      .replace('CONT.SES(','COUNTIFS(').replace(/INDIRETO\(/g,'INDIRECT(');
    const faixas=atual.getRanges();
    const cor=condicao.getBackgroundObject();
    const fundoIgual=cor&&cor.getColorType()===SpreadsheetApp.ColorType.RGB&&
      cor.asRgbColor().asHexString().toLowerCase()===fundo;
    if(fundoIgual&&expressao===formula&&faixas.length===1&&
      faixas[0].getA1Notation()===faixa.getA1Notation())return;
  }
  const regra=SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula)
    .setBackground(fundo).setRanges([faixa]).build();
  // Mantém a prioridade das regras existentes de alerta do Pedido.
  if(indice<0)regras.push(regra);
  else regras[indice]=regra;
  aba.setConditionalFormatRules(regras);
}
function pedEstrAplicarDestaques_(p,tipo){
  const coluna=pedEstrPrepararDestaque_(p.ss.getSheetByName(PED_ESTRUTURA_.ABA_CADASTRO));
  if(tipo!=='MONTAGEM')p.contagens.planos.forEach(function(item){
    pedEstrRegraDestaque_(p.ss.getSheetByName(item.aba),PED_ESTRUTURA_.PRIMEIRA_CONTAGEM,'F',coluna);
  });
  if(p.montagem)pedEstrRegraDestaque_(p.montagem.pedido,p.montagem.ini,'Q',coluna);
}
function pedEstrAplicarMontagem_(p){
  const m=p.montagem,sh=m.pedido,ini=m.ini,cap=m.cap,total=m.total;
  // Limpa zeros das linhas descartadas antes que elas possam receber um SKU novo.
  if(m.saldosZeradosSemSkuAtivo.length)
    sh.getRangeList(m.saldosZeradosSemSkuAtivo).clearContent();
  // Ordenar o bloco nativamente mantém valores e notas de F/G junto ao SKU (Q),
  // inclusive se a execução parar após a ordenação. R é reconstruída a seguir.
  if(m.ordem){
    sh.getRange(ini,18,cap,1).setValues(m.ordem);
    sh.getRange(ini,6,cap,13).sort({column:18,ascending:true});
  }
  // As linhas sem SKU devem ficar vazias. Enviar '' a setFormulasR1C1
  // grava uma formula invalida e gera #ERROR! no Sheets (E/H/O).
  // Limpa as fórmulas restantes das linhas de reserva.
  const livres=cap-total;
  if(livres>0){
    const inicioLivre=ini+total;
    [[5,1],[8,1],[10,5],[15,1]].forEach(function(bloco){
      sh.getRange(inicioLivre,bloco[0],livres,bloco[1]).clearContent();
    });
  }
  sh.getRange(ini,1,cap,4).setValues(pedEstrBlocoPreencher_(m.a4,cap,4));
  sh.getRange(ini,16,cap,3).setValues(pedEstrBlocoPreencher_(m.pr,cap,3));
  // Nunca usar setFormulas(R1C1) nas linhas vazias de reserva.
  sh.getRange(ini,10,total,5).setFormulas(m.jn);
  sh.getRange(ini,5,total,1).setFormulasR1C1(m.contar);
  sh.getRange(ini,8,total,1).setFormulasR1C1(m.h);
  sh.getRange(ini,15,total,1).setFormulasR1C1(m.o);
  SpreadsheetApp.flush();
  const sku=sh.getRange(ini,17,cap,1).getDisplayValues();
  for(let i=0;i<cap;i++)
    if(pedEstrTexto_(sku[i][0])!==(i<total?m.pr[i][1]:''))
      pedEstrErr_('Conferencia de SKU falhou na linha '+(i+ini)+'.');
}
function pedEstrExecutar_(tipo){
  const preview=pedEstrObterPlano_(tipo),ui=SpreadsheetApp.getUi();
  if(ui.alert('Atualizacao padronizada de pedidos',
    pedEstrResumo_(preview,tipo)+'\n\nConfirmar?',ui.ButtonSet.YES_NO)!==ui.Button.YES)
    return {status:'CANCELADO',dadosAlterados:0};
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(30000))pedEstrErr_('Outra atualizacao esta em andamento.');
  try {
    const p=pedEstrObterPlano_(tipo);
    if(p.assinatura!==preview.assinatura)
      pedEstrErr_('Cadastro ou estrutura mudou durante a confirmacao. Gere nova previa.');
    // Todas as validacoes de modelo legado e itens com contagem ja ocorreram
    // ANTES da primeira escrita. Uma falha inesperada durante gravações
    // pode exigir reexecucao/conferencia: Apps Script nao faz transacao atomica.
    if(tipo==='CONTAGEM'||tipo==='COMPLETO')pedEstrAplicarContagens_(p);
    if(tipo==='MONTAGEM'||tipo==='COMPLETO')pedEstrAplicarMontagem_(p);
    pedEstrAplicarDestaques_(p,tipo);
    if(tipo!=='MONTAGEM'&&p.catalogo.ordenado)pedEstrPosicionarAbasContagem_(p);
    if(p.resumo)pedEstrAplicarResumo_(p.ss,p.resumo);
    const out={status:'ATUALIZACAO_CONCLUIDA',fornecedor:p.cfg.idFornecedor,
      tipo:tipo,ativos:p.catalogo.ativos.length,familias:p.catalogo.ordem.length,
      resumoAtualizado:!!p.resumo,
      historicosAlterados:0,publicacaoSaldos:false,gatilhosCriados:0};
    Logger.log(JSON.stringify(out,null,2));
    ui.alert('Atualizacao concluida',pedEstrResumo_(p,tipo),ui.ButtonSet.OK);
    return out;
  }finally {lock.releaseLock();}
}
function pedAtualizarAbasContagem(){return pedEstrExecutar_('CONTAGEM');}
function pedAtualizarMontagemAtivos(){return pedEstrExecutar_('MONTAGEM');}
function pedAtualizarEstruturaCompleta(){return pedEstrExecutar_('COMPLETO');}
