import {randomUUID} from 'node:crypto';
import {csv} from './metrics.mjs';
import {assert, str} from './validation.mjs';

// These IDs identify observations rather than just offers, preserving history.
const keys = {ofertas:'observacao_id', links:'link_id', resultados:'resultado_id'};

function workspaceCheck(store, workspace) {
  assert(store.workspace(workspace).profile === 'produto','Importação disponível para perfil de produto.');
}

export function stageCommercial(store, workspace, kind, source, text) {
  workspaceCheck(store,workspace);
  const keyName = keys[kind];
  assert(keyName,'Tipo de arquivo comercial inválido.');
  source = str(source,'Origem do arquivo',250);
  const [header,...values] = csv(text);
  assert(header?.includes(keyName) && header.length <= 40 && new Set(header).size === header.length &&
    header.every(name => /^[a-z][a-z0-9_]{0,79}$/.test(name)) && values.length > 0 && values.length <= 5000,
    'Cabeçalho inválido ou arquivo vazio. Exporte a aba comercial em CSV.');
  const seen = new Set();
  const rows = values.map((fields,index) => {
    assert(fields.length <= header.length,'Colunas excedentes na linha ' + (index+2));
    const data = Object.fromEntries(header.map((name,i) => [name,str(fields[i],name,5000,true)]));
    const key = str(data[keyName],keyName,200);
    assert(!seen.has(key),'Identificador repetido no arquivo: ' + key);
    seen.add(key);
    return {key,data};
  });
  const id = randomUUID();
  store.run('INSERT INTO commercial_batches VALUES(?,?,?,?,?,?,?)',id,workspace,kind,source,
    new Date().toISOString(),'REVISAO',JSON.stringify(rows));
  return commercialBatch(store,workspace,id);
}

export async function stageGoogleSheet(store, workspace, kind, spreadsheetId, token, transport = fetch) {
  workspaceCheck(store,workspace);
  const sheetNames = {ofertas:'Ofertas',links:'Links',resultados:'Resultados'};
  const sheet = sheetNames[kind];
  assert(sheet,'Tipo de aba inválido.');
  assert(/^[A-Za-z0-9_-]{20,100}$/.test(spreadsheetId ?? ''),'ID da planilha inválido.');
  assert(typeof token === 'string' && token.length > 10,'Configure MEDIAOPS_GOOGLE_ACCESS_TOKEN no ambiente do servidor.',503);
  // Check grid bounds before reading, including a sentinel row when available.
  const base = 'https://sheets.googleapis.com/v4/spreadsheets/'+spreadsheetId;
  const options = {headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)};
  let response;
  try {
    response = await transport(base+'?fields=sheets(properties(title,gridProperties(rowCount,columnCount)))',options);
  } catch {
    assert(false,'A consulta ao Google Sheets falhou.',502);
  }
  assert(response.ok,'Google Sheets recusou a leitura (HTTP '+response.status+').',502);
  const metadata = await response.json();
  const grid = metadata.sheets?.find(item => item.properties?.title === sheet)?.properties?.gridProperties;
  assert(grid && Number.isInteger(grid.rowCount) && Number.isInteger(grid.columnCount) && grid.columnCount >= 1,
    'A aba solicitada não está disponível.',502);
  assert(grid.columnCount <= 32,'A aba possui mais de 32 colunas. Exporte em CSV para revisar todas.');
  const endColumn = grid.columnCount <= 26 ? String.fromCharCode(64+grid.columnCount) :
    'A'+String.fromCharCode(64+grid.columnCount-26);
  const range = encodeURIComponent("'"+sheet+"'!A1:"+endColumn+Math.min(grid.rowCount,201));
  try {
    response = await transport(base+'/values/'+range+'?valueRenderOption=FORMATTED_VALUE',
      {...options,signal:AbortSignal.timeout(15000)});
  } catch {
    assert(false,'A consulta ao Google Sheets falhou.',502);
  }
  assert(response.ok,'Google Sheets recusou a leitura (HTTP '+response.status+').',502);
  const result = await response.json();
  assert(Array.isArray(result.values),'Resposta inválida do Google Sheets.',502);
  assert(result.values.length <= 200,'A aba excede 199 registros. Exporte em CSV para revisar o conjunto completo.');
  // CSV quoting preserves commas and newlines in the returned cells.
  const text = result.values.map(row => row.map(value => '"'+String(value).replaceAll('"','""')+'"').join(',')).join('\n');
  return stageCommercial(store,workspace,kind,'Google Sheets '+spreadsheetId+' / '+sheet+' (até linha 200)',text);
}

export function commercialBatch(store, workspace, id) {
  workspaceCheck(store,workspace);
  const batch = store.one('SELECT * FROM commercial_batches WHERE id=? AND workspace=?',id,workspace);
  assert(batch,'Lote inexistente.',404);
  const rows = JSON.parse(batch.rows).map(row => {
    const existing = store.one('SELECT data FROM commercial_records WHERE workspace=? AND kind=? AND source_key=?',
      workspace,batch.kind,row.key);
    const previous = existing ? JSON.parse(existing.data) : null;
    const changes = previous ? [...new Set([...Object.keys(previous),...Object.keys(row.data)])]
      .filter(name => (previous[name] ?? '') !== (row.data[name] ?? ''))
      .map(name => ({field:name, before:previous[name] ?? '', after:row.data[name] ?? ''})) : [];
    return {...row,status:!existing ? 'NOVO' : changes.length ? 'CONFLITO' : 'IGUAL',changes};
  });
  return {...batch,rows};
}

export function commercialBatches(store, workspace) {
  workspaceCheck(store,workspace);
  return store.all('SELECT id,kind,source,created,state FROM commercial_batches WHERE workspace=? ORDER BY created DESC',workspace);
}

export function applyCommercial(store, workspace, id) {
  return store.atomic(() => {
    const batch = commercialBatch(store,workspace,id);
    assert(batch.state === 'REVISAO','Lote já foi concluído.',409);
    let inserted = 0;
    for (const row of batch.rows.filter(row => row.status === 'NOVO')) {
      inserted += Number(store.run('INSERT INTO commercial_records VALUES(?,?,?,?,?,?)',workspace,batch.kind,
        row.key,JSON.stringify(row.data),batch.source,new Date().toISOString()).changes);
    }
    store.run("UPDATE commercial_batches SET state='CONCLUIDO' WHERE id=?",id);
    return {inserted,duplicates:batch.rows.filter(row => row.status === 'IGUAL').length,
      conflicts:batch.rows.filter(row => row.status === 'CONFLITO').length};
  });
}
