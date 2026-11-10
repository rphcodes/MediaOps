# Auditoria e reaproveitamento

Auditoria de 10/11/2026. Foram verificadas as pastas solicitadas e os repositórios diretamente relacionados, em leitura. Verificação de TypeScript com `tsc --noEmit --incremental false` e inspeção de MP4 existentes via FFprobe. Os resultados abaixo distinguem funcionamento de componentes isolados e funcionamento da operação.

| Componente | Evidência | Decisão |
|---|---|---|
| `%USERPROFILE%\.gemini\antigravity\scratch\Affiliate_Engine` | Python, commits fcee67a/09d65dc/ad0f81e, pipeline e testes M02/M03. M03 escreve em storage e usa dados simulados. Não foi executado no diretório legado. | **REFATORAR.** Reaproveitar os padrões de duração por áudio, quadros verticais, FFprobe, loudnorm e aprovação. Extratores com sessão persistente permanecem fora do runtime. |
| `corte-politico-engine` | Node/Express/TypeScript/Zod. HEAD 9a2e760. Checagem de tipos passou. Quatro MP4 em storage abriram como 1080 × 1920 H.264/AAC, 6–12 s. Há rascunhos sem commit. | **REFATORAR.** Referência para composição e edição de entrevistas. Antes de portar captura e TTS, isolar direitos, revisar atribuição e validar com fixture descartável. |
| `shopee-tiktok-affiliate-engine` | TypeScript/Express, msedge-tts, Supabase/pg, extensão Chrome, minerador, compositor e publicador. HEAD 5da6371 com alterações locais. Checagem de tipos passou. Quatro MP4 1080 × 1920 com AAC e 15–26,14 s. | **REFATORAR.** Reaproveitar ideias de deduplicação e revisão. **INVESTIGAR** integrações e permissões, especialmente extensão, sessão, download e envio de criativos. |
| `master-hub` | Pasta com server.js, package.json e public, sem histórico Git disponível no caminho. Nenhum teste executado. | **INVESTIGAR** função operacional antes de reaproveitar. |
| SV Guard e n8n | Código e relatórios em `Documents\Codex\2026-11-06\sv_guard_1_0` e `OneDrive\Documentos\Acheiumimo\automacao\integracoes`. A ponte `bridge33.py` tem dispatcher de operações. `commercial_form33.py` tem atualização por serviço/campanha. A disponibilidade ao vivo não foi aferida. | **REFATORAR.** Transportar a regra de aprovação e a separação de evidência técnica/editorial. Avaliar regressões em cópia antes de adotar runtime legado. |
| Commerce Engine no Drive | Leitura de metadados confirmou 15 abas no banco atual, 10 no backup técnico. Cabeçalhos confirmaram `produto_id`, `oferta_id`, `observacao_id`, `link_id`, `publicacao_ref` e `chave_dedup` nas tabelas pertinentes. | **REUTILIZAR** IDs comerciais via CSV da aba Produtos. **INVESTIGAR** importador/ponte de comércio e migração de ofertas, links e resultados. |

A planilha mantém a fonte de verdade comercial. O SQLite guarda produção, revisões, decisões e entrega. Importações de Produtos registram lote e preservam registros já existentes. Para ofertas, links e resultados, o próximo adaptador deve importar primeiro para staging, mapear IDs externos, detectar conflitos por chave de origem e revisar um diff antes de sincronizar.

- [Banco operacional](https://docs.google.com/spreadsheets/d/1y_AMSD6LJSaFwV0hwniu75-tfdL_NjYEloAdJggyqu0/edit)
- [Backup técnico](https://docs.google.com/spreadsheets/d/17GH2GV6jbTly2r7OkT1_in8e_a0c_mYVCtPY3jDwmTE/edit)
