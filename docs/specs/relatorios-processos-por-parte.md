# Spec: Relatórios: Processos by Cliente and/or Reclamado

> **Status:** `ready-for-agent`
> **Superseded (frontend) by [`processos-gerar-pdf.md`](processos-gerar-pdf.md):** the Relatórios screen was removed; its filters, table and "Gerar PDF" now live on the Processos page (`/processos`), and `/relatorios` redirects there keeping the query string. The backend part (`GET /reports/processos`, the `GET /processos` party filters and list fields) still applies.
> **Base:** reuses the Access-report layout of `docs/specs/processos-por-reclamado.md` and `docs/specs/processos-por-cliente.md` (letterhead, Carlito fonts, two-pass pagination, `America/Fortaleza` footer timestamp, the "one block per Processo" grid). Tenant isolation per ADR-0008, LGPD masking per ADR-0009.

## Problem Statement

The **Relatórios** screen (`/relatorios`) is a generic exporter. The user picks an entity (Processos, Clientes, Reclamados, Movimentações) and a date range, then downloads a CSV or prints the browser page. Nobody uses it for real work: the CSV shows raw ids and enum values, "PDF" is just `window.print()` of a form, and it can't answer the questions the office actually asks.

Those questions are about **parties**:

- "What do we have running for this Cliente?" No report lists every Processo of a Cliente. The existing *Processos por Cliente* PDF needs a Reclamado too, and it can only be started from the Clientes list.
- "What do we have against this Reclamado?" The *Processos por Reclamado* PDF exists, but only as a per-row button on the Reclamados list, and it can't be narrowed by Área, Rito or period.
- "Which Trabalhista cases filed in 2025 does this Cliente have against this company?" There is no way to combine a party with other criteria and print the result.

The user has to go to several screens, or back to Access, to put this together. They also can't see which Processos a report will contain until they open the PDF.

## Solution

Replace the content of `/relatorios` (same sidebar entry "Relatórios", same URL) with a **Processos report screen**:

1. **Filter bar** with six optional filters:
   - **Cliente**: a search-as-you-type combobox. The user types part of the name (or CPF) and picks one Cliente of the Escritório.
   - **Reclamado**: the same kind of combobox, matching name, razão social, CPF or CNPJ.
   - **Área** and **Rito**: selects from the global catalogs.
   - **De** / **Até**: a range on the data de autuação.
2. **Result table** of every Processo of the Escritório that matches *all* filters set, using the same order and pagination as the Processos list. Columns: Número CNJ, Cliente, Reclamado, Área, Rito, Data de autuação, Valor da causa (blank for assistentes), Status. Clicking a row opens the Processo detail (`/processos/{id}`).
3. **"Gerar PDF"** button that downloads an Access-style PDF of exactly the Processos in the table (all pages, not only the visible one). Its layout depends on which party filters are set:

   | Cliente | Reclamado | PDF title | Body |
   |---|---|---|---|
   | — | set | "Processo por Reclamado" | one block per Processo (the existing Processos por Reclamado layout) |
   | set | set | "Processo por Cliente" | one block per Processo (the existing Processos por Cliente layout) |
   | set | — | "Processos por Cliente" | **new:** grouped by Reclamado, one sub-heading per Reclamado with its Processo blocks below |
   | — | — | "Relatório de Processos" | one block per Processo |

   When Área, Rito, De or Até is set, a **filter line** appears under the title, for example "Área: Trabalhista · Rito: Ordinário · Autuação de 01/01/2025 até 31/12/2025". Without extra filters the PDF looks exactly like the Access report.

Every filter is optional, and they combine with AND. With no filter at all the screen lists every Processo of the Escritório, as the Processos list does. Filters live in the URL query string, so reloading, the back button and a shared link restore the same result.

The per-row PDF buttons on the Clientes list (*Processos por Cliente*) and the Reclamados list (*Processos por Reclamado*) **stay** as shortcuts. The old CSV/print exporter and its entity selector are **removed**.

**Who can use it:** any user with a vínculo to the Escritório (advogado or assistente). For assistentes, Valor da causa is blank both in the table and in the PDF (the label stays), matching `GET /processos` and the existing reports.

## User Stories

