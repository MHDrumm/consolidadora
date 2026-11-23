'use strict';
/**
 * Testes locais do modulo 07 (SEM acessar Google Drive).
 * Rodar: node --test testes/arquivamento_xml_mensal.test.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'pacote', '07_Arquivamento_XML_Mensal_OPCIONAL.gs'), 'utf8');

function fixture(opts={}) {
  const {anoDuplicado=false,importado=true,ativo=false,jaNoDestino=false,
    destinoDivergente=false,destinoMisto=false,nomeDiferente=false,
    jaEmDuplicados=false,competenciaAtual='2026-11',producao=false,
    dadosDeTeste=false,simulado=false}=opts;
  const events={movidos:0,pastasCriadas:0,logs:[],ultimoDestino:null};
  const iter=items=>{let i=0;return{hasNext:()=>i<items.length,next:()=>items[i++]};};
  const parent=id=>({getId:()=>id});
  const blobOf=txt=>({getDataAsString:()=>txt,
    getBytes:()=>Array.from(Buffer.from(txt,'utf8'))});
  let atual='ENTRY';
  const file={getId:()=> 'FILE1',getName:()=> 'EXEMPLO.xml',
    getBlob:()=>blobOf('EXEMPLO.xml'),
    getLastUpdated:()=>new Date('2026-11-01T12:00:00Z'),
    getParents:()=>iter([parent(atual)]),
    moveTo:destino=>{
      events.movidos++;atual=destino.getId();
      events.ultimoDestino=destino.getId();destino._files.push(file);
    }};
  const destinoIgual={getId:()=> 'IGUAL',
    getName:()=> nomeDiferente?'OUTRO_NOME.xml':'EXEMPLO.xml',
    getBlob:()=>blobOf('EXEMPLO.xml')};
  const destinoOutro={getId:()=> 'DIVERGENTE',
    getName:()=> 'EXEMPLO.xml',
    getBlob:()=>blobOf('<xml>conteudo divergente</xml>')};
  const historicos=destinoMisto?[destinoIgual,destinoOutro]:
    jaNoDestino?[destinoDivergente?destinoOutro:destinoIgual]:[];
  const children=new Map();
  const dir=(name,id,files=[])=>{
    const obj={_files:files,
      getName:()=>name,getId:()=>id,
      getFiles:()=>iter(files.filter(v=>v!==file||atual===id)),
      getFilesByName:n=>iter(files.filter(v=>v.getName()===n)),
      getFoldersByName:n=>iter((children.get(id)||[]).filter(v=>v.getName()===n)),
      createFolder:n=>{
        const novos=children.get(id)||[];
        const novoId= id==='ROOT'&&n==='Duplicados'?'DUP_ROOT':
          id==='DUP_ROOT'&&n==='2026'?'DUP_YEAR':
          id==='DUP_YEAR'&&n==='10 - Outubro'?'DUP_MONTH':
          'CREATED_'+id+'_'+n;
        const novo=dir(n,novoId);
        children.set(id,novos.concat([novo]));
        events.pastasCriadas++;
        return novo;
      }};
    return obj;
  };
  const month=dir('10 - Outubro','MONTH',historicos);
  const year=dir('2026','YEAR');
  children.set('YEAR',[month]);
  const root=dir('XML Recebidos','ROOT');
  children.set('ROOT',anoDuplicado?[year,year]:[year]);
  if(jaEmDuplicados){
    const dupRoot=dir('Duplicados','DUP_ROOT');
    const dupYear=dir('2026','DUP_YEAR');
    const dupMonth=dir('10 - Outubro','DUP_MONTH',[destinoIgual]);
    children.set('DUP_ROOT',[dupYear]);
    children.set('DUP_YEAR',[dupMonth]);
    children.set('ROOT',(children.get('ROOT')||[]).concat([dupRoot]));
  }
  const entrada=dir('Entrada','ENTRY',[file]);
  entrada.getParents=()=>iter([parent('ROOT')]);
  const drive={getFolderById:id=>id==='ROOT'?root:id==='ENTRY'?entrada:null,
    getFileById:()=>file};
  const code=source
    .replace(/HABILITADO: (?:true|false), \/\//,'HABILITADO: '+ativo+', //')
    .replace("RAIZ_ID: '19bTKlyYiWpedZvyq4ufA4Ou1-BZpNPck'",
      "RAIZ_ID: 'ROOT'")
    .replace("ENTRADA_ID: '1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF'",
      "ENTRADA_ID: 'ENTRY'");
  assert.notEqual(code,source,'Substituicao das flags e IDs da fixture falhou');
  const ambiente=producao?'PRODUCAO':'TESTE';
  const ctx={
    CE_ISOLAMENTO:{LAB_PLANILHA:'LAB',PRODUCAO_ASSISTIDA_PLANILHA:'PROD'},
    CE_CONFIG:{AMBIENTE:ambiente,PLANILHA_ID:producao?'PROD':'LAB',
      PERFIL_INSTALACAO:producao?'PRODUCAO_ASSISTIDA':'LAB',
      PASTA_XML_ID:'ENTRY',PUBLICAR_SALDOS:false,ENVIAR_FINANCEIRO:false},
    DriveApp:drive,Utilities:{
      DigestAlgorithm:{SHA_256:'SHA_256'},
      formatDate:(d,tz,format)=>format==='yyyy-MM'?competenciaAtual:'1',
      computeDigest:(alg,bytes)=>{
        assert.equal(alg,'SHA_256');
        return Array.from(crypto.createHash('sha256').update(Buffer.from(bytes)).digest());
      }},
    ceLock_:fn=>fn(),ceContexto_:()=>({nfs:{idx:new Map(importado?[
      ['CHAVE',{chave:'CHAVE',arquivo:'EXEMPLO.xml',hash:'HNF',status:'meta'}]]:[])}}),
    ceLerXml_:()=>({nf:{chave:'CHAVE',hash:'HNF',data:'2026-10-28'},docHash:'DOC',simulado}),
    ceMeta_:()=>({registro:{tipo:'NF',ambiente,dadosDeTeste,xml:{estado:'CONCLUIDO',hash:'DOC'}}}),
    ceHash_:x=>JSON.stringify(x),ceAssert_:(ok,msg)=>{if(!ok)throw Error(msg);},
    Logger:{log:msg=>events.logs.push(String(msg))},ScriptApp:{getProjectTriggers:()=>[]}
  };
  vm.runInNewContext(code+
    '\nthis.api={previaArquivamentoXmlMensalV3,confirmarArquivamentoXmlMensalV3,ceArqXmlChaveNfeTexto_,ceArqXmlCompararDestino_};',ctx);
  return {api:ctx.api,events,month,root,drive};
}

test('previsualizar nao cria pastas nem move XMLs',()=>{
  const x=fixture(),p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.aptos,1);
  assert.equal(x.events.movidos,0);
  assert.equal(x.events.pastasCriadas,0);
});
test('desabilitado impede movimentacao ate com token valido',()=>{
  const x=fixture(),p=x.api.previaArquivamentoXmlMensalV3();
  assert.throws(()=>x.api.confirmarArquivamentoXmlMensalV3({
    confirmado:true,token:p.token}),/desligado/);
  assert.equal(x.events.movidos,0);
});
test('ano duplicado bloqueia o arquivo',()=>{
  const x=fixture({anoDuplicado:true,ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.aptos,0);
  assert.equal(p.analises[0].situacao,'BLOQUEADO');
});
test('XML que ainda nao consta no livro fiscal nao move',()=>{
  const x=fixture({importado:false,ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.aptos,0);
  assert.equal(p.analises[0].situacao,'AGUARDANDO_IMPORTACAO');
});
test('nome ja existente no destino bloqueia',()=>{
  const x=fixture({jaNoDestino:true,ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.analises[0].situacao,'DUPLICADO_IDENTICO');
  assert.equal(p.analises[0].identicos,1);
  assert.equal(p.analises[0].divergentes,0);
  assert.equal(x.events.movidos,0);
});
test('competencia do mes em aberto nao move',()=>{
  const x=fixture({competenciaAtual:'2026-10',ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.analises[0].situacao,'MES_ABERTO');
});
test('XML apto move uma unica vez com confirmacao explicita',()=>{
  const x=fixture({ativo:true}),p=x.api.previaArquivamentoXmlMensalV3();
  const done=x.api.confirmarArquivamentoXmlMensalV3({confirmado:true,token:p.token});
  assert.equal(done.quantidade,1);
  assert.equal(x.events.movidos,1);
});

test('previa escreve resumo e detalhe por arquivo no registro sem alterar Drive',()=>{
  const x=fixture();
  const plano=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(x.events.logs.length,2);
  const resumo=JSON.parse(x.events.logs[0]);
  const arquivo=JSON.parse(x.events.logs[1]);
  assert.equal(resumo.etapa,'PREVIA_ARQUIVAMENTO_XML_MENSAL_V3');
  assert.equal(resumo.porSituacao.APTO,1);
  assert.equal(resumo.planejados,1);
  assert.equal(resumo.arquivosMovidos,0);
  assert.equal(resumo.dadosAlterados,0);
  assert.equal(resumo.token,plano.token);
  assert.equal(arquivo.arquivo,'EXEMPLO.xml');
  assert.equal(arquivo.situacao,'APTO');
  assert.equal(arquivo.destino,'2026/10 - Outubro');
  assert.match(arquivo.sha256,/^[0-9a-f]{64}$/);
  assert.equal(resumo.duplicadosIdenticos,0);
  assert.equal(resumo.conflitosConteudo,0);
  assert.equal(x.events.movidos,0);
  assert.equal(x.events.pastasCriadas,0);
});

test('destino com mesmo nome e bytes diferentes gera CONFLITO_CONTEUDO',()=>{
  const x=fixture({jaNoDestino:true,destinoDivergente:true,ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.aptos,0);
  assert.equal(p.analises[0].situacao,'CONFLITO_CONTEUDO');
  assert.equal(p.analises[0].identicos,0);
  assert.equal(p.analises[0].divergentes,1);
  const resumo=JSON.parse(x.events.logs[0]);
  assert.equal(resumo.conflitosConteudo,1);
  assert.equal(x.events.movidos,0);
});
test('destino com arquivos iguais e divergentes prevalece CONFLITO_CONTEUDO',()=>{
  const x=fixture({destinoMisto:true,ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.analises[0].situacao,'CONFLITO_CONTEUDO');
  assert.equal(p.analises[0].copiasDestino,2);
  assert.equal(p.analises[0].identicos,1);
  assert.equal(p.analises[0].divergentes,1);
});
test('relatorio mensal arquiva copia identica em Duplicados sem excluir original',()=>{
  const x=fixture({jaNoDestino:true,ativo:true});
  const plano=x.api.previaArquivamentoXmlMensalV3();
  const r=x.api.confirmarArquivamentoXmlMensalV3({
    confirmado:true,token:plano.token});
  assert.equal(r.quantidade,1);
  assert.equal(r.relatorio.duplicadosMovidos,1);
  assert.equal(r.relatorio.duplicadosIdenticos,1);
  assert.equal(r.relatorio.pendentesNaEntradaInspecionados,0);
  assert.equal(r.relatorio.arquivosExcluidos,0);
  assert.equal(x.events.movidos,1);
  assert.equal(x.events.pastasCriadas,3);
  assert.equal(x.events.ultimoDestino,'DUP_MONTH');
  const logs=x.events.logs.map(t=>JSON.parse(t));
  assert.ok(logs.some(l=>l.etapa==='RELATORIO_ARQUIVAMENTO_XML_MENSAL_V3'));
});
test('relatorio mensal contabiliza movimentacao e nenhuma exclusao',()=>{
  const x=fixture({ativo:true});
  const plano=x.api.previaArquivamentoXmlMensalV3();
  const r=x.api.confirmarArquivamentoXmlMensalV3({
    confirmado:true,token:plano.token});
  assert.equal(r.quantidade,1);
  assert.equal(r.relatorio.arquivosMovidos,1);
  assert.equal(r.relatorio.pendentesNaEntradaInspecionados,0);
  assert.equal(r.relatorio.arquivosExcluidos,0);
  assert.equal(r.movidos[0].sha256,plano.lote[0].sha256);
  assert.equal(x.events.movidos,1);
});
test('SHA-256 original compare apenas bytes exatos',()=>{
  const x=fixture({jaNoDestino:true,ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  const esperado=crypto.createHash('sha256').update('EXEMPLO.xml','utf8').digest('hex');
  assert.equal(p.analises[0].sha256,esperado);
  assert.equal(p.analises[0].situacao,'DUPLICADO_IDENTICO');
});

test('mesma NF com nome diferente e bytes iguais vai a Duplicados',()=>{
  const x=fixture({jaNoDestino:true,nomeDiferente:true,ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.aptos,0);
  assert.equal(p.duplicadosParaArquivar,1);
  assert.equal(p.analises[0].situacao,'DUPLICADO_IDENTICO');
  assert.equal(p.analises[0].nomeDiferente,true);
  assert.equal(p.analises[0].destino,'Duplicados/2026/10 - Outubro');
  const r=x.api.confirmarArquivamentoXmlMensalV3({confirmado:true,token:p.token});
  assert.equal(r.quantidade,1);
  assert.equal(r.movidos[0].tipo,'DUPLICADO_ARQUIVADO');
  assert.equal(x.events.ultimoDestino,'DUP_MONTH');
  assert.equal(x.month._files.length,1);
});
test('duplicado ja na pasta Duplicados nao e movido outra vez',()=>{
  const x=fixture({jaNoDestino:true,jaEmDuplicados:true,ativo:true});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.planejados,0);
  assert.equal(p.analises[0].situacao,'BLOQUEADO_DUPLICADOS');
  assert.equal(x.events.movidos,0);
});
test('SHA idêntico e nome distinto identifica mesmo documento sem apagar',()=>{
  const x=fixture({jaNoDestino:true,nomeDiferente:true,ativo:false});
  const p=x.api.previaArquivamentoXmlMensalV3();
  assert.equal(p.analises[0].copiasDestino,1);
  assert.equal(p.analises[0].identicos,1);
  assert.equal(p.analises[0].divergentes,0);
  assert.equal(x.events.pastasCriadas,0);
  assert.equal(x.events.movidos,0);
});
test('chave NF-e igual com bytes divergentes bloqueia nome diferente',()=>{
  const chave='42261084043009000170550010024250431863474486';
  const a='<nfeProc><NFe><infNFe Id="NFe'+chave+'"></infNFe></NFe></nfeProc>';
  const b='<nfeProc><NFe><infNFe Id="NFe'+chave+'">mudou</infNFe></NFe></nfeProc>';
  const x=fixture();
  const blob=txt=>({getDataAsString:()=>txt,getBytes:()=>Array.from(Buffer.from(txt))});
  const outro={getName:()=> 'OUTRO.xml',getId:()=> 'ID2',getBlob:()=>blob(b)};
  x.month._files.push(outro);
  const sha=crypto.createHash('sha256').update(a).digest('hex');
  const r=x.api.ceArqXmlCompararDestino_(x.month,'ORIGINAL.xml',sha,chave,new Map());
  assert.equal(r.situacao,'CONFLITO_CONTEUDO');
  assert.equal(r.divergentes,1);
});

test('produção arquiva somente XML oficial com importação oficial concluída',()=>{
  const oficial=fixture({producao:true,ativo:true});
  const plano=oficial.api.previaArquivamentoXmlMensalV3();
  assert.equal(plano.dadosDeTeste,false);
  assert.equal(plano.aptos,1);
  assert.equal(oficial.api.confirmarArquivamentoXmlMensalV3({confirmado:true,token:plano.token}).movidos.length,1);
  for(const flags of [{dadosDeTeste:true},{simulado:true},{importado:false}]){
    const x=fixture({producao:true,ativo:true,...flags});
    const p=x.api.previaArquivamentoXmlMensalV3();
    assert.equal(p.aptos,0);
    assert.equal(x.events.movidos,0);
  }
});
