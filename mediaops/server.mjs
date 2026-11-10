import {createServer} from 'node:http';
import {createReadStream, createWriteStream} from 'node:fs';
import {mkdir, stat, rm} from 'node:fs/promises';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createHash, randomUUID} from 'node:crypto';
import {join, extname} from 'node:path';
import {Store, assetDir, artifactDir} from './store.mjs';
import {root, platforms, zone} from './config.mjs';
import {assert, str, url} from './validation.mjs';
import {inspectMedia, allowedMedia} from './video.mjs';
import {processNext} from './worker.mjs';
import {importMetrics, metrics} from './metrics.mjs';
import {suggest} from './ai.mjs';
import {products, importProducts} from './catalog.mjs';
import {chamberEvents} from './research.mjs';
import {stageCommercial, stageGoogleSheet, commercialBatch, commercialBatches, applyCommercial} from './commercial.mjs';

const port = Number(process.env.MEDIAOPS_PORT ?? 8765);
const address = '127.0.0.1:' + port;
const origin = 'http://' + address;
const maxUpload = 120 * 1024 * 1024;
let store;

function json(res,data,status=200) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(data));
}
async function body(req, max = 128_000) {
  const parts = [];
  let total = 0;
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    total += chunk.length;
    assert(total <= max,'Corpo da solicitação excedeu o limite.',413);
    parts.push(chunk);
  }
  return Buffer.concat(parts).toString('utf8');
}
async function readJSON(req) {
  assert(req.headers['content-type']?.split(';')[0] === 'application/json','Use application/json.',415);
  const text = await body(req);
  let data;
  try { data = JSON.parse(text); } catch {}
  assert(data && typeof data === 'object' && !Array.isArray(data),'JSON inválido.');
  return data;
}
const mime = {'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.mp4':'video/mp4','.srt':'text/plain; charset=utf-8',
  '.json':'application/json; charset=utf-8'};

async function sendFile(req,res,file,download=false) {
  const info = await stat(file).catch(() => null);
  assert(info?.isFile(),'Arquivo indisponível.',404);
  const headers = {'Content-Type':mime[extname(file)] ?? 'application/octet-stream',
    'Accept-Ranges':'bytes'};
  if (download) headers['Content-Disposition'] = 'attachment; filename="' + file.split(/[\\/]/).at(-1) + '"';
  let start = 0, end = info.size-1;
  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      if (match[1]) {
        start = Number(match[1]);
        if (match[2]) end = Math.min(end,Number(match[2]));
      } else start = Math.max(0,info.size - Number(match[2]));
    }
    if (!match || !(match[1] || match[2]) || start > end) {
      res.writeHead(416,{'Content-Range':'bytes */' + info.size});
      res.end();
      return;
    }
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + info.size;
  }
  headers['Content-Length'] = end-start+1;
  res.writeHead(range ? 206 : 200,headers);
  if (req.method === 'HEAD') res.end();
  else await pipeline(createReadStream(file,{start,end}),res);
}

async function hashFor(job, version = job.version) {
  const hash = createHash('sha256');
  hash.update(JSON.stringify(job.versions.find(revision => revision.version === version)?.brief));
  for await (const chunk of createReadStream(join(artifactDir(job.id,version),'final.mp4'))) hash.update(chunk);
  return hash.digest('hex');
}
async function upload(req, job, query) {
  const version = Number(query.get('version'));
  store.requireVersion(job,version);
  assert(job.state === 'ROTEIRO' && job.assets.length < 16,'A revisão não aceita novas mídias.',409);
  const name = str(query.get('name'),'Nome do arquivo',200);
  const suffix = extname(name).toLowerCase();
  assert(allowedMedia.has(suffix),'Use PNG, JPEG, MP4 ou MOV.');
  const rights = query.get('rights');
  assert(['própria','autorizada','teste'].includes(rights),'Informe a autorização da mídia.');
  const source = str(query.get('source'),'Origem ou evidência de licença',1000);
  const size = Number(req.headers['content-length']);
  assert(Number.isSafeInteger(size) && size > 0 && size <= maxUpload,'Tamanho máximo de 120 MiB.',413);
  const id = randomUUID();
  const file = id + suffix;
  const directory = assetDir(job.id);
  await mkdir(directory,{recursive:true});
  const path = join(directory,file);
  let bytes = 0;
  const limit = new Transform({transform(chunk,_encoding,done) {
    bytes += chunk.length;
    if (bytes <= size && bytes <= maxUpload) done(null,chunk);
    else done(new Error('Arquivo excedeu o limite.'));
  }});
  try {
    await pipeline(req,limit,createWriteStream(path,{flags:'wx'}));
    assert(bytes === size,'Upload incompleto.');
    store.attach(job.id,version,{id,name,file,rights,source,info:await inspectMedia(path)});
  } catch (error) {
    await rm(path,{force:true});
    throw error;
  }
  return store.job(job.id);
}

