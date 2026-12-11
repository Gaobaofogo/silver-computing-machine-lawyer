# 01: Filtros `cliente` e `reclamado` em `GET /processos`

**Spec:** `docs/specs/processos-filtro-por-nome.md`. Read **API contract**, **Data layer** and **Testing Decisions → Backend seam**.

**Blocked by:** none

**Status:** ready-for-agent

## What to build

- `GET /processos` accepts optional `cliente` and `reclamado` query params (trimmed; blank = no filter).
- `list_processos` gains `cliente` / `reclamado` kwargs: case-insensitive "contains" via the existing `_like` helper; Cliente by `nome_completo`, Reclamado by display name (`razao` for pj, `nome` for pf); joins constrained to the user's Escritório; Processos without that party excluded only when filtering by it.
- Ordering, pagination, `total`, response shape and assistente `valor_causa` hiding unchanged. `id_reclamado` param stays.

## Acceptance criteria

- [ ] Every backend case listed in the spec's Testing Decisions, at the HTTP seam, in a new `apps/api/tests/test_api_processos_filtro_nome.py`
- [ ] Full backend suite passes
