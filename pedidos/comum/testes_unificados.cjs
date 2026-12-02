'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const dir=__dirname;
const modules=['01_Config_Nucleo.gs','02_Numeracao_F132.gs','03_Pedido_PDF_Historico.gs','04_Menu_Diagnosticos.gs','05_Exportacao_XLSX.gs'];
const source=modules.map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('\n');
let tests=0;
function test(label,fn){fn();tests++;console.log('✓ '+label);}
const V3='1igcHzQU4DYGAerIFFSBfGwk-BJffP5scvLpuO2DFxRA';
const eur={name:'EUROROMA',prefix:'ER',cnpj:'07182774000120',montagem:'1IHgGRuZN3Q9afTybkw6Dd0MhtqpClVsGwtxxAVcdVGU',historico:'1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY',ultima:310,pasta:'1M5y3UQKO8eGF9IfO-7qwrTzOsMch9Dr9'};
const cir={name:'CIRCULO',prefix:'CI',cnpj:'84043009000170',montagem:'17ZNpWUT5izJCFNVZ04KXy64Rai59wnK6U5A2PKiZ-I0',historico:'1f1L_n5didFvVQNQV3XLTZan0gP8HE8blagIjl7JFi4w',ultima:2294,pasta:'1Ah36Uhgsxl4BK_hDLkSVEy4nIfrJ1qEz'};
function fixture(f,cfgOver={},pedOver={}) {
 const rows=[
 ['CONFIGURAÇÕES', 'VALOR'],
 ['ID fornecedor',f.name],['Fornecedor',f.name],['CNPJ fornecedor',f.cnpj],['Prefixo pedido',f.prefix],
 ['ID planilha montagem',f.montagem],['ID histórico pedidos',f.historico],
 ['Primeira linha de itens',11],['Última linha de itens',f.ultima],['Coluna quantidade',9],
 ['Pasta PDF (ID)',f.pasta],['Publicação de saldos','DESATIVADA'],['ID Consolidadora V3',V3]
 ];
 for(const [key,value] of Object.entries(cfgOver)){let target=rows.find(x=>x[0]===key);if(target)target[1]=value;else rows.push([key,value]);}
 const selected=f.name==='CIRCULO'
 ? {code:'360449.1205',sku:'CI-00172',product:'AMIGURUMI',cor:'1205',name:'MAGNÓLIA',internal:'0050',price:9.82}
 : {code:'120/100',sku:'ER-0001',product:'EUROROMA NATURAL 700',cor:'100',name:'Cru',internal:'0100',price:12.5};
 Object.assign(selected,pedOver);
 const pedidoRow=[selected.code,selected.product,selected.cor,selected.name,'',2,0,2,4,'UN','', '', '',selected.price,4*selected.price,selected.internal,selected.sku,'Barbantes'];
 const catalogRow=[selected.sku,selected.internal,selected.code,selected.product,'família',selected.cor,selected.name,'','UN','','',selected.price,'SIM','teste'];
 const pedido={
  getRange(...args){const key=args.join(','); if(key==='B5')return {getDisplayValue:()=>f.prefix+'-20261116-001'};
   if(key==='A10:R10')return {getDisplayValues:()=>[['COD FORN','PRODUTO','COR','NOME COR','CONTAGEM','SALDO FÁBRICA','EM TRANSPORTE','SUGERIDO','QTD PEDIR','UNIDADE','UN/PACOTE','ESTOQUE MÍN.','ESTOQUE MÁX.','PREÇO UN (R$)','TOTAL (R$)','COD INTERNO','SKU','FAMÍLIA']]};
   if(args[0]===11&&args[1]===1&&args[3]===18)return {getValues:()=>[pedidoRow].concat(Array.from({length:args[2]-1},()=>Array(18).fill(''))),getDisplayValues:()=>[pedidoRow.map(v=>v===null?'':String(v))].concat(Array.from({length:args[2]-1},()=>Array(18).fill('')))};
   if(args[0]===11&&args[1]===9&&args[3]===1)return {getValues:()=>[[4]].concat(Array.from({length:args[2]-1},()=>['']))};
   if(['I10','C5','A5'].includes(args[0]))return {getDisplayValue:()=>({I10:'QTD PEDIR',C5:'SEQ.:',A5:'Nº PEDIDO:'})[args[0]]};
   if(args[0]==='B5')return {getDisplayValue:()=>f.prefix+'-20261116-001',getFormula:()=>`="${f.prefix}-"&...`};
   throw Error('pedido range not mocked: '+key);
  }
 };
 const sheets={
  'Configurações':{getLastRow:()=>rows.length,getRange(){return {getDisplayValues:()=>rows}}},
  'Pedido':pedido,
  'Cadastro':{getLastRow:()=>2,getRange:()=>({getDisplayValues:()=>[catalogRow.map(v=>v===null?'':String(v))]})}
 };
 const ss={getId:()=>f.montagem,getSheetByName:n=>sheets[n],getName:()=>f.name};
 const ctx={
  SpreadsheetApp:{getActiveSpreadsheet:()=>ss},Logger:{log(){}},
  ScriptApp:{getProjectTriggers:()=>[]},console
 };
 vm.createContext(ctx);vm.runInContext(source,ctx);
 return {ctx,ss,pedido,sheets,selected,source};
}
test('Arquivos têm sintaxe válida e nenhum símbolo global duplicado',()=>{
  for(const f of modules)new vm.Script(fs.readFileSync(path.join(dir,f),'utf8'),{filename:f});
  const publicFns=['onOpen','gerarPDF','gerarXLSX','gerarPDFeXLSX','salvarPedido','verPedido','instalarReservaAutomaticaF13_2','f132AoEditarPedido','diagnosticarMultifornecedorF13_7'];
  for(const f of publicFns)assert.equal((source.match(new RegExp('^function '+f+'\\(','gm'))||[]).length,1,f);
});
for(const f of [eur,cir]){
 const fx=fixture(f);const {ctx,pedido}=fx;
 test(f.name+' identifica fornecedor e arquivos pelo mesmo núcleo',()=>{
  const cfg=vm.runInContext('pedConfiguracao_()',ctx);
  assert.equal(cfg.idFornecedor,f.name);assert.equal(cfg.idMontagem,f.montagem);
  assert.equal(cfg.idHistorico,f.historico);assert.equal(cfg.ultimaLinha,f.ultima);
  assert.equal(cfg.idConsolidadoraV3,V3);
 });
 test(f.name+' valida o prefixo comercial da planilha sem código fixo',()=>{
  assert.equal(ctx.pedNumero_(pedido),f.prefix+'-20261116-001');
  assert.throws(()=>ctx.pedNumero_({getRange:()=>({getDisplayValue:()=>`OUTRO-20261116-001`})}),/inválido/);
 });
 test(f.name+' lê snapshot A:J com quantidade e preço corretos',()=>{
  const rows=ctx.pedSnapshot_(pedido);assert.equal(rows.length,1);
  assert.equal(rows[0][1],fx.selected.code);assert.equal(rows[0][4],4);
  assert.equal(rows[0][5],'UN');assert.equal(rows[0][8],fx.selected.price);
 });
 test(f.name+' reserva número exclusivo no dia usando configuração',()=>{
  const proximo=ctx.f132Proximo_('20261116',{usados:{[f.prefix+'-20261116-001']:true,[f.prefix+'-20261115-999']:true}});
  assert.equal(proximo.numero,f.prefix+'-20261116-002');
 });
}
test('IDs podem vir de URLs, sem alterar parâmetros comerciais',()=>{
 const {ctx}=fixture(cir,{'ID histórico pedidos':'https://docs.google.com/spreadsheets/d/'+cir.historico+'/edit'});
 assert.equal(vm.runInContext('pedConfiguracao_()',ctx).idHistorico,cir.historico);
});
test('Montagem diferente da instalada é bloqueada',()=>{
 const {ctx}=fixture(cir,{'ID planilha montagem':'ID_DE_OUTRA_PLANILHA'});
 assert.throws(()=>vm.runInContext('pedConfiguracao_()',ctx),/Configurações inconsistentes/);
});
test('Quantidade I negativa é bloqueada antes de PDF/histórico',()=>{
 const {ctx,pedido}=fixture(cir);
 const old=pedido.getRange.bind(pedido);
 pedido.getRange=(...a)=>(a.length===4 && a[0]===11 && a[1]===9)?{getValues:()=>[[-1]].concat(Array.from({length:a[2]-1},()=>['']))}:old(...a);
 assert.throws(()=>ctx.pedQtdPedida_(pedido),/I11/);
});
test('SKU ausente no Cadastro é bloqueado pelo snapshot',()=>{
 const {ctx,pedido}=fixture(cir);
 const old=pedido.getRange.bind(pedido);
 pedido.getRange=(...a)=>{const r=old(...a);if(a[0]===11&&a[1]===1&&a[3]===18){const getter=r.getDisplayValues.bind(r);r.getDisplayValues=()=>{const all=getter();all[0][16]='CI-INEXISTENTE';return all;}}return r;};
 assert.throws(()=>ctx.pedSnapshot_(pedido),/SKU/);
});
test('SKU sem código interno preserva fallback explícito e rastreável',()=>{
 const {ctx,pedido}=fixture(cir,{},{internal:''});
 assert.equal(ctx.pedSnapshot_(pedido)[0][0],'CI-00172');
});
test('Unidade alterada no pedido é bloqueada antes de salvar',()=>{
 const {ctx,pedido}=fixture(cir);
 const old=pedido.getRange.bind(pedido);
 pedido.getRange=(...a)=>{const r=old(...a);if(a[0]===11 && a[1]===1 && a[3]===18){const getter=r.getDisplayValues.bind(r);r.getDisplayValues=()=>{const all=getter();all[0][9]='CX';return all}}return r};
 assert.throws(()=>ctx.pedSnapshot_(pedido),/divergente/);
});
test('Nenhuma publicação de saldos nem atualização de F/G pelo pacote',()=>{
 assert.match(source,/SALDOS_LIBERADOS:false/);
 assert.doesNotMatch(source,/function atualizarSaldosFabricaTransporte\s*\(/);
 assert.match(source,/getRange\(CONFIG\.PRIMEIRA_LINHA,9,[\s\S]{0,130}\.clearContent\(\)/);
 assert.match(source,/const limpezaContagens=pedLimparContagens_\(ss\)/);
 const {ctx,ss}=fixture(eur);
 assert.equal(ctx.pedLimparContagens_(ss).celulasLimpas,0);
 assert.match(ctx.pedLimparContagens_(ss).avisos[0],/indisponível/);
 assert.doesNotMatch(source,/PERMITIR_PUBLICACAO:true/);
});
test('Diagnóstico F13.7 lê o cadastro único Fornecedores V3',()=>{
 const {ctx}=fixture(eur);
 const row=[eur.cnpj,'EuroRoma',eur.cnpj,'SIM','EUROROMA',eur.montagem,eur.historico,'Pedido','Pedido_','SOMENTE PREPARAÇÃO','SIM',''];
 const found=ctx.pedFonteCadastroV3_(row);
 assert.equal(found.idFonte,'EUROROMA');
 assert.equal(found.montagem,eur.montagem);
 assert.equal(found.historico,eur.historico);
 assert.ok(source.includes("aba(central, 'Fornecedores')"));
});
test('Auditoria usa V3 em Configurações e não endpoint V2',()=>{
 assert.match(source,/function pedConsolidadoraId_\(\)/);
 assert.match(source,/ID Consolidadora V3/);
 assert.doesNotMatch(source,/1-9pBa3H7_83azxxPqPssnzkfn3JY-GXLDCtrwME75iU/);
});
test('Criação do PDF tem proteção contra alterações e reutilização de número',()=>{
 assert.match(source,/function pedPDFConferido_\(/);
 assert.match(source,/provaDepois\.hash!==prova\.hash/);
 assert.match(source,/PDF_JA_EXISTENTE/);
 assert.match(source,/validarNumeroAntesDoPDFF13_2\(\)/);
});
test('Histórico compatível com a V3 mantém A:J, L:M, N:S e não repete número',()=>{
 assert.match(source,/\['COD','COD FORN','PRODUTO','COR','QUANTIDADE','UNIDADE'/);
 assert.match(source,/aba\.getRange\(1,14,1,6\)/);
 assert.match(source,/aba\.getRange\(1,12,comerciais\.length,2\)/);
 assert.match(source,/Pedido já salvo no índice/);
});
test('Um só onOpen e um só gatilho de reserva; menu antigo F11 fora do pacote',()=>{
 assert.equal((source.match(/function onOpen\(/g)||[]).length,1);
 assert.equal((source.match(/function f132AoEditarPedido\(/g)||[]).length,1);
 assert.doesNotMatch(source,/function instalarMenuSaldosF11\(/);
 assert.match(source,/getHandlerFunction\(\) === 'f132AoEditarPedido'/);
});
test('Exportação XLSX protege strings literais com sinal de igual',()=>{
 const {ctx}=fixture(cir);
 const valores=ctx.pedValoresXLSX_([['=1+1','COR',3.5],['','+123','-123']]);
 assert.equal(valores[0][0],"'=1+1");
 assert.equal(valores[0][1],'COR');
 assert.equal(valores[0][2],3.5);
 assert.equal(valores[1][1],'+123');
});
test('PDF silencioso é compatível com emissão combinada e preserva histórico',()=>{
 assert.match(source,/function gerarPDF\(semAlerta\)/);
 assert.match(source,/if \(!semAlerta\) SpreadsheetApp\.getUi\(\)\.alert/);
 assert.match(source,/const pdf=gerarPDF\(true\)/);
 assert.match(source,/const excel=gerarXLSX\(true\)/);
 assert.match(source,/pedPDFConferido_\(pedPastaPDF_/);
});
test('Excel preserva imagens e isola somente a área comercial, sem fórmulas',()=>{
 assert.match(source,/\.makeCopy\('TEMP_XLSX_'/);
 assert.match(source,/SpreadsheetApp\.openById\(arquivoTemporario\.getId\(\)\)/);
 assert.match(source,/temporaria\.getSheetByName\(origem\.getName\(\)\)/);
 assert.match(source,/imagensCopiadas < imagensOriginais/);
 assert.match(source,/destino\.clearContent\(\)/);
 assert.match(source,/\.setValues\(\[dadosLinha\]\)/);
 assert.match(source,/temporaria\.deleteSheet\(s\)/);
 assert.match(source,/\.setTrashed\(true\)/);
 assert.match(source,/const linhas=11\+situa\.itens/);
 assert.match(source,/getRange\(1, 1, linhas, 6\)/);
 assert.doesNotMatch(source,/origem\.copyTo\(temporaria\)/);
});
test('XLSX materializa valores linha a linha sem alterar a aba de origem',()=>{
 const {ctx}=fixture(eur);
 const linhas=13, gravadas=[];
 const dados=Array.from({length:linhas},()=>Array(6).fill(''));
 dados[0][0]='PEDIDO';
 dados[10][0]='=literal';
 dados[10][1]=4;
 const origem={
  getName:()=> 'Pedido PDF',
  getMaxRows:()=>310,getMaxColumns:()=>6,
  getImages:()=>[{}],
  getRange:()=>({
   getValues:()=>dados,
   getDisplayValues:()=>dados.map(r=>r.map(v=>String(v))),
   getMergedRanges:()=>[]
  })
 };
 const copia={
  getImages:()=>[{}],
  setName:()=>{},
  getSheetId:()=>7,
  getMaxRows:()=>linhas,
  getMaxColumns:()=>6,
  getRange:(r,c,rl,cl)=>({
   breakApart:()=>{},clearContent:()=>{},
   setValues:(v)=>gravadas.push({linha:r,valores:v[0]})
  })
 };
 const extra={getSheetId:()=>8}, apagadas=[];
 const temporaria={
  getSheetByName:n=>n==='Pedido PDF'?copia:null,
  getSheets:()=>[copia,extra],
  deleteSheet:s=>apagadas.push(s.getSheetId())
 };
 ctx.SpreadsheetApp.flush=()=>{};
 assert.equal(ctx.pedMontarAbaXLSX_(origem,temporaria,linhas),copia);
 assert.deepEqual(gravadas.map(v=>v.linha),[1,11]);
 assert.equal(gravadas[1].valores[0],"'=literal");
 assert.deepEqual(apagadas,[8]);
 assert.equal(dados[10][0],'=literal');
 copia.getImages=()=>[];
 assert.throws(()=>ctx.pedMontarAbaXLSX_(origem,temporaria,linhas),/logotipo não foi preservado/);
});
test('XLSX tem assinatura, recusa divergência e não altera a condição do histórico',()=>{
 assert.match(source,/PEDIDO_XLSX_V1/);
 assert.match(source,/pedXLSXNaPasta_\(pasta,numero\)/);
 assert.match(source,/XLSX já existente diverge da montagem/);
 assert.match(source,/pedPDFConferido_\(pedPastaPDF_\(ss\),numero,prova\.hash\)/);
});
test('Menu permite exportações PDF e XLSX de modo independente',()=>{
 const onOpenCode=fs.readFileSync(path.join(dir,'04_Menu_Diagnosticos.gs'),'utf8')
   .split('function diagnosticarPedidosUnificados')[0];
 for(const [pdf,xlsx,esperado] of [
   [false,false,[]],
   [true,false,['gerarPDF']],
   [false,true,['gerarXLSX']],
   [true,true,['gerarPDF','gerarXLSX','gerarPDFeXLSX']]
 ]){
  const items=[];
  const menu={
   addItem(label,fn){items.push({label,fn});return this;},
   addSeparator(){items.push({separator:true});return this;},
   addToUi(){items.push({registered:true});return this;}
  };
  vm.runInNewContext('const PED_EXPORTACAO_PDF_HABILITADA='+pdf+';const PED_EXPORTACAO_XLSX_HABILITADA='+xlsx+';\n'+onOpenCode+'\nonOpen();',{
   pedConfiguracao_:()=>({idFornecedor:'CIRCULO',exportarPdf:pdf,exportarXlsx:xlsx}),
   SpreadsheetApp:{getUi:()=>({createMenu:title=>{
    assert.equal(title,'📦 Pedidos CIRCULO');return menu;
   }})}
  });
  assert.deepEqual(items.filter(x=>x.fn&&/^gerar/.test(x.fn)).map(x=>x.fn),
    esperado);
  assert.equal(items.filter(x=>x.registered).length,1);
  assert.equal(items.at(-2).fn,'salvarPedido');
 }
});
test('Perfil de produção exige IDs e pasta autorizados, sem cruzar fornecedores',()=>{
 for(const f of [eur,cir]){
   const {ctx}=fixture(f);
   const cfg=vm.runInContext('pedConfiguracao_()',ctx);
   assert.equal(cfg.idConsolidadoraV3,V3);
   assert.equal(cfg.pastaPdf,f.pasta);
   assert.equal(vm.runInContext('CONFIG.AMBIENTE',ctx),'PRODUCAO');
   assert.equal(vm.runInContext('pedConfiguracao_().exportarPdf',ctx),true);
   assert.equal(vm.runInContext('pedConfiguracao_().exportarXlsx',ctx),true);
 }
 assert.throws(()=>vm.runInContext('pedConfiguracao_()',fixture(cir,{'ID Consolidadora V3':'15E_t21P8x_EBHQD3Qjm7D0aQvElaowhszVTjoee13m0'}).ctx),/PRODUÇÃO ASSISTIDA/);
 assert.throws(()=>vm.runInContext('pedConfiguracao_()',fixture(cir,{'ID histórico pedidos':cir.montagem}).ctx),/Configurações inconsistentes/);
 assert.throws(()=>vm.runInContext('pedConfiguracao_()',fixture(eur,{'Pasta PDF (ID)':''}).ctx),/Pasta PDF/);
});

test('Pedido real não chega ao histórico se o PDF assinado estiver ausente',()=>{
 const fx=fixture(cir),{ctx,ss,pedido}=fx;
 let historicoAberto=false,conferido=false;
 ctx.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})};
 ctx.SpreadsheetApp.openById=()=>{historicoAberto=true;throw Error('Nao deveria abrir historico');};
 ctx.pedPedido_=()=>({ss,pedido});
 ctx.pedNumero_=()=> 'CI-20261116-001';
 ctx.pedValidarReservaF13_4_=()=>{};
 ctx.pedAba_=()=>({});
 ctx.pedAssinaturaPedidoF13_4_=()=>({hash:'hash',itens:1});
 ctx.pedPastaPDF_=()=>({});
 ctx.pedPDFConferido_=()=>{conferido=true;throw Error('Gere o PDF primeiro');};
 assert.throws(()=>ctx.salvarPedido(),/Gere o PDF primeiro/);
 assert.equal(conferido,true);
 assert.equal(historicoAberto,false);
});

console.log('\nTESTES UNIFICADOS: '+tests+' APROVADOS');
