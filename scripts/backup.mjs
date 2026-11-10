import {mkdir, cp, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {backup} from 'node:sqlite';
import {Store} from '../mediaops/store.mjs';
import {storage} from '../mediaops/config.mjs';

const store = new Store();
const target = join(storage,'backups',new Date().toISOString().replace(/[:.]/g,'-'));
await mkdir(join(storage,'backups'),{recursive:true});
await mkdir(target);
try {
  await backup(store.db,join(target,'mediaops.sqlite'));
  const assets = join(storage,'jobs');
  await cp(assets,join(target,'jobs'),{recursive:true,filter:source => !source.endsWith('.work')})
    .catch(error => {if (error.code !== 'ENOENT') throw error;});
  await writeFile(join(target,'COMPLETE.txt'),'Backup SQLite e arquivos. Execute com o servidor parado.\n');
  console.log(target);
} finally {
  store.db.close();
}
