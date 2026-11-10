import {DatabaseSync} from 'node:sqlite';
import {randomUUID, createHash} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {storage, seeds, platforms} from './config.mjs';
import {assert, str, url, brief} from './validation.mjs';

const timestamp = () => new Date().toISOString();
const parse = JSON.parse;
export const artifactDir = (id, version) => join(storage,'jobs',id,'v' + version);
export const assetDir = id => join(storage,'jobs',id,'assets');

export class Store {
  constructor() {
    mkdirSync(storage, {recursive:true});
    this.db = new DatabaseSync(join(storage,'mediaops.sqlite'));
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    this.atomic(() => {
      const version = this.db.prepare('PRAGMA user_version').get().user_version;
      assert(version <= 4, 'O banco requer uma versão mais recente do MediaOps.');
      if (version === 0) this.db.exec(
      "CREATE TABLE workspaces(id TEXT PRIMARY KEY, config TEXT NOT NULL);" +
      "CREATE TABLE jobs(id TEXT PRIMARY KEY, workspace TEXT NOT NULL REFERENCES workspaces(id), version INTEGER NOT NULL, state TEXT NOT NULL, created TEXT NOT NULL);" +
      "CREATE TABLE revisions(job TEXT REFERENCES jobs(id), version INTEGER, brief TEXT NOT NULL, quality TEXT, error TEXT, attempts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(job,version));" +
      "CREATE TABLE assets(id TEXT PRIMARY KEY, job TEXT REFERENCES jobs(id), name TEXT NOT NULL, file TEXT NOT NULL, source TEXT NOT NULL, rights TEXT NOT NULL, info TEXT NOT NULL);" +
      "CREATE TABLE events(seq INTEGER PRIMARY KEY, job TEXT REFERENCES jobs(id), version INTEGER, time TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL);" +
      "CREATE TABLE approvals(job TEXT, version INTEGER, hash TEXT NOT NULL, destinations TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY(job,version), FOREIGN KEY(job,version) REFERENCES revisions(job,version));" +
      "CREATE TABLE schedules(id TEXT PRIMARY KEY, job TEXT, version INTEGER, platform TEXT, account TEXT, due TEXT, state TEXT NOT NULL, evidence TEXT, remote_id TEXT, UNIQUE(job,version,platform,account), UNIQUE(platform,account,remote_id), FOREIGN KEY(job,version) REFERENCES approvals(job,version));" +
      "CREATE TABLE metrics(schedule TEXT REFERENCES schedules(id), name TEXT, start TEXT, end TEXT, source TEXT, value REAL NOT NULL, collected TEXT NOT NULL, limitation TEXT NOT NULL, PRIMARY KEY(schedule,name,start,end,source));" +
        'PRAGMA user_version=1;');
      if (version < 2) this.db.exec(
      "CREATE TABLE IF NOT EXISTS catalog(workspace TEXT REFERENCES workspaces(id), product_id TEXT, data TEXT NOT NULL, imported TEXT NOT NULL, PRIMARY KEY(workspace,product_id));" +
      "CREATE TABLE IF NOT EXISTS catalog_imports(id TEXT PRIMARY KEY, workspace TEXT REFERENCES workspaces(id), source TEXT NOT NULL, imported TEXT NOT NULL, rows INTEGER NOT NULL);" +
        'PRAGMA user_version=2;');
      if (version < 3) this.db.exec(
      'CREATE TABLE IF NOT EXISTS private_uploads(id TEXT PRIMARY KEY REFERENCES schedules(id), state TEXT NOT NULL, remote_id TEXT, created TEXT NOT NULL);' +
        'PRAGMA user_version=3;');
      if (version < 4) this.db.exec(
        'CREATE TABLE commercial_records(workspace TEXT NOT NULL REFERENCES workspaces(id), kind TEXT NOT NULL, source_key TEXT NOT NULL, data TEXT NOT NULL, source TEXT NOT NULL, imported TEXT NOT NULL, PRIMARY KEY(workspace,kind,source_key));' +
        'CREATE TABLE commercial_batches(id TEXT PRIMARY KEY, workspace TEXT NOT NULL REFERENCES workspaces(id), kind TEXT NOT NULL, source TEXT NOT NULL, created TEXT NOT NULL, state TEXT NOT NULL, rows TEXT NOT NULL);' +
        'PRAGMA user_version=4;');
    });
    for (const workspace of seeds) {
      this.run('INSERT OR IGNORE INTO workspaces VALUES(?,?)',workspace.id,JSON.stringify(workspace));
    }
  }

