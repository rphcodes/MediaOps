import {spawn} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {mkdir, writeFile, rename, rm} from 'node:fs/promises';
import {join, extname} from 'node:path';
import {root} from './config.mjs';
import {assert} from './validation.mjs';

export function command(program, args, cwd, timeout = 180_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, {cwd, windowsHide:true, stdio:['ignore','pipe','pipe'], timeout});
    let output = '', diagnostics = '';
    child.stdout.on('data', data => { output = (output + data).slice(-100_000); });
    child.stderr.on('data', data => { diagnostics = (diagnostics + data).slice(-100_000); });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve({output, diagnostics}) :
      reject(new Error(program + ' falhou (' + code + ') ' + diagnostics.slice(-2200))));
  });
}

export async function probe(path) {
  const {output} = await command('ffprobe', ['-v','error','-protocol_whitelist','file',
    '-show_streams','-show_format','-of','json',path], undefined, 15_000);
  return JSON.parse(output);
}

export const allowedMedia = new Map([
  ['.png', 'png'], ['.jpg','mjpeg'], ['.jpeg','mjpeg'], ['.mp4','h264'], ['.mov','h264'],
]);

export async function inspectMedia(path) {
  const expected = allowedMedia.get(extname(path).toLowerCase());
  assert(expected, 'Envie PNG, JPEG, MP4 ou MOV (H.264).');
  let info;
  try { info = await probe(path); } catch { assert(false, 'Arquivo não pôde ser analisado.'); }
  const video = info.streams.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const formats = String(info.format?.format_name).split(',');
  const goodContainer = expected === 'h264' ? formats.includes('mp4') :
    formats.some(format => ['png_pipe','jpeg_pipe','image2'].includes(format));
  assert(goodContainer && video?.codec_name === expected && video.width >= 16 && video.height >= 16 &&
    video.width <= 4096 && video.height <= 4096, 'Codec, contêiner ou dimensões incompatíveis.');
  if (expected === 'h264') {
    assert(Number(info.format.duration) > 0 && Number(info.format.duration) <= 3600,
      'O vídeo de origem precisa ter até uma hora.');
  }
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return {image:expected !== 'h264', width:video.width, height:video.height,
    duration:expected === 'h264' ? Number(info.format.duration) : null, sha256:hash.digest('hex')};
}

