# 02: "Exportar PDF" de cada linha baixa o Relatório do Processo

**Spec:** `docs/specs/relatorio-processo.md`. Read **Frontend — Processos list page** and **Testing Decisions → Frontend seam**.

**Blocked by:** none (the frontend tests mock `apiDownload`; the URL is the contract from ticket 01)

**Status:** ready-for-agent

## What to build

- Row "Exportar PDF" on `/processos` calls `apiDownload('/reports/processo/{processo_id}', 'processo_{processo_id}.pdf')`, one at a time ("Gerando...", `aria-busy`, all row buttons disabled), errors in a `role="alert"` above the table; browser print removed from this page. Prior art: `features/reclamados/ReclamadoList.tsx`.

## Acceptance criteria

- [ ] Frontend cases in the spec, in `ProcessoList.test.tsx`; existing per-row tests updated, not deleted
- [ ] Full web suite and typecheck pass
