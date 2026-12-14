# Spec: Processos "Gerar PDF": button next to "Novo Processo" and a separator between Processos in the PDF

> **Status:** `ready-for-agent`
> **Area:** frontend (the Processos list, `/processos`) and backend (the layout of the filtered Processos report, `GET /reports/processos`).
> **Builds on:** `docs/specs/processos-gerar-pdf.md` (it put "Gerar PDF" in the page header and made the Processos page the report screen). Everything that spec decided stays, except where "Gerar PDF" sits on the page.

## Problem Statement

On the Processos page the two page actions are far apart. "Gerar PDF" sits in the header, at the far right of the title "Processos". "Novo Processo" sits alone in a toolbar under the filter bar, just above the table. The user sees two action areas and has to look in both to find a button. The two actions belong together: both act on the list below the filters.

In the PDF that "Gerar PDF" downloads (Processo por Reclamado, Processo por Cliente, Processos por Cliente grouped by Reclamado, Relatório de Processos), each Processo is printed as a block of labelled fields (Identificação do Processo, Rito, Réu, Autor, Área, Data, Valor, Nome do rito, Observações). Consecutive blocks are separated only by blank space. With many Processos on a page, especially when Observações run over several lines, the reader can't easily tell where one Processo ends and the next begins.

## Solution

1. **Button placement.** "Gerar PDF" leaves the page header and moves into the toolbar above the table, immediately to the **left** of "Novo Processo". Both buttons are right-aligned together, in this order: `[Gerar PDF] [Novo Processo]`. The header keeps only the title "Processos". "Gerar PDF" keeps its current look (secondary button, "Novo Processo" stays primary) and all its behaviour: same filters as the table, all pages, "Gerando..." while working, disabled while the table loads, when the table is empty, while the date range is invalid and while another PDF on the page is downloading, and the same error toast on failure.

2. **Separator in the PDF.** In the report downloaded by "Gerar PDF" (`GET /reports/processos`), a thin horizontal rule is drawn **between each two consecutive Processo blocks**, across the content width, in the same grey and stroke style as the report's other rules (for example the footer rule). There is no rule before the first block of the report, after the last block, or at the top of a continuation page. In the grouped variant (filter by Cliente only), the rule separates the blocks inside a group. Between the last block of one group and the next Reclamado subtitle there is also a rule, so every Processo is separated from the next. The rule sits in the existing gap between blocks, centred in it, and does not change pagination: a block that fits on a page today still fits.

The other reports that share this layout are unchanged: "Processo por Reclamado" printed from the Reclamados list (`/reports/processos-por-reclamado/{id_reclamado}`) and "Processo por Cliente" printed from the Clientes dialog (`/reports/processos-por-cliente/{id_cliente}`) keep their copy of the Access report with no separator. The per-row "Exportar PDF" (Relatório do Processo, one Processo per document) is also unchanged.

## User Stories

1. As an advogado, I want "Gerar PDF" right next to "Novo Processo", so that all the actions on the Processos list are in one place.
2. As an advogado, I want "Gerar PDF" on the left of "Novo Processo", so that the primary action ("Novo Processo") stays at the right edge, where it is today.
3. As an advogado, I want both buttons above the table, under the filters, so that I set the filters first and then act on the result.
4. As an advogado, I want the page header to show only the title "Processos", so that the header is clean and consistent with the other list pages.
5. As an advogado, I want "Gerar PDF" to keep printing exactly the Processos that match the filters on screen (all pages), so that moving the button changes nothing about what is printed.
6. As an advogado, I want "Gerar PDF" to still show "Gerando..." and block a second click while the PDF is generated, so that I don't download duplicates.
7. As an advogado, I want "Gerar PDF" to still be disabled while the list loads, when the list is empty, while "De" is after "Até" and while another PDF on the page is downloading, so that I can't ask for a report that will fail.
8. As an advogado, I want "Novo Processo" to keep opening the Novo Processo modal, so that creating a Processo works as before.
9. As an assistente, I want the same button placement, so that the screen is the same whatever my role.
10. As a keyboard user, I want "Gerar PDF" to come right before "Novo Processo" in the tab order, so that the order I reach them matches the order I see them.
11. As an advogado reading the Gerar PDF report, I want a horizontal line between each two Processos, so that I can tell at a glance where one Processo ends and the next begins.
12. As an advogado, I want no line above the first Processo or below the last, so that the report doesn't look like it has empty or cut-off entries.
13. As an advogado, I want a Processo that starts a new page not to have a line above it, so that the page doesn't start with a stray line under the repeated title.
14. As an advogado, I want the line in every variant of the report (Processo por Reclamado, Processo por Cliente, Processos por Cliente grouped by Reclamado, Relatório de Processos), so that every report from "Gerar PDF" reads the same way.
15. As an advogado printing a report filtered by Cliente only, I want a line between the Processos of the same Reclamado and also before the next Reclamado's subtitle, so that every Processo is separated from the next.
16. As an advogado, I want the line in the same grey and thin stroke as the report's other lines, so that it fits the letterhead style and doesn't distract from the data.
17. As an advogado, I want the line not to change how many Processos fit on a page, so that reports don't grow longer because of it.
18. As an advogado, I want a report with a single Processo to look exactly as today (no line), so that short reports are unchanged.
19. As an advogado printing "Processo por Reclamado" from the Reclamados list, or "Processo por Cliente" from the Clientes dialog, I want those reports unchanged, so that they still match the Access reports staff know.
20. As an advogado using the per-row "Exportar PDF", I want the Relatório do Processo unchanged, so that the single-Processo document stays as it is.
21. As the office, I want the report's content (titles, filter line, masked documents, Valor da causa hidden for assistentes, filename, ordering, grouping, access log) unchanged, so that only the visual separation is new.

