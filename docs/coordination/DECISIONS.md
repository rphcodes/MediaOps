# Decisões

As decisões anteriores e suas justificativas estão em [ARCHITECTURE_DECISIONS.md](../../ARCHITECTURE_DECISIONS.md).

## 10/11/2026 — Coordenação entre ambientes

Problema: pesquisa e implementação precisam de uma referência compartilhada.
Alternativas: duplicar documentação ou manter arquivos existentes como referência.
Escolha: manter os documentos existentes e adicionar uma fila e transferências em docs/coordination. As pesquisas específicas devem ser registradas em docs/research.
Impacto: links locais funcionam neste diretório e no futuro repositório. A sincronização depende de remoto privado autorizado.
