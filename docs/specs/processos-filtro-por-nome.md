# Spec: Processos — filtrar por nome do Cliente e do Reclamado, "Exportar PDF" por linha

> **Status:** `ready-for-agent`
> **Area:** the Processos list page (`/processos`) and `GET /processos`.
> **Filter bar superseded by [`processos-gerar-pdf.md`](processos-gerar-pdf.md):** the free-text Cliente/Reclamado inputs, the hand-rolled controls and the "Filtrar" button were replaced by the Cliente/Reclamado pickers and the instant-apply filters of the former Relatórios screen. The per-row "Exportar PDF" stays.

## Problem Statement

On the Processos list (`/processos`), the only way to narrow the list to one party is a free-text box labelled **"id_reclamado (opcional)"**. The user has to know the Reclamado's internal id, a 36-character UUID that is never shown anywhere in the list, and type it exactly. In practice the filter is unusable. There is no way at all to narrow the list to the Processos of a given Cliente.

Users think of a case by who is involved ("the cases of Maria da Silva", "everything against Construtora X"), not by an internal code.

Separately, **"Exportar PDF"** sits in the toolbar above the table and always prints the whole filtered list. When a user wants a printout of one Processo they have to filter the list down to that Processo first.

## Solution

In the filter bar of `/processos`:

- The **"id_reclamado (opcional)"** field is replaced by a **"Reclamado"** text field. Typing part of a Reclamado's name (case-insensitive) and clicking "Filtrar" lists only the Processos against Reclamados whose name contains that text. For a pessoa jurídica the name is the razão social; for a pessoa física it is the nome, the same display name used in the Reclamados list and the reports.
- A new **"Cliente"** text field does the same for the Cliente (autor), matching the Cliente's nome completo.
- Both are optional. They combine with each other and with the existing Área, Rito and data de autuação filters (AND). Like the other filters, they are written to the URL and applying them returns to page 1.

In the table:

- Every row gets its own **"Exportar PDF"** button. Clicking it prints a PDF of **that Processo only**, using the same browser print export the list uses today (a titled table with the same columns as the list export). Clicking the button does not open the Processo detail page.
- The toolbar keeps "Novo Processo" and "Exportar CSV". "Exportar PDF" leaves the toolbar: the PDF export now lives on the rows.

## User Stories