function splitLine(text) {
  const words = text.split(/\s+/u);
  const lines = [];
  let current = '';
  for (const word of words) {
    const next = current ? current + ' ' + word : word;
    if (next.length > 62 && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function stamp(seconds, precision, separator) {
  let ticks = Math.round(seconds * precision);
  const fraction = ticks % precision;
  ticks = Math.floor(ticks / precision);
  const parts = [Math.floor(ticks / 3600), Math.floor(ticks / 60) % 60, ticks % 60];
  return parts.map(part => String(part).padStart(2,'0')).join(':') + separator +
    String(fraction).padStart(String(precision).length - 1, '0');
}

const srtTime = seconds => stamp(seconds, 1000, ',');
const assTime = seconds => stamp(seconds, 100, '.');
const assText = text => text.replaceAll('\\','／').replaceAll('{','(').replaceAll('}',')').replace(/\s+/gu,' ');

function subtitleFiles(job, cues, seconds) {
  const srt = cues.map((cue,i) => (i+1) + '\n' + srtTime(cue.start) + ' --> ' +
    srtTime(cue.end) + '\n' + cue.text).join('\n\n') + '\n';
  const brand = (job.brandName ?? (job.kind === 'produto' ? 'Acheiumimo' : 'Corte Político')).toLocaleUpperCase('pt-BR');
  const tag = job.mode === 'internal' ? 'PILOTO INTERNO  /  SIMULAÇÃO' :
    brand.slice(0,33) + (job.kind === 'produto' ? '  /  DEMONSTRAÇÃO' : '  /  CONTEXTO');
  const color = job.accent ?? (job.kind === 'produto' ? '#f393bb' : '#74b9ff');
  const accent = '00' + color.slice(1).match(/../g).reverse().join('').toUpperCase();
  const dialogue = (style, start, end, text) =>
    ['Dialogue: 0',assTime(start),assTime(end),style,'','0','0','0','',assText(text)].join(',');
  const ass = [
    '[Script Info]', 'ScriptType: v4.00+', 'PlayResX: 1080','PlayResY: 1920','WrapStyle: 0',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Caption,Arial,59,&H00FFFFFF,&H000000FF,&H00151928,&H80151928,-1,0,0,0,100,100,0,0,1,4,1,2,125,160,290,1',
    'Style: Tag,Arial,32,&H' + accent + ',&H000000FF,&H00151928,&H80151928,-1,0,0,0,100,100,1,0,1,2,0,7,86,120,155,1',
    'Style: Title,Arial,58,&H00FFFFFF,&H000000FF,&H00151928,&H80151928,-1,0,0,0,100,100,0,0,1,3,0,7,86,120,210,1',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    dialogue('Tag',0,seconds,tag),
    dialogue('Title',0,Math.min(cues[0].end + .3,3.4),job.title),
    ...cues.map(cue => dialogue('Caption',cue.start,cue.end,cue.text)),
  ].join('\n');
  return {srt, ass};
}

function ff(args, cwd, loglevel = 'error') {
  return command('ffmpeg', ['-nostdin','-hide_banner','-loglevel',loglevel,'-y',
    '-filter_threads','2','-filter_complex_threads','2',...args], cwd);
}

export async function render(job, assets, path) {
  const stage = path + '.work';
  await rm(stage, {recursive:true, force:true});
  await mkdir(stage, {recursive:true});
  try {
    const clip = job.clip;
    const source = clip && assets.find(asset => asset.id === clip.assetId);
    const plan = job.scenes.flatMap((scene, index) => clip?.index === index + 1 ?
      [{text:scene,index,original:true}] : splitLine(scene).map(text => ({text,index})));
    plan.forEach((cue,i) => { cue.wav = 'voice-' + i + '.wav'; });
    const synthesized = plan.filter(cue => !cue.original);
    await writeFile(join(stage,'voice.json'), JSON.stringify({voice:job.voice,rate:job.rate,scenes:synthesized}));
    await command('powershell.exe', ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass',
      '-File',join(root,'scripts','tts.ps1'),'-Plan',join(stage,'voice.json')], stage);
    for (const cue of plan) {
      cue.normalized = 'norm-' + cue.wav;
      const inputs = cue.original ? ['-ss',String(clip.start),'-protocol_whitelist','file',
        '-i',source.path,'-t',String(clip.end-clip.start)] : ['-i',cue.wav];
      await ff([...inputs,'-map','0:a:0','-c:a','pcm_s16le','-ac','1','-ar','48000',cue.normalized],stage);
    }
    let seconds = 0;
    const sceneLengths = job.scenes.map(() => 0);
    for (const cue of plan) {
      const info = await probe(join(stage,cue.normalized));
      const duration = Number(info.format?.duration);
      assert(duration > .15 && duration < 30 && info.streams.some(s => s.codec_type === 'audio'),
        'A voz gerou um segmento inválido.');
      if (cue.original) {
        assert(Math.abs(duration - (clip.end-clip.start)) < .15,
          'O áudio de origem não cobre todo o intervalo selecionado.');
      }
      cue.start = seconds;
      seconds += duration;
      cue.end = seconds;
      sceneLengths[cue.index] += duration;
    }
    assert(seconds >= 3 && seconds <= 180, 'A duração precisa ficar entre 3 e 180 segundos.');
    await writeFile(join(stage,'voice-list.txt'),plan.map(cue => "file '" + cue.normalized + "'").join('\n'));
    const {srt, ass} = subtitleFiles(job,plan,seconds);
    await writeFile(join(stage,'captions.srt'),srt);
    await writeFile(join(stage,'captions.ass'),ass);
    for (const [i, length] of sceneLengths.entries()) {
      const original = clip?.index === i + 1;
      const asset = original ? source : assets[i % assets.length];
      const input = original ? ['-ss',String(clip.start)] : asset.image ?
        ['-loop','1','-framerate',String(job.fps)] : ['-stream_loop','-1'];
      const visual = job.kind === 'produto' ? '251728' : '111e34';
      const filter = '[0:v]scale=960:1040:force_original_aspect_ratio=decrease:force_divisible_by=2,' +
        'setsar=1,format=yuv420p,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0x' + visual +
        ',fps=' + job.fps + ',drawbox=x=86:y=125:w=90:h=8:color=0x' +
        (job.accent?.slice(1) ?? (job.kind === 'produto' ? 'f393bb' : '74b9ff')) + ':t=fill';
      await ff([...input,'-protocol_whitelist','file','-i',asset.path,'-map','0:v:0','-vf',filter,'-an',
        '-t',String(Math.ceil(length * job.fps) / job.fps),'-c:v','libx264','-threads','4',
        '-preset','ultrafast','-crf','18','scene-' + i + '.mp4'],stage);
    }
    await writeFile(join(stage,'scene-list.txt'),sceneLengths.map((_,i) => "file 'scene-" + i + ".mp4'").join('\n'));
    await ff(['-f','concat','-safe','1','-i','scene-list.txt','-f','concat','-safe','1','-i','voice-list.txt',
      '-map','0:v:0','-map','1:a:0','-vf','ass=captions.ass','-af','loudnorm=I=-16:LRA=11:TP=-1.5',
      '-ar','48000','-c:a','aac','-b:a','128k','-c:v','libx264','-threads','4','-preset','veryfast',
      '-crf','20','-pix_fmt','yuv420p','-t',String(seconds),'-movflags','+faststart','final.mp4'],stage);
    const info = await probe(join(stage,'final.mp4'));
    const video = info.streams.find(s => s.codec_type === 'video');
    const audio = info.streams.find(s => s.codec_type === 'audio');
    const duration = Number(info.format.duration);
    assert(video?.width === 1080 && video?.height === 1920 && video.codec_name === 'h264' &&
      audio?.codec_name === 'aac' && video.avg_frame_rate === job.fps + '/1' &&
      Math.abs(duration - seconds) < .25, 'O MP4 não passou no perfil de exportação.');
    const scan = await ff(['-xerror','-i','final.mp4','-vf','blackdetect=d=0.35:pix_th=0.10',
      '-af','silencedetect=n=-46dB:d=1.1,volumedetect','-f','null','-'],stage,'info');
    assert(!scan.diagnostics.includes('black_start:'), 'Detectada tela preta prolongada.');
    const peak = Number(scan.diagnostics.match(/max_volume:\s*(-?[\d.]+) dB/)?.[1]);
    assert(Number.isFinite(peak) && peak > -40, 'Narração ausente ou inaudível.');
    await ff(['-i','final.mp4','-vf','scale=540:960','-c:v','libx264','-threads','4',
      '-preset','veryfast','-crf','24','-c:a','copy','-movflags','+faststart','preview.mp4'],stage);
    const quality = {duration,width:video.width,height:video.height,fps:job.fps,peak,
      decode:'ok', video:'h264',audio:'aac', voice:'Windows OneCore pt-BR / ' + job.voice,
      captionTiming:clip ? 'Trecho original legendado no intervalo indicado. As falas sintetizadas usam durações medidas.' :
        'Duração medida de cada trecho de voz sintetizado',
      originalClip:clip ?? null,
      inputs:assets.map(({id,name,rights,source,sha256}) => ({id,name,rights,source,sha256})),
      warnings:(scan.diagnostics.match(/silence_start:[^\r\n]+/g) ?? []),
      humanChecks:['Fidelidade e direitos das mídias','Contexto e exatidão','Ritmo, pronúncia e enquadramento']};
    await writeFile(join(stage,'quality.json'),JSON.stringify(quality,null,2));
    // Keep temporary media out of the published revision directory.
    await mkdir(path,{recursive:true});
    for (const name of ['quality.json','captions.srt','preview.mp4','final.mp4']) {
      await rm(join(path,name), {force:true});
      await rename(join(stage,name),join(path,name));
    }
    return quality;
  } finally {
    await rm(stage,{recursive:true,force:true});
  }
}
