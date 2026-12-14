# Spec: Processos absorbs Relatórios: "Gerar PDF" on the Processos page

> **Status:** `ready-for-agent`
> **Area:** frontend only: the Processos list (`/processos`), the Relatórios screen (`/relatorios`), the Sidebar and the routes. No backend change.
> **Supersedes:** the frontend part of `docs/specs/relatorios-processos-por-parte.md` (the screen moves into Processos) and the free-text Cliente/Reclamado filter bar of `docs/specs/processos-filtro-por-nome.md`. The per-row "Exportar PDF" from `docs/specs/relatorio-processo.md` stays.

## Problem Statement

The office has two screens that list the same thing. **Processos** (`/processos`) lists the Escritório's Processos with filters, a "Novo Processo" button and a per-row "Exportar PDF". **Relatórios** (`/relatorios`) lists the same Processos, from the same `GET /processos` query, with almost the same filters, and adds a single **"Gerar PDF"** button that prints the filtered result as an Access-style report.

For the user this is a duplicate. They filter the Processos list, then realise they want it on paper, and have to go to another menu entry and set the same filters again. The two screens also disagree in small ways that make the duplication confusing:

- Processos filters a party by typing part of a name and clicking "Filtrar"; Relatórios uses a search box that picks one Cliente or Reclamado and refreshes at once.
- Processos shows raw Área/Rito codes and no party names; Relatórios shows the labels, the Cliente and Reclamado names, formatted dates and values.
- Relatórios rejects a "De" later than "Até"; Processos silently sends it.

The user wants one place: the Processos page, with a "Gerar PDF" that works exactly as it does on Relatórios today, and the Relatórios entry gone.

## Solution

The **Processos page becomes the report screen**. It keeps its title, "Novo Processo" and the per-row "Exportar PDF", and takes over everything Relatórios does:

1. **Filter bar** identical to Relatórios: Cliente and Reclamado search pickers (pick one party of the Escritório by name or document), Área and Rito selects, De / Até dates on the data de autuação. Each change applies at once (no "Filtrar" button), returns to page 1 and is written to the URL with the API parameter names (`id_cliente`, `id_reclamado`, `area`, `rito`, `data_autuacao_de`, `data_autuacao_ate`). A "De" after "Até" shows a field error and doesn't query.
2. **Table** with the Relatórios columns (Número CNJ, Cliente, Reclamado, Área, Rito, Data de autuação, Valor da causa, Status), plus the existing actions column with the row's "Exportar PDF". Row click still opens the Processo detail.
3. **"Gerar PDF"** in the page header, next to the title, behaving exactly like Relatórios: it downloads `GET /reports/processos` with the same filters as the table (all pages), its title and layout chosen by the backend from the party filters (Processo por Reclamado, Processo por Cliente, Processos por Cliente grouped by Reclamado, Relatório de Processos) with the Área/Rito/period line. It shows "Gerando..." while working, is disabled while the table loads, when the table is empty and while the date range is invalid, and a failure shows a Portuguese error toast.

**Relatórios is removed**: no Sidebar entry, no screen. Opening `/relatorios` (old bookmark or shared link) redirects to `/processos` with the same query string, so a shared report link still lands on the same result.

## User Stories

