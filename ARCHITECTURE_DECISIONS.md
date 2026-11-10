# Decisões de arquitetura

## 001 · Núcleo local em Node.js e SQLite

Node 24, `node:http` e `node:sqlite` já funcionavam no Windows e mantêm um único runtime para API, painel e fila. O dashboard usa módulos ES e DOM nativo, com CSS responsivo. Para o perfil local individual, a troca da proposta FastAPI/React reduz dependências e reaproveita o ambiente do legado TypeScript. Reavaliar framework, autenticação e PostgreSQL antes de expor em rede ou introduzir múltiplos operadores.

## 002 · Composição via FFmpeg

FFmpeg/FFprobe instalados e validados. O master usa H.264/AAC, ASS incorporado e SRT exportável. Narração é sintetizada por trecho e os tempos vêm das durações reais dos WAV. A prévia tem resolução menor para revisão. Remotion permanece candidato para composições mais ricas. OneCore oferece voz pt-BR offline para testes e exige verificação da licença aplicável antes de uma operação comercial. Modelos externos serão opcionais.

## 003 · Aprovação vinculada ao conteúdo

A aprovação guarda versão, hash do briefing + MP4 e lista de destinos. Nova revisão cria estado ROTEIRO e cancela entregas ainda não registradas da revisão anterior. Agenda tem chave por produção/revisão/plataforma/conta e guarda o identificador informado por conta. O worker converte horários vencidos em tarefa manual. A fila de renderização reivindica tarefas em transação e recupera uma interrupção até o limite definido. O suporte a concorrência supõe uma instância ativa por diretório de dados.

## 004 · Proveniência antes de automação externa

Briefings editoriais exigem fonte; mídia exige origem/direitos. O feed da Câmara só retorna pistas editoriais. Os campos comerciais ausentes continuam vazios. O CSV de métricas guarda fonte e período e só aceita IDs de entregas registradas no workspace. A aplicação não envia mídias para análise externa.

## 005 · Publicação assistida como modo operacional inicial

Conectores automáticos precisam de autorização por conta, credenciais seguras e verificações reais de elegibilidade. Em um conector futuro, persistir o ID da sessão ou do post antes de novas tentativas, reconciliar respostas ambíguas e bloquear reenvio após perda de confirmação. Emissão de um pedido remoto e publicação observada são estados separados. Shopee fica em fluxo manual. O projeto local pode operar sem integrar nenhuma conta.
