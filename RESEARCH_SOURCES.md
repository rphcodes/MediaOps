# Fontes e evidências · 10/11/2026

## Código, modelos e ferramentas

- [FFmpeg filtros](https://ffmpeg.org/ffmpeg-filters.html) e [licença da compilação](https://github.com/FFmpeg/FFmpeg/blob/master/LICENSE.md). Filtros ASS, loudnorm, blackdetect e silencedetect correspondem a comandos locais executados.
- [PySceneDetect](https://github.com/Breakthrough/PySceneDetect), [documentação e exemplo](https://www.scenedetect.com/docs/head/). Candidato para cortes por mudanças de cena, com OpenCV e FFmpeg.
- [faster-whisper](https://github.com/SYSTRAN/faster-whisper). Transcrição e timestamps por palavra via CTranslate2. README apresenta resultados com configuração de benchmark, requisitos CUDA e modo CPU quantizado. Medir o custo em português neste host antes de definir SLA.
- [Remotion](https://www.remotion.dev/docs/license/pricing). Renderização por componentes React e preview interativo. A página informa licença gratuita elegível para indivíduos/equipes de até três pessoas. Verificar os termos aplicáveis ao uso.
- [OpenFilm](https://github.com/openfilm/openfilm) e [discussão do autor](https://www.reddit.com/r/BuildWithClaude/comments/1x9h0kx/to_never_edit_a_video_again_i_built_an_opensource/). Referência exploratória para separar comandos de edição e editor visual.
- [Clipper](https://github.com/Yybe/Clipper). README documenta pipeline derivada de OpenShorts, avaliação de clipes e diferenças entre conectores testados e declarados. Resultados são autodeclarados pelo projeto.
- [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs). JSON Schema via `format`. Modelo e serviço local precisam estar disponíveis.
- [Piper PyPI](https://pypi.org/project/piper-tts/) e [voz pt-BR Faber](https://huggingface.co/rhasspy/piper-voices/tree/main/pt/pt_BR/faber/medium). Pacote com builds Python/Windows e GPL-3.0-or-later, modelos com documentação própria. Candidato de voz local.
- [ImageHash](https://github.com/JohannesBuchner/imagehash). Hash perceptual para triagem de duplicatas. Diferenças de variante exigem verificação separada.
- [FreshRSS](https://github.com/FreshRSS/FreshRSS) e [Câmara Dados Abertos](https://dadosabertos.camara.leg.br/swagger/api.html). Agregação RSS persistente versus endpoint direto de agenda.

## Distribuição e coleta

- [YouTube upload retomável](https://developers.google.com/youtube/data/guides/using_resumable_upload_protocol) e [Channels list](https://developers.google.com/youtube/data/reference/rest/v3/channels/list) fundamentam o adaptador privado.
- [YouTube videos.insert](https://developers.google.com/youtube/data/reference/rest/v3/videos/insert), [vídeo e publishAt](https://developers.google.com/youtube/data/reference/rest/v3/videos), [Analytics reports.query](https://developers.google.com/youtube/analytics/reference/reports/query). Verificar auditoria do projeto, escopo de upload, conta/canal e visibilidade efetiva.
- [Instagram API oficial](https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api?entity=request-23987686-af579d08-121e-4897-8f45-5fd41ace49df) e [Facebook Reels](https://www.postman.com/meta/facebook/request/rgkn91u/1-create-reel). As páginas em developers.facebook.com retornaram HTTP 429. As coleções oficiais da Meta documentam autenticação e criação de mídia com conta profissional ou Página.
- [TikTok Content Posting](https://developers.tiktok.com/products/content-posting-api) e [diretrizes](https://developers.tiktok.com/docs/en/content-sharing-guidelines). Direct Post depende de auditoria para visibilidade pública e as diretrizes restringem utilitários internos. Upload de rascunho e publicação final têm fluxos distintos.
- [Postiz](https://github.com/gitroomhq/postiz-app), [Pendpost](https://github.com/pendpost/pendpost), [Postbase](https://github.com/postbasehq/postbase). Referências para calendário, filas, OAuth e aprovação. A cobertura anunciada não comprova permissões de uma conta real.

## Descoberta de produto e conteúdo

- X direto [@OpusClip](https://x.com/OpusClip) retornou 403. Foi observado um resultado indexado de 28/10/2026 sobre AI Producer. A origem técnica disponível é o [blog do fabricante](https://www.opus.pro/blog/opusclip-4-0). O [Product Hunt](https://www.producthunt.com/products/opusclip) e o [Show HN de editor open source](https://news.ycombinator.com/item?id=42806616) serviram para descoberta, sem evidência independente de qualidade.
- [YouTube sobre retenção](https://support.google.com/youtube/answer/9314415?hl=en). Use quedas e picos como observação; compare vídeos de duração e janela de coleta comparáveis.
- Acheiumimo: testar um vídeo com demonstração visível no início e outro com pergunta de uso. Registrar variante e janela por publicação, e observar retenção, clique e atribuição separadamente.
- Corte Político: registrar íntegra, data, pergunta, trecho e resposta posterior. Uma edição de 20–30 s e uma de 60–90 s podem responder a públicos distintos. Medir compreensão em revisão humana e retenção depois de publicar. Conferir agenda e registro de evento para evitar apresentar programação futura como evento ocorrido.
