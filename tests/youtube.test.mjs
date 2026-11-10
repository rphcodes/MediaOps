import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifiedYoutube} from '../mediaops/youtube.mjs';

const channelId = 'UC' + 'A'.repeat(22);
const credentials = {clientId:'fixture',clientSecret:'fixture',refreshToken:'fixture'};
const brief = {title:'Fixture',description:'Vídeo de teste',kind:'notícia'};
const blob = new Blob(['0123456789'],{type:'video/mp4'});
const json = data => Response.json(data);

test('YouTube valida canal, força privado e retoma a mesma sessão após interrupção',async () => {
  let requests = 0;
  const mock = async (url,options) => {
    requests++;
    if (requests === 1) return json({access_token:'token-fixture'});
    if (requests === 2) return json({items:[{id:channelId}]});
    if (requests === 3) {
      assert.match(String(url),/uploadType=resumable/);
      const {status} = JSON.parse(options.body);
      assert.equal(status.privacyStatus,'private');
      assert.equal(status.publishAt,undefined);
      return new Response(null,{headers:{Location:'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=fixture'}});
    }
    if (requests === 4) throw new Error('conexão interrompida');
    assert.match(String(url),/upload_id=fixture/);
    if (requests === 5) {
      assert.equal(options.headers['Content-Range'],'bytes */10');
      return new Response(null,{status:308,headers:{Range:'bytes=0-3'}});
    }
    assert.equal(options.headers['Content-Range'],'bytes 4-9/10');
    assert.equal(await options.body.text(),'456789');
    return json({id:'Fixture_123',snippet:{channelId},status:{privacyStatus:'private'}});
  };
  const youtube = await verifiedYoutube(credentials,channelId,mock);
  assert.deepEqual(await youtube.uploadPrivate(brief,blob),{id:'Fixture_123',status:'private'});
  assert.equal(requests,6);
});
test('YouTube bloqueia canal diferente antes de iniciar upload',async () => {
  const mock = async url => String(url).includes('/token') ? json({access_token:'fixture'}) : json({items:[{id:'outra conta'}]});
  await assert.rejects(verifiedYoutube(credentials,channelId,mock),/não corresponde/);
});
test('YouTube rejeita redirecionamento de sessão para terceiros',async () => {
  const mock = async url => {
    if (String(url).includes('/token')) return json({access_token:'fixture'});
    if (String(url).includes('/channels')) return json({items:[{id:channelId}]});
    assert.match(String(url),/^https:\/\/www\.googleapis\.com\//);
    return new Response(null,{headers:{Location:'https://example.com/upload?upload_id=fixture'}});
  };
  const youtube = await verifiedYoutube(credentials,channelId,mock);
  await assert.rejects(youtube.uploadPrivate(brief,blob),/Sessão de upload inválida/);
});
