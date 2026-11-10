export function assert(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), {status});
}

export function str(value, label, max, optional = false) {
  if (optional && (value == null || value === '')) return '';
  assert(typeof value === 'string' && value.trim().length > 0 &&
    value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value),
    label + ' inválido.');
  return value.trim();
}

export function url(value, label) {
  const input = str(value, label, 2000);
  let parsed;
  try { parsed = new URL(input); } catch {}
  assert(parsed && ['http:', 'https:'].includes(parsed.protocol) &&
    !parsed.username && !parsed.password, label + ' precisa ser um link HTTP(S).');
  return parsed.href;
}

export function scenes(value) {
  assert(Array.isArray(value) && value.length >= 2 && value.length <= 16, 'Use de 2 a 16 cenas.');
  return value.map((item, index) => str(item, 'Cena ' + (index + 1), 220).replace(/\s+/g, ' '));
}

export function brief(input, workspace) {
  const mode = input.mode ?? 'internal';
  assert(['internal','editorial'].includes(mode), 'Tipo de produção inválido.');
  const title = str(input.title, 'Título', 100);
  const fact = str(input.fact, 'Fato ou demonstração', 220);
  const context = str(input.context, 'Contexto', 220);
  const source = input.source ? url(input.source, 'Fonte') : '';
  assert(mode === 'internal' || source, 'Registre uma fonte para a produção editorial.');
  const fps = Number(input.fps ?? 30);
  const rate = Number(input.rate ?? 1);
  assert([30,60].includes(fps) && rate >= .75 && rate <= 1.25, 'FPS ou ritmo de voz inválido.');
  const voice = input.voice || workspace.voice;
  assert(['Maria','Daniel'].includes(voice), 'Voz inválida.');
  const kind = workspace.profile;
  const product = kind === 'produto';
  const sourceDate = str(input.sourceDate,'Data da fonte',10,true);
  if (sourceDate) {
    const parsed = new Date(sourceDate + 'T00:00:00Z');
    assert(Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === sourceDate,
      'Data da fonte inválida.');
  }
  const hook = str(input.hook, 'Gancho', 140, true) ||
    (product ? 'Veja este detalhe antes de comparar as opções.' : 'O que precisamos saber para entender este trecho?');
  const cta = mode === 'internal' ? '' : str(input.cta || workspace.cta, 'CTA', 120, true);
  const script = scenes(input.scenes ?? [hook, fact, context, ...(cta ? [cta] : [])]);
  let clip = null;
  if (input.clip?.assetId) {
    assert(kind === 'notícia' && !input.regenerate, 'O trecho original exige roteiro editado de notícia.');
    const index = Number(input.clip.index) - 1;
    const start = Number(input.clip.start);
    const end = Number(input.clip.end);
    assert(Number.isInteger(index) && index >= 0 && index < script.length &&
      Number.isFinite(start) && start >= 0 && Number.isFinite(end) &&
      end - start >= 1 && end - start <= 20,'Informe cena e intervalo de 1 a 20 segundos.');
    assert(script[index].length <= 105,'Use uma legenda curta e literal na cena com trecho original.');
    clip = {assetId:str(input.clip.assetId,'ID da mídia',100),index:index+1,start,end};
  }
  return {title, fact, context, hook, cta, source, kind, mode, fps, rate, voice, scenes:script, clip,
    variant:str(input.variant,'Variante',100,true), productId:str(input.productId,'ID comercial',100,true),
    affiliate:input.affiliate ? url(input.affiliate,'Link afiliado') : '',
    sourceDate, accent:workspace.accent, brandName:workspace.name,
    description:str(input.description,'Descrição',3000,true) || fact + '\n' + context,
    hashtags:str(input.hashtags,'Hashtags',300,true),
    scriptProvider: input.scenes ? 'editado' : 'template'};
}
