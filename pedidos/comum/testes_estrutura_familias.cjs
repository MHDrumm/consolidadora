'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'06_Estrutura_Multifornecedor.gs'),'utf8');
const menu=fs.readFileSync(path.join(__dirname,'04_Menu_Diagnosticos.gs'),'utf8');
const ctx=vm.createContext({});
vm.runInContext(code,ctx,{filename:'06_Estrutura_Multifornecedor.gs'});
const canon=(x)=>JSON.parse(JSON.stringify(x));
const header=['SKU','CÓD INTERNO','CÓD FORNECEDOR','PRODUTO','FAMÍLIA',
  'CÓD COR','NOME DA COR','UN/PACOTE','UNIDADE','ESTOQUE MÍN',
  'ESTOQUE MÁX','PREÇO UNIT. (R$)','ATIVO'];
const row=(sku,active,fam='Amigurumi',c='10',pack='')=>
  [sku,'123','999.'+c,'FIO '+fam,fam,c,'Azul',pack,'UN',2,20,8.5,active];
const cat=(rows)=>ctx.pedEstrCatalogo_([header,...rows],[header,...rows]);
function fakeSheet(title,initial,config={}){
  const maxRows=config.maxRows||1000,maxColumns=config.maxColumns||20;
  let cells=Array.from({length:maxRows},()=>Array(maxColumns).fill(''));
  const notes=cells.map(r=>r.slice());
  let formulas=Array.from({length:maxRows},()=>Array(maxColumns).fill(''));
  (initial||[]).forEach((r,i)=>r.forEach((v,j)=>{cells[i][j]=v;}));
  return {getName(){return title;},getSheetId(){return config.sheetId||1;},getLastRow(){
    for(let i=maxRows-1;i>=0;i--)if(cells[i].some(v=>v!==''&&v!==null)||
      formulas[i].some(Boolean))return i+1;
    return 0;
  },getMaxRows(){return maxRows;},getMaxColumns(){return maxColumns;},
  getRangeList(refs){return {clearContent:()=>refs.forEach(ref=>{
    const [,linha]=/^F(\d+):G\d+$/.exec(ref);
    this.getRange(Number(linha),6,1,2).clearContent();
  })};},
  getRange(row,col,nr=1,nc=1){
    const cut=a=>Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,j)=>a[row-1+i]?.[col-1+j]??''));
    return {getNotes(){return cut(notes);},
      sort({column}){
        const indices=Array.from({length:nr},(_,i)=>i)
          .sort((a,b)=>cells[row-1+a][column-1]-cells[row-1+b][column-1]);
        for(const grid of [cells,formulas,notes]){
          const old=cut(grid);
          indices.forEach((src,i)=>grid[row-1+i].splice(col-1,nc,...old[src]));
        }
      },getValues(){return cut(cells);},getDisplayValues(){
      return cut(cells).map(r=>r.map(v=>String(v)));},
      getFormulasR1C1(){return cut(formulas);},
      getFormulas(){return cut(formulas);},
      getMergedRanges(){return (config.merges||[]).map(([a,b])=>
        ({getRow:()=>a,getLastRow:()=>b}));},
      setFormulas(v){v.forEach((r,i)=>r.forEach((x,j)=>{
        formulas[row+i-1][col+j-1]=x;
        cells[row+i-1][col+j-1]='';
      }));},
      setValues(v){v.forEach((r,i)=>r.forEach((x,j)=>{cells[row+i-1][col+j-1]=x;}));},
      setFormulasR1C1(v){v.forEach((r,i)=>r.forEach((x,j)=>{
         if(!x)throw new Error('Formula R1C1 vazia enviada ao Sheets');
         formulas[row+i-1][col+j-1]=x;
         cells[row+i-1][col+j-1]='';
       }));},
       clearContent(){for(let i=0;i<nr;i++)for(let j=0;j<nc;j++){
         cells[row+i-1][col+j-1]='';
         formulas[row+i-1][col+j-1]='';
       }}
    };
  },cells,formulas,notes};
}
const countHeader=['CÓD FORNECEDOR','PRODUTO / APRESENTAÇÃO','COR / TAMANHO',
  'NOME DA COR','CONTAGEM (UN)','SKU'];