1. As an advogado, I want the "Relatórios" sidebar entry to open a screen that reports Processos by party, so that I find reports where I already look for them.
2. As an advogado, I want to pick a Cliente by typing part of their name, so that I don't scroll a list of hundreds of Clientes.
3. As an advogado, I want to pick a Cliente by typing part of their CPF, so that I can find them when two Clientes share a name.
4. As an advogado, I want to pick a Reclamado by typing part of their name or razão social, so that I find companies the way I know them.
5. As an advogado, I want to pick a Reclamado by typing part of their CPF or CNPJ, so that I can tell apart Reclamados with similar names.
6. As an advogado, I want to see only Clientes and Reclamados of my current Escritório in the pickers, so that I never report on another office's data.
7. As an advogado, I want to choose only a Cliente and see every Processo where they are the autor, so that I can answer "what do we have running for this person?".
8. As an advogado, I want to choose only a Reclamado and see every Processo against them, so that I can prepare for a hearing or a settlement talk with that Reclamado.
9. As an advogado, I want to choose both a Cliente and a Reclamado and see only the Processos between them, so that I get the same result as the Processos por Cliente report.
10. As an advogado, I want to narrow the result by Área, so that I can separate Trabalhista from Cível cases.
11. As an advogado, I want to narrow the result by Rito, so that I can focus on one procedure.
12. As an advogado, I want to narrow the result by a de/até range on the data de autuação, so that I can report on a period.
13. As an advogado, I want to use Área, Rito or the date range without picking any party, so that I can report on all of the office's Processos in a category or period.
14. As an advogado, I want all filters to combine (AND), so that each extra filter only narrows the result.
15. As an advogado, I want to clear a filter and have the result widen again, so that I can explore without starting over.
16. As an advogado, I want the result table to update when I change a filter, so that I see what the report will contain before I print it.
17. As an advogado, I want the table to show the Número CNJ, Cliente, Reclamado, Área, Rito, data de autuação, valor da causa and status, so that I can check the result at a glance.
18. As an advogado, I want the table to show party names rather than ids, so that I can read it.
19. As an advogado, I want the table paginated like the Processos list, with a total count, so that large results stay usable and I know how many Processos the PDF will contain.
20. As an advogado, I want to click a row to open that Processo's detail, so that I can check or edit a case I spot in the report.
21. As an advogado, I want an empty-state message when no Processo matches, so that I know the filters are too narrow rather than that something broke.
22. As an advogado, I want the "Gerar PDF" button disabled when nothing matches, so that I don't download an empty report.
23. As an advogado, I want the PDF to contain every matching Processo, not only the current table page, so that the printed report is complete.
24. As an advogado, I want the PDF to show the same Processos as the table, so that what I checked on screen is what I print.
25. As an advogado, I want the Reclamado-only PDF to look like the Access "Processo por Reclamado" report, so that staff recognise it.
26. As an advogado, I want the Cliente + Reclamado PDF to look like the existing "Processo por Cliente" report, so that it matches what I already print from the Clientes list.
27. As an advogado, I want the Cliente-only PDF grouped by Reclamado, with a heading per Reclamado, so that I can read a Cliente's cases company by company.
28. As an advogado, I want the Reclamado groups in the Cliente-only PDF in alphabetical order, so that I can find a Reclamado quickly in a long report.
29. As an advogado, I want a PDF with no party filter titled "Relatório de Processos", so that the title doesn't claim a party it doesn't have.
30. As an advogado, I want the PDF to state the Área, Rito and date range I applied, so that a reader knows the report is filtered and not the full picture.
31. As an advogado, I want no filter line when I applied no extra filter, so that the unfiltered report stays identical to the Access one.
32. As an advogado, I want the PDF to keep the office letterhead, the "Página X de Y" footer and the generation date, so that it looks like our other reports.
33. As an advogado, I want CPF and CNPJ in the PDF masked the same way as in the other reports, so that the report follows LGPD.
34. As an advogado, I want the PDF to download with a meaningful filename, so that I can file it with the case documents.
35. As an advogado, I want the button to show "Gerando..." and block a second click while the PDF is generated, so that I don't produce duplicates.
36. As an advogado, I want backend errors (400, 403, 404, 422, 500) shown in Portuguese, so that I understand why the report wasn't generated.
37. As an advogado, I want an invalid date range (De after Até) rejected with a clear message, so that I fix it instead of getting an empty report.
38. As an advogado, I want the filters kept in the URL, so that reloading the page or pressing back keeps my result.
39. As an advogado, I want to share the URL with a colleague in the same Escritório and have them see the same result, so that we can discuss the same report.
40. As an advogado, I want a shared URL whose Cliente or Reclamado belongs to another Escritório to show nothing from that party, so that links can't leak data across tenants.
41. As an assistente, I want to use the same screen and PDF, so that I can prepare reports for the advogados.
42. As an assistente, I want Valor da causa blank in the table and in the PDF, so that the report follows the same visibility rule as the rest of the system.
43. As an advogado, I want the Processos por Cliente and Processos por Reclamado buttons on the Clientes and Reclamados lists to keep working, so that the quick path from a row still exists.
44. As a user without a vínculo, I want the screen to behave like every other business screen (redirect to the welcome page, 403 from the API), so that no data is exposed.
45. As the office's DPO, I want every request of this screen to be logged in `logs_acesso` like the other report and list requests, so that access to personal data stays auditable.
46. As an advogado, I want the old entity/period CSV exporter gone, so that the menu doesn't offer a tool that produces unreadable files.

