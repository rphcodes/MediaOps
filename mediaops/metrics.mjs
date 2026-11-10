import {assert, str} from './validation.mjs';

const names = new Set(['views','likes','comments','shares','average_view_seconds',
  'completion_rate','retention_rate','clicks','orders','conversions','commission_brl','followers']);
const columns = ['schedule_id','metric','start','end','source','value','limitation'];
export function csv(text) {
  const rows = [];
  let row = [], cell = '', state = 'start';
  text = text.replace(/^\uFEFF/u,'');
  for (let i=0; i<=text.length; i++) {
    const c = text[i];
    if (state === 'quote') {
      assert(c !== undefined,'Aspas sem fechamento no CSV.');
      if (c === '"' && text[i+1] === '"') { cell += '"'; i++; }
      else if (c === '"') state = 'closed';
      else cell += c;
    } else if (c === ',' || c === '\n' || c === '\r' || c === undefined) {
      row.push(cell);
      cell = '';
      state = 'start';
      if (c !== ',') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (c === '\r' && text[i+1] === '\n') i++;
      }
    } else if (c === '"' && state === 'start') {
      state = 'quote';
    } else {
      assert(c !== '"' && state !== 'closed','Campo CSV inválido.');
      cell += c;
      state = 'plain';
    }
  }
  return rows;
}

function date(value) {
  const parsed = new Date(value + 'T00:00:00Z');
  assert(/^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0,10) === value, 'Datas do CSV devem usar AAAA-MM-DD.');
  return value;
}

export function importMetrics(store, text, workspace) {
  store.workspace(workspace);
  const [header,...rows] = csv(text);
  assert(JSON.stringify(header) === JSON.stringify(columns) && rows.length > 0 && rows.length <= 5000,
    'Cabeçalho inválido ou CSV sem linhas de dados.');
  return store.atomic(() => {
    const collected = new Date().toISOString();
    for (const row of rows) {
      assert(row.length === columns.length,'Número incorreto de colunas.');
      const [schedule,metric,start,end,source,raw,limitation] = row;
      assert(names.has(metric) && date(start) <= date(end),'Métrica ou período inválido.');
      const value = Number(raw);
      assert(raw.trim() && Number.isFinite(value) && value >= 0 &&
        (!metric.endsWith('_rate') || value <= 1),'Valor inválido. Use ponto decimal e proporções entre 0 e 1.');
      const linked = store.one("SELECT s.id FROM schedules s JOIN jobs j ON j.id=s.job WHERE s.id=? AND s.state='PUBLICADO_MANUAL' AND j.workspace=?",schedule,workspace);
      assert(linked,'O CSV deve referenciar uma publicação registrada neste workspace.');
      store.run('INSERT INTO metrics VALUES(?,?,?,?,?,?,?,?) ' +
        'ON CONFLICT(schedule,name,start,end,source) DO UPDATE SET value=excluded.value,collected=excluded.collected,limitation=excluded.limitation',
      schedule,metric,start,end,str(source,'Fonte da métrica',200),value,collected,str(limitation,'Limitação',500,true));
    }
    return {rows:rows.length,collected};
  });
}

export function metrics(store, workspace) {
  store.workspace(workspace);
  return store.all('SELECT m.*,s.platform,s.account,s.job,s.remote_id FROM metrics m JOIN schedules s ON s.id=m.schedule JOIN jobs j ON j.id=s.job WHERE j.workspace=? ORDER BY end DESC, schedule, name',workspace);
}
