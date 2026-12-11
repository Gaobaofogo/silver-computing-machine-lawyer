# 02: Campos "Cliente" e "Reclamado" no filtro de `/processos`

**Spec:** `docs/specs/processos-filtro-por-nome.md`. Read **Frontend — Processos list page** (filter bar part) and **Testing Decisions → Frontend seam**.

**Blocked by:** none (the frontend tests mock `apiFetch`; the query params are the contract from ticket 01)

**Status:** ready-for-agent

## What to build

- Processos list filter keys become `area`, `rito`, `data_autuacao_de`, `data_autuacao_ate`, `cliente`, `reclamado`; the "id_reclamado (opcional)" field is removed.
- Text inputs labelled "Cliente" and "Reclamado" after "Até", before "Filtrar".

## Acceptance criteria

- [ ] Fields exist, old field gone; Filtrar sends `cliente=`/`reclamado=` (URL-encoded), resets to page 1, writes URL; fields pre-fill from URL; Exportar CSV loads all rows with the name filters
- [ ] Tests in `ProcessoList.test.tsx`; existing tests updated, not deleted; full web test suite and typecheck pass
