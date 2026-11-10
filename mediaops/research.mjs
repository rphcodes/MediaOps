import {assert} from './validation.mjs';

export async function chamberEvents(days, transport = fetch) {
  const window = Number(days ?? 7);
  assert([1,7,14].includes(window),'Use uma janela de 1, 7 ou 14 dias.');
  const now = new Date();
  const end = new Date(now.getTime() + window * 86_400_000);
  const date = value => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',
    year:'numeric',month:'2-digit',day:'2-digit'}).format(value);
  const query = new URLSearchParams({dataInicio:date(now),dataFim:date(end),itens:'20',ordem:'ASC',
    ordenarPor:'dataHoraInicio'});
  try {
    const response = await transport('https://dadosabertos.camara.leg.br/api/v2/eventos?' + query,{
      signal:AbortSignal.timeout(10_000),redirect:'error',headers:{Accept:'application/json'},
    });
    if (!response.ok) throw new Error();
    const raw = await response.json();
    if (!Array.isArray(raw.dados)) throw new Error();
    return raw.dados.filter(row => Number.isSafeInteger(row.id) && typeof row.descricao === 'string' &&
      typeof row.dataHoraInicio === 'string').slice(0,20).map(row => ({
      id:row.id, description:row.descricao.slice(0,500), start:row.dataHoraInicio.slice(0,30),
      status:String(row.situacao ?? '').slice(0,100), type:String(row.descricaoTipo ?? '').slice(0,100),
      source:'https://dadosabertos.camara.leg.br/api/v2/eventos/' + row.id, collected:now.toISOString(),
    }));
  } catch {
    assert(false,'A API pública da Câmara não respondeu. Use uma fonte registrada manualmente.',502);
  }
}
