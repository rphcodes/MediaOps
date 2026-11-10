const content = document.querySelector('#content');
const chooser = document.querySelector('#workspace');
const notice = document.querySelector('#notice');
const tz = 'America/Sao_Paulo';
let overview, workspace, page = 'board', selected = null, busy = false;
let calendarFilter = {period:'Todos', platform:'', status:''};
let draftSeed = {};
let events = [];
let commercialId = null;
const states = ['ROTEIRO','FILA','PRODUCAO','REVISAO','APROVADO','AGENDADO','PUBLICADO','REPROVADO','FALHA'];
const labels = {ROTEIRO:'Roteiro',FILA:'Fila',PRODUCAO:'Produção',REVISAO:'Revisão',APROVADO:'Aprovado',
  AGENDADO:'Agendado',PUBLICADO:'Publicado',REPROVADO:'Reprovado',FALHA:'Falha',
  PRONTO_MANUAL:'Pronto para publicação assistida',PUBLICADO_MANUAL:'Publicação registrada',CANCELADO:'Cancelado'};
const display = state => labels[state] ?? state;
const datetime = date => new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:tz}).format(new Date(date));
const localDate = date => new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(date));

function e(tag, attrs={}, ...children) {
  const element = document.createElement(tag);
  for (const [name,value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2),value);
    else if (value === true) element.setAttribute(name,'');
    else element.setAttribute(name,String(value));
  }
  element.append(...children.flat(Infinity).filter(item => item != null && item !== false));
  return element;
}
const paragraph = (text,cls='muted') => e('p',{class:cls},text);
const panel = (...children) => e('div',{class:'panel'},children);
const title = (name,sub) => e('div',{class:'heading'},e('div',{},e('div',{class:'eyebrow'},workspace?.name ?? 'MediaOps'),e('h1',{},name),paragraph(sub)));
const button = (text,action,primary=false) => e('button',{type:'button',class:primary ? 'primary' : '',onclick:action},text);
const link = (text,href) => e('a',{class:'button',href},text);
const badge = state => e('span',{class:'pill'},display(state));
const field = (label,control,wide=false) => e('label',{class:'field'+(wide?' wide':'')},label,control);
const options = (name,values,current) => e('select',{name},values.map(value => e('option',{value,selected:value === current},value || 'Todas')));
const input = (name,value='',attrs={}) => e('input',{name,value,...attrs});
const area = (name,value='',max=3000) => e('textarea',{name,maxlength:max},value);
const fileInput = (name,accept) => input(name,undefined,{type:'file',accept,required:true});
const currentJobs = () => overview.jobs.filter(job => job.workspace === workspace.id);
const currentAgenda = () => overview.calendar.filter(row => row.workspace === workspace.id);
function message(text,error=false) {
  notice.hidden = !text;
  notice.textContent = text;
  notice.className = error ? 'error' : 'ok';
}
async function api(path,options={}) {
  const headers = new Headers(options.headers);
  if (options.method) headers.set('X-MediaOps','local');
  const response = await fetch(path,{...options,headers});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Solicitação indisponível.');
  return data;
}
const post = (path,data) => api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
async function execute(operation,success) {
  if (busy) return;
  busy = true;
  message('Processando…');
  try {
    await operation();
    await refresh();
    message(success);
  } catch (error) { message(error.message,true); }
  finally { busy = false; }
}
function form(children,label,submit) {
  return e('form',{class:'stack',onsubmit:event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    submit(Object.fromEntries(data));
  }},children,e('div',{class:'actions'},e('button',{type:'submit',class:'primary'},label)));
}
function details(label,...children) {return e('details',{},e('summary',{},label),children);}
function show(next,job=null) {
  page = next;
  selected = job;
  message('');
  refresh().catch(error => message(error.message,true));
}
function briefing(data={}, profile=workspace.profile) {
  return e('div',{class:'grid'},
    field('Título',input('title',data.title,{required:true,maxlength:100})),
    field('Uso',options('mode',['internal','editorial'],data.mode ?? 'internal')),
    field('Fonte (URL)',input('source',data.source,{type:'url'})),
    field('Data da fonte',input('sourceDate',data.sourceDate,{type:'date'})),
    field('Gancho opcional',input('hook',data.hook,{maxlength:140}),true),
    field(profile === 'produto' ? 'Demonstração verificável' : 'Fato ou declaração atribuída',area('fact',data.fact,220),true),
    field('Contexto verificável',area('context',data.context,220),true),
    profile === 'produto' && field('Variante',input('variant',data.variant,{maxlength:100})),
    profile === 'produto' && field('ID do produto',input('productId',data.productId,{maxlength:100})),
    profile === 'produto' && field('Link afiliado',input('affiliate',data.affiliate,{type:'url'}),true),
    field('Voz pt-BR',options('voice',['Maria','Daniel'],data.voice ?? workspace.voice)),
    field('Ritmo de voz',input('rate',data.rate ?? 1,{type:'number',min:.75,max:1.25,step:.05})),
    field('Quadros por segundo',options('fps',['30','60'],String(data.fps ?? 30))),
    field('CTA editorial',input('cta',data.cta,{maxlength:120})),
    field('Descrição',area('description',data.description),true),
    field('Hashtags',input('hashtags',data.hashtags,{maxlength:300}),true));
}
function board() {
  const jobs = currentJobs();
  const today = localDate(new Date());
  const count = jobs.filter(job => localDate(job.created) === today).length;
  const values = [['Criados hoje',count+' / '+workspace.goal],['Em revisão',jobs.filter(j => j.state === 'REVISAO').length],
    ['Agendamentos ativos',currentAgenda().filter(s => ['AGENDADO','PRONTO_MANUAL'].includes(s.state)).length],
    ['Publicações registradas',currentAgenda().filter(s => s.state === 'PUBLICADO_MANUAL').length]];
  return [
    title('Produção', 'Crie um roteiro, envie mídias e revise o vídeo renderizado.'),
    e('div',{class:'summary'},values.map(([label,value]) => panel(e('strong',{},String(value)),e('small',{},label)))),
    e('div',{class:'stack'},
      details('＋ Nova produção',form([paragraph('Use o modo interno para materiais de teste. O modo editorial pede fonte e autorização de mídia.'),briefing(draftSeed)],
        'Criar roteiro',data => execute(async () => {
          const job = await post('/api/jobs',{...data,workspace:workspace.id});
          selected = job.id;
          draftSeed = {};
        },'Roteiro criado. Adicione mídias para renderizar.'))),
      e('div',{class:'board'},states.map(state => e('div',{class:'column'},e('h2',{},display(state)),
        jobs.filter(job => job.state === state).map(job => e('button',{class:'tile',type:'button',onclick:() => show('board',job.id)},
          job.title,e('small',{},'v'+job.version+' · '+(job.mode === 'internal' ? 'Interno' : 'Editorial'))))))))];
}
function publication(row) {
  const record = form(e('div',{class:'grid'},field('ID externo',input('remoteId','',{required:true})),
    field('Link de evidência',input('evidence','',{type:'url',required:true}))),'Registrar publicação',
    data => execute(() => post('/api/schedules/'+row.id,{...data,action:'record'}),'Publicação registrada com evidência.'));
  return panel(e('h2',{},row.platform+' · '+row.account),paragraph(datetime(row.due)),badge(row.state),
    row.evidence && e('p',{},e('a',{href:row.evidence,target:'_blank',rel:'noopener noreferrer'},'Evidência externa')),
    row.upload_state && paragraph(row.private_id ? 'Upload privado no YouTube · ' + row.private_id :
      'Envio privado pendente de reconciliação no YouTube Studio.'),
    row.state === 'PRONTO_MANUAL' && details('Registrar entrega manual',record),
    ['AGENDADO','PRONTO_MANUAL'].includes(row.state) && e('div',{class:'actions'},
      button('Cancelar horário',() => execute(() => post('/api/schedules/'+row.id,{action:'cancel'}),'Agendamento cancelado.'))),
    e('p',{},e('small',{},'ID para CSV '),e('code',{},row.id)));
}
function jobScreen(job) {
  const base = '/api/jobs/'+job.id;
  const artifacts = version => base+'/artifact/'+version+'/';
  const paths = artifacts(job.version);
  const b = job.brief;
  const active = ['FILA','PRODUCAO'].includes(job.state);
  const editable = !active && job.state !== 'CANCELADO';
  const approved = job.approvals.find(a => a.version === job.version);
  let aiText = null;
  const prior = job.schedules.find(row => row.version === job.version && row.upload_state);
  const videos = job.assets.filter(a => !a.image);
  const revision = editable && details('Editar roteiro ou solicitar correção',form([
    briefing(b,b.kind),
    field('Uma cena por linha',aiText=area('scenes',b.scenes.join('\n'),3800),true),
    b.kind === 'notícia' && videos.length > 0 && e('fieldset',{class:'grid'},
      e('legend',{},'Trecho com áudio original (opcional)'),
      field('Mídia',e('select',{name:'clipAsset'},
        e('option',{value:''},'Sem trecho original'),videos.map(a =>
          e('option',{value:a.id,selected:a.id === b.clip?.assetId},a.name)))),
      field('Número da cena',input('clipIndex',b.clip?.index ?? 2,{type:'number',min:1,max:16})),
      field('Início na fonte (s)',input('clipStart',b.clip?.start ?? 0,{type:'number',min:0,step:'.01'})),
      field('Fim na fonte (s)',input('clipEnd',b.clip?.end ?? '',{type:'number',min:1,step:'.01'})),
      paragraph('Na cena selecionada, escreva a transcrição literal. O vídeo e o áudio dessa cena virão da fonte.', 'muted wide')),
    e('label',{},input('regenerate','yes',{type:'checkbox'}),' Gerar roteiro com o template usando os campos atualizados'),
    overview.ai && job.state === 'ROTEIRO' && button('Sugerir cenas com Ollama',async () => {
      try {
        message('Consultando modelo local…');
        const result = await post(base+'/ai',{version:job.version});
        aiText.value = result.scenes.join('\n');
        message('Sugestão recebida. Revise as cenas e salve a nova versão.');
      } catch (error) { message(error.message,true); }
    }),
  ],'Salvar nova revisão',data => execute(() => post(base+'/revise',{...data,
    scenes:data.scenes.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
    regenerate:data.regenerate === 'yes',version:job.version,
    clip:data.clipAsset ? {assetId:data.clipAsset,index:data.clipIndex,start:data.clipStart,end:data.clipEnd} : null,
  }),'Nova revisão criada.')));
  return [
    e('div',{class:'actions'},button('← Produções',() => show('board')),badge(job.state)),
    title(b.title,'Versão '+job.version+' · '+(b.mode === 'internal' ? 'Piloto interno' : 'Produção editorial')),
    e('div',{class:'review'},panel(
      job.quality ? e('video',{src:paths+'preview.mp4',controls:true,preload:'metadata',playsinline:true}) :
        paragraph(active ? 'Renderização em fila. O painel atualiza ao concluir.' : 'A prévia ficará disponível após renderizar.'),
      job.quality && e('div',{class:'actions'},link('MP4 final',paths+'final.mp4?download'),link('SRT',paths+'captions.srt?download'),
        link('Metadados',paths+'metadata.json'),link('QA',paths+'quality.json?download'))),
    e('div',{class:'stack'},
      panel(e('h2',{},'Roteiro e fontes'),e('ol',{},b.scenes.map(s => e('li',{},s))),
        b.source && e('a',{href:b.source,target:'_blank',rel:'noopener noreferrer'},'Abrir fonte'),
        paragraph(b.description),b.hashtags && paragraph(b.hashtags),
        prior?.upload_state === 'ENVIANDO' && paragraph('Envio privado em andamento ou interrompido. Consulte o terminal ou YouTube Studio.','error'),
        job.error && e('pre',{class:'error'},job.error)),
      panel(e('h2',{},'Mídias'),e('ul',{},job.assets.map(a => e('li',{},a.name+' · '+a.rights+' · '+a.source))),
        job.state === 'ROTEIRO' && form(e('div',{class:'grid'},
          field('Arquivo',fileInput('media','.png,.jpg,.jpeg,.mp4,.mov')),
          field('Direitos',options('rights',['teste','própria','autorizada'],'teste')),
          field('Origem / autorização',input('source','',{required:true,maxlength:1000}),true)),
          'Enviar mídia',data => execute(() => {
            const q = new URLSearchParams({name:data.media.name,rights:data.rights,source:data.source,version:job.version});
            return api(base+'/assets?'+q,{method:'POST',body:data.media});
          },'Mídia cadastrada.')),
        ['ROTEIRO','FALHA'].includes(job.state) && job.assets.length > 0 && e('div',{class:'actions'},
          button(job.state === 'FALHA' ? 'Reprocessar' : 'Renderizar',() =>
            execute(() => post(base+'/queue',{version:job.version}),'Renderização enfileirada.'),true))),
      revision,
      job.quality && panel(e('h2',{},'Controle de qualidade'),paragraph(job.quality.width+' × '+job.quality.height+' · '+
        job.quality.fps+' fps · '+job.quality.duration.toFixed(2)+' s · pico '+job.quality.peak+' dBFS'),
        paragraph(job.quality.warnings.length ? job.quality.warnings.join(' · ') : 'Decodificação integral e verificações técnicas aprovadas.'),
        job.quality.originalClip && paragraph('Áudio original na cena '+job.quality.originalClip.index+' · '+
          job.quality.originalClip.start+' a '+job.quality.originalClip.end+' s da fonte.'),
        e('ul',{},job.quality.humanChecks.map(check => e('li',{},check)))),
      job.state === 'REVISAO' && details('Aprovação humana',form([
        paragraph('Confira o arquivo, as fontes, a fidelidade e os direitos. A aprovação é vinculada ao MP4 e aos destinos informados.'),
        b.mode === 'editorial' && field('Um destino por linha no formato Plataforma | Conta',area('destinations','',1400)),
        e('label',{},input('checked','yes',{type:'checkbox',required:true}),' Conferi conteúdo, técnica e direitos.'),
      ],'Aprovar versão',data => execute(() => post(base+'/review',{version:job.version,decision:'approve',checked:data.checked === 'yes',
        destinations:(data.destinations ?? '').split(/\r?\n/).filter(s => s.trim()).map(line => {
          const [platform,account] = line.split('|').map(s => s.trim());
          return {platform,account};
        })}),'Aprovação registrada.')),
      form(field('Motivo da reprovação',input('reason','',{required:true,maxlength:500})),'Reprovar',data =>
        execute(() => post(base+'/review',{...data,version:job.version,decision:'reject'}),'Versão reprovada.'))),
      approved?.destinations.length > 0 && details('Agendar entrega assistida',form([
        field('Destino aprovado',options('destination',approved.destinations.map(d => d.platform+' | '+d.account))),
        field('Data e hora de São Paulo',input('due','',{type:'datetime-local',required:true})),
      ],'Agendar',data => execute(() => {
        const dest = approved.destinations.find(d => d.platform+' | '+d.account === data.destination);
        return post(base+'/schedule',{...dest,due:data.due+':00-03:00',version:job.version});
      },'Horário salvo. A entrega é manual.'))),
      job.schedules.map(publication),
      details('Histórico e versões',job.versions.map(v => e('div',{class:'version'},
        e('strong',{},'Versão '+v.version+' · '+v.brief.title),v.quality && e('div',{class:'actions'},link('Exportar MP4',artifacts(v.version)+'final.mp4?download')))),
      e('ul',{},job.history.map(h => e('li',{},datetime(h.time)+' · v'+h.version+' · '+display(h.action)+' '+h.detail))))))];
}
function calendar() {
  const now = localDate(new Date());
  const from = new Date(now+'T00:00:00Z');
  from.setUTCDate(from.getUTCDate()-((from.getUTCDay()+6)%7));
  const to = new Date(from);
  to.setUTCDate(to.getUTCDate()+7);
  const rows = currentAgenda().filter(row => {
    const date = localDate(row.due);
    const period = calendarFilter.period;
    const matches = period === 'Todos' || (period === 'Hoje' && date === now) ||
      (period === 'Mês atual' && date.slice(0,7) === now.slice(0,7)) ||
      (period === 'Semana atual' && date >= from.toISOString().slice(0,10) && date < to.toISOString().slice(0,10));
    return matches && (!calendarFilter.platform || row.platform === calendarFilter.platform) &&
      (!calendarFilter.status || row.state === calendarFilter.status);
  });
  return [title('Agenda','Os horários vencidos ficam disponíveis para publicação assistida.'),
    panel(form(e('div',{class:'grid'},
      field('Período',options('period',['Todos','Hoje','Semana atual','Mês atual'],calendarFilter.period)),
      field('Plataforma',options('platform',['',...overview.platforms],calendarFilter.platform)),
      field('Status',options('status',['','AGENDADO','PRONTO_MANUAL','PUBLICADO_MANUAL','CANCELADO'],calendarFilter.status))),
      'Filtrar',data => {calendarFilter=data;show('calendar');})),
    e('div',{class:'stack'},rows.length ? rows.map(row => panel(
      button(currentJobs().find(job => job.id === row.job)?.title ?? 'Abrir produção',() => show('board',row.job)),
      publication(row))) : paragraph('Nenhum agendamento no filtro atual.'))];
}
async function analytics() {
  const query = '?workspace='+encodeURIComponent(workspace.id);
  const data = await api('/api/metrics'+query);
  const headers = ['Plataforma','Conta','Métrica','Valor','Período','Fonte','Coleta','Limitação'];
  return [title('Métricas','Cada linha preserva período e fonte. Períodos sobrepostos aparecem separadamente.'),
    details('Importar relatório CSV',form([
      paragraph('Cabeçalho esperado'),
      e('code',{},'schedule_id,metric,start,end,source,value,limitation'),
      paragraph('Use o ID da agenda de uma publicação registrada, datas AAAA-MM-DD e ponto decimal.'),
      field('Arquivo CSV',fileInput('csv','.csv,text/csv'))],'Importar',
      data => execute(async () => api('/api/metrics'+query,{method:'POST',body:await data.csv.text()}),'Relatório importado.'))),
    panel(data.length ? e('div',{class:'table'},e('table',{},e('thead',{},e('tr',{},headers.map(h => e('th',{},h)))),
      e('tbody',{},data.map(row => e('tr',{},[row.platform,row.account,row.name,String(row.value),
        row.start+' a '+row.end,row.source,datetime(row.collected),row.limitation || '—'].map(v => e('td',{},v))))))) :
      paragraph('Nenhuma métrica importada para este workspace.'))];
}
function seedDraft(seed) {
  draftSeed = seed;
  show('board');
}
async function sources() {
  const query = '?workspace='+encodeURIComponent(workspace.id);
  if (workspace.profile === 'produto') {
    const rows = await api('/api/catalog'+query);
    const batches = await api('/api/commercial'+query);
    const batch = commercialId ? await api('/api/commercial/'+commercialId+query) : null;
    return [title('Catálogo comercial','Selecione um produto importado ou informe os dados direto na produção.'),
      details('Ler aba pelo Google Sheets',form([
        paragraph('O servidor precisa de um token de leitura do Google Sheets. A consulta abrange até 199 registros da aba.'),
        field('ID da planilha',input('spreadsheetId','',{required:true})),
        field('Aba',options('kind',['ofertas','links','resultados'])),
      ],'Consultar e revisar',data => execute(async () => {
        const result = await post('/api/commercial/google',{...data,workspace:workspace.id});
        commercialId = result.id;
      },'Dados recebidos para revisão.'))),
      details('Revisar importação de Ofertas, Links ou Resultados',form([
        paragraph('Selecione um CSV exportado da aba correspondente. A revisão compara identificadores e campos antes da gravação local.'),
        field('Aba',options('kind',['ofertas','links','resultados'])),
        field('Fonte da exportação',input('source','',{required:true,maxlength:250})),
        field('Arquivo CSV',fileInput('csv','.csv,text/csv')),
      ],'Preparar revisão',data => execute(async () => {
        const params = new URLSearchParams({workspace:workspace.id,kind:data.kind,source:data.source});
        const result = await api('/api/commercial?'+params,{method:'POST',body:await data.csv.text()});
        commercialId = result.id;
      },'Lote preparado para revisão.'))),
      batches.length > 0 && panel(e('h2',{},'Lotes comerciais'),
        e('div',{class:'actions'},batches.map(item => button(item.kind+' · '+datetime(item.created)+' · '+item.state,
          () => { commercialId=item.id; refresh().catch(error => message(error.message,true)); })))),
      batch && panel(e('h2',{},'Revisão do lote · '+batch.kind),paragraph('Fonte: '+batch.source),
        paragraph(batch.rows.filter(row => row.status === 'NOVO').length+' novos · '+
          batch.rows.filter(row => row.status === 'IGUAL').length+' iguais · '+
          batch.rows.filter(row => row.status === 'CONFLITO').length+' conflitos'),
        e('div',{class:'table'},e('table',{},e('thead',{},e('tr',{},['Identificador','Situação','Diferenças'].map(x => e('th',{},x)))),
          e('tbody',{},batch.rows.map(row => e('tr',{},e('td',{},row.key),e('td',{},row.status),
            e('td',{},row.changes.length ? row.changes.map(change => e('div',{},change.field+': '+change.before+' → '+change.after)) :
              details('Ver campos',e('pre',{},JSON.stringify(row.data,null,2))))))))),
        batch.state === 'REVISAO' && e('div',{class:'actions'},button('Importar registros novos',() => execute(async () => {
          const result = await post('/api/commercial/'+batch.id+'/apply'+query,{});
          catalogNotice = result.inserted+' inseridos · '+result.duplicates+' iguais · '+result.conflicts+' conflitos preservados';
        },'Lote concluído.'),true))),
      details('Importar aba Produtos (CSV)',form([
        paragraph('Use produto_id e nome nas duas primeiras colunas. IDs existentes são preservados; preços e ofertas permanecem na planilha de origem.'),
        field('Fonte da exportação',input('source','',{required:true,maxlength:250})),
        field('Arquivo CSV',fileInput('csv','.csv,text/csv')),
      ],'Importar produtos',data => execute(async () => {
        const result = await api('/api/catalog'+query+'&source='+encodeURIComponent(data.source),
          {method:'POST',body:await data.csv.text()});
        catalogNotice = result.inserted+' inseridos · '+result.existing+' já existentes';
      },'Importação concluída.'))),
      panel(catalogNotice && paragraph(catalogNotice),paragraph(rows.length+' produtos cadastrados.'),
        e('ul',{},rows.map(row => e('li',{},button(row.nome+' · '+row.produto_id,
          () => seedDraft({title:row.nome,productId:row.produto_id,mode:'editorial'}))))))];
  }
  return [title('Radar de pautas','Agenda oficial da Câmara. Confira a íntegra e confirme a situação antes de editar.'),
    panel(form(field('Janela em dias',options('days',['1','7','14'],'7')),'Consultar Câmara',
      data => execute(async () => {
        events = await api('/api/research'+query+'&days='+data.days);
      },'Consulta concluída.'))),
    e('div',{class:'stack'},events.map(row => panel(e('h2',{},row.description),
      paragraph(row.start.replace('T',' ')+' · '+row.status+' · '+row.type),
      e('div',{class:'actions'},e('a',{href:row.source,target:'_blank',rel:'noopener noreferrer'},'Abrir fonte oficial'),
        button('Preparar pauta',() => seedDraft({title:row.description.slice(0,100),source:row.source,
          sourceDate:row.collected.slice(0,10),mode:'editorial'}))))))];
}
let catalogNotice = '';
function settings() {
  const fields = (config={}) => e('div',{class:'grid'},
    field('Nome',input('name',config.name,{required:true,maxlength:80})),
    !config.id && field('Perfil',options('profile',['produto','notícia'])),
    field('Meta diária',input('goal',config.goal ?? 3,{type:'number',min:0,max:50})),
    field('Voz',options('voice',['Maria','Daniel'],config.voice)),
    field('Cor de referência',input('accent',config.accent ?? '#74b9ff',{type:'color'})),
    field('CTA',input('cta',config.cta,{maxlength:120}),true));
  return [title('Configuração','Perfis editoriais e preferências de produção.'),
    e('div',{class:'stack'},panel(form(fields(workspace),'Salvar workspace',data =>
      execute(() => post('/api/workspaces/'+workspace.id,data),'Preferências salvas.'))),
    details('Criar workspace',form(fields(),'Criar workspace',data => execute(async () => {
      workspace=await post('/api/workspaces',data);
    },'Workspace criado.'))),
    panel(e('h2',{},'Integrações'),paragraph('Entrega assistida para YouTube, Instagram, Facebook, TikTok e Shopee.'),
      paragraph(overview.ai ? 'Roteiros Ollama habilitados na configuração local.' : 'Roteiro local por template. Configure MEDIAOPS_OLLAMA_MODEL para sugestões opcionais.')))];
}

