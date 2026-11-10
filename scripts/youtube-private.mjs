import {createHash} from 'node:crypto';
import {readFile, stat} from 'node:fs/promises';
import {join} from 'node:path';
import {Store, artifactDir} from '../mediaops/store.mjs';
import {verifiedYoutube} from '../mediaops/youtube.mjs';
import {assert} from '../mediaops/validation.mjs';

const [id, confirmation] = process.argv.slice(2);
assert(/^[a-f0-9]{64}$/.test(id ?? '') && confirmation === '--confirm-private',
  'Uso: npm run youtube -- ID_DA_AGENDA --confirm-private');
const store = new Store();
try {
  const row = store.one('SELECT * FROM schedules WHERE id=?',id);
  assert(row?.platform === 'YouTube' && row.state === 'PRONTO_MANUAL','A agenda do YouTube precisa estar pronta.');
  const job = store.job(row.job);
  assert(job.version === row.version && job.brief.mode === 'editorial','A revisão não está aprovada para envio externo.');
  const approval = job.approvals.find(a => a.version === row.version);
  assert(approval?.destinations.some(d => d.platform === 'YouTube' && d.account === row.account),'Canal sem aprovação.');
  const settings = JSON.parse(process.env.MEDIAOPS_YOUTUBE_ACCOUNTS || '[]');
  assert(Array.isArray(settings),'Configuração de contas inválida.');
  const credentials = settings.find(a => a.workspace === job.workspace && a.channelId === row.account);
  assert(credentials,'Credenciais ausentes para esse workspace e canal.');
  const file = join(artifactDir(job.id,job.version),'final.mp4');
  assert((await stat(file)).size <= 250 * 1024 * 1024,'O envio privado por CLI aceita até 250 MiB.');
  const video = await readFile(file);
  const hash = createHash('sha256').update(JSON.stringify(job.brief)).update(video).digest('hex');
  assert(hash === approval.hash,'O arquivo foi alterado após a aprovação.');
  assert(!store.one('SELECT id FROM private_uploads WHERE id=?',id),
    'Há uma tentativa registrada. Reconcilie no YouTube Studio antes de qualquer novo envio.');
  const youtube = await verifiedYoutube(credentials,row.account);
  store.atomic(() => {
    const current = store.one('SELECT state FROM schedules WHERE id=?',id);
    assert(current?.state === 'PRONTO_MANUAL' && store.job(job.id).version === row.version,
      'A aprovação ou a agenda mudou durante a preparação.');
    assert(!store.one('SELECT id FROM private_uploads WHERE id=?',id),'Outro processo já iniciou o envio.');
    store.run("INSERT INTO private_uploads(id,state,created) VALUES(?,'ENVIANDO',?)",id,new Date().toISOString());
    store.log(job.id,job.version,'YOUTUBE_PRIVADO','Início de envio para canal aprovado');
  });
  try {
    const result = await youtube.uploadPrivate(job.brief,new Blob([video],{type:'video/mp4'}));
    store.atomic(() => {
      store.run("UPDATE private_uploads SET state='PRIVADO',remote_id=? WHERE id=?",result.id,id);
      store.log(job.id,job.version,'YOUTUBE_PRIVADO','Vídeo privado aceito. ID: ' + result.id);
    });
    console.log('Vídeo privado aceito pelo YouTube. ID ' + result.id);
  } catch {
    store.run("UPDATE private_uploads SET state='RECONCILIAR' WHERE id=?",id);
    throw new Error('O envio não foi confirmado. Consulte o YouTube Studio antes de qualquer ação adicional.');
  }
} catch (error) {
  console.error(error.status ? error.message : 'Falha no envio privado ou na configuração local. Consulte o histórico.');
  process.exitCode = 1;
} finally {
  store.db.close();
}
