import {randomUUID} from 'node:crypto';
import {csv} from './metrics.mjs';
import {assert, str} from './validation.mjs';

export function products(store, workspace) {
  assert(store.workspace(workspace).profile === 'produto','Catálogo disponível para perfil de produto.');
  return store.all('SELECT data,imported FROM catalog WHERE workspace=? ORDER BY product_id',workspace)
    .map(({data,imported}) => ({...JSON.parse(data),imported}));
}

export function importProducts(store, workspace, source, text) {
  assert(store.workspace(workspace).profile === 'produto','Catálogo disponível para perfil de produto.');
  const origin = str(source,'Origem do arquivo',250);
  const [header,...rows] = csv(text);
  assert(header?.[0] === 'produto_id' && header?.[1] === 'nome' &&
    new Set(header).size === header.length && rows.length > 0 && rows.length <= 5000,
    'Exporte a aba Produtos em CSV com produto_id e nome nas duas primeiras colunas.');
  const keys = ['produto_id','nome','categoria','marca','modelo','referencia_fabricante','status',
    'fonte_ref','criado_em','lote_id','schema_versao','observacoes'];
  const indices = new Map(keys.map(key => [key, header.indexOf(key)]));
  const unique = new Set();
  const imported = new Date().toISOString();
  return store.atomic(() => {
    let inserted = 0;
    for (const row of rows) {
      assert(row.length <= header.length,'Colunas excedentes no CSV.');
      const product = Object.fromEntries(keys.map(key => [key,str(row[indices.get(key)],key,1000,true)]));
      product.produto_id = str(product.produto_id,'ID do produto',100);
      product.nome = str(product.nome,'Nome',100);
      assert(!unique.has(product.produto_id),'ID de produto repetido no arquivo.');
      unique.add(product.produto_id);
      product.origem_importacao = origin;
      inserted += Number(store.run('INSERT OR IGNORE INTO catalog VALUES(?,?,?,?)',
        workspace,product.produto_id,JSON.stringify(product),imported).changes);
    }
    const batch = randomUUID();
    store.run('INSERT INTO catalog_imports VALUES(?,?,?,?,?)',batch,workspace,origin,imported,rows.length);
    return {batch,rows:rows.length,inserted,existing:rows.length-inserted};
  });
}