1. As an advogado, I want a "Gerar PDF" button on the Processos page, so that I can print what I'm looking at without changing screens.
2. As an advogado, I want "Gerar PDF" to print every Processo that matches the current filters, not only the visible page, so that the report is complete.
3. As an advogado, I want "Gerar PDF" to use exactly the filters shown on screen, so that what I checked in the table is what I print.
4. As an advogado, I want the PDF to be the same report Relatórios produced (title, layout, letterhead, footer, filter line, masked documents, filename), so that nothing changes on paper.
5. As an advogado, I want filtering by Reclamado only to produce the "Processo por Reclamado" report, so that it matches the Access report staff know.
6. As an advogado, I want filtering by Cliente and Reclamado to produce the "Processo por Cliente" report, so that it matches the report I print from the Clientes list.
7. As an advogado, I want filtering by Cliente only to produce the report grouped by Reclamado, so that I can read a Cliente's cases company by company.
8. As an advogado, I want a report with no party filter titled "Relatório de Processos", so that the title doesn't claim a party.
9. As an advogado, I want the PDF to state the Área, Rito and period I applied, so that a reader knows the report is filtered.
10. As an advogado, I want "Gerar PDF" to show "Gerando..." and block a second click while the PDF is generated, so that I don't download duplicates.
11. As an advogado, I want "Gerar PDF" disabled when no Processo matches, so that I don't try to download an empty report.
12. As an advogado, I want "Gerar PDF" disabled while the table is still loading, so that I don't print before I see the result.
13. As an advogado, I want "Gerar PDF" disabled while "De" is after "Até", so that I never print with filters different from those on screen.
14. As an advogado, I want a failed PDF to show a Portuguese message and free the button again, so that I understand what went wrong and can retry.
15. As an advogado, I want to pick a Cliente by typing part of their name, so that I don't scroll through hundreds of Clientes.
16. As an advogado, I want to pick a Cliente by typing their CPF, so that I can tell apart Clientes with the same name.
17. As an advogado, I want to pick a Reclamado by typing part of their name or razão social, so that I find companies the way I know them.
18. As an advogado, I want to pick a Reclamado by typing their CPF or CNPJ, so that I can tell apart similar Reclamados.
19. As an advogado, I want the pickers to offer only Clientes and Reclamados of my current Escritório, so that I never filter by another office's party.
20. As an advogado, I want to clear the Cliente or Reclamado picker and have the list widen again, so that I can explore without starting over.
21. As an advogado, I want Área, Rito and the De/Até range to combine with the party filters (AND), so that each filter only narrows the list.
22. As an advogado, I want the table to refresh as soon as I change a filter, so that I see the report's content before printing.
23. As an advogado, I want changing a filter to return to page 1, so that I don't land on an empty page past the end.
24. As an advogado, I want a "De" later than "Até" flagged on the field and not queried, so that I fix the range instead of getting an empty list.
25. As an advogado, I want the filters kept in the URL, so that reloading, the back button and a shared link restore the same list.
26. As an advogado, I want a URL with a Cliente or Reclamado id to show that party's name in the picker, so that I can see which filter is active.
27. As an advogado, I want a shared URL whose party belongs to another Escritório to show no label and no data from it, so that links can't leak data across tenants.
28. As an advogado, I want the table to show the Cliente and Reclamado names, so that I can tell cases apart without opening them.
29. As an advogado, I want Área and Rito shown with their labels, dates as DD/MM/AAAA and values in reais, so that the list is readable.
30. As an advogado, I want the table paginated with a total count, so that I know how many Processos the PDF will contain.
31. As an advogado, I want the empty state to say no Processo matches the filters, so that I know the filters are too narrow rather than that something broke.
32. As an advogado, I want each row to keep its own "Exportar PDF", so that I can still print a single Processo.
33. As an advogado, I want only one PDF generated at a time on the page (list report or a row's report), so that downloads don't pile up.
34. As an advogado, I want clicking a row (outside its button) to open the Processo detail, so that navigation keeps working.
35. As an advogado, I want "Novo Processo" to keep working, including the `?novo=1` and `/processos/novo` links, so that creating a Processo is unchanged.
36. As an advogado, I want the "Relatórios" entry gone from the sidebar, so that the menu has no duplicate screen.
37. As an advogado, I want an old `/relatorios` link to open the Processos page with the same filters, so that bookmarks and shared links keep working.
38. As an assistente, I want the same filters and "Gerar PDF", so that I can prepare reports for the advogados.
39. As an assistente, I want Valor da causa blank in the table and in the PDF, so that the visibility rule stays the same.
40. As a user without a vínculo, I want the Processos page to behave as before (welcome redirect, 403 from the API), so that no data is exposed.
41. As the office's DPO, I want the list and report requests logged in `logs_acesso` as before, so that access stays auditable.

## Implementation Decisions

- **Frontend only.** `GET /processos` (with `id_cliente` / `id_reclamado` and party names in items) and `GET /reports/processos` already exist and are unchanged. The `cliente` / `reclamado` name-contains parameters of `GET /processos` stay in the API; the page just stops sending them.
- **The Processos list component absorbs the Relatórios screen.** Concretely it takes over:
  - the filter set and URL keys (`id_cliente`, `id_reclamado`, `area`, `rito`, `data_autuacao_de`, `data_autuacao_ate`, plus page) through `useEntityList`;
  - the React Hook Form filter form inside `FormProvider` with `noValidate`, synced both ways with the URL (URL → form on reload/back; form → URL on change, only for valid ranges), using `SelectField` / `Field` from `fields/` and the shared Área/Rito options;
  - the De > Até validation with the same message;
  - the Relatórios columns and formatting (labels, names, `formatDate`, `formatBRL`, status badge) plus the existing actions column;
  - the "Gerar PDF" button and its rules (disabled while generating, loading, empty, or invalid range; "Gerando..."; error toast; download of the report URL built from the same filters as the table, filename `relatorio_processos.pdf` as fallback when the server gives none).
  The free-text Cliente/Reclamado inputs, the hand-rolled `<select>`/`<input>` controls and the "Filtrar" button go away.
- **The Cliente/Reclamado pickers move into the processos feature** unchanged in behaviour (server search, debounce, document detection, label by id, Reclamado name+razão or CPF+CNPJ union). Their query keys and doc comment stop mentioning Relatórios.
- **One report download at a time.** The page uses a single `useReportDownload` instance for both the list "Gerar PDF" and the row "Exportar PDF", so starting one blocks the other. The row export keeps its current inline error alert above the table; "Gerar PDF" keeps the toast it had in Relatórios.
- **Layout:** header row with the "Processos" title on the left and "Gerar PDF" on the right; "Novo Processo" stays where it is today. Empty state text becomes "Nenhum processo encontrado para os filtros informados."
- **Relatórios removed:** the relatorios feature folder (page, tests, pickers once moved) is deleted; the Sidebar loses the "Relatórios" item; the `/relatorios` route becomes a redirect to `/processos` that keeps the query string (`replace`). The query keys are identical on both screens, so old report links restore the same filters.
- **Dev proxy:** no change; `/processos`, `/clientes`, `/reclamados` and `/reports` are already forwarded.
- **Docs:** mark `relatorios-processos-por-parte.md` (frontend section) and the filter-bar part of `processos-filtro-por-nome.md` as superseded by this spec. Update `CLAUDE.md` / `docs/ui/` only where they mention the Relatórios screen.

## Testing Decisions

- **Good tests** check what the user sees and which requests go out: labels, rows, button states, URL, the `apiFetch`/fetch calls and their query strings. No assertions on hook internals, form state objects or component structure.
- **Seam: the `ProcessoList` component** (agreed with the user), rendered with Vitest + Testing Library inside a `MemoryRouter` with mocked fetch, exactly as `ProcessoList.test.tsx` and `RelatoriosPage.test.tsx` do today. The Relatórios tests move here and are adapted; the old free-text filter tests are replaced. Cover:
  - no filter lists the Escritório's Processos with party names and total;
  - URL restores filters, page and party labels; other-tenant id shows no label;
  - changing a filter writes the URL, returns to page 1 and refetches; clearing a picker widens the list;
  - picker searches: Cliente by name and CPF, Reclamado by name+razão and CPF+CNPJ;
  - De > Até shows the error, doesn't query, and disables "Gerar PDF" until fixed;
  - "Gerar PDF" requests `/reports/processos` with the same filters as the table (none, parties, Área/period), shows "Gerando...", is disabled with no result, and a failure shows the Portuguese toast and frees the button;
  - while "Gerar PDF" runs, row "Exportar PDF" buttons are disabled, and vice versa;
  - existing behaviour kept: row "Exportar PDF" downloads that Processo and doesn't navigate, its error alert, row click navigates, status badge, "Novo Processo" modal via `?novo=1`.
- **Routing/sidebar checks** in the existing `Sidebar.test.tsx` (no "Relatórios" link) and an App-level route test that `/relatorios?…` lands on `/processos?…` with the same query.
- `dev-proxy.test.ts` keeps guarding forwarded paths. Backend tests are untouched and must keep passing.
- Prior art: `ProcessoList.test.tsx`, `ProcessoList.novo.test.tsx`, `RelatoriosPage.test.tsx`, `Sidebar.test.tsx`, `useReportDownload` tests.

## Out of Scope

- Any backend change, including removing the `cliente` / `reclamado` name-contains parameters of `GET /processos`.
- Changes to the PDF layouts or to `/reports/processos` behaviour.
- Free-text (partial name) party filtering on the Processos page.
- Selecting several Clientes or Reclamados at once; filtering by Status or valor da causa.
- The per-party report buttons on the Clientes and Reclamados lists, and the single-Processo report.
- CSV/Excel export.

## Further Notes

- The redirect keeps old `/relatorios` links working; it can be dropped later once nobody uses them.
- With no filter, "Gerar PDF" prints every Processo of the Escritório in one request, as Relatórios already did; a limit or async generation stays a possible follow-up.