1. As an advogado, I want a "Reclamado" field in the Processos filter bar, so that I can find the cases against a company or person by name instead of by an internal id.
2. As an advogado, I want the "id_reclamado (opcional)" field removed, so that the filter bar no longer asks me for a code I can't see anywhere.
3. As an advogado, I want the Reclamado filter to match part of the name ("constru" finds "CONSTRUTORA ALFA LTDA"), so that I don't need to type the full razão social.
4. As an advogado, I want the Reclamado filter to ignore upper/lower case, so that "construtora" and "CONSTRUTORA" give the same result.
5. As an advogado, I want a pessoa jurídica Reclamado matched by its razão social and a pessoa física Reclamado by its nome, so that the filter matches the name I see in the Reclamados list.
6. As an advogado, I want a "Cliente" field in the filter bar, so that I can list all Processos of a Cliente by typing their name.
7. As an advogado, I want the Cliente filter to match part of the nome completo, ignoring case, so that "silva" finds "Maria da Silva".
8. As an advogado, I want to combine the Cliente and Reclamado filters, so that I can find the cases of one Cliente against one Reclamado.
9. As an advogado, I want the name filters to combine with Área, Rito and the data de autuação range, so that I can narrow further (e.g. "Trabalhista cases against Construtora X in 2026").
10. As an advogado, I want both name fields to be optional and empty by default, so that the list shows every Processo until I filter.
11. As an advogado, I want the name filters applied only when I click "Filtrar", like the other filters, so that the list doesn't reload on every keystroke.
12. As an advogado, I want applying a name filter to return to page 1, so that I don't land on an empty page past the end of the filtered results.
13. As an advogado, I want the name filters stored in the URL, so that I can reload, go back, or share the link and keep the same filtered list.
14. As an advogado, I want the fields pre-filled from the URL when I open a filtered link, so that I can see which filters are active.
15. As an advogado, I want leading and trailing spaces ignored and an all-blank field treated as no filter, so that a stray space doesn't empty the list.
16. As an advogado, I want characters like `%` and `_` treated as plain text, so that a name containing them is matched literally and doesn't act as a wildcard.
17. As an advogado, I want a name that matches nothing to show the existing "Nenhum processo encontrado." empty state, so that I know the filter worked and there are no results.
18. As an advogado, I want Processos without a Reclamado (or without a Cliente) excluded when I filter by that party's name and included when I don't, so that the filter behaves predictably.
19. As an advogado, I want the name filters to search only Clientes and Reclamados of my own Escritório, so that tenant isolation is kept (ADR-0008) and another office's party names never influence my results.
20. As an assistente, I want the same name filters, so that I can find cases without asking a lawyer; the valor da causa stays hidden from me as today.
21. As an advogado, I want "Exportar CSV" in the toolbar to export every Processo matching the name filters, not only the visible page, so that the CSV matches what I filtered (ADR-0012).
22. As an advogado, I want an "Exportar PDF" button on each row of the table, so that I can print a single Processo without filtering the list down to it first.
23. As an advogado, I want the per-row PDF to contain only that Processo, with the same columns as the list export, so that the printout is about one case.
24. As an advogado, I want clicking the row's "Exportar PDF" not to open the Processo detail page, so that the export and the row navigation don't collide.
25. As an advogado, I want clicking anywhere else on the row to still open the Processo detail page, so that the existing navigation keeps working.
26. As an advogado, I want each row's button to be distinguishable to a screen reader (e.g. its accessible name includes the número do processo), so that I know which Processo I am exporting.
27. As an advogado, I want "Exportar PDF" removed from the toolbar, so that there is a single obvious place to print a PDF.
28. As an advogado, I want "Novo Processo" and "Exportar CSV" to stay in the toolbar, so that creating and bulk-exporting work as before.
29. As an assistente, I want the per-row PDF to respect what I'm allowed to see, so that it never shows a valor da causa that the list hides from me.
30. As a DPO, I want filtered requests to `/processos` logged by the existing LGPD audit middleware as metadata only, so that access stays traceable without new logging work.
31. As a developer, I want the name filters on `GET /processos` to be ordinary query parameters, so that the list hook (`useEntityList`) handles them like the other filters.

## Implementation Decisions

### API contract — `GET /processos`

- Two new optional query parameters:
  - `cliente`: text; keeps Processos whose Cliente's `nome_completo` contains it, case-insensitive.
  - `reclamado`: text; keeps Processos whose Reclamado's display name contains it, case-insensitive. Display name = `razao` for `tipo = pj`, `nome` for `tipo = pf` (same rule as `reclamado_display_name` and the Reclamados list ordering).
