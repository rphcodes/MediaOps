# Radar técnico

Notas de adequação inicial em 10/11/2026, com pesos iguais e escala 0–10. Em custo, 10 indica baixo custo recorrente. Desempenho estima o encaixe na máquina local a partir de dependências e evidências publicadas. Pontuações sem execução local não são benchmarks.

| Alternativa | Utilidade | Técnica | Maturidade | Custo | Desempenho | Instalação | Manutenção | Integração |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| FFmpeg / FFprobe | 10 | 9 | 10 | 10 | 9 | 10 | 8 | 10 |
| Remotion | 8 | 9 | 9 | 8 | 6 | 7 | 7 | 8 |
| PySceneDetect | 8 | 8 | 8 | 9 | 7 | 7 | 8 | 9 |
| faster-whisper | 9 | 9 | 8 | 8 | 7 | 6 | 7 | 9 |
| OneCore | 8 | 7 | 8 | 10 | 9 | 9 | 8 | 7 |
| Piper | 8 | 8 | 6 | 9 | 8 | 6 | 7 | 8 |
| Ollama | 8 | 8 | 8 | 8 | 5 | 7 | 7 | 9 |
| OpenFilm | 6 | 7 | 5 | 6 | 5 | 5 | 5 | 6 |
| Clipper/OpenShorts | 7 | 7 | 5 | 6 | 5 | 4 | 5 | 6 |
| Postiz | 8 | 8 | 8 | 7 | 6 | 4 | 5 | 7 |
| Pendpost | 6 | 6 | 4 | 8 | 7 | 6 | 5 | 7 |
| Dados Abertos da Câmara | 8 | 8 | 8 | 9 | 8 | 10 | 8 | 9 |
| FreshRSS | 7 | 8 | 8 | 8 | 8 | 5 | 7 | 7 |
| ImageHash | 7 | 7 | 8 | 9 | 8 | 7 | 8 | 8 |

- **Adotar agora.** FFmpeg por binário já disponível, variedade de filtros e resultados nos pilotos. OneCore para pilotos porque as duas vozes locais renderizaram sem custo externo. Câmara por API pública e JSON pequeno. Ollama como integração configurável devido ao JSON Schema e instalação existente; execução local depende do modelo e memória disponíveis.
- **Experimentar em seguida.** PySceneDetect depende de OpenCV e é útil em material com edição de câmeras. faster-whisper traz ASR e timecodes para entrevistas, com trade-off de memória e dependências por aceleração. Piper desloca custo de voz para CPU local e exige instalar e validar pesos/licenças por voz. ImageHash auxilia na deduplicação de imagens de catálogo, sem validar correspondência comercial por si só.
- **Avaliar sob demanda.** Remotion dá vantagem em templates com movimento e componentes reutilizáveis; Chromium e renderização por frames aumentam requisitos. Postiz oferece integração extensa e projeto maduro, com infraestrutura de serviços, revisão de apps e credenciais. Pendpost, menor, é referência para aprovação humana e superfície de integração. FreshRSS agrega várias fontes quando o radar precisar de assinaturas persistentes.
- **Acompanhar.** OpenFilm e Clipper demonstram caminhos para edição guiada por agente e detecção de trechos. A evidência disponível é do mantenedor e o ambiente Windows local não foi validado. A avaliação foi documental. Revisão de commits, issues, cadeia de dependências e licenciamento por versão fica como requisito antes de incorporar código.

Detalhes, licenças e acessos em [RESEARCH_SOURCES.md](RESEARCH_SOURCES.md).
