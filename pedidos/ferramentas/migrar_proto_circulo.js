
async function migrarProto(t,f){
 const id=f.id;
 const [mm,cc]=await Promise.all([
  t.mcp__Google_Drive__get_spreadsheet_metadata({spreadsheet_id:id}),
  t.mcp__Google_Drive__get_spreadsheet_cells({spreadsheet_id:id,
   ranges:["'Cadastro'!A1:A2200","'Configurações'!A1:B9","'Pedido'!D8:F2197"],
   cell_fields:"formattedValue,userEnteredValue"})
 ]);
 const sheets=mm.result.sheets||[],at=n=>sheets.find(x=>x.properties.title===n);
 const cad=at("Cadastro"),pedido=at("Pedido"),pdf=at("Pedido PDF"),res=at("Resumo"),cfg=at("Configurações"),or=at("Orientações");
 if(sheets.length!==6||!cad||!pedido||!pdf||!res||!cfg||!or||
    cad.properties.gridProperties.columnCount!==26||pedido.properties.gridProperties.columnCount!==12)
  throw Error("Modelo não reconhecido "+f.title);
 const find=n=>cc.result.sheets.find(x=>x.properties.title===n)?.data?.[0]?.rowData||[];
 const cf=find("Configurações"),g=(r,c=1)=>String(cf[r-1]?.values?.[c]?.formattedValue||"");
 const vendor=g(2),cnpj=g(3),tab=g(4),srcURL=g(5),history=g(6),count=Number(g(7));
 const cd=find("Cadastro"),pd=find("Pedido");
 if(!/^\d{14}$/.test(cnpj)||!f.title.endsWith(cnpj)||count<1||count>2190||
  cd[0]?.values?.[0]?.formattedValue!=="Código fornecedor"||
  g(7,0)!=="Total produtos")throw Error("Dados fonte inválidos "+f.title);
 const skus=[],seen=new Set();let manual=0;
 for(let i=0;i<count;i++){
  const code=String(cd[i+1]?.values?.[0]?.formattedValue||"").trim();
  if(!code||seen.has(code))throw Error("Código repetido/ausente "+f.title+" linha "+(i+2));
  seen.add(code);skus.push("PR-"+cnpj+"-"+code);
  const q=pd[i]?.values||[];
  if(q[0]?.userEnteredValue||q[2]?.userEnteredValue)manual++;
 }
 if(manual)throw Error(manual+" quantidades/preços digitados no protótipo "+f.title);
 const text=x=>({userEnteredValue:{stringValue:String(x)}}),
  form=x=>({userEnteredValue:{formulaValue:x}}),
  numeric=x=>({userEnteredValue:{numberValue:x}}),
  cells=(r,c)=>Array.from({length:r},()=>Array.from({length:c},()=>({})));
 const put=(matrix,r,c,x)=>{matrix[r-1][c-1]=
  typeof x==="number"?numeric(x):typeof x==="string"&&x.startsWith("=")?form(x):text(x)};
 const columns=["SKU","CÓD INTERNO","CÓD FORNECEDOR","PRODUTO","FAMÍLIA",
 "CÓD COR","NOME DA COR","UN/PACOTE","UNIDADE","ESTOQUE MÍN","ESTOQUE MÁX",
 "PREÇO UNIT. (R$)","ATIVO","ORIGEM","OBSERVAÇÕES","UNIDADE XML",
 "PREÇO XML (R$)","NF REFERÊNCIA","DATA NF","XML REFERÊNCIA","EAN",
 "CONFERÊNCIA","LINHA ANTERIOR","DESCRIÇÃO XML","UNIDADES HISTÓRICAS","CÓDIGO NF"];
 const ordered=["COD FORN","PRODUTO","COR","NOME COR","CONTAGEM","SALDO FÁBRICA",
 "EM TRANSPORTE","SUGERIDO","QTD PEDIR","UNIDADE","UN/PACOTE",
 "ESTOQUE MÍN.","ESTOQUE MÁX.","PREÇO UN (R$)","TOTAL (R$)",
 "COD INTERNO","SKU","FAMÍLIA"];
 const P=cells(10,18),w=(r,c,v)=>put(P,r,c,v);
 w(1,1,"PEDIDOS "+vendor+" · CONTROLE INTERNO");
 w(2,1,"PREPARAÇÃO DO PEDIDO");w(2,5,"DATA:");w(2,8,"=TODAY()");
 w(2,10,"ITENS:");w(2,12,'=COUNTIF(I11:I2200;">0")');
 w(2,13,"UNIDADES:");w(2,14,"=SUM(I11:I2200)");
 w(2,15,"VALOR ESTIMADO:");w(2,17,"=SUM(O11:O2200)");
 w(3,1,"PAGAMENTO:");w(3,4,"FRETE:");w(3,8,"CÓD. FORN.:");
 w(3,11,"FORNECEDOR:");w(3,12,vendor);w(3,15,"ENTREGA PREVISTA:");
 w(4,1,"OBSERVAÇÕES:");w(5,1,"Nº PEDIDO:");w(5,3,"SEQ.:");
 w(5,5,"Numeração manual no protótipo; nenhum script instalado.");
 w(7,1,"Contagem direta em E · quantidade de compra em I · mínimo/máximo no Cadastro.");
 w(8,1,'=IF(COUNTIFS(I11:I2200;">0";A11:A2200;"")>0;"ATENÇÃO: pedido sem código do fornecedor";"Preços históricos de NF. Conferir unidade e cotação antes de enviar.")');
 ordered.forEach((h,i)=>w(10,i+1,h));
 const row11=cells(1,18)[0],indices={0:3,1:4,2:6,3:7,9:9,10:8,11:10,12:11,13:12,15:2,17:5};
 Object.entries(indices).forEach(([i,x])=>{
  row11[Number(i)]=form('=ARRAYFORMULA(IF(Q11:Q2200="";"";IFNA(VLOOKUP(Q11:Q2200;Cadastro!A2:Z2200;'+x+';FALSE);"")))');
 });
 row11[7]=form('=IF(OR(L11="";M11="";E11="";F11="";G11="";M11<L11);"";IF(SUM(E11;F11;G11)<L11;MAX(0;M11-SUM(E11;F11;G11));0))');
 row11[14]=form('=ARRAYFORMULA(IF((I11:I2200="")+(N11:N2200="");"";I11:I2200*N11:N2200))');
 const PDF=cells(11,6),fput=(r,c,v)=>put(PDF,r,c,v);
 fput(1,1,'="PEDIDO DE COMPRA • "&IF(Pedido!B5="";"Nº A DEFINIR";Pedido!B5)&" • "&Pedido!L3');
 fput(2,2,"AVIAMENTOS TRIUNFO LTDA");fput(2,4,"DATA:");fput(2,5,"=Pedido!H2");
 fput(3,2,"CNPJ 073076803 - 0001/73");fput(3,4,"PAGAMENTO:");
 fput(3,5,'=IF(Pedido!B3="";"";Pedido!B3)');
 fput(4,2,"Av Presidente Getulio Vargas, 2455");fput(4,4,"FRETE:");
 fput(4,5,'=IF(Pedido!E3="";"";Pedido!E3)');
 fput(5,2,"Centro - Alvorada/RS");fput(5,4,"CÓD. FORN.:");
 fput(5,5,'=IF(Pedido!I3="";"";Pedido!I3)');
 fput(6,1,"FORNECEDOR:");fput(6,2,"=Pedido!L3");
 fput(6,4,"ENTREGA PREVISTA:");fput(6,5,'=IF(Pedido!P3="";"";Pedido!P3)');
 fput(7,1,"OBS.:");fput(7,2,'=IF(Pedido!B4="";"";Pedido!B4)');
 fput(8,1,"ITENS:");fput(8,2,'=COUNTIF(Pedido!I11:I2200;">0")');
 fput(8,4,"QTD. TOTAL:");fput(8,5,"=SUM(Pedido!I11:I2200)");
 ["CÓD. FORN.","PRODUTO","COR","QUANTIDADE","UNIDADE","UN./PACOTE"].forEach((x,i)=>fput(10,i+1,x));
 fput(11,1,'=IF(COUNTIFS(Pedido!I11:I2200;">0";Pedido!A11:A2200;"")>0;"REVISAR: ITEM SEM CÓDIGO DO FORNECEDOR";IFERROR(FILTER(HSTACK(Pedido!A11:C2200;Pedido!I11:K2200);Pedido!I11:I2200>0);""))');
 const SUM=cells(20,8),summ=[
 ["RESUMO · PEDIDOS "+vendor],
 ["Contagem manual no Pedido · sem abas de famílias · histórico separado"],[],
 ["INDICADOR","VALOR","OBSERVAÇÃO"],
 ["SKUs cadastrados",'=COUNTA(Cadastro!A2:A'+(count+1)+')',"Fonte: notas fiscais"],
 ["Com contagem",'=COUNT(Pedido!E11:E2200)',"Zero conta como contagem"],
 ["Sem contagem","=B5-B6","Pendentes"],
 ["Reposição sugerida",'=COUNTIF(Pedido!H11:H2200;">0")',"Requer parâmetros"],
 ["Itens no pedido",'=COUNTIF(Pedido!I11:I2200;">0")',"Quantidade positiva"],
 ["Quantidade total","=SUM(Pedido!I11:I2200)","Unidades de compra"],
 ["Valor estimado (R$)","=SUM(Pedido!O11:O2200)","Preço de NF"],
 ["Itens pedidos sem preço",'=COUNTIF(Pedido!I11:I2200;">0")-COUNTIFS(Pedido!I11:I2200;">0";Pedido!N11:N2200;">0")',"Revisar preço"],
 ["Itens com código a revisar",'=COUNTIF(Cadastro!V2:V'+(count+1)+';"REVISAR CÓDIGO")',"Revisão"],
 ["Preço/unidade a validar",'=COUNTIF(Cadastro!V2:V'+(count+1)+';"VALIDAR UNIDADE/PREÇO")',"Revisão"],
 ["Dados NF a revisar",'=COUNTIF(Cadastro!V2:V'+(count+1)+';"REVISAR DADOS NF")',"Revisão"],
 ["Data do pedido","=Pedido!H2","Cabeçalho"],
 ["Histórico",'=HYPERLINK(\'Configurações\'!B7;"Abrir histórico")',"Externo"],[],
 ["INDICADOR","VALOR","OBSERVAÇÃO"],
 ["Fonte de saldos","AGUARDANDO CONFIGURAÇÃO","Nenhuma integração"]
 ];
 summ.forEach((r,i)=>r.forEach((v,j)=>{if(v)put(SUM,i+1,j+1,v)}));
 const CONFIG=cells(22,3),configs=[
 ["CONFIGURAÇÕES · "+vendor,"VALOR","OBSERVAÇÃO"],
 ["ID fornecedor",cnpj,"Identificador provisório"],
 ["Fornecedor",vendor,""],["CNPJ fornecedor",cnpj,"Fonte NF"],
 ["Prefixo pedido","PR","Somente manual; não reservar"],
 ["ID planilha montagem",id,""],["ID histórico pedidos",history,"Preservado"],
 ["URL cadastro NF",srcURL,""],["Aba cadastro NF",tab,""],
 ["Primeira linha de itens",11,"Pedido"],
 ["Última linha de itens",2200,"Pedido"],
 ["Coluna quantidade",9,"I — QTD PEDIR"],
 ["Unidade de compra","CONFORME CADASTRO","Conferir embalagens"],
 ["Pasta PDF (ID)","","Não configurada"],
 ["Automação","NÃO INSTALADA","Protótipo"],
 ["Publicação de saldos","DESATIVADA",""],
 ["ID Consolidadora V3","","Sem integração"],
 ["Última atualização saldos","",""],["Cobertura de saldos","",""],
 ["Origem homologada","NÃO","Dados de teste"],
 ["Cadastro de origem preservado","Referências originais","NF e NCM na fonte"],
 ["Pedido de origem preservado","Pedido - Base NF","Modelo original intacto"]
 ];
 configs.forEach((r,i)=>r.forEach((v,j)=>{if(v!==""&&v!==null)put(CONFIG,i+1,j+1,v)}));
 const OR=cells(13,2),guide=[
 ["ORIENTAÇÕES · PEDIDOS "+vendor,""],["ETAPA","AÇÃO"],
 ["Cadastro","Padrão Círculo A:Z: produtos e preços históricos originados de NF."],
 ["Família","A CLASSIFICAR é provisório. Nenhuma aba por família foi criada."],
 ["Contagem","Preencha E do Pedido manualmente. Branco = não contado; zero = conferido."],
 ["Quantidade","Preencha I do Pedido."],
 ["Saldos","F fábrica; G trânsito. Sem integração."],
 ["Sugestão","H só calcula com estoque mínimo/máximo e E/F/G completos."],
 ["Preço","L e Q do Cadastro refletem valores históricos de NF; confirmar cotação."],
 ["Pedido PDF","Somente quantidades positivas; seis colunas, como Círculo."],
 ["SKU","PR-CNPJ-código fornecedor, provisório. Código interno em branco."],
 ["Histórico","Originais preservados em Referências originais e Pedido - Base NF."],
 ["Operação","Somente testes; nenhum script, gatilho ou integração instalado."]
 ];
 guide.forEach((r,i)=>r.forEach((v,j)=>{if(v)put(OR,i+1,j+1,v)}));
 const R=(sid,rs,re,cs,ce)=>({sheetId:sid,startRowIndex:rs,endRowIndex:re,startColumnIndex:cs,endColumnIndex:ce});
 const oldC=cad.properties.sheetId,oldP=pedido.properties.sheetId,oldF=pdf.properties.sheetId;
 if(sheets.some(s=>[201,202,203].includes(s.properties.sheetId)))throw Error("ID reservado em uso "+f.title);
 const sl=(sid,n,cols,dark)=>({repeatCell:{
  range:R(sid,n,n+1,0,cols),
  cell:{userEnteredFormat:{backgroundColor:dark?
    {red:.12156863,green:.16078432,blue:.21568628}:
    {red:.89411765,green:.91764706,blue:.9372549},
   textFormat:{bold:true,fontSize:dark?14:10,
    foregroundColor:dark?{red:1,green:1,blue:1}:{red:.12,green:.16,blue:.21}},
   wrapStrategy:dark?"CLIP":"WRAP"}},
  fields:"userEnteredFormat.backgroundColor,userEnteredFormat.textFormat,userEnteredFormat.wrapStrategy"
 }});
 const cp=(s,d)=>({copyPaste:{source:R(oldC,1,count+1,s,s+1),
  destination:R(201,1,count+1,d,d+1),pasteType:"PASTE_VALUES",pasteOrientation:"NORMAL"}});
 const requests=[
  {updateSheetProperties:{properties:{sheetId:oldC,title:"Referências originais"},fields:"title"}},
  {updateSheetProperties:{properties:{sheetId:oldP,title:"Pedido - Base NF"},fields:"title"}},
  {updateSheetProperties:{properties:{sheetId:oldF,title:"Pedido PDF - Base NF"},fields:"title"}},
  {addSheet:{properties:{sheetId:201,title:"Cadastro",gridProperties:{rowCount:2200,columnCount:26,frozenRowCount:1,hideGridlines:true}}}},
  {addSheet:{properties:{sheetId:202,title:"Pedido",gridProperties:{rowCount:2200,columnCount:18,frozenRowCount:10,hideGridlines:true}}}},
  {addSheet:{properties:{sheetId:203,title:"Pedido PDF",gridProperties:{rowCount:2200,columnCount:6,hideGridlines:true}}}},
  {updateCells:{range:R(201,0,1,0,26),rows:[{values:columns.map(text)}],fields:"userEnteredValue"}},
  {updateCells:{range:R(201,1,count+1,0,1),rows:skus.map(x=>({values:[text(x)]})),fields:"userEnteredValue"}},
  ...[[0,2],[1,3],[3,8],[4,11],[14,14]].map(pair=>cp(pair[0],pair[1])),
  {copyPaste:{source:R(oldC,1,count+1,15,26),destination:R(201,1,count+1,15,26),pasteType:"PASTE_VALUES",pasteOrientation:"NORMAL"}},
  {repeatCell:{range:R(201,1,count+1,4,5),cell:text("A CLASSIFICAR"),fields:"userEnteredValue"}},
  {repeatCell:{range:R(201,1,count+1,12,13),cell:text("SIM"),fields:"userEnteredValue"}},
  {repeatCell:{range:R(201,1,count+1,13,14),cell:text("Cadastro NF — "+vendor+" • PROTÓTIPO"),fields:"userEnteredValue"}},
  {updateCells:{range:R(202,0,10,0,18),rows:P.map(values=>({values})),fields:"userEnteredValue"}},
  {updateCells:{range:R(202,10,11,0,18),rows:[{values:row11}],fields:"userEnteredValue"}},
  {copyPaste:{source:R(201,1,count+1,0,1),destination:R(202,10,10+count,16,17),pasteType:"PASTE_VALUES",pasteOrientation:"NORMAL"}},
  {repeatCell:{range:R(202,10,2200,7,8),cell:row11[7],fields:"userEnteredValue"}},
  {updateCells:{range:R(203,0,11,0,6),rows:PDF.map(values=>({values})),fields:"userEnteredValue"}},
  {updateCells:{range:R(res.properties.sheetId,0,20,0,8),rows:SUM.map(values=>({values})),fields:"userEnteredValue"}},
  {updateCells:{range:R(cfg.properties.sheetId,0,22,0,3),rows:CONFIG.map(values=>({values})),fields:"userEnteredValue"}},
  {updateCells:{range:R(or.properties.sheetId,0,13,0,2),rows:OR.map(values=>({values})),fields:"userEnteredValue"}},
  sl(201,0,26,false),sl(202,0,18,true),sl(202,9,18,false),
  sl(203,0,6,true),sl(203,9,6,false),sl(res.properties.sheetId,0,8,true),
  sl(res.properties.sheetId,3,8,false),sl(cfg.properties.sheetId,0,3,false),
  sl(or.properties.sheetId,0,2,true),sl(or.properties.sheetId,1,2,false),
  {setDataValidation:{range:R(201,1,2200,12,13),rule:{
   condition:{type:"ONE_OF_LIST",values:[{userEnteredValue:"SIM"},{userEnteredValue:"NÃO"}]},
   showCustomUi:true,strict:true}}},
  ...[9,10,11].map(x=>({setDataValidation:{range:R(201,1,2200,x,x+1),rule:{condition:{
   type:"NUMBER_GREATER_THAN_EQ",values:[{userEnteredValue:"0"}]},strict:true}}})),
  ...[4,5,6,8].map(x=>({setDataValidation:{range:R(202,10,2200,x,x+1),rule:{condition:{
   type:"NUMBER_GREATER_THAN_EQ",values:[{userEnteredValue:"0"}]},strict:true}}})),
  ...[0,2,15,17,20,25].map(x=>({repeatCell:{range:R(201,1,2200,x,x+1),
   cell:{userEnteredFormat:{numberFormat:{type:"TEXT"}}},fields:"userEnteredFormat.numberFormat"}})),
  ...[11,16].map(x=>({repeatCell:{range:R(201,1,2200,x,x+1),
   cell:{userEnteredFormat:{numberFormat:{type:"CURRENCY",pattern:'"R$" #,##0.00'}}},
   fields:"userEnteredFormat.numberFormat"}})),
  ...[13,14].map(x=>({repeatCell:{range:R(202,10,2200,x,x+1),
   cell:{userEnteredFormat:{numberFormat:{type:"CURRENCY",pattern:'"R$" #,##0.00'}}},
   fields:"userEnteredFormat.numberFormat"}})),
  {repeatCell:{range:R(202,1,2,7,8),
   cell:{userEnteredFormat:{numberFormat:{type:"DATE",pattern:"dd/mm/yyyy"}}},
   fields:"userEnteredFormat.numberFormat"}},
  {repeatCell:{range:R(res.properties.sheetId,4,10,1,2),
   cell:{userEnteredFormat:{numberFormat:{type:"NUMBER",pattern:"0"}}},
   fields:"userEnteredFormat.numberFormat"}},
  {repeatCell:{range:R(res.properties.sheetId,10,11,1,2),
   cell:{userEnteredFormat:{numberFormat:{type:"CURRENCY",pattern:'"R$" #,##0.00'}}},
   fields:"userEnteredFormat.numberFormat"}},
  {repeatCell:{range:R(res.properties.sheetId,15,16,1,2),
   cell:{userEnteredFormat:{numberFormat:{type:"DATE",pattern:"dd/mm/yyyy"}}},
   fields:"userEnteredFormat.numberFormat"}},
  ...[2,3,8,13,17,20,23].map(x=>({updateDimensionProperties:{
   range:{sheetId:201,dimension:"COLUMNS",startIndex:x,endIndex:x+1},
   properties:{pixelSize:x===3||x===23?325:175},fields:"pixelSize"}})),
  ...[0,1,16,17].map(x=>({updateDimensionProperties:{
   range:{sheetId:202,dimension:"COLUMNS",startIndex:x,endIndex:x+1},
   properties:{pixelSize:x===1?325:165},fields:"pixelSize"}}))
 ];
 const update=await t.mcp__Google_Drive__batch_update_spreadsheet({spreadsheet_id:id,requests});
 if(update.result.replies?.length!==requests.length)throw Error("Batch incompleto "+f.title);
 const check=await t.mcp__Google_Drive__get_spreadsheet_cells({spreadsheet_id:id,
  ranges:["'Cadastro'!A1:Z2","'Pedido'!A10:R11","'Resumo'!A5:B5","'Pedido PDF'!A1:A1"],
  cell_fields:"formattedValue,userEnteredValue,effectiveValue"});
 const get=n=>check.result.sheets.find(x=>x.properties.title===n)?.data?.[0]?.rowData||[];
 const ca=get("Cadastro"),pe=get("Pedido"),su=get("Resumo"),pf=get("Pedido PDF");
 if(ca[0]?.values?.[0]?.formattedValue!=="SKU"||
    ca[0]?.values?.[25]?.formattedValue!=="CÓDIGO NF"||
    ca[1]?.values?.[0]?.formattedValue!==skus[0]||
    pe[0]?.values?.[8]?.formattedValue!=="QTD PEDIR"||
    pe[1]?.values?.[16]?.formattedValue!==skus[0]||
    !pe[1]?.values?.[0]?.formattedValue||
    su[0]?.values?.[1]?.formattedValue!==String(count)||
    !pf[0]?.values?.[0]?.formattedValue)
    throw Error("Verificação final falhou "+f.title);
 return {file:f.title,id,count,ok:true};
}