async function handle(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  assert(req.headers.host === address,'Host inválido.',403);
  const {pathname,searchParams} = new URL(req.url,origin);
  const [,prefix,entity,id,action,version] = pathname.split('/');
  const read = ['GET','HEAD'].includes(req.method);
  if (!read) {
    assert(req.method === 'POST','Método indisponível.',405);
    assert(req.headers['x-mediaops'] === 'local' && (!req.headers.origin || req.headers.origin === origin),
      'Origem da solicitação inválida.',403);
  }
  if (read && ['/', '/app.mjs', '/style.css'].includes(pathname)) {
    return sendFile(req,res,join(root,'web',pathname === '/' ? 'index.html' : pathname.slice(1)));
  }
  assert(prefix === 'api','Rota inexistente.',404);
  if (entity === 'overview' && read) {
    return json(res,{workspaces:store.workspaces(),jobs:store.list(),calendar:store.calendar(),platforms,zone,
      ai:Boolean(process.env.MEDIAOPS_OLLAMA_MODEL),delivery:'assistida'});
  }
  if (entity === 'workspaces' && !read) return json(res,store.saveWorkspace(await readJSON(req),id),id ? 200 : 201);
  if (entity === 'catalog' && read) return json(res,products(store,searchParams.get('workspace')));
  if (entity === 'catalog' && !read) return json(res,importProducts(store,searchParams.get('workspace'),
    searchParams.get('source'),await body(req,2_000_000)));
  if (entity === 'commercial' && read && !id) return json(res,commercialBatches(store,searchParams.get('workspace')));
  if (entity === 'commercial' && read && id) return json(res,commercialBatch(store,searchParams.get('workspace'),id));
  if (entity === 'commercial' && !read && id === 'google') {
    const data = await readJSON(req);
    return json(res,await stageGoogleSheet(store,data.workspace,data.kind,data.spreadsheetId,
      process.env.MEDIAOPS_GOOGLE_ACCESS_TOKEN),201);
  }
  if (entity === 'commercial' && !read && !id) return json(res,stageCommercial(store,searchParams.get('workspace'),
    searchParams.get('kind'),searchParams.get('source'),await body(req,2_000_000)),201);
  if (entity === 'commercial' && !read && id && action === 'apply') {
    return json(res,applyCommercial(store,searchParams.get('workspace'),id));
  }
  if (entity === 'research' && read) {
    const workspace = store.workspace(searchParams.get('workspace'));
    assert(workspace.profile === 'notícia','Radar disponível para perfil de notícia.');
    return json(res,await chamberEvents(searchParams.get('days')));
  }
  if (entity === 'metrics' && read) return json(res,metrics(store,searchParams.get('workspace')));
  if (entity === 'metrics' && !read) return json(res,importMetrics(store,await body(req,1_000_000),searchParams.get('workspace')));
  if (entity === 'jobs' && !id && !read) {
    const data = await readJSON(req);
    return json(res,store.create(data.workspace,data),201);
  }
  if (entity === 'schedules' && id && !read) {
    const data = await readJSON(req);
    const schedule = store.one('SELECT * FROM schedules WHERE id=?',id);
    assert(schedule,'Agendamento inexistente.',404);
    const hash = data.action === 'record' ? await hashFor(store.job(schedule.job),schedule.version) : null;
    return json(res,store.scheduleAction(id,data,hash));
  }
  if (entity === 'jobs' && id) {
    const job = store.job(id);
    if (read && !action) return json(res,job);
    if (read && action === 'artifact') {
      const file = pathname.split('/')[6];
      assert(['final.mp4','preview.mp4','captions.srt','quality.json','metadata.json'].includes(file),'Arquivo inexistente.',404);
      const revision = job.versions.find(row => row.version === Number(version));
      assert(revision?.quality,'Revisão ainda indisponível.',404);
      if (file === 'metadata.json') {
        res.setHeader('Content-Disposition','attachment; filename="metadata.json"');
        return json(res,{title:revision.brief.title,description:revision.brief.description,
          hashtags:revision.brief.hashtags,source:revision.brief.source,affiliate:revision.brief.affiliate,
          mode:revision.brief.mode,approval:job.approvals.find(a => a.version === revision.version) ?? null,
          schedules:job.schedules.filter(s => s.version === revision.version)});
      }
      return sendFile(req,res,join(artifactDir(id,revision.version),file),searchParams.has('download'));
    }
    if (!read && action === 'assets') return json(res,await upload(req,job,searchParams),201);
    if (!read) {
      const data = await readJSON(req);
      if (action === 'revise') return json(res,store.revise(id,{...data,scriptProvider:undefined}));
      if (action === 'ai') {
        store.requireVersion(job,data.version);
        assert(job.state === 'ROTEIRO','Crie uma revisão antes de pedir outro roteiro.',409);
        return json(res,{scenes:await suggest(job),version:job.version});
      }
      if (action === 'queue') return json(res,store.queue(id,data.version),202);
      if (action === 'review') return json(res,store.review(id,data,
        data.decision === 'approve' && job.quality ? await hashFor(job) : null));
      if (action === 'schedule') return json(res,store.schedule(id,data,
        job.quality ? await hashFor(job) : null),201);
    }
  }
  assert(false,'Rota inexistente.',404);
}
const server = createServer((req,res) => {
  handle(req,res).catch(error => {
    if (res.destroyed) return;
    if (res.headersSent) return res.destroy();
    if (!error.status) console.error(JSON.stringify({event:'request_failed',message:error.message}));
    json(res,{error:error.status ? error.message : 'Falha local. Consulte o terminal.'},error.status ?? 500);
  });
});
server.requestTimeout = 180_000;
server.on('error',error => {
  console.error('MediaOps: ' + error.message);
  process.exitCode = 1;
});
let timer;
let active = false;
server.listen(port,'127.0.0.1',() => {
  store = new Store();
  store.recover();
  console.log('MediaOps em ' + origin);
  timer = setInterval(async () => {
    if (active) return;
    active = true;
    try {
      store.due();
      await processNext(store);
    } catch (error) {
      console.error(JSON.stringify({event:'worker_error',message:error.message}));
    } finally { active = false; }
  },900);
});
process.once('SIGINT',() => {
  clearInterval(timer);
  server.close();
  const wait = setInterval(() => {
    if (!active) {
      clearInterval(wait);
      store?.db.close();
    }
  },250);
});
