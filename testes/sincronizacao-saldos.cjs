const assert=require('node:assert/strict');
const {ctx,c,destino,pedido,conf}=require('./fixture-saldos');
let checks=0;
function test(name,fn){fn();checks++;console.log('OK '+name);}
function expectReject(fn,substr){
 try {
   const resultado=fn();
   assert.equal(resultado.resultado,'BLOQUEADO');
   assert(resultado.bloqueados.some(x=>x.motivo.includes(substr)),JSON.stringify(resultado));
 } catch(e) {
   if(e instanceof assert.AssertionError)throw e;
   assert(e.message.includes(substr),e.message);
 }
}
test('Origem com dois SKUs cobertos',()=>{let plan=ctx.ceSaldosLabPlano_(c,destino);assert.strictEqual(plan.plano.prontos,2);assert.strictEqual(plan.plano.total,300);});
test('Primeira sincronizacao adota marcadores de teste existentes',()=>{pedido.rows[10][5]=0;let a=ctx.ceSaldosLabExecutar_(c,'PAINEL');assert.strictEqual(a.linhasAtualizadas,2);assert.strictEqual(a.fornecedores[0].cobertos,2);assert.strictEqual(pedido.rows[10][5],3);assert.strictEqual(pedido.rows[202][5],0);});
test('Os dois SKUs recebem marcador próprio',()=>{assert(pedido.notes[10][5].startsWith('CEV3|SALDOS_LAB|'));assert(pedido.notes[202][6].startsWith('CEV3|SALDOS_LAB|'));});
test('Idempotencia, segunda sincronizacao nao reescreve F/G',()=>{assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'GATILHO_F135').linhasAtualizadas,0);});
test('298 produtos sem cobertura continuam vazios',()=>{for(let i=0;i<300;i++)if(i!==0&&i!==192){assert.strictEqual(pedido.rows[10+i][5],'');assert.strictEqual(pedido.rows[10+i][6],'');}});
test('Atualizacao real de fabrica quando muda o pedido',()=>{ctx.saldos[0].fabrica=2;assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'GATILHO_F135').linhasAtualizadas,1);assert.strictEqual(pedido.rows[10][5],2);});
test('Atualizacao real de transporte',()=>{ctx.saldos[0].transporte=2;assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'GATILHO_F135').linhasAtualizadas,1);assert.strictEqual(pedido.rows[10][6],2);});
test('Sincronização restaura os dois saldos após edição manual',()=>{
  pedido.rows[10][5]=25;
  pedido.rows[10][6]='';
  assert.equal(ctx.ceSaldosLabExecutar_(c,'PAINEL').linhasAtualizadas,1);
  assert.deepEqual(pedido.rows[10].slice(5,7),[2,2]);
  assert.equal(ctx.ceSaldosLabExecutar_(c,'GATILHO_F135').linhasAtualizadas,0);
});
test('Codigo de fornecedor alterado e bloqueado',()=>{pedido.rows[10][0]='XYZ';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'divergencias');pedido.rows[10][0]='120/100';});
test('CNPJ invalido e bloqueado',()=>{conf.rows[3][1]='99999999999999';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'CNPJ da montagem');conf.rows[3][1]='07182774000120';});
test('Historico da montagem alterado e bloqueado',()=>{conf.rows[6][1]='ID ERRADO';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'Historico da montagem');conf.rows[6][1]='1NgD6YhE3F3IADNzN3Ruv5O9DPajw8CELMDsfFYbXFAY';});
test('Montagem configurada fora da whitelist bloqueada',()=>{const old=c.fontes.lista[0].montagem;c.fontes.lista[0].montagem='OUTRO';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'diverge de Fornecedores');c.fontes.lista[0].montagem=old;});
test('Publicacao externa habilitada bloqueia a rotina',()=>{ctx.CE_CONFIG.PUBLICAR_SALDOS=true;expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'Publicação comercial');ctx.CE_CONFIG.PUBLICAR_SALDOS=false;});
test('Arquivo de origem errado bloqueado',()=>{const old=c.ss;c.ss={getId:()=> 'OUTRA CONSOLIDADORA'};expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'origem V3');c.ss=old;});
test('Conserva valores manuais sem cobertura',()=>{pedido.rows[30][5]=13;assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'PAINEL').linhasAtualizadas,0);assert.strictEqual(pedido.rows[30][5],13);pedido.rows[30][5]='';});
test('Remover cobertura limpa apenas saldos gerenciados',()=>{ctx.saldos=ctx.saldos.slice(1);assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'PAINEL').linhasAtualizadas,1);assert.strictEqual(pedido.rows[10][5],'');assert.strictEqual(pedido.rows[10][6],'');assert.strictEqual(pedido.rows[202][5],0);});
test('Sem qualquer cobertura aborta sem escrever',()=>{ctx.saldos=[];expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'Nenhum SKU');ctx.saldos=[{cnpj:'07182774000120',codigo:'800/1000',unidade:'UN',fabrica:0,transporte:0}];});
test('Repeticao depois da baixa nao causa atualizacoes',()=>{assert.strictEqual(ctx.ceSaldosLabExecutar_(c,'PAINEL').linhasAtualizadas,0);});
test('Marcador adulterado bloqueia',()=>{pedido.notes[202][5]='CEV3|SALDOS_LAB|V1|ER-0193|F|BAD';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'corrompido');pedido.notes[202][5]='CEV3|SALDOS_LAB|V1|ER-0193|F|0';});
test('Formula em F/G bloqueia',()=>{pedido.formulas[202][5]='=123';expectReject(()=>ctx.ceSaldosLabExecutar_(c,'PAINEL'),'Formula inserida');pedido.formulas[202][5]='';});
console.log(`TESTES APROVADOS: ${checks}`);

test('Retoma uma interrupção depois de gravar F/G mesmo com edição manual',()=>{
  const {ctx,c,destino,pedido}=require('./fixture-saldos');
  const linha=10;
  pedido.rows[linha][5]=3;
  pedido.rows[linha][6]=0;
  pedido.notes[linha][5]=ctx.ceSaldosLabNota_('ER-0001','F',3,'LAB');
  pedido.notes[linha][6]=ctx.ceSaldosLabNota_('ER-0001','G',0,'LAB');
  ctx.saldos=[{cnpj:destino.cnpj,codigo:'120/100',unidade:'UN',fabrica:2,transporte:1}];
  const preparar=()=>{
    const p=ctx.ceSaldosLabPlano_(c,destino);
    return {ctx:p,tarefas:ctx.ceSaldosLabAlteracoes_(p)};
  };
  const flush=ctx.SpreadsheetApp.flush;
  let chamadas=0;
  ctx.SpreadsheetApp.flush=()=>{if(++chamadas===2)throw Error('falha após valores');};
  try {
    assert.throws(()=>ctx.ceSaldosLabAplicar_(preparar(),'PAINEL'),/falha após valores/);
  } finally {ctx.SpreadsheetApp.flush=flush;}
  assert.deepEqual(pedido.rows[linha].slice(5,7),[2,1]);
  assert.equal(ctx.ceSaldosLabLerNota_(pedido.notes[linha][5]).pendente,true);
  pedido.rows[linha][5]=99;
  ctx.ceSaldosLabAplicar_(preparar(),'PAINEL');
  assert.equal(pedido.rows[linha][5],2);
  assert.equal(ctx.ceSaldosLabLerNota_(pedido.notes[linha][5]).numero,2);
  assert.equal(ctx.ceSaldosLabLerNota_(pedido.notes[linha][6]).numero,1);
  assert.equal(preparar().tarefas.alteracoes.length,0);
});