- Values are trimmed; empty or blank means "no filter".
- Matching uses the existing case-insensitive "contains" helper in the data layer that escapes `%`, `_` and `\` typed by the user (already used by the Clientes and Reclamados lists).
- Name filters AND with each other and with `area`, `rito`, `data_autuacao_de`, `data_autuacao_ate`.
- When a name filter is given, the Cliente/Reclamado is joined **within the same Escritório** (the join condition includes the party's `escritorio_id` = the user's tenant, as `list_processos_do_reclamado` does), and Processos with no such party are excluded.
- Ordering and pagination are unchanged (`created_at` desc, `processo_id` tiebreak; `limit`/`offset`; `total` counts the filtered rows).
- The response shape is unchanged. Assistentes still get no `valor_causa`.
- The existing `id_reclamado` query parameter stays on the backend for compatibility (no UI uses it after this change). It is not removed in this spec.
- Names are stored in plaintext (only documents are encrypted, ADR-0009), so the filter runs in SQL; no decryption is involved.

### Data layer — `list_processos`

- Gains `cliente` and `reclamado` keyword arguments and applies the joins/conditions above. Other callers (the `/reports` processos summary) keep working without passing them.

### Frontend — Processos list page

> The filter bar described here is superseded by [`processos-gerar-pdf.md`](processos-gerar-pdf.md).

- The list's filter keys become `area`, `rito`, `data_autuacao_de`, `data_autuacao_ate`, `cliente`, `reclamado`; `id_reclamado` is dropped from the page. `useEntityList` already syncs filter keys with the URL and the query string, so no hook change is needed.
- Filter bar order: Área, Rito, De, Até, **Cliente**, **Reclamado**, then "Filtrar". The fields are plain text inputs with visible labels "Cliente" and "Reclamado" (accessible names the same), styled like the existing controls.
- Toolbar: "Novo Processo" and "Exportar CSV" only. The shared `ExportButtons` component is used elsewhere (Clientes, Reclamados) and keeps its CSV+PDF pair. The Processos page either gets a way to show only the CSV button or uses the CSV export directly; that is an implementation choice, as long as other lists don't change.
- New last table column (header "Ações" or unlabelled) with a per-row **"Exportar PDF"** button:
  - it calls the existing browser print export with exactly one row, built by the same row mapping and columns as the list export (`numero_processo`, `id_area`, `id_rito`, `data_autuacao`, `valor_causa`, `status`), title "Processo {número}";
  - the click stops propagation so the row's `onRowClick` navigation doesn't fire;
  - its accessible name identifies the Processo (e.g. `Exportar PDF do processo {número}`);
  - no new request: the row data is already loaded.
- `valor_causa` is absent from assistente responses, so the per-row PDF prints it blank for them automatically.

## Testing Decisions

- Good tests check external behaviour only: the HTTP response of `GET /processos` for given data and query params, and what the user sees and what requests the page makes. They don't check SQL, joins or component internals.
- **Backend seam: `GET /processos` over HTTP** (pytest with the in-memory SQLite `conftest`, `_auth_stub` for roles/tenants). Cases:
  - `cliente` partial, case-insensitive match; non-matching name → empty list, `total` 0;
  - `reclamado` matches razão social for PJ and nome for PF (and not PF `razao`/PJ `nome` if they differ);
  - `cliente` + `reclamado` + `area` combined (AND);
  - `%` and `_` are literal;
  - blank/whitespace value = no filter;
  - Processos without Reclamado/Cliente are excluded only when filtering by that party;
  - tenant isolation: a same-named Cliente/Reclamado in another Escritório never matches, and its Processos never appear;
  - `total` and pagination reflect the filtered set;
  - assistente still gets no `valor_causa`.
  - Prior art: `test_api_processos_por_cliente.py` and `test_api_processos_por_reclamado.py` (data seeding, tenant and role cases), plus the existing `/processos` list tests.
- **Frontend seam: the rendered Processos list page** (Vitest + RTL, `apiFetch` mocked). Extend `ProcessoList.test.tsx`:
  - the "Cliente" and "Reclamado" fields exist and "id_reclamado (opcional)" doesn't;
  - typing names and clicking "Filtrar" requests `/processos` with `cliente=` / `reclamado=` (URL-encoded), resets to page 1 and writes them to the URL;
  - fields pre-fill from the URL;
  - "Exportar CSV" loads all filtered rows including the name filters;
  - the toolbar has no "Exportar PDF"; each row has one; clicking it calls the print export with that single Processo and does **not** navigate;
  - clicking the row elsewhere still navigates to `/processos/:id`.
  - Prior art: the existing tests in `ProcessoList.test.tsx` ("aplicar filtros chama apiFetch com query string correta", "exportar CSV busca todas as linhas filtradas", "clique na linha navega").

## Out of Scope

- Showing Cliente and Reclamado name columns in the Processos table, or adding names to the `GET /processos` response.
- A backend-generated (ReportLab) PDF for a single Processo. The per-row PDF reuses the browser print export.
- Autocomplete/select pickers for Cliente or Reclamado, and searching by CPF/CNPJ.
- Removing the `id_reclamado` query parameter from the API.
- Changes to `ExportButtons` behaviour on the Clientes and Reclamados lists.
- Changes to the `/reports` processos summary endpoint.

## Further Notes

- Glossary terms used: Cliente (autor, always pessoa física; filtered by `nome_completo`), Reclamado (pessoa física or jurídica; display name rule as above), Processo, Escritório (tenant boundary, ADR-0008).
- Since the table shows no party names, a user filtering by name can't see which Cliente/Reclamado matched each row. If that becomes a problem, adding name columns is the natural follow-up.
