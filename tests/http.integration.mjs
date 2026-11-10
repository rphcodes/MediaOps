import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {command} from '../mediaops/video.mjs';

const dir = await mkdtemp(join(tmpdir(),'mediaops-http-'));
const port = Number(process.env.MEDIAOPS_TEST_PORT || 18765);
const origin = 'http://127.0.0.1:' + port;
let app;
async function start() {
  app = spawn(process.execPath,['mediaops/server.mjs'],{
    env:{...process.env,MEDIAOPS_PORT:String(port),MEDIAOPS_STORAGE:dir},stdio:['ignore','pipe','inherit'],windowsHide:true,
  });
  await Promise.race([
    (async () => {
      for await (const data of app.stdout.iterator({destroyOnReturn:false})) {
        if (String(data).includes('MediaOps em')) return;
      }
      throw new Error('Servidor encerrou antes de iniciar.');
    })(),
    delay(10_000).then(() => { throw new Error('Tempo de inicialização excedido.'); }),
  ]);
}
async function stop() {
  if (app && app.exitCode === null && app.signalCode === null) {
    const ended = once(app,'exit');
    app.kill();
    await ended;
  }
}
async function request(path,{method='GET',headers={},body}={}) {
  return fetch(origin+path,{method,headers:{...(method === 'POST' ? {'X-MediaOps':'local'} : {}),...headers},body});
}
async function post(path,body,status) {
  const response = await request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const json = await response.json();
  assert.equal(response.status,status,JSON.stringify(json));
  return json;
}
const get = async path => (await request(path)).json();

try {
  await start();
  assert.match(await (await request('/')).text(),/MediaOps/);
  assert.equal((await request('/app.mjs')).status,200);
  assert.equal((await request('/api/jobs',{method:'POST',headers:{Origin:'https://example.com'}})).status,403);
  assert.equal((await get('/api/overview')).workspaces.length,2);
  const commercialQuery = '?workspace=acheiumimo&kind=links&source=fixture';
  const staged = await request('/api/commercial'+commercialQuery,{method:'POST',body:'link_id,oferta_id,url_afiliada\nlink-1,of-1,https://example.com\n'});
  assert.equal(staged.status,201);
  const stagedData = await staged.json();
  assert.equal(stagedData.rows[0].status,'NOVO');
  const apply = await post('/api/commercial/'+stagedData.id+'/apply?workspace=acheiumimo',{},200);
  assert.equal(apply.inserted,1);
  assert.equal((await get('/api/commercial?workspace=acheiumimo')).length,1);
  const job = await post('/api/jobs',{
    workspace:'corte-politico',title:'Fixture de integração',mode:'editorial',
    source:'https://example.com/fonte-teste',sourceDate:'2026-11-10',
    fact:'O primeiro segmento mostra um gráfico gerado para teste.',
    context:'O segundo segmento pertence à mesma mídia de teste.',fps:60,
  },201);
  const base = '/api/jobs/'+job.id;
  const path = join(dir,'video.mp4');
  await command('ffmpeg',['-v','error','-y','-f','lavfi','-i','testsrc2=s=320x240:r=30',
    '-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','4','-c:v','libx264','-c:a','aac',path],dir);
  const data = await readFile(path);
  const upload = await request(base+'/assets?'+new URLSearchParams({
    version:1,name:'origem.mp4',rights:'própria',source:'Fixture criada localmente',
  }),{method:'POST',body:data});
  const attached = await upload.json();
  assert.equal(upload.status,201,JSON.stringify(attached));
  const revised = await post(base+'/revise',{version:1,scenes:['Esta cena abre o teste.','Som original de teste.','Fim do teste de integração.'],
    clip:{assetId:attached.assets[0].id,index:2,start:1,end:3}},200);
  const version = revised.version;
  await post(base+'/queue',{version},202);
  let rendered;
  for (let i=0; i<100; i++) {
    await delay(800);
    rendered = await get(base);
    if (['REVISAO','FALHA'].includes(rendered.state)) break;
  }
  assert.equal(rendered.state,'REVISAO',rendered.error);
  assert.equal(rendered.quality.fps,60);
  assert.deepEqual(rendered.quality.originalClip,{assetId:attached.assets[0].id,index:2,start:1,end:3});
  const range = await request(base+'/artifact/'+version+'/preview.mp4',{headers:{Range:'bytes=0-199'}});
  assert.equal(range.status,206);
  assert.equal((await range.arrayBuffer()).byteLength,200);
  const captions = await request(base+'/artifact/'+version+'/captions.srt');
  assert.match(await captions.text(),/ --> /);
  const dst = {platform:'YouTube',account:'fixture-local'};
  await post(base+'/review',{version,decision:'approve',checked:true,destinations:[dst]},200);
  const scheduled = await post(base+'/schedule',{version,...dst,due:new Date(Date.now()+4000).toISOString()},201);
  assert.equal(scheduled.state,'AGENDADO');
  await stop();
  await start();
  assert.equal((await get(base)).schedules[0].id,scheduled.id);
  for (let i=0; i<8; i++) {
    await delay(900);
    if ((await get(base)).schedules[0].state === 'PRONTO_MANUAL') break;
  }
  assert.equal((await get(base)).schedules[0].state,'PRONTO_MANUAL');
  await post('/api/schedules/'+scheduled.id,{action:'record',remoteId:'fixture-999',evidence:'https://example.com/fixture'},200);
  const metrics = '/api/metrics?workspace=corte-politico';
  const report = await request(metrics,{method:'POST',body:'schedule_id,metric,start,end,source,value,limitation\n'+
    scheduled.id+',views,2026-11-10,2026-11-10,fixture,12,teste\n'});
  assert.equal(report.status,200);
  assert.equal((await get(metrics))[0].value,12);
  console.log('OK: HTTP, upload H.264, corte com áudio original, render 60 fps, prévia Range, SRT, aprovação, reinício, entrega manual simulada e CSV.');
} finally {
  await stop();
  await rm(dir,{recursive:true,force:true,maxRetries:4,retryDelay:200});
}
