'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'06_Atualizar_Montagem_Ativos.gs'),'utf8');
const menu=fs.readFileSync(path.join(__dirname,'04_Menu_Diagnosticos.gs'),'utf8');
const c=vm.createContext({});
vm.runInContext(source,c,{filename:'06_Atualizar_Montagem_Ativos.gs'});
const header=['SKU','CÓD INTERNO','CÓD FORNECEDOR','PRODUTO','FAMÍLIA',
  'CÓD COR','NOME DA COR','UN/PACOTE','UNIDADE','ESTOQUE MÍN',
  'ESTOQUE MÁX','PREÇO UNIT. (R$)','ATIVO'];
const row=(sku,ativo,familia='Agulhas')=>[sku,'2635','283231.0022','AG BORDADO',
  familia,'22','Branco','','UN','','','',''+ativo];

test('mantem apenas SKUs ativos na ordem do Cadastro e conta inativos',()=>{
  const r=c.pedMontagemCatalogoAtivo_([header,row('CI-1','SIM'),row('CI-2','NÃO'),row('CI-3','SIM')]);
  assert.deepEqual(Array.from(r.ativos,x=>x.sku),['CI-1','CI-3']);
  assert.equal(r.total,3);assert.equal(r.inativos,1);
});
test('rejeita ativo sem SKU e SKU ativo repetido',()=>{
  assert.throws(()=>c.pedMontagemCatalogoAtivo_([header,row('','SIM')]),/sem SKU/);
  assert.throws(()=>c.pedMontagemCatalogoAtivo_([header,row('CI-1','SIM'),row('CI-1','SIM')]),/duplicado/);
});
test('rejeita cabeçalho divergente e cadastro ativo sem campos essenciais',()=>{
  const wrong=header.slice();wrong[12]='NOME';
  assert.throws(()=>c.pedMontagemCatalogoAtivo_([wrong,row('CI-1','SIM')]),/Cabecalho/);
  const incomplete=row('CI-1','SIM');incomplete[8]='';
  assert.throws(()=>c.pedMontagemCatalogoAtivo_([header,incomplete]),/incompleto/);
});
test('formula de contagem Circulo usa familia e SKU sem misturar familias',()=>{
  const f=c.pedMontagemFormulaCirculoR1C1_("Mais Bebe",1000);
  assert.match(f,/'Mais Bebe'!R3C5:R1000C5/);
  assert.match(f,/'Mais Bebe'!R3C6:R1000C6/);
  assert.match(f,/MATCH\(RC17/);
  assert.match(c.pedMontagemFormulaCirculoR1C1_("O'Reilly",99),/'O''Reilly'!/);
});
function dadosH(){
  const formulas=Array.from({length:4},()=>Array(18).fill(''));
  const valores=Array.from({length:4},()=>Array(18).fill(''));
  for(const i of [0,2]){
    for(const col of [0,1,2,3,7,9,10,11,12,13,14,15,17])
      formulas[i][col]='=FORMULA_'+col;
  }
  formulas[0][7]='=SUGERIDO_UN';
  formulas[2][7]='=SUGERIDO_PT_ROUNDUP';
  valores[0][17]='Agulhas';valores[0][9]='UN';
  valores[2][17]='Olho Amigurumi';valores[2][9]='PT';
  return {formulas,valores,skus:[['SKU-UN'],[''],['SKU-PT'],['']]};
}
test('move todas formulas pelo SKU e preserva regra especial ROUNDUP para pacotes',()=>{
  const p=dadosH();
  const ativos=[{sku:'SKU-PT',familia:'Olho Amigurumi',unidade:'PT'},
    {sku:'SKU-UN',familia:'Agulhas',unidade:'UN'}];
  const got=c.pedMontagemFormulasApoio_({idFornecedor:'CIRCULO'},ativos,
    {'SKU-UN':0,'SKU-PT':2},p.formulas,p.valores,p.skus);
  assert.equal(got[7][0][0],'=SUGERIDO_PT_ROUNDUP');
  assert.equal(got[7][1][0],'=SUGERIDO_UN');
  assert.equal(got[0].length,2);
  assert.equal(got[17].length,2);
});
test('novo SKU so herda H se modelo da familia e unidade for unico',()=>{
  const p=dadosH(),novos=[{sku:'SKU-NOVO',familia:'Agulhas',unidade:'UN'}];
  const got=c.pedMontagemFormulasApoio_({idFornecedor:'CIRCULO'},novos,
    {},p.formulas,p.valores,p.skus);
  assert.equal(got[7][0][0],'=SUGERIDO_UN');
  const bad=dadosH();
  bad.formulas[3][7]='=OUTRA_REGRA';
  bad.valores[3][17]='Agulhas';bad.valores[3][9]='UN';
  bad.skus[3]=['SKU-OUTRO'];
  assert.throws(()=>c.pedMontagemFormulasApoio_({idFornecedor:'CIRCULO'},novos,
    {},bad.formulas,bad.valores,bad.skus),/Sem formula H confiavel/);
});
test('EuroRoma exige modelo H confiavel, sem introduzir regras genéricas de outro fornecedor',()=>{
  const p=dadosH(),novos=[{sku:'SKU-NOVO',familia:'Outra',unidade:'UN'}];
  assert.throws(()=>c.pedMontagemFormulasApoio_({idFornecedor:'EUROROMA'},novos,
    {},p.formulas,p.valores,p.skus),/Sem formula H confiavel/);
});
test('menu expõe ação manual e o módulo não cria gatilhos nem toca a Consolidadora',()=>{
  assert.match(menu,/addItem\('Atualizar montagem com ativos do Cadastro','pedAtualizarMontagemAtivos'\)/);
  assert.doesNotMatch(source,/newTrigger\s*\(/);
  assert.doesNotMatch(source,/openById\s*\(/);
});
