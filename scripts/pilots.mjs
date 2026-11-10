import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {root} from '../mediaops/config.mjs';
import {Store, assetDir, artifactDir} from '../mediaops/store.mjs';
import {command, inspectMedia} from '../mediaops/video.mjs';
import {processNext} from '../mediaops/worker.mjs';

const store = new Store();
const pilots = [
  {workspace:'acheiumimo',title:'Organizador de mesa',hook:'O que cabe em cada divisória?',fact:'Neste desenho, três divisórias separam os itens por tamanho.',
    context:'A ilustração é própria. Este teste não representa uma oferta comercial.',
    layers:['drawbox=x=76:y=168:w=568:h=368:color=0x553449:t=fill',
      'drawbox=x=100:y=192:w=520:h=320:color=0xf393bb:t=8',
      'drawbox=x=270:y=192:w=8:h=320:color=0xf393bb:t=fill',
      'drawbox=x=442:y=192:w=8:h=320:color=0xf393bb:t=fill',
      'drawbox=x=151:y=265:w=54:h=180:color=0xffce8a:t=fill',
      'drawbox=x=322:y=310:w=64:h=125:color=0xddbbea:t=fill',
      'drawbox=x=496:y=366:w=70:h=62:color=0x83c9b7:t=fill']},
  {workspace:'corte-politico',title:'Como contextualizar um corte',hook:'Uma resposta muda de sentido sem a pergunta?',fact:'Primeiro, localize a pergunta que vem antes da resposta.',
    context:'Depois, compare o trecho escolhido com a fala completa. Este exercício não relata um acontecimento.',
    layers:['drawbox=x=70:y=286:w=580:h=125:color=0x274162:t=fill',
      'drawbox=x=118:y=335:w=488:h=14:color=0x74b9ff:t=fill',
      'drawbox=x=300:y=304:w=125:h=80:color=0xf2b97c:t=5',
      'drawbox=x=138:y=325:w=33:h=33:color=0xffffff:t=fill',
      'drawbox=x=546:y=325:w=33:h=33:color=0xffffff:t=fill']},
];
for (const pilot of pilots) {
  const former = store.list().filter(job => job.workspace === pilot.workspace && job.title === pilot.title && job.mode === 'internal')
    .map(job => store.job(job.id)).find(job => job.assets.some(asset => asset.source === 'Gerado localmente por scripts/pilots.mjs'));
  if (former?.quality && former.brief.hook === pilot.hook) {
    console.log(JSON.stringify({workspace:pilot.workspace,id:former.id,path:artifactDir(former.id,former.version),quality:former.quality}));
    continue;
  }
  const job = former ? store.revise(former.id,{...pilot,version:former.version,regenerate:true}) : store.create(pilot.workspace,pilot);
  if (!former) {
    const file = randomUUID() + '.png';
    const dir = assetDir(job.id);
    await mkdir(dir,{recursive:true});
    const path = join(dir,file);
    await command('ffmpeg',['-v','error','-y','-f','lavfi','-i','color=c=0x171d30:s=720x720',
      '-vf',pilot.layers.join(','),'-frames:v','1','-update','1',path],root);
    store.attach(job.id,job.version,{id:randomUUID(),file,name:'Ilustração original.png',
      rights:'teste',source:'Gerado localmente por scripts/pilots.mjs',info:await inspectMedia(path)});
  }
  store.queue(job.id,job.version);
  const result = await processNext(store,job.id);
  if (result.state !== 'REVISAO') throw new Error(result.error || 'Falha no piloto.');
  console.log(JSON.stringify({workspace:pilot.workspace,id:job.id,path:artifactDir(job.id,job.version),quality:result.quality}));
}
store.db.close();