## Implementation Decisions

- **Frontend, Processos list.** The header row contains only the title. The toolbar row above the table (today holding only "Novo Processo", right-aligned) holds "Gerar PDF" then "Novo Processo", with the existing gap between them. "Gerar PDF" keeps its handler, disabled conditions, busy state and default (secondary) variant; only its position in the markup changes. No new component, no change to the shared `ui/` Button. Use the theme's Tailwind names only (no hex, no raw palette classes).
- **Backend, layout of the filtered Processos report.** The shared "Processos por Reclamado" layout module (used by `GET /reports/processos`, `GET /reports/processos-por-reclamado/{id}` and `GET /reports/processos-por-cliente/{id}`) gets an opt-in option to draw a separator between consecutive Processo blocks. Both public generators (`generate_relatorio_processos` and `generate_relatorio_processos_agrupado`) accept a keyword-only flag (for example `separar_fichas: bool = False`). The default keeps today's output, so the two Access-replica endpoints don't change.
- **Who turns it on.** The business-decision module of the filtered report (`relatorio_processos_filtrados`, which already chooses title, filename and grouping) always passes the flag on, for every variant. The route handler doesn't change.
- **How the rule is drawn.** The rule is drawn by the block that follows it, as part of that block's drawing, at the vertical middle of the existing block gap (`_BLOCK_GAP`) above the block's first label. It spans the ficha content width (from the first column to the right margin) and uses the shared `Page.rule` helper with the report's label grey and a thin stroke matching the footer rule. Because it lives inside the gap, the block's height and the `Flow` pagination maths stay the same.
- **When the rule is skipped.** It is skipped for the first block of the document, and for any block placed at the top of a continuation page. The layout must know whether `Flow` placed the block at the continuation top. The simplest way: the draw callback compares the `y` it receives with the continuation top, or `Flow.block` tells the callback whether it broke the page. Pick whichever keeps `Flow` generic; `Flow` is also used by other reports and must not change behaviour for them.
- **Grouped variant.** The rule goes above every block except the first of the document. That includes the combined "subtitle + first ficha" block of each group after the first: there the rule is drawn above the subtitle, in the gap. The keep-with-next rule (subtitle never alone at the foot of a page) is unchanged.
- **No API contract change.** Same endpoint, parameters, status codes, filename, content type and LGPD audit row. No schema or migration change.

## Testing Decisions

- **Good tests check behaviour you can see**: the buttons' order and grouping as a user (or a screen reader) finds them, and what the PDF contains and where it is drawn. They don't check component internals, class names or private layout constants.
- **Seam 1, frontend: `ProcessoList` component test** (prior art: `ProcessoList.test.tsx`, the test "cabeçalho tem "Gerar PDF" ao lado do título…"). Update that test: the heading's container no longer holds "Gerar PDF". "Gerar PDF" and "Novo Processo" share a container, and "Gerar PDF" comes before "Novo Processo" in document order (for example with `compareDocumentPosition`, or by the order of the buttons in that container). The existing tests for "Gerar PDF" (same filters as the table, "Gerando...", disabled states, error toast, one download at a time with the row "Exportar PDF") must still pass unchanged. They prove the move kept the behaviour.
- **Seam 2, backend: `GET /reports/processos` API tests** (prior art: `test_api_relatorio_processos.py`, which reads the PDF through the helpers shared from `test_api_processos_por_reclamado.py`: `_texto`, `_trechos`, `_posicao`, `_paginas`). Add a small helper that finds the horizontal line segments drawn on each page (for example by parsing the page content stream for stroked `m … l` segments with the same y at both ends, or with the PDF library the tests already use). Then check that:
  - with N Processos on one page, there are N−1 separator rules besides the report's fixed rules (letterhead and footer), each lying between the last label of one ficha and the first label of the next;
  - with a single Processo there is no separator;
  - when the fichas run onto a second page, the first ficha of page 2 has no rule above it, and the total count is still "fichas − pages";
  - in the grouped variant (Cliente only, two Reclamados), there is a rule between fichas of the same group and one above the second group's subtitle, and none above the first subtitle;
  - pagination is unchanged: an existing page-break test (for example "subtítulo nunca fica sozinho no fim da página") still puts the same ficha on the same page.
- **Regression guard for the Access replicas**: in `test_api_processos_por_reclamado.py` / `test_api_processos_por_cliente.py`, one test each checks that a report with two or more fichas has no separator rules (the same helper, count = 0 besides the fixed rules).
- Run with `PYTHONPATH=. .venv/bin/pytest apps/api/tests -q` and, in `apps/web`, the vitest suite.

## Out of Scope

- Any change to the other reports that use the same layout (Processo por Reclamado from the Reclamados list, Processo por Cliente from the Clientes dialog), to the Relatório do Processo (row "Exportar PDF"), or to any other report.
- Changing the report's content, ordering, grouping, titles, filter line, filename or the role rules for Valor da causa.
- Restyling the buttons (variants, sizes, icons) or moving "Novo Processo".
- Adding a page break (one Processo per page) between Processos. "Break line" here means a horizontal separator rule.
- Changes to the shared `Flow` pagination behaviour for other reports.

## Further Notes

- The user chose a horizontal rule over extra blank space, and chose to limit the separator to the "Gerar PDF" report.
- Implementation follows the project gitflow: `feature/processos-gerar-pdf-ajustes` from `develop`, in a worktree under `.worktrees/` (see `AGENTS.md` → "Implementação em worktree"). The two parts (frontend button, backend separator) are independent and can be two tickets.
