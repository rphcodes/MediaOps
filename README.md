# MediaOps

Estúdio audiovisual local para Windows. Cadastre um briefing no Acheiumimo ou Corte Político, envie mídias, renderize, revise a prévia e exporte a revisão aprovada. A agenda é de entrega assistida e as métricas entram por CSV.

## Iniciar

Requisitos observados neste computador: Node.js 24, FFmpeg/FFprobe com libass e loudnorm, Windows PowerShell e vozes pt-BR Maria/Daniel do Windows. O núcleo não instala dependências npm. Se faltar uma voz, instale a voz correspondente nas configurações de idioma/fala do Windows ou selecione a outra voz pt-BR.

```powershell
Set-Location "$env:USERPROFILE\Documents\MediaOps"
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start.ps1
```

Abra [http://127.0.0.1:8765](http://127.0.0.1:8765). Use Ctrl+C no terminal para parar. O primeiro início cria e migra o banco. Mantenha uma instância usando cada diretório de dados.

## Fluxo

1. Selecione o workspace e abra **Nova produção**. Informe demonstração/fato, contexto e a fonte. O template cria cenas editáveis. Em **Fontes**, é possível importar o CSV da aba Produtos ou consultar a agenda pública da Câmara.
2. Use **Interno** para testes. No modo **Editorial**, registre a fonte, a autorização de uso e a variante comercial ou a data da fonte política. Envie até 16 arquivos PNG, JPEG, MP4 ou MOV H.264 de até 120 MiB cada, na ordem das cenas. O motor alterna os materiais pelo roteiro. Em Corte Político, use **Editar roteiro** após enviar o vídeo para preservar o áudio original de um trecho. Indique a mídia, número da cena, início e fim. Escreva a transcrição literal na linha dessa cena. As outras cenas recebem narração sintetizada.
3. Clique em **Renderizar**. A revisão oferece prévia de 540 × 960, MP4 1080 × 1920, SRT, metadados e QA. Um novo roteiro cria outra versão. A aprovação anterior e seus destinos ficam no histórico da versão anterior.
4. Revise o contexto, pronúncia, mídias e direitos. Para conteúdo editorial, inclua cada destino como `Plataforma | Conta`, usando YouTube, Instagram, Facebook, TikTok ou Shopee. Pilotos internos aceitam revisão sem destinos. Aprovar uma revisão com destinos é requisito para agendar a entrega.
5. Escolha a data e hora de São Paulo. Quando vencer, o agendamento fica pronto para publicação manual. Depois da publicação autorizada, registre ID externo e link de evidência. O painel guarda o que foi informado manualmente.
6. Para importar métricas, use o ID local de agendamento mostrado na agenda e o cabeçalho `schedule_id,metric,start,end,source,value,limitation`. Datas em AAAA-MM-DD. Use ponto decimal e proporções 0–1. Use `views`, `likes`, `comments`, `shares`, `average_view_seconds`, `completion_rate`, `retention_rate`, `clicks`, `orders`, `conversions`, `commission_brl` ou `followers`. Aspas CSV permitem fontes com vírgulas. Importar a mesma combinação de publicação, métrica, período e fonte atualiza a observação correspondente.

Em **Fontes**, os CSVs das abas Ofertas, Links e Resultados podem ser carregados para revisão. O sistema usa respectivamente `observacao_id`, `link_id` e `resultado_id` para comparar registros no workspace. A confirmação grava somente os IDs novos no banco local. Registros iguais são ignorados e conflitos ficam disponíveis no lote para análise. A planilha de origem não é alterada. Os valores importados são armazenados como texto e ainda não alimentam o painel de métricas nem atualizam o catálogo.

A consulta direta ao Google Sheets é opcional. Antes de iniciar o servidor, configure `MEDIAOPS_GOOGLE_ACCESS_TOKEN` como variável de ambiente com um token OAuth de leitura válido para a planilha. Na tela **Fontes**, informe o ID da planilha e selecione a aba. A leitura contempla as primeiras 200 linhas, incluindo o cabeçalho, e bloqueia quando encontra conteúdo na linha 201. As demais linhas, caso existam após uma lacuna, não são verificadas. A API foi testada com resposta simulada e requer validação com token real. O token expira e deve ser renovado fora do MediaOps.

### Opcional

Copie `.env.example` para `.env` para configurar porta e modelo Ollama. Inicie o Ollama separadamente com um modelo baixado para inferência local. Use **Sugerir cenas com Ollama** no editor de um rascunho. Os campos do briefing são enviados ao serviço local para gerar um rascunho que requer revisão humana. A sugestão não é salva automaticamente. Mantenha recursos de nuvem do Ollama desativados para briefings privados.

### YouTube privado por linha de comando

O adaptador é opcional e sua validação foi por respostas simuladas. Para um teste real autorizado, configure um app OAuth com os escopos de consulta de canal e upload, obtenha o consentimento para a conta correta e injete `MEDIAOPS_YOUTUBE_ACCOUNTS` no ambiente do processo por meio de um gerenciador de segredos. A configuração é um array JSON com `workspace`, `channelId`, `clientId`, `clientSecret` e `refreshToken` por vínculo. Use o ID `UC…` do canal como conta no destino aprovado. Para este adaptador, combine os escopos `youtube.readonly` e `youtube.upload` no consentimento. Aguarde o agendamento ficar pronto e confirme o envio específico:

```powershell
npm run youtube -- ID_DA_AGENDA --confirm-private
```

O comando valida canal e hash do MP4 e envia como privado. A confirmação do upload não é confirmação de publicação pública. Em resposta ambígua, o registro impede nova tentativa automática. Se o processo for interrompido em `ENVIANDO`, verifique o YouTube Studio e reconcilie a tentativa antes de alterar a agenda. A versão atual não tem ação de reconciliação administrativa pela interface.

### Manutenção e testes

```powershell
npm test
node tests/http.integration.mjs
# Opcional, Ollama parado e modelo local baixado:
node tests/ollama.live.mjs
npm run pilot
npm run backup
```

O teste HTTP abre um servidor temporário apenas em loopback. O comando de pilotos cria ou recupera as duas produções internas de teste. Execute os comandos de pilotos e backup com o servidor parado. O backup grava banco e arquivos em `storage/backups/<data>` e cria `COMPLETE.txt` ao terminar. Para restaurar, aponte `MEDIAOPS_STORAGE` para uma cópia separada do backup e valide antes de retomar a operação.

A instância é para uso local individual, ligada a `127.0.0.1`. Os arquivos e o banco permanecem em `storage/` e são protegidos pelo acesso à conta Windows. Consulte [PROJECT_STATUS.md](PROJECT_STATUS.md) para o estado verificado e as pendências.
