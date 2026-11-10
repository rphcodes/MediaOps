import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const temp = mkdtempSync(join(tmpdir(),'mediaops-store-'));
process.env.MEDIAOPS_STORAGE = temp;
const {Store} = await import('../mediaops/store.mjs');
const {importMetrics, metrics} = await import('../mediaops/metrics.mjs');
const {importProducts,products} = await import('../mediaops/catalog.mjs');
const {stageCommercial,stageGoogleSheet,commercialBatch,applyCommercial} = await import('../mediaops/commercial.mjs');
after(() => rmSync(temp,{recursive:true,force:true}));

function draft(store, workspace='acheiumimo',mode='editorial') {
  const job = store.create(workspace,{title:'Material de teste', fact:'Exibe três divisões.',
    context:'Demonstração controlada.',source:'https://example.com/fonte',sourceDate:'2026-11-10',variant:'única',mode});
  store.attach(job.id,1,{id:job.id,file:'fixture.png',name:'Fixture',source:'fixture local',
    rights:mode === 'internal' ? 'teste' : 'própria',info:{image:true}});
  return job.id;
}
test('catálogo preserva identificador e escopo por workspace em importações repetidas', () => {
  const store = new Store();
  try {
    const csv = 'produto_id,nome,marca,fonte_ref\nX-001,"Produto, teste",Marca,fonte\n';
    assert.equal(importProducts(store,'acheiumimo','Banco CSV',csv).inserted,1);
    assert.equal(importProducts(store,'acheiumimo','Banco CSV',csv.replace('Produto','Outro')).existing,1);
    assert.equal(products(store,'acheiumimo')[0].nome,'Produto, teste');
    assert.throws(() => importProducts(store,'corte-politico','Banco CSV',csv),/perfil/);
    const other = store.saveWorkspace({name:'Outra loja',profile:'produto'});
    assert.deepEqual(products(store,other.id),[]);
    assert.throws(() => importProducts(store,other.id,'Banco CSV',csv+'X-001,Duplicado\n'),/repetido/);
    assert.deepEqual(products(store,other.id),[]);
  } finally {store.db.close();}
});
const destination = {platform:'Shopee',account:'fixture'};
test('staging comercial detecta conflitos e reavalia no momento da importação', () => {
  const store = new Store();
  try {
    const csv = 'observacao_id,oferta_id,preco\nobs-1,of-1,10\n';
    const first = stageCommercial(store,'acheiumimo','ofertas','fixture',csv);
    const concurrent = stageCommercial(store,'acheiumimo','ofertas','fixture',csv.replace(',10',',20'));
    assert.equal(first.rows[0].status,'NOVO');
    assert.equal(store.one('SELECT count(*) AS count FROM commercial_records').count,0);
    assert.equal(applyCommercial(store,'acheiumimo',first.id).inserted,1);
    const review = commercialBatch(store,'acheiumimo',concurrent.id);
    assert.equal(review.rows[0].status,'CONFLITO');
    assert.deepEqual(review.rows[0].changes,[{field:'preco',before:'10',after:'20'}]);
    assert.equal(applyCommercial(store,'acheiumimo',concurrent.id).conflicts,1);
    assert.throws(() => applyCommercial(store,'acheiumimo',concurrent.id),/concluído/);
    assert.equal(JSON.parse(store.one('SELECT data FROM commercial_records').data).preco,'10');
    assert.throws(() => commercialBatch(store,'corte-politico',first.id),/perfil/);
    assert.throws(() => stageCommercial(store,'acheiumimo','links','fixture','link_id\nx\nx\n'),/repetido/);
  } finally {store.db.close();}
});
test('Google Sheets usa API oficial e prepara dados sem gravar registros comerciais', async () => {
  const store = new Store();
  try {
    const transport = async (url,options) => {
      assert.match(url,/^https:\/\/sheets\.googleapis\.com\/v4\/spreadsheets\//);
      assert.equal(options.headers.Authorization,'Bearer token-ficticio');
      if (url.includes('?fields=')) return Response.json({sheets:[{properties:{title:'Links',gridProperties:{rowCount:200,columnCount:26}}}]});
      assert.match(url,/A1%3AZ200/);
      return Response.json({values:[['link_id','oferta_id','observacoes'],['fixture-link','of-1','valor, com vírgula']]});
    };
    const result = await stageGoogleSheet(store,'acheiumimo','links','12345678901234567890','token-ficticio',transport);
    assert.equal(result.rows[0].data.observacoes,'valor, com vírgula');
    assert.equal(result.rows[0].status,'NOVO');
    await assert.rejects(stageGoogleSheet(store,'acheiumimo','links','../../../teste','token-ficticio',transport),/ID da planilha/);
  } finally {store.db.close();}
});
const due = () => new Date(Date.now()+20_000).toISOString();
const report = (id,value='12') => 'schedule_id,metric,start,end,source,value,limitation\n'+id+
  ',views,2026-11-09,2026-11-10,"Relatório, teste",'+value+',"Contagem ""fixture"""\n';

test('aprovação, idempotência, persistência, reconciliação e CSV', () => {
  let store = new Store();
  try {
    assert.ok(store.workspaces().some(workspace => workspace.id === 'corte-politico'));
    const id = draft(store);
    assert.throws(() => store.schedule(id,{...destination,version:1,due:due()},'hash'),/Aprovação/);
    store.queue(id,1);
    const claim = store.claim();
    assert.equal(claim.state,'PRODUCAO');
    assert.equal(store.claim(),null);
    store.finish(claim,{decode:'ok'});
    store.review(id,{version:1,decision:'approve',checked:true,destinations:[destination]},'hash');
    const data = {...destination,version:1,due:due()};
    assert.throws(() => store.schedule(id,data,'outro'),/arquivo alterado/);
    assert.throws(() => store.schedule(id,{...data,account:'outro'},'hash'),/Destino/);
    const scheduled = store.schedule(id,data,'hash');
    assert.equal(store.schedule(id,data,'hash').id,scheduled.id);
    store.db.close();
    store = new Store();
    assert.equal(store.calendar()[0].state,'AGENDADO');
    assert.throws(() => store.scheduleAction(scheduled.id,{action:'record'},'hash'),/Aguarde/);
    store.run('UPDATE schedules SET due=? WHERE id=?','2025-01-01T00:00:00.000Z',scheduled.id);
    store.due();
    store.due();
    assert.equal(store.calendar()[0].state,'PRONTO_MANUAL');
    assert.throws(() => store.scheduleAction(scheduled.id,{action:'record'},'outro'),/alterado/);
    store.scheduleAction(scheduled.id,{action:'record',remoteId:'fixture-01',evidence:'https://example.com/post'},'hash');
    assert.throws(() => store.scheduleAction(scheduled.id,{action:'record'},'hash'),/indisponível/);
    assert.equal(store.job(id).state,'PUBLICADO');
    assert.throws(() => importMetrics(store,report(scheduled.id),'corte-politico'),/workspace/);
    assert.throws(() => importMetrics(store,report(scheduled.id,'abc'),'acheiumimo'),/Valor/);
    importMetrics(store,report(scheduled.id),'acheiumimo');
    importMetrics(store,report(scheduled.id,'14'),'acheiumimo');
    assert.equal(metrics(store,'acheiumimo').length,1);
    assert.equal(metrics(store,'acheiumimo')[0].value,14);
    assert.equal(metrics(store,'acheiumimo')[0].source,'Relatório, teste');
    assert.equal(metrics(store,'corte-politico').length,0);
  } finally {store.db.close();}
});
test('revisão nova cancela a agenda e exige aprovação nova', () => {
  const store = new Store();
  try {
    const id = draft(store,'corte-politico');
    store.queue(id,1);
    store.finish(store.claim(),{decode:'ok'});
    store.review(id,{version:1,decision:'approve',checked:true,destinations:[destination]},'hash');
    const row = store.schedule(id,{...destination,version:1,due:due()},'hash');
    store.revise(id,{version:1,fact:'Contexto atualizado.'});
    assert.equal(store.job(id).version,2);
    assert.equal(store.one('SELECT state FROM schedules WHERE id=?',row.id).state,'CANCELADO');
    assert.throws(() => store.schedule(id,{...destination,version:2,due:due()},'hash'),/Aprovação/);
    assert.throws(() => store.queue(id,1),/versão/);
  } finally {store.db.close();}
});
test('recuperação limitada e piloto interno sem destino', () => {
  const store = new Store();
  try {
    const id = draft(store,'acheiumimo','internal');
    store.queue(id,1);
    store.claim();
    store.recover();
    assert.equal(store.job(id).state,'FILA');
    store.claim();
    store.recover();
    assert.equal(store.job(id).state,'FALHA');
    store.queue(id,1);
    store.finish(store.claim(),{decode:'ok'});
    assert.throws(() => store.review(id,{version:1,decision:'approve',checked:true,destinations:[destination]},'hash'),/Pilotos internos/);
    store.review(id,{version:1,decision:'approve',checked:true,destinations:[]},'hash');
    assert.equal(store.job(id).state,'APROVADO');
  } finally {store.db.close();}
});