let refreshing = 0;
async function refresh() {
  const run = ++refreshing;
  const data = await api('/api/overview');
  if (run !== refreshing) return;
  overview = data;
  workspace = overview.workspaces.find(row => row.id === workspace?.id) ?? overview.workspaces[0];
  chooser.replaceChildren(...overview.workspaces.map(row => e('option',{value:row.id,selected:row.id === workspace.id},row.name)));
  document.querySelectorAll('nav button').forEach(item => {
    if (item.dataset.page === page) item.setAttribute('aria-current','page');
    else item.removeAttribute('aria-current');
  });
  let view;
  if (page === 'board' && selected) {
    const job = await api('/api/jobs/'+selected);
    if (run !== refreshing) return;
    view = jobScreen(job);
    if (['FILA','PRODUCAO'].includes(job.state)) setTimeout(() => {
      if (run === refreshing && !busy) refresh().catch(error => message(error.message,true));
    },2400);
  } else if (page === 'board') view = board();
  else if (page === 'calendar') view = calendar();
  else if (page === 'settings') view = settings();
  else if (page === 'sources') view = await sources();
  else view = await analytics();
  if (run === refreshing) content.replaceChildren(...view);
}
document.querySelector('#navigation').addEventListener('click',event => {
  const target = event.target.closest('[data-page]');
  if (target) show(target.dataset.page);
});
chooser.addEventListener('change',() => {
  workspace = overview.workspaces.find(row => row.id === chooser.value);
  draftSeed = {};
  catalogNotice = '';
  commercialId = null;
  events = [];
  show(page);
});
document.querySelector('.logo').addEventListener('click',event => {event.preventDefault();show('board');});
refresh().catch(error => message(error.message,true));
