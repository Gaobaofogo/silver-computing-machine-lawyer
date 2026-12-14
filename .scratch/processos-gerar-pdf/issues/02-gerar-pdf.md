# 02: "Gerar PDF" na página Processos

**Spec:** `docs/specs/processos-gerar-pdf.md`. Read **Solution** (item 3), **Implementation Decisions** ("Gerar PDF", one download at a time, layout) and **Testing Decisions**.

**Blocked by:** 01 (Filtros e colunas do Relatórios na página Processos)

**Status:** ready-for-agent

## What to build

A "Gerar PDF" button in the Processos page header, next to the title. It behaves exactly like the one in Relatórios: it downloads `GET /reports/processos` with the same filters as the table (all pages, no pagination), so the backend picks the title and layout from the party filters. "Novo Processo" stays where it is.

Only one PDF is generated at a time on the page. While "Gerar PDF" runs, the rows' "Exportar PDF" buttons are blocked, and while a row exports, "Gerar PDF" is blocked. The row export keeps its inline error alert. "Gerar PDF" reports failures with a toast.

## Acceptance criteria

- [ ] "Gerar PDF" requests `/reports/processos` with exactly the table's filters: none, Cliente and/or Reclamado, Área/Rito/period.
- [ ] It shows "Gerando..." and `aria-busy` while generating, and can't be clicked twice.
- [ ] It is disabled while the table loads, when the total is 0, and while De > Até (re-enabled once the range is fixed).
- [ ] A failure shows the Portuguese error toast and frees the button.
- [ ] The fallback filename is `relatorio_processos.pdf` when the server sends none.
- [ ] While "Gerar PDF" runs, the row "Exportar PDF" buttons are disabled, and the other way round.
- [ ] The `ProcessoList` tests cover the above (adapted from the Relatórios "Gerar PDF" tests).
