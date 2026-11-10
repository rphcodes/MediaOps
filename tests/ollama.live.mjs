import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {suggest} from '../mediaops/ai.mjs';

const endpoint = 'http://127.0.0.1:11434/api/tags';
const tags = async () => {
  try {
    const response = await fetch(endpoint,{signal:AbortSignal.timeout(1000)});
    if (response.ok) return await response.json();
  } catch {}
  return null;
};
assert(!await tags(),'Pare a instância existente para que este teste garanta modo sem nuvem.');
let service;
try {
  service = spawn('ollama.exe',['serve'],{windowsHide:true,stdio:['ignore','ignore','ignore'],
    env:{...process.env,OLLAMA_NO_CLOUD:'1',OLLAMA_HOST:'127.0.0.1:11434'}});
  service.on('error',error => console.error(error.message));
  let available;
  for (let i=0; i<30; i++) {
    available = await tags();
    if (available) break;
    await delay(500);
  }
  const model = process.env.MEDIAOPS_OLLAMA_MODEL || 'llama3.1:8b';
  assert(available?.models?.some(row => row.name === model),'Modelo local não encontrado. Este teste não baixa modelos.');
  process.env.MEDIAOPS_OLLAMA_MODEL = model;
  const scenes = await suggest({brief:{title:'Organizador de mesa (fixture)',kind:'produto',
    fact:'O desenho mostra três divisórias.',context:'Trata-se de uma ilustração de teste.',
    cta:''}});
  assert.ok(scenes.length >= 2 && scenes.every(scene => typeof scene === 'string'));
  console.log(JSON.stringify({model,scenes}));
} finally {
  if (service?.pid && service.exitCode === null && service.signalCode === null) {
    const ended = once(service,'exit');
    service.kill();
    await ended;
  }
}
