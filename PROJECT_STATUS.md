# MediaOps · Estado em 10/11/2026

Primeira versão operacional local. Windows, Node 24.21.0, FFmpeg/FFprobe 9.0.2 e OneCore pt-BR. Entrada em http://127.0.0.1:8765. Guia em [README.md](README.md).

| Missão | Classificação | Evidência e pendência |
|---|---|---|
| 01 · Inventário | IMPLEMENTADO E TESTADO | Diretórios de desenvolvimento, versões, commits, código, testes e amostras com FFprobe. TypeScript dos dois motores antigos passou com `--noEmit`. Não houve teste de operação autenticada no legado. |
| 02 · Pesquisa | PARCIAL | Comparação documental de GitHub, X indexado, comunidades e fontes primárias. Acesso direto ao X retornou 403. Faltam inspeção profunda da cadeia de dependências, triagem de issues e benchmarks dos candidatos que ainda não entraram no runtime. |
| 03 · Arquitetura | IMPLEMENTADO E TESTADO | Monólito modular, esquema versionado, decisões registradas. |
| 04 · Núcleo | IMPLEMENTADO E TESTADO | SQLite, API REST local, workspaces, fila, recuperação e histórico. Isolamento lógico para uso local individual. |
| 05 · Pipeline | IMPLEMENTADO E TESTADO | Template estruturado, voz pt-BR, upload PNG/JPEG/MP4/MOV H.264, composição, SRT e preview, master H.264/AAC. Verificação de streams, proporção, resolução, duração, decodificação, preto e pico de áudio. Silêncio é sinalizado. Fidelidade, direitos e sincronização percebida continuam em revisão humana. |
| 06 · Dashboard | IMPLEMENTADO E TESTADO | Kanban, formulário, player com resposta Range 206, revisão, exportação e filtros de agenda. Edge confirmou o DOM de produção com dados persistidos. Interações da interface não receberam teste E2E de browser completo. |
| 07 · Especialização | PARCIAL | Dois templates e vozes, fonte/direitos obrigatórios no modo editorial, catálogo CSV com IDs, agenda da Câmara verificada via API real. O editor aceita um trecho de fonte por timecode com áudio original e transcrição literal informada. Faltam transcrição automática, seleção automática de cortes, validação comercial de oferta, ingestão de resultados antigos e QA multimodal. |
| 08 · Publicação | PARCIAL | Agendamento e confirmação manual testados após reinício. Shopee manual. Upload privado YouTube implementado e testado com mocks, pendente de OAuth autorizado e teste real. Instagram, Facebook, TikTok e publicação pública automática ainda sem conector operacional. |
| 09 · Analytics | PARCIAL | Importação CSV e deduplicação por fonte/período testadas com fixtures. A aplicação aceita relatórios reais. Nenhum resultado comercial ou social real foi importado nesta entrega. Coleta automática e análise por IA ainda não implementadas. |
| 10 · Consolidação | PARCIAL | Script PowerShell, testes, backup SQLite e dos arquivos concluído. Faltam teste de restauração completo e avaliação com materiais reais. |

## Testes e evidências

- `npm test` passou 7 testes. Catálogo, integridade de revisão, idempotência da agenda, controle de destinos, reinício simulado, CSV e protocolo do YouTube simulado.
- `node tests/http.integration.mjs` passou em servidor temporário de loopback. Criou produção, enviou MP4, preservou um trecho de áudio de origem, sintetizou as demais cenas, renderizou em 60 fps, validou prévia e SRT, aprovou, agendou, reiniciou, registrou fixture de entrega e importou CSV.
- `npm run pilot` produziu a revisão 2 dos dois pilotos. Acheiumimo 17,43 s, Maria. Corte Político 20,00 s, Daniel. Ambos 1080 × 1920, 30 fps, H.264/AAC, silêncio prolongado não sinalizado. Inspeção de quadros das duas revisões confirmou layout e identificação de simulação. Escuta e revisão editorial integral cabem ao operador.
- `npm run backup` gerou `storage/backups/2026-11-10T05-52-36-210Z`. A leitura independente passou em `PRAGMA integrity_check` e os hashes dos dois MP4 coincidiram com os originais.
- A consulta de sete dias à agenda oficial da Câmara retornou 20 eventos na execução de 10/11/2026.
- `node tests/ollama.live.mjs` executou `llama3.1:8b` já instalado em loopback, com modo sem nuvem e briefing fictício. A resposta passou no contrato de cenas. O resultado ainda exigiu revisão editorial, pois o modelo incluiu texto que extrapolava a demonstração.
- Os testes de entrega e métricas usam valores identificados como fixtures. O dashboard de operação contém os dois pilotos internos em revisão.

## Artefatos da revisão 2

- Acheiumimo: `storage/jobs/4eafd1db-513c-4a49-8716-48bb7a316758/v2/final.mp4`
- Corte Político: `storage/jobs/498d0053-1ed6-43d0-9995-dd68970a8a64/v2/final.mp4`

Cada diretório inclui prévia, SRT e relatório de qualidade. São ilustrações internas e rotuladas como simulações.

## Retomada

1. Reexecutar `npm test` e iniciar com `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start.ps1`.
2. Validar uma produção editorial de cada marca com mídia autorizada, voz liberada para o uso pretendido, revisão de conteúdo e verificação da publicação assistida.
3. Evoluir transcrição e seleção de cortes, e validar a importação comercial em staging com arquivos reais antes de qualquer reconciliação com a fonte.
4. Validar OAuth e upload privado YouTube com autorização específica. Projetar entrega pública conforme elegibilidade real, com reconciliação de estado remoto antes de qualquer nova tentativa.
5. Construir coleta autorizada de métricas, comparações por períodos e automação por plataforma. Shopee segue manual.

## Evolução comercial

Ofertas, Links e Resultados podem ser preparados por CSV ou pela API de leitura do Google Sheets para revisão local. O lote mostra registros novos, iguais e conflitos por campo e confirma somente inserções novas, reavaliando o estado dentro da transação. A API do Sheets foi validada com mock. A conexão autenticada real do servidor e a integração dos registros com analytics permanecem pendentes. O conector Metricool do chat identificou as duas marcas, mas não constitui autenticação da aplicação local.