  all(sql,...args) { return this.db.prepare(sql).all(...args); }
  one(sql,...args) { return this.db.prepare(sql).get(...args); }
  run(sql,...args) { return this.db.prepare(sql).run(...args); }
  atomic(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  workspaces() { return this.all('SELECT config FROM workspaces ORDER BY id').map(row => parse(row.config)); }
  workspace(id) {
    const row = this.one('SELECT config FROM workspaces WHERE id=?',id);
    assert(row,'Workspace inexistente.',404);
    return parse(row.config);
  }
  saveWorkspace(input, id) {
    const old = id ? this.workspace(id) : null;
    const name = str(input.name ?? old?.name,'Marca',80);
    const profile = input.profile ?? old?.profile;
    assert(['produto','notícia'].includes(profile) && (!old || profile === old.profile),'Perfil inválido.');
    const goal = Number(input.goal ?? old?.goal ?? 3);
    assert(Number.isInteger(goal) && goal >= 0 && goal <= 50,'Meta diária inválida.');
    const voice = input.voice ?? old?.voice ?? 'Maria';
    assert(['Maria','Daniel'].includes(voice),'Voz inválida.');
    const accent = input.accent ?? old?.accent ?? '#74b9ff';
    assert(/^#[0-9a-f]{6}$/i.test(accent),'Cor inválida.');
    const cta = str(input.cta ?? old?.cta,'CTA',120,true);
    const workspace = {id:id ?? randomUUID(),name,profile,goal,voice,accent,cta};
    this.run('INSERT INTO workspaces VALUES(?,?) ON CONFLICT(id) DO UPDATE SET config=excluded.config',
      workspace.id,JSON.stringify(workspace));
    return workspace;
  }
  log(job, version, action, detail = '') {
    this.run('INSERT INTO events(job,version,time,action,detail) VALUES(?,?,?,?,?)',
      job,version,timestamp(),action,detail);
  }
  state(job, next, detail) {
    this.run('UPDATE jobs SET state=? WHERE id=?',next,job.id);
    this.log(job.id,job.version,next,detail);
  }
  list() {
    return this.all('SELECT j.*,r.brief FROM jobs j JOIN revisions r ON r.job=j.id AND r.version=j.version ORDER BY created DESC')
      .map(({brief,...row}) => ({...row,title:parse(brief).title, mode:parse(brief).mode}));
  }
  job(id) {
    const job = this.one('SELECT * FROM jobs WHERE id=?',id);
    assert(job,'Produção inexistente.',404);
    const versions = this.all('SELECT version,brief,quality,error,attempts FROM revisions WHERE job=? ORDER BY version DESC',id)
      .map(row => ({...row,brief:parse(row.brief),quality:row.quality && parse(row.quality)}));
    const assets = this.all('SELECT * FROM assets WHERE job=? ORDER BY rowid',id)
      .map(row => ({...row,...parse(row.info),path:join(assetDir(id),row.file)}));
    return {...job,...versions[0],assets,versions,
      history:this.all('SELECT time,version,action,detail FROM events WHERE job=? ORDER BY seq DESC',id),
      approvals:this.all('SELECT * FROM approvals WHERE job=? ORDER BY version DESC',id)
        .map(row => ({...row,destinations:parse(row.destinations)})),
      schedules:this.all('SELECT s.*,p.state AS upload_state,p.remote_id AS private_id FROM schedules s LEFT JOIN private_uploads p ON p.id=s.id WHERE s.job=? ORDER BY s.due',id)};
  }
  create(workspaceId, input) {
    const workspace = this.workspace(workspaceId);
    const data = brief(input,workspace);
    const id = randomUUID();
    this.atomic(() => {
      this.run("INSERT INTO jobs VALUES(?,?,1,'ROTEIRO',?)",id,workspaceId,timestamp());
      this.run('INSERT INTO revisions(job,version,brief) VALUES(?,1,?)',id,JSON.stringify(data));
      this.log(id,1,'IDEIA');
      this.log(id,1,'PESQUISA',data.source || 'Material interno');
      this.log(id,1,'ROTEIRO',data.scriptProvider);
    });
    return this.job(id);
  }
  requireVersion(job, version) {
    assert(job.version === version,'A versão da produção mudou. Atualize a tela.',409);
  }
  revise(id, input) {
    return this.atomic(() => {
      const job = this.job(id);
      this.requireVersion(job,input.version);
      assert(!['FILA','PRODUCAO','CANCELADO'].includes(job.state),'Produção indisponível para edição.',409);
      assert(!job.schedules.some(row => row.version === job.version && row.upload_state === 'ENVIANDO'),
        'Envio privado em andamento ou interrompido. Reconcilie no YouTube Studio.',409);
      const data = brief({...job.brief,...input,scenes:input.regenerate ? undefined : input.scenes ?? job.brief.scenes},
        this.workspace(job.workspace));
      if (input.scriptProvider === 'ollama' && input.scenes) data.scriptProvider = 'ollama';
      const next = job.version + 1;
      this.run("UPDATE schedules SET state='CANCELADO' WHERE job=? AND version=? AND state IN ('AGENDADO','PRONTO_MANUAL')",id,job.version);
      this.run('INSERT INTO revisions(job,version,brief) VALUES(?,?,?)',id,next,JSON.stringify(data));
      this.run("UPDATE jobs SET version=?,state='ROTEIRO' WHERE id=?",next,id);
      this.log(id,next,'ROTEIRO','Nova revisão. Aprovação anterior vale somente para o arquivo anterior.');
      return this.job(id);
    });
  }
  attach(id, version, asset) {
    this.atomic(() => {
      const job = this.job(id);
      this.requireVersion(job,version);
      assert(job.state === 'ROTEIRO' && job.assets.length < 16,'Adicione até 16 mídias enquanto o roteiro estiver aberto.',409);
      this.run('INSERT INTO assets VALUES(?,?,?,?,?,?,?)',asset.id,id,asset.name,asset.file,
        asset.source,asset.rights,JSON.stringify(asset.info));
      this.log(id,version,'MÍDIA',asset.name);
    });
  }
  queue(id, version) {
    return this.atomic(() => {
      const job = this.job(id);
      this.requireVersion(job,version);
      assert(['ROTEIRO','FALHA'].includes(job.state),'Estado inválido para renderizar.',409);
      assert(job.assets.length > 0,'Envie ao menos uma mídia.');
      if (job.brief.clip) {
        const clip = job.brief.clip;
        const asset = job.assets.find(item => item.id === clip.assetId);
        assert(asset && !asset.image && asset.duration >= clip.end,'O trecho precisa caber na mídia de vídeo indicada.');
      }
      if (job.brief.mode === 'editorial') {
        assert(job.assets.every(asset => asset.rights !== 'teste'),'Há mídias de teste no material editorial.');
        assert(job.brief.kind !== 'produto' || job.brief.variant,'Registre a variante comercial.');
        assert(job.brief.kind !== 'notícia' || job.brief.sourceDate,'Registre a data da fonte.');
      }
      this.run('UPDATE revisions SET attempts=0,error=NULL WHERE job=? AND version=?',id,version);
      this.state(job,'FILA');
      return this.job(id);
    });
  }
  recover() {
    this.atomic(() => {
      for (const {id} of this.all("SELECT id FROM jobs WHERE state='PRODUCAO'")) {
        const job = this.job(id);
        this.state(job,job.attempts < 2 ? 'FILA' : 'FALHA','Renderização interrompida.');
      }
    });
  }
  claim(id) {
    return this.atomic(() => {
      const row = id ? this.one("SELECT id FROM jobs WHERE state='FILA' AND id=?",id) :
        this.one("SELECT id FROM jobs WHERE state='FILA' ORDER BY created LIMIT 1");
      if (!row) return null;
      const job = this.job(row.id);
      this.run('UPDATE revisions SET attempts=attempts+1 WHERE job=? AND version=?',job.id,job.version);
      this.state(job,'PRODUCAO');
      return this.job(job.id);
    });
  }
  finish(job, quality, error) {
    this.atomic(() => {
      this.run('UPDATE revisions SET quality=?,error=? WHERE job=? AND version=?',
        quality ? JSON.stringify(quality) : null,error ?? null,job.id,job.version);
      if (error) {
        this.state(job,'FALHA','Consulte o erro da revisão.');
      } else {
        this.state(job,'RENDERIZADO');
        this.state(job,'REVISAO');
      }
    });
  }
  review(id, input, hash) {
    return this.atomic(() => {
      const job = this.job(id);
      this.requireVersion(job,input.version);
      assert(job.state === 'REVISAO' && job.quality,'O vídeo precisa passar pela renderização e pelo controle técnico.',409);
      if (input.decision === 'reject') {
        this.state(job,'REPROVADO',str(input.reason,'Motivo',500));
      } else {
        assert(input.decision === 'approve' && input.checked === true && hash,'Confirme a revisão editorial, técnica e de direitos.');
        const destinations = input.destinations;
        assert(Array.isArray(destinations) && destinations.length <= 12,'Destinos inválidos.');
        const clean = destinations.map(({platform, account}) => {
          assert(platforms.includes(platform),'Plataforma desconhecida.');
          return {platform,account:str(account,'Conta',100)};
        });
        assert(new Set(clean.map(d => d.platform + ':' + d.account)).size === clean.length,'Destinos repetidos.');
        assert(job.brief.mode !== 'internal' || !clean.length,'Pilotos internos só podem ser aprovados para revisão interna.');
        this.run('INSERT INTO approvals VALUES(?,?,?,?,?)',id,job.version,hash,JSON.stringify(clean),timestamp());
        this.state(job,'APROVADO',clean.length ? 'Aprovação editorial para destinos registrados' : 'Aprovação interna');
      }
      return this.job(id);
    });
  }
  schedule(id, input, hash) {
    return this.atomic(() => {
      const job = this.job(id);
      this.requireVersion(job,input.version);
      const approval = job.approvals.find(row => row.version === job.version);
      assert(['APROVADO','AGENDADO','PUBLICADO'].includes(job.state) && approval?.hash === hash,
        'Aprovação ausente ou arquivo alterado.',409);
      assert(approval.destinations.some(d => d.platform === input.platform && d.account === input.account),
        'Destino não aprovado.',409);
      const due = new Date(input.due);
      assert(typeof input.due === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(input.due) &&
        due.getTime() > Date.now(),'Informe data futura com fuso horário.');
      const existing = this.one('SELECT * FROM schedules WHERE job=? AND version=? AND platform=? AND account=?',
        id,job.version,input.platform,input.account);
      if (existing && existing.state !== 'CANCELADO') return existing;
      const key = existing?.id ?? createHash('sha256').update(JSON.stringify([id,job.version,input.platform,input.account])).digest('hex');
      this.run("INSERT INTO schedules(id,job,version,platform,account,due,state) VALUES(?,?,?,?,?,?,'AGENDADO') " +
        "ON CONFLICT(id) DO UPDATE SET due=excluded.due,state='AGENDADO'",
        key,id,job.version,input.platform,input.account,due.toISOString());
      if (job.state !== 'PUBLICADO') this.state(job,'AGENDADO',input.platform);
      return this.one('SELECT * FROM schedules WHERE id=?',key);
    });
  }
  due() {
    this.atomic(() => {
      for (const row of this.all("SELECT * FROM schedules WHERE state='AGENDADO' AND due<=?",timestamp())) {
        this.run("UPDATE schedules SET state='PRONTO_MANUAL' WHERE id=?",row.id);
        this.log(row.job,row.version,'PRONTO_MANUAL',row.platform);
      }
    });
  }
  calendar() { return this.all('SELECT s.*,j.workspace,p.state AS upload_state,p.remote_id AS private_id FROM schedules s JOIN jobs j ON j.id=s.job LEFT JOIN private_uploads p ON p.id=s.id ORDER BY s.due'); }
  scheduleAction(key, input, hash) {
    return this.atomic(() => {
      const row = this.one('SELECT * FROM schedules WHERE id=?',key);
      assert(row,'Agendamento inexistente.',404);
      const job = this.job(row.job);
      this.requireVersion(job,row.version);
      assert(['AGENDADO','PRONTO_MANUAL'].includes(row.state),'Agendamento indisponível.',409);
      const delivery = this.one('SELECT state,remote_id FROM private_uploads WHERE id=?',key);
      assert(delivery?.state !== 'ENVIANDO','Envio privado em andamento ou interrompido.',409);
      if (input.action === 'cancel') {
        this.run("UPDATE schedules SET state='CANCELADO' WHERE id=?",key);
        const remaining = this.one("SELECT id FROM schedules WHERE job=? AND version=? AND state IN ('AGENDADO','PRONTO_MANUAL')",row.job,row.version);
        this.log(row.job,row.version,'CANCELADO',row.platform);
        if (!remaining && job.state === 'AGENDADO') this.state(job,'APROVADO');
      } else {
        assert(input.action === 'record' && row.state === 'PRONTO_MANUAL','Aguarde a data do agendamento.',409);
        assert(job.approvals.some(a => a.version === row.version && a.hash === hash),'Arquivo aprovado foi alterado.',409);
        const remote = str(input.remoteId,'Identificador externo',200);
        assert(!delivery?.remote_id || delivery.remote_id === remote,
          'Registre o mesmo vídeo enviado como privado.',409);
        const evidence = url(input.evidence,'Evidência de publicação');
        assert(!this.one('SELECT id FROM schedules WHERE platform=? AND account=? AND remote_id=?',
          row.platform,row.account,remote),'Identificador externo já registrado.',409);
        this.run("UPDATE schedules SET state='PUBLICADO_MANUAL',evidence=?,remote_id=? WHERE id=?",evidence,remote,key);
        this.state(job,'PUBLICADO','Registro manual com evidência: ' + row.platform);
      }
      return this.one('SELECT * FROM schedules WHERE id=?',key);
    });
  }
}