## Implementation Decisions

### Backend

- **`GET /processos` gains `id_cliente`.** It works like the existing `id_reclamado`: an exact match on the Processo's Cliente, combined with every other filter. An invalid UUID returns 400 with a Portuguese message, as the other id parameters do. A Cliente of another Escritório simply matches nothing; the tenant filter already guarantees that.
- **`GET /processos` items gain the party display names** (`nome_cliente`, `nome_reclamado`), additive and non-breaking. The display name follows the rule the reports already use (Cliente `nome_completo`; Reclamado name or razão social by type). No documents are added to list items.
- **New endpoint `GET /reports/processos`**, gated by `require_vinculo()` (any papel). Query parameters, all optional: `id_cliente`, `id_reclamado`, `area`, `rito`, `data_autuacao_de`, `data_autuacao_ate`. Validation matches `GET /processos` exactly (same 400 messages for a bad UUID, Área, Rito, date format, or `de > ate`).
  - When `id_cliente` / `id_reclamado` is given, the party is loaded through the existing tenant-checked helpers: unknown or another Escritório's party returns 404.
  - The Processo set comes from the **same query function** as `GET /processos` (no pagination), so the table and the PDF can't diverge. The order inside the PDF follows the existing reports' order.
  - No matching Processo: 404 "Nenhum processo encontrado para os filtros informados".
  - Assistente: valor da causa printed blank, as in the existing Processos por Reclamado/Cliente endpoints.
  - Response: `application/pdf` attachment via the existing helper. Filename by case: `processos_por_reclamado_{id}.pdf`, `processos_por_cliente_{idCliente}_{idReclamado}.pdf`, `processos_por_cliente_{id}.pdf`, `relatorio_processos.pdf`.
- **Layout dispatch** (the table in Solution). The Reclamado-only and Cliente+Reclamado cases reuse the existing Processos por Reclamado layout function unchanged except for the new optional filter line. The existing per-party endpoints keep their behaviour and output byte-for-byte in layout terms (no filter line when no extra filter).
- **Layout module changes** (Processos por Reclamado layout):
  - An optional **filter line** under the title, built from the applied Área, Rito and date range, dates formatted DD/MM/AAAA. Omitted when empty. The text is built by a small pure formatting function.
  - An optional **grouping** mode: given Processos plus a group key, it draws a Reclamado sub-heading (display name, masked document) before each group, groups in alphabetical order of the display name, Processos inside a group in the report's usual order. A group heading is never left alone at the bottom of a page (keep-with-next, consistent with the existing two-pass pagination).
  - The header block is party-optional: with no Reclamado (Cliente-only or no-party case) it doesn't print a Reclamado header.
- **Existing endpoints stay**: `/reports/processos-por-reclamado/{id}`, `/reports/processos-por-cliente/{id}` and `/reports/processos-por-cliente/{id}/reclamados` are untouched, so the list-screen buttons keep working. They may delegate to the new code path internally if that keeps them identical.
- **LGPD audit**: `/reports/processos` is under the already-audited `/reports` prefix; no middleware change.
- **No schema change, no migration.**

### Frontend

> Superseded by [`processos-gerar-pdf.md`](processos-gerar-pdf.md): `RelatoriosPage` was deleted and Processos took over this screen.

