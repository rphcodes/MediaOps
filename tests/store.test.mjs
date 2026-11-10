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
