# 03: "Exportar PDF" em cada linha de `/processos`

**Spec:** `docs/specs/processos-filtro-por-nome.md`. Read **Frontend — Processos list page** (toolbar and table part) and **Testing Decisions → Frontend seam**.

**Blocked by:** 02 (same component and test file)

**Status:** ready-for-agent

## What to build

- Toolbar: "Novo Processo" + "Exportar CSV" only. `ExportButtons` behaviour on Clientes/Reclamados must not change.
- Last table column with a per-row "Exportar PDF" button: prints that single Processo through the existing `printRows` with the list's export columns/mapping, title "Processo {número}"; accessible name `Exportar PDF do processo {número}`; click does not trigger row navigation.

## Acceptance criteria

- [ ] No "Exportar PDF" in the toolbar; one per row; clicking it calls the print export with exactly that Processo and does not navigate; clicking the row elsewhere still navigates
- [ ] Tests in `ProcessoList.test.tsx`; Clientes/Reclamados list tests pass unchanged; full web suite and typecheck pass
