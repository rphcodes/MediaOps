import {assert} from './validation.mjs';

const api = 'https://www.googleapis.com';
const tokenEndpoint = 'https://oauth2.googleapis.com/token';

async function data(response, label) {
  assert(response.ok,label + ' recusado (HTTP ' + response.status + ').',502);
  return response.json();
}

export async function verifiedYoutube(credentials, channelId, transport = fetch) {
  assert(/^UC[A-Za-z0-9_-]{22}$/.test(channelId),'A conta aprovada deve ser o ID UC do canal.');
  const {clientId,clientSecret,refreshToken} = credentials ?? {};
  assert([clientId,clientSecret,refreshToken].every(v => typeof v === 'string' && v),
    'Configure as credenciais OAuth do canal aprovado.');
  const result = await data(await transport(tokenEndpoint,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(15_000),
    body:new URLSearchParams({grant_type:'refresh_token',client_id:clientId,client_secret:clientSecret,refresh_token:refreshToken}),
  }), 'Renovação OAuth');
  assert(typeof result.access_token === 'string' && result.access_token,'OAuth não forneceu token.',502);
  const send = (url,options={}) => transport(url,{
    ...options,signal:AbortSignal.timeout(options.body instanceof Blob ? 180_000 : 20_000),
    redirect:'manual',headers:{...options.headers,Authorization:'Bearer ' + result.access_token},
  });
  const channels = await data(await send(api+'/youtube/v3/channels?part=id&mine=true&maxResults=50'),'Consulta de canal');
  assert(channels.items?.length === 1 && channels.items[0].id === channelId,
    'A conta autenticada não corresponde exatamente ao canal aprovado.',409);
  return {uploadPrivate: async (brief,video) => {
    assert(video instanceof Blob && video.size > 0,'MP4 inválido.');
    const description = [brief.description,brief.hashtags,brief.source,brief.affiliate].filter(Boolean).join('\n');
    const init = await send(api+'/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=false',{
      method:'POST',headers:{'Content-Type':'application/json; charset=utf-8','X-Upload-Content-Type':'video/mp4',
        'X-Upload-Content-Length':String(video.size)},
      body:JSON.stringify({snippet:{title:brief.title,description,categoryId:brief.kind === 'notícia' ? '25' : '22',
        defaultLanguage:'pt-BR'},status:{privacyStatus:'private'}}),
    });
    assert(init.ok,'Criação de sessão recusada (HTTP ' + init.status + ').',502);
    const session = new URL(init.headers.get('location') ?? api);
    assert(session.origin === api && session.pathname === '/upload/youtube/v3/videos' &&
      session.searchParams.has('upload_id'),'Sessão de upload inválida.',502);
    const bytes = {
      'Content-Type':'video/mp4','Content-Length':String(video.size),
      'Content-Range':'bytes 0-' + (video.size-1) + '/' + video.size,
    };
    let response;
    try { response = await send(session,{method:'PUT',headers:bytes,body:video}); } catch {}
    if (!response || response.status === 308 || response.status >= 500) {
      response = await send(session,{method:'PUT',headers:{'Content-Length':'0','Content-Range':'bytes */'+video.size}});
      if (response.status === 308) {
        const range = response.headers.get('range');
        const last = range == null ? -1 : Number(/^bytes=0-(\d+)$/.exec(range)?.[1]);
        const next = last + 1;
        assert(Number.isSafeInteger(next) && next >= 0 && next < video.size,'Offset de upload inconclusivo.',502);
        response = await send(session,{method:'PUT',headers:{
          ...bytes,'Content-Length':String(video.size-next),'Content-Range':'bytes '+next+'-'+(video.size-1)+'/'+video.size,
        },body:video.slice(next,video.size,'video/mp4')});
      }
    }
    const upload = await data(response,'Upload do MP4');
    assert(/^[A-Za-z0-9_-]{11}$/.test(upload.id) && upload.snippet?.channelId === channelId &&
      upload.status?.privacyStatus === 'private','O estado do vídeo remoto exige reconciliação manual.',502);
    return {id:upload.id,status:'private'};
  }};
}