- **`features/relatorios/RelatoriosPage` is rewritten**; the route `/relatorios` and the Sidebar entry "Relatórios" stay. The old entity selector, CSV/print logic and its CSV-only helpers in `lib/export` are deleted if nothing else uses them.
- **Filters in the URL** via `useSearchParams`, with keys matching the API parameter names (`id_cliente`, `id_reclamado`, `area`, `rito`, `data_autuacao_de`, `data_autuacao_ate`) plus the page, following the pattern of `ProcessoList` / `useEntityList`. The table query and the PDF URL are both built from the same params object.
- **Party pickers** use the existing `ui/Combobox`. Options load from `GET /clientes` and `GET /reclamados` with the typed text sent to the existing name/document filters (debounced), so the search runs on the server and scales past one page. Option label: display name plus masked document. When the page loads with an id in the URL, the picker shows that party's label (fetched by id).
- **Área / Rito** use `SelectField` options from the same source the Processos list uses; **De / Até** are date fields. Client-side check: De after Até shows a field error and doesn't query.
- **Result table** uses `ui/DataTable` with the columns from the Solution, paginated like `ProcessoList`. Row click navigates to `/processos/{id}`. Empty result shows `EmptyState`. Valor da causa renders "—" when the API omits it (assistente).
- **"Gerar PDF"** uses the existing `useReportDownload` hook (Content-Disposition filename, "Gerando...", error toasts in Portuguese). Disabled while the table is loading or its total is 0.
- **Dev proxy**: `/reports` is already forwarded; no new top-level path. Typed response shapes for the new list fields go in `types/api`.

## Testing Decisions

- **Good tests** assert external behaviour only: HTTP status, headers and the text a reader sees in the PDF (and its relative order) on the backend; on the frontend what the user sees and which requests are sent. No assertions on ReportLab internals, private helpers, query construction or exact coordinates.
- **Seam 1: HTTP (backend)**, through `TestClient` + in-memory SQLite + the `current_user` override (`_auth_stub`), as agreed with the user. Two routes:
  - `GET /processos`:
    - `id_cliente` filters.
    - It combines with `id_reclamado`, `area`, `rito` and the dates.
    - Invalid UUID gives 400.
    - Another Escritório's Cliente gives an empty result.
    - Items carry `nome_cliente` / `nome_reclamado`.
    - Assistente still has no `valor_causa`.
  - `GET /reports/processos`:
    - Each of the four layout cases: title text, which Processos appear, Reclamado group headings and their alphabetical order for Cliente-only.
    - Filter line present with the applied values and absent without them.
    - Each extra filter excludes non-matching Processos.
    - Validation 400s mirror `/processos`.
    - Unknown or other-tenant party gives 404.
    - No match gives 404 with the message.
    - No vínculo gives 403.
    - Assistente: valor blank.
    - Masked documents; filename per case.
    - A request writes a `logs_acesso` row.
  - Regression: the existing Processos por Reclamado / Processos por Cliente endpoint tests keep passing unchanged.
  - Prior art: `test_api_processos_por_reclamado.py`, `test_api_processos_por_cliente.py`, `test_api_processos_filtro_nome.py`, `test_listagem_processos_paginacao.py`, `test_lgpd_audit_reports.py`.
- **Seam 2: the `RelatoriosPage` component (frontend)**, with Vitest + Testing Library and mocked fetch inside a `MemoryRouter`. The existing `RelatoriosPage.test.tsx` is replaced.
  - Typing in a picker queries the server and selecting fills the URL.
  - Initial URL params restore the filters and the table.
  - Table rows show names.
  - Row click navigates.
  - Empty state appears and "Gerar PDF" is disabled with no result.
  - "Gerar PDF" requests `/reports/processos` with the same params as the table.
  - Error toast on failure.
  - De > Até blocks the query.
  - Prior art: `ProcessoList.test.tsx`, `ReclamadoList.test.tsx` (report button), `useReportDownload.test.tsx`.
- `dev-proxy.test.ts` keeps guarding that every `apiFetch` path is forwarded.

## Out of Scope

- CSV/Excel export of the result (removed along with the old exporter; may come back later as its own spec).
- Reports on Clientes, Reclamados or Movimentações as entities. This screen is about Processos.
- Filtering by Status, valor da causa, or Movimentação data.
- Selecting several Clientes or several Reclamados at once.
- Changing or removing the per-row report buttons on the Clientes, Reclamados and Processos lists.
- Saved or scheduled reports.
- Changes to the single-Processo report (`/reports/processo/{id}`) or the Cliente documents (Hipossuficiência, Procuração, Contrato).

## Further Notes

- The two existing per-party PDFs become special cases of `/reports/processos`. Keeping their endpoints avoids touching the list screens and their tests. Collapsing them later is a possible cleanup, not part of this spec.
- With no filter, the report can cover every Processo of the Escritório. The PDF is still generated in one request; if this proves slow for large offices, a limit or async generation is a follow-up.
- The Cliente-only layout has no Access counterpart. It deliberately reuses the Processos por Reclamado blocks so that it reads like the reports staff already know.
