import {render, inspectMedia} from './video.mjs';
import {artifactDir} from './store.mjs';
import {assert} from './validation.mjs';

export async function processNext(store, id) {
  const job = store.claim(id);
  if (!job) return null;
  let quality, error;
  try {
    const assets = [];
    for (const asset of job.assets) {
      const current = await inspectMedia(asset.path);
      assert(!asset.sha256 || current.sha256 === asset.sha256,
        'Mídia alterada depois do upload: ' + asset.name);
      assets.push({...asset,...current});
    }
    quality = await render(job.brief, assets, artifactDir(job.id,job.version));
  } catch (failure) {
    error = String(failure.message).slice(0,2600);
  }
  store.finish(job, quality, error);
  console.log(JSON.stringify({event:error ? 'render_failed' : 'render_ready',id:job.id,version:job.version}));
  return store.job(job.id);
}