function countSheet(fam,rows){
  return fakeSheet(fam,[['CONTAGEM '+fam],countHeader,...rows]);
}
function fakeSpreadsheet(sheets){
  const m=Object.create(null);
  sheets.forEach(s=>{m[s.getName()]=s;});
  return {getSheetByName(name){return m[name]||Object.values(m).find(s=>s.getName().toUpperCase()===name.toUpperCase())||null;}};
}
test('Cadastro filtra somente ativos e agrupa por familia, sem regra por fornecedor',()=>{
  const c=cat([row('X1','SIM','Amigurumi'),row('X2','NÃO','Amigurumi'),
    row('X3','SIM','Gorgurão'),row('X4','SIM','Amigurumi')]);
  assert.deepEqual(Array.from(c.ativos,x=>x.sku),['X1','X3','X4']);
  assert.equal(c.inativos,1);
  assert.deepEqual(Array.from(c.ordem),['AMIGURUMI','GORGURAO']);
});
test('Ordena por posição de catálogo e mantém novos SKUs depois do seu produto',()=>{
  const maisNovo=row('A-NOVO','SIM','Linha A','20');
  const outroProduto=row('A-OUTRO','SIM','Linha A','30');
  outroProduto[3]='OUTRO PRODUTO';
  const dados=[[...header,'Ordem no catálogo'],
    [...row('B','SIM','Linha B','10'),40],
    [...maisNovo,''],
    [...row('A-20','SIM','Linha A','20'),20],
    [...outroProduto,30],
    [...row('A-8001','SIM','Linha A','8001'),10]];
  const plano=ctx.pedEstrCatalogo_(dados,dados);
  assert.equal(plano.ordenado,true);
  assert.deepEqual(Array.from(plano.ordem),['LINHAA','LINHAB']);
  assert.deepEqual(Array.from(plano.ativos,item=>item.sku),['A-8001','A-20','A-NOVO','A-OUTRO','B']);
});
test('Posiciona as abas depois do Pedido PDF e restaura a aba selecionada',()=>{
  const nomes=['Resumo','Pedido','Pedido PDF','B','Oculta','Cadastro','A'];
  const abas=new Map(nomes.map(nome=>[nome,{
    getIndex:()=>nomes.indexOf(nome)+1,
    isSheetHidden:()=>nome==='Oculta',
    nome
  }]));
  let ativa=abas.get('Cadastro');
  const ss={
    getActiveSheet:()=>ativa,
    getSheetByName:nome=>abas.get(nome),
    setActiveSheet:aba=>{ativa=aba;},
    moveActiveSheet:destino=>{
      nomes.splice(ativa.getIndex()-1,1);
      nomes.splice(destino-1,0,ativa.nome);
    }
  };
  ctx.pedEstrPosicionarAbasContagem_({ss,contagens:{planos:['A','Oculta','B'].map(aba=>({aba}))}});
  assert.deepEqual(nomes,['Resumo','Pedido','Pedido PDF','A','B','Oculta','Cadastro']);
  assert.equal(ativa,abas.get('Cadastro'));
});
test('Rejeita SKU ativo vazio, duplicado e campos essenciais incompletos',()=>{
  assert.throws(()=>cat([row('','SIM')]),/sem SKU/);
  assert.throws(()=>cat([row('X1','SIM'),row('X1','SIM')]),/duplicado/);
  const r=row('X1','SIM');r[8]='';
  assert.throws(()=>cat([r]),/incompleto/);
});
test('Configuracao opcional permite nomes de abas independentes da familia',()=>{
  const c=cat([row('X1','SIM','Fios Especiais')]);
  const map=fakeSheet('Familias - Contagem',[['FAMÍLIA','ABA CONTAGEM'],
    ['Fios Especiais','CONT Fios Especiais']]);
  const r=ctx.pedEstrMapeamento_(fakeSpreadsheet([map]),c);
  assert.equal(r.mapa.FIOSESPECIAIS,'CONT Fios Especiais');
  assert.equal(r.novas.length,0);
});
test('Novo fornecedor usa nomes das familias quando nao ha mapeamento',()=>{
  const c=cat([row('X1','SIM','Fios Especiais')]);
  const r=ctx.pedEstrMapeamento_(fakeSpreadsheet([]),c);
  assert.equal(r.mapa.FIOSESPECIAIS,'Fios Especiais');
  assert.equal(r.novas.length,1);
});
test('Restringe mapa de familias ambíguo e aba com nome reservado',()=>{
  const c=cat([row('X1','SIM','Linha A'),row('X2','SIM','Linha B')]);
  const map=fakeSheet('Familias - Contagem',[['FAMÍLIA','ABA CONTAGEM'],
    ['Linha A','Contagens'],['Linha B','Contagens']]);
  assert.throws(()=>ctx.pedEstrMapeamento_(fakeSpreadsheet([map]),c),/mesma aba/);
  assert.throws(()=>ctx.pedEstrValidarNomeAba_('Pedido'),/reservado/);
});
test('Reordena contagens por SKU sem trocar quantidade, incluindo zero',()=>{
  const c=cat([row('X2','SIM','Amigurumi'),row('X1','SIM','Amigurumi')]);
  const old=countSheet('Amigurumi',[
    ['111','fio','1','azul',12,'X1'],['222','fio','2','verde',0,'X2']]);
  const ss=fakeSpreadsheet([old]),map=ctx.pedEstrMapeamento_(ss,c);
  const p=ctx.pedEstrPlanejarContagem_(ss,c,map);
  assert.deepEqual(canon(p.planos[0].linhas.slice(0,2).map(x=>[x[5],x[4]])),
    [['X2',0],['X1',12]]);
  assert.equal(p.planos[0].mudou,true);
});
test('Preserva a contagem vazia como vazia, nunca converte automaticamente em zero',()=>{
  const c=cat([row('X1','SIM','Amigurumi')]);
  const ss=fakeSpreadsheet([countSheet('Amigurumi',[])]);
  const plan=ctx.pedEstrPlanejarContagem_(ss,c,ctx.pedEstrMapeamento_(ss,c));
  assert.equal(plan.planos[0].linhas[0][4],'');
});
test('Bloqueia produto inativo com contagem registrada',()=>{
  const c=cat([row('X1','SIM','Amigurumi'),row('X2','NÃO','Amigurumi')]);
  const ss=fakeSpreadsheet([countSheet('Amigurumi',[
    ['','','','',7,'X2']])]);
  assert.throws(()=>ctx.pedEstrPlanejarContagem_(ss,c,ctx.pedEstrMapeamento_(ss,c)),/inativos/);
});
test('Aceita variacoes genericas do cabecalho com SKU F e contagem E',()=>{
  const c=cat([row('X1','SIM','Naturais')]);
  const naturais=countSheet('Naturais',[]);
  naturais.cells[1]=['CÓD FORNECEDOR','PRODUTO / APRESENTAÇÃO',
    'CÓD COR','NOME DA COR','CONTAGEM (UN)','SKU'];
  const ss=fakeSpreadsheet([naturais]);
  const plan=ctx.pedEstrPlanejarContagem_(ss,c,ctx.pedEstrMapeamento_(ss,c));
  assert.equal(plan.planos[0].familia,'Naturais');
  const olho=countSheet('Olho Amigurumi',[]);
  olho.cells[1]=['CÓD FORNECEDOR','PRODUTO / APRESENTAÇÃO',
    'TAMANHO (MM)','COR','CONTAGEM (UN AVULSAS)','SKU'];
  const c2=cat([row('X2','SIM','Olho Amigurumi')]);
  const ss2=fakeSpreadsheet([olho]);
  const p2=ctx.pedEstrPlanejarContagem_(ss2,c2,ctx.pedEstrMapeamento_(ss2,c2));
  assert.equal(p2.planos[0].adicionados,1);
});
test('Bloqueia abas de contagem legadas antes de escrever',()=>{
  const c=cat([row('X1','SIM','Amigurumi')]);
  const old=fakeSheet('Amigurumi',[['AMIGURUMI'],['Cod Cor','Cor','Contagem']]);
  const ss=fakeSpreadsheet([old]);
  assert.throws(()=>ctx.pedEstrPlanejarContagem_(ss,c,ctx.pedEstrMapeamento_(ss,c)),/modelo antigo/);
});
test('Nao perde contagem existente em linha sem SKU ou duplicada',()=>{
  const c=cat([row('X1','SIM','Amigurumi')]);
  const ss1=fakeSpreadsheet([countSheet('Amigurumi',[
    ['','','','',17,'']])]);
  assert.throws(()=>ctx.pedEstrPlanejarContagem_(ss1,c,ctx.pedEstrMapeamento_(ss1,c)),/sem SKU/);
  const ss2=fakeSpreadsheet([countSheet('Amigurumi',[
    ['','','','',1,'X1'],['','','','',2,'X1']])]);
  assert.throws(()=>ctx.pedEstrPlanejarContagem_(ss2,c,ctx.pedEstrMapeamento_(ss2,c)),/repetido/);
});
test('Formula de contagem busca SKU na familia certa e escapa aspas no nome',()=>{
  const f=ctx.pedEstrFormulaContagem_("Fio D'ouro",1000);
  assert.match(f,/'Fio D''ouro'!R3C5:R1000C5/);
  assert.match(f,/'Fio D''ouro'!R3C6:R1000C6/);
  assert.match(f,/MATCH\(RC17/);
});
test('Destaque acompanha o SKU e preserva a regra de alerta ao remontar',()=>{
  const faixa=(a1)=>({getA1Notation:()=>a1});
  const regra=(formula,ranges=[],fundo='#d9d2e9')=>({
    getBooleanCondition:()=>({getCriteriaType:()=>'CUSTOM_FORMULA',
      getCriteriaValues:()=>[formula],
      getBackgroundObject:()=>({getColorType:()=>'RGB',
        asRgbColor:()=>({asHexString:()=>fundo})})}),
    getRanges:()=>ranges
  });
  const alerta=regra('=E($I11>0;$A11="")');
  const localizado=regra('=SE($Q11="";FALSO;CONT.SES(INDIRETO("Cadastro!$A$2:$A");$Q11;INDIRETO("Cadastro!$AA$2:$AA");"Sim")>0)',
    [faixa('A11:D30')]);
  let regras=[alerta,localizado],gravacoes=0;
  const aba={
    getMaxRows:()=>30,
    getRange:(linha,coluna,altura,largura)=>{
      assert.equal(coluna,1);
      assert.equal(altura,31-linha);
      assert.equal(largura,4);
      return faixa('A'+linha+':D30');
    },
    getConditionalFormatRules:()=>regras.slice(),
    setConditionalFormatRules:nova=>{regras=nova;gravacoes++;}
  };
  ctx.SpreadsheetApp={
    BooleanCriteria:{CUSTOM_FORMULA:'CUSTOM_FORMULA'},
    ColorType:{RGB:'RGB'},
    newConditionalFormatRule(){
      let formula,ranges;
      return {
        whenFormulaSatisfied(v){formula=v;return this;},
        setBackground(v){assert.equal(v,'#d9d2e9');return this;},
        setRanges(v){ranges=v;return this;},
        build(){return regra(formula,ranges);}
      };
    }
  };
  ctx.pedEstrRegraDestaque_(aba,11,'Q','AA');
  assert.equal(gravacoes,0);
  regras[1]=regra(localizado.getBooleanCondition().getCriteriaValues()[0],
    localizado.getRanges(),'#fff2cc');
  ctx.pedEstrRegraDestaque_(aba,11,'Q','AA');
  assert.equal(gravacoes,1);
  assert.equal(regras.length,2);
  ctx.pedEstrRegraDestaque_(aba,11,'Q','AB');
  assert.equal(regras.length,2);
  assert.equal(regras[0],alerta);
  assert.match(regras[1].getBooleanCondition().getCriteriaValues()[0],/\$Q11.*\$AB\$2:\$AB/);
  regras=[];
  ctx.pedEstrRegraDestaque_(aba,3,'F','AB');
  assert.equal(regras[0].getRanges()[0].getA1Notation(),'A3:D30');
  assert.match(regras[0].getBooleanCondition().getCriteriaValues()[0],/\$F3.*\$AB\$2:\$AB/);
});
test('Formula sugerida é parametrizada por unidade por pacote, nao por fornecedor',()=>{
  const f=ctx.pedEstrFormulaSugerido_();
  assert.match(f,/RC\[3\]/);
  assert.match(f,/ROUNDUP/);
  assert.match(f,/IF\(OR\(RC\[2\]="PT";RC\[3\]="";RC\[3\]<=1\);1;RC\[3\]\)/);
  assert.doesNotMatch(f,/EUROROMA|CIRCULO/);
});
test('Montagem escreve parâmetros vivos J:N, com consulta exata pelo SKU da linha',()=>{
  const formulas=ctx.pedEstrFormulasCadastro_(37);
  assert.equal(formulas.length,5);
  ['I','H','J','K','L'].forEach((col,i)=>{
    assert.ok(formulas[i].includes('Cadastro!$'+col+'$2:$'+col));
    assert.ok(formulas[i].includes('MATCH($Q37;Cadastro!$A$2:$A;0)'));
    assert.ok(formulas[i].includes('ISBLANK'));
  });
  assert.match(code,/getRange\(ini,10,total,5\)\.setFormulas\(m\.jn\)/);
});
test('Montagem rejeita pedidos com quantidade preenchida antes de reorganizar',()=>{
  const c=cat([row('X1','SIM','Amigurumi')]);
  const ss=fakeSpreadsheet([countSheet('Amigurumi',[])]);
  const map=ctx.pedEstrMapeamento_(ss,c),count=ctx.pedEstrPlanejarContagem_(ss,c,map);
  const pedido=fakeSheet('Pedido',[],{maxRows:100,maxColumns:18});
  pedido.cells[9]=['COD FORN','PRODUTO','COR','NOME COR','CONTAGEM',
    'SALDO FÁBRICA','EM TRANSPORTE','SUGERIDO','QTD PEDIR','UNIDADE',
    'UN/PACOTE','ESTOQUE MÍN.','ESTOQUE MÁX.','PREÇO UN (R$)',
    'TOTAL (R$)','COD INTERNO','SKU','FAMÍLIA'];
  pedido.cells[10][8]=3;
  const s2=fakeSpreadsheet([pedido]);
  assert.throws(()=>ctx.pedEstrPlanejarMontagem_(s2,{primeiraLinha:11,ultimaLinha:15},c,map,count),
    /quantidade preenchida/);
});
test('Modulo e menu nao usam ramificacoes por fornecedor ou gatilhos',()=>{
  assert.doesNotMatch(code,/idFornecedor\s*===\s*['"](EUROROMA|CIRCULO)/);
  assert.doesNotMatch(code,/newTrigger\s*\(/);
  assert.doesNotMatch(code,/openById\s*\(/);
  assert.match(menu,/pedAtualizarAbasContagem/);
  assert.match(menu,/pedAtualizarEstruturaCompleta/);
});

test('Resumo atualiza totais e links por família, preservando mesclas e indicadores de saldo',()=>{
  const resumo=fakeSheet('Resumo',[],{merges:[[6,6]]});
  resumo.cells[3].splice(4,4,'FAMÍLIA','SKUs','CONTADOS','NO PEDIDO');
  resumo.cells[4][4]='Brilho';
  resumo.cells[5][4]='Orientação em área mesclada';
  resumo.cells[6][4]='Família antiga';
  resumo.cells[7][4]='Outra informação';
  resumo.cells[20][0]='Publicação';
  resumo.cells[20][1]='DESATIVADA';
  resumo.formulas[4].splice(5,3,'=COUNTIF(...)','=SUMPRODUCT(...)','=COUNTIFS(...)');
  resumo.formulas[6].splice(5,3,'=COUNTIF(...)','=SUMPRODUCT(...)','=COUNTIFS(...)');
  const brilhantes=fakeSheet('BRILHO',[],{sheetId:123});
  const natural=fakeSheet('Natural',[],{sheetId:456});
  const ss=fakeSpreadsheet([resumo,brilhantes,natural]);
  const cfg={primeiraLinha:11,ultimaLinha:310};
  const familias=[{familia:'Natural',aba:'Natural'},{familia:'Brilho',aba:'BRILHO'}];
  const plano=ctx.pedEstrPlanejarResumo_(ss,cfg,{planos:familias});
  assert.deepEqual(canon(plano.linhas.map(x=>[x.linha,x.familia])),[[5,'Brilho'],[7,'Natural']]);
  ctx.pedEstrAplicarResumo_(ss,plano);
  assert.match(resumo.formulas[4][1],/COUNTA\(Pedido!\$Q\$11:INDEX\(Pedido!\$Q:\$Q;/);
  assert.match(resumo.formulas[4][1],/MATCH\("Última linha de itens";/);
  assert.equal(resumo.formulas[4][4],'=HYPERLINK("#gid=123";"Brilho")');
  assert.equal(resumo.formulas[6][4],'=HYPERLINK("#gid=456";"Natural")');
  assert.match(resumo.formulas[6][6],/ISNUMBER\(Pedido!\$E\$11:INDEX\(Pedido!\$E:\$E;/);
  assert.equal(resumo.cells[5][4],'Orientação em área mesclada');
  assert.equal(resumo.cells[7][4],'Outra informação');
  assert.equal(resumo.cells[20][1],'DESATIVADA');
  resumo.cells[4][4]='Brilho';
  resumo.cells[6][4]='Natural';
  const depois=ctx.pedEstrPlanejarResumo_(ss,cfg,{planos:[familias[1]]});
  ctx.pedEstrAplicarResumo_(ss,depois);
  assert.deepEqual(resumo.formulas[6].slice(4,8),['','','','']);
});

test('Montagem comporta 327 ativos até a linha 337 e usa o limite da aba de contagem',()=>{
  const catalogo=cat(Array.from({length:327},(_,i)=>
    row('ER-'+(i+1),'SIM','Barbante N6',String(i+1))));
  const contagem=fakeSheet('Barbante N6',[['CONTAGEM'],countHeader],{maxRows:330});
  const pedido=fakeSheet('Pedido',[],{maxRows:400,maxColumns:18});
  pedido.cells[9]=['COD FORN','PRODUTO','COR','NOME COR','CONTAGEM',
    'SALDO FÁBRICA','EM TRANSPORTE','SUGERIDO','QTD PEDIR','UNIDADE',
    'UN/PACOTE','ESTOQUE MÍN.','ESTOQUE MÁX.','PREÇO UN (R$)',
    'TOTAL (R$)','COD INTERNO','SKU','FAMÍLIA'];
  const ss=fakeSpreadsheet([contagem,pedido]);
  const mapa=ctx.pedEstrMapeamento_(ss,catalogo);
  const planos=ctx.pedEstrPlanejarContagem_(ss,catalogo,mapa);
  const montagem=ctx.pedEstrPlanejarMontagem_(ss,
    {primeiraLinha:11,ultimaLinha:360},catalogo,mapa,planos);
  assert.equal(montagem.total,327);
  assert.equal(montagem.cap,350);
  assert.equal(montagem.pr[326][1],'ER-327');
  assert.match(montagem.jn[326][0],/MATCH\(\$Q337/);
  assert.match(montagem.contar[326][0],/R3C6:R330C6/);
});

test('Reconstrucao evita formulas vazias na reserva e preserva quantidade manual',()=>{
  const catalogo=cat([row('X1','SIM','Amigurumi')]);
  const contagem=countSheet('Amigurumi',[]);
  const pedido=fakeSheet('Pedido',[],{maxRows:30,maxColumns:18});
  pedido.cells[9]=['COD FORN','PRODUTO','COR','NOME COR','CONTAGEM',
    'SALDO FÁBRICA','EM TRANSPORTE','SUGERIDO','QTD PEDIR','UNIDADE',
    'UN/PACOTE','ESTOQUE MÍN.','ESTOQUE MÁX.','PREÇO UN (R$)',
    'TOTAL (R$)','COD INTERNO','SKU','FAMÍLIA'];
  pedido.cells[10][8]=0;
  [11,12,13].forEach(i=>{
    pedido.formulas[i][4]='=FORMULA_ANTIGA_INVALIDA';
    pedido.formulas[i][7]='=FORMULA_ANTIGA_INVALIDA';
    pedido.formulas[i][14]='=FORMULA_ANTIGA_INVALIDA';
  });
  const ss=fakeSpreadsheet([contagem,pedido]),map=ctx.pedEstrMapeamento_(ss,catalogo);
  const contagens=ctx.pedEstrPlanejarContagem_(ss,catalogo,map);
  const p=ctx.pedEstrPlanejarMontagem_(ss,{primeiraLinha:11,ultimaLinha:14},
    catalogo,map,contagens);
  ctx.SpreadsheetApp={flush(){}};
  ctx.pedEstrAplicarMontagem_({montagem:p});
  assert.equal(pedido.cells[10][8],0);
  assert.equal(pedido.cells[10][16],'X1');
  assert.match(pedido.formulas[10][4],/^=IF\(/);
  assert.match(pedido.formulas[10][7],/^=IF\(/);
  assert.match(pedido.formulas[10][14],/^=IF\(/);
  for(let i=11;i<=13;i++){
    assert.equal(pedido.cells[i][16],'');
    for(const col of [4,7,9,10,11,12,13,14]){
      assert.equal(pedido.formulas[i][col],'');
      assert.equal(pedido.cells[i][col],'');
    }
  }
});

test('Limpeza do pedido acompanha o mapa e preserva fórmulas, abas fora do padrão e contagens sem SKU válido',()=>{
  const cadastro=fakeSheet('Cadastro',[header,
    row('X1','SIM','Fios'),row('X2','NÃO','Fios'),row('X3','SIM','Fios'),
    row('L1','SIM','Legado'),row('O1','SIM','Oculto'),row('M1','SIM','Faltante')]);
  const mapa=fakeSheet('Familias - Contagem',[
    ['FAMÍLIA','ABA CONTAGEM'],['Fios','Fios renomeados']]);
  const ok=countSheet('Fios renomeados',[
    ['001','Produto','1','Cor',0,'X1'],
    ['002','Produto','2','Cor',9,'X2'],
    ['003','Produto','3','Cor',3,'X3'],
    ['004','Produto','4','Cor',4,'desconhecido'],
    ['005','Produto','5','Cor',5,'L1'],
    ['006','Produto','6','Cor','recontar','X1']]);
  ok.formulas[4][4]='=1+2';
  const legado=fakeSheet('Legado',[['LEGADO'],['COD','COR','CONTAGEM'],['1','Verde',7]]);
  const oculto=countSheet('Oculto',[['001','Produto','1','Cor',8,'O1']]);
  const backup=countSheet('Fios',[['001','Produto','1','Cor',10,'X1']]);
  const limpas=[];
  [ok,legado,oculto,backup].forEach(s=>{
    s.isSheetHidden=()=>s===oculto;
    s.getRangeList=refs=>({clearContent(){
      refs.forEach(ref=>{
        limpas.push(s.getName()+'!'+ref);
        s.cells[Number(ref.slice(1))-1][4]='';
      });
    }});
  });
  const ss=fakeSpreadsheet([cadastro,mapa,ok,legado,oculto,backup]);
  const r=ctx.pedEstrLimparContagensSalvas_(ss);
  assert.deepEqual(limpas,['Fios renomeados!E3','Fios renomeados!E4']);
  assert.equal(r.celulasLimpas,2);
  assert.equal(r.avisos.length,4);
  assert.equal(ok.formulas[4][4],'=1+2');
  assert.deepEqual(ok.cells.slice(4,8).map(x=>x[4]),[3,4,5,'recontar']);
  assert.equal(legado.cells[2][2],7);
  assert.equal(oculto.cells[2][4],8);
  assert.equal(backup.cells[2][4],10);
});

test('Reconstrução mantém saldo, zero e notas no SKU ao abrir espaço para um novo item',()=>{
  const catalogo=cat([...['NOVO','B','A'].map(sku=>row(sku,'SIM')),row('INATIVO','NÃO')]);
  const pedido=fakeSheet('Pedido',[],{maxRows:20,maxColumns:18});
  pedido.cells[9]=Array.from(vm.runInContext('PED_ESTRUTURA_.COLUNAS_PEDIDO',ctx));
  pedido.cells[10][16]='A';
  pedido.cells[10][5]=0;
  pedido.cells[10][6]=7;
  pedido.notes[10][6]='CEV3|SALDOS_ASSISTIDA|V1|A|G|7';
  pedido.cells[11][16]='INATIVO';
  pedido.cells[11][5]=0;
  pedido.cells[11][6]=0;
  pedido.cells[12][16]='B';
  pedido.cells[12][5]=3;
  pedido.cells[13][6]=0;
  const ss=fakeSpreadsheet([pedido,countSheet('Amigurumi',[])]);
  const mapa=ctx.pedEstrMapeamento_(ss,catalogo);
  const contagens=ctx.pedEstrPlanejarContagem_(ss,catalogo,mapa);
  const planejar=()=>ctx.pedEstrPlanejarMontagem_(ss,{primeiraLinha:11,ultimaLinha:14},catalogo,mapa,contagens);
  ctx.SpreadsheetApp={flush(){}};
  ctx.pedEstrAplicarMontagem_({montagem:planejar()});
  assert.deepEqual(pedido.cells.slice(10,14).map(r=>[r[16],r[5],r[6]]),
    [['NOVO','',''],['B',3,''],['A',0,7],['','','']]);
  assert.equal(pedido.notes[12][6],'CEV3|SALDOS_ASSISTIDA|V1|A|G|7');
  assert.equal(pedido.notes[10][6],'');
  assert.equal(planejar().ordem,null);
  pedido.cells[13][6]=0;
  ctx.pedEstrAplicarMontagem_({montagem:planejar()});
  assert.equal(pedido.cells[13][6],'');
  pedido.cells[13][5]=6;
  assert.throws(planejar,/sem SKU ativo/);
  pedido.cells[13][5]='0';
  assert.throws(planejar,/sem SKU ativo/);
  pedido.cells[13][5]=0;
  pedido.notes[13][5]='Conferir com o fornecedor';
  assert.throws(planejar,/sem SKU ativo/);
  pedido.notes[13][5]='';
  pedido.formulas[13][5]='=0';
  assert.throws(planejar,/Fórmula em F\/G/);
});
