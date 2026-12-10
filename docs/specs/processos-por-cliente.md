# Spec: Processos por Cliente — Processo por Reclamado filtrado pelo Cliente

> **Status:** `ready-for-agent`
> **Base:** extends `docs/specs/processos-por-reclamado.md` (same letterhead, fonts, block layout, footer, two-pass pagination, `America/Fortaleza` timestamp and test seams, through the shared Access-report module). The selection dialog follows the Contrato por Cliente dialog (`docs/specs/contrato-por-cliente.md`).
> **Visual reference:** `docs/specs/RptProcessosPorReclamadoIndividual.pdf`. There is no separate Access PDF for this variant; it is the same report with a different title and fewer blocks.

## Problem Statement

In Access, besides the "Processo por Reclamado" report, the office can open a popup, type a Cliente code, and get the same report narrowed to the Processos where that Cliente is the autor. The office uses it to answer "what does this Cliente of ours have running against this company/person?", for example when the Cliente calls asking about their cases against a given employer, or before a hearing where only that Cliente's cases matter.

The new system already prints Processos por Reclamado from the Reclamados list, but it always lists every Cliente's Processos against the Reclamado. There is no way to narrow it to one Cliente, so users go back to Access or cross out blocks by hand. In Access the lookup also needs the raw Cliente code, which the user has to look up first.

## Solution

On each row of the Clientes list (`/clientes`), next to the existing report buttons (Hipossuficiência, Procuração, Contrato), add a **"Processos por Cliente"** button. It opens a dialog titled "Processos por Cliente — {nome do Cliente}" that lists the **Reclamados against whom this Cliente has Processos** in the Escritório. The user picks one Reclamado and clicks **Gerar**; the PDF downloads and the dialog closes.

The row identifies the Cliente and the dialog identifies the Reclamado, which replaces the Access "type the code" popup (ids are 36-character UUIDs, so typing them would be error-prone).

The PDF is the Processo por Reclamado report, with two differences:

1. The title is **"Processo por Cliente"** (on page 1 and on continuation pages).
2. Only the Processos of the chosen Reclamado **whose Cliente (autor) is the chosen Cliente** are listed.

Everything else is identical: letterhead, block grid, labels, value formats, Observações, footer with long date and "Página X de Y", pagination, and the rule that an assistente gets the Valor da causa blank.

**Who can generate it:** any user with a vínculo to the Escritório (advogado or assistente), as for Processos por Reclamado.

## User Stories

1. As an advogado, I want a "Processos por Cliente" button on each row of the Clientes list, so that I can print a Cliente's cases from where I already find the Cliente.
2. As an advogado, I want the button next to the other Cliente report buttons, so that all the Cliente's documents are in one place.
3. As an advogado, I want clicking the button not to open the Cliente detail page (the row click), so that opening the dialog and the navigation don't collide.
4. As an advogado, I want the button to open a dialog instead of downloading straight away, so that I can choose which Reclamado the report is about.
5. As an advogado, I want the dialog to list only the Reclamados that have Processos with this Cliente, so that I can't pick a Reclamado that would give an empty report.
6. As an advogado, I want each Reclamado option to show its name (razão social for pessoa jurídica, nome for pessoa física) and how many Processos the Cliente has against it, so that I recognise the right one.
7. As an advogado, I want the Reclamado options sorted by name, so that I find one quickly in a long list.
8. As an advogado, I want the dialog never to show CPFs, CNPJs, valores or observações, so that opening it doesn't expose sensitive data on screen.
9. As an advogado, I want "Carregando reclamados..." while the options load, so that I know the dialog is working.
10. As an advogado, I want the message "Este cliente não possui processos cadastrados." when the Cliente has no Processos, so that I know there is nothing to print.
11. As an advogado, I want the Gerar button disabled until I pick a Reclamado, so that I can't submit an empty choice.
12. As an advogado, I want the Gerar button to show "Gerando..." and the dialog not to close while the PDF is generated, so that I don't produce duplicates or lose the error.
13. As an advogado, I want the other report buttons of the Clientes list disabled while this report is generating, so that only one report is generated at a time.
14. As an advogado, I want the dialog to close after a successful download, so that I'm back on the list.
15. As an advogado, I want a backend error shown in Portuguese inside the dialog, with the dialog kept open, so that I understand why the report wasn't generated and can try another Reclamado.
16. As an advogado, I want an error loading the options shown in Portuguese inside the dialog, so that I know the list couldn't be loaded.
17. As an advogado, I want Cancelar to close the dialog without generating anything, so that I can back out.
18. As an advogado, I want the PDF to download with a meaningful filename that names both parties, so that I can file it with the case documents.
19. As an advogado, I want the report titled "Processo por Cliente", so that it is distinguishable from the full Processo por Reclamado printout.
20. As an advogado, I want the report to otherwise look exactly like Processo por Reclamado, so that staff recognise the document.
21. As an advogado, I want only the Processos where the chosen Cliente is the autor listed, so that other Clientes' cases against the same Reclamado don't appear.
22. As an advogado, I want only Processos against the chosen Reclamado listed, so that the report answers "this Cliente versus this Reclamado".
23. As an advogado, I want only Processos of my Escritório listed, so that tenant isolation is kept.
24. As an advogado, I want the Processos ordered as in Processo por Reclamado (data de autuação newest first, undated last), so that both reports read the same way.
25. As an advogado, I want each block to show the Reclamado and its CPF or CNPJ and the Cliente and their CPF, formatted as 000.000.000-00 / 00.000.000/0000-00 (not masked, as in Processos por Reclamado), so that a single page still identifies both parties.
26. As an advogado, I want the letterhead to show my own Escritório's name, address and phone, so that offices never print another office's data.
27. As an advogado, I want the footer with the long date in Fortaleza time and "Página X de Y" on every page, so that I know when it was printed and how long it is.
28. As an advogado, I want continuation pages to start with the "Processo por Cliente" title and no letterhead, so that every page says what it is.
29. As an advogado, I want a Processo block never split across pages, so that each case reads in one piece.
30. As an assistente, I want to open the dialog and generate the report too, so that I can answer a Cliente's call without asking a lawyer.
31. As an assistente, I want the Valor da causa printed blank with its label kept, so that the report respects the same visibility rule as the Processos list.
32. As a global admin self-linked as `advogado` (ADR-0008), I want to generate the report with the valor da causa, so that my global role doesn't block me.
33. As a user without a vínculo, I want to be refused (403) on both the options and the PDF, so that unlinked accounts can't pull Cliente or Reclamado data.
34. As an advogado, I want a Cliente or Reclamado from another Escritório to look like it doesn't exist (404), so that tenant isolation is kept.
35. As an advogado, I want a Reclamado with no Processos for this Cliente to give the message "Nenhum processo deste cliente contra este reclamado", so that a stale or hand-built request gets a clear answer instead of an empty PDF.
36. As an advogado, I want a malformed Cliente or Reclamado id to return a clear 422, so that I understand what went wrong.
37. As a DPO, I want every options request and every PDF generation recorded in the LGPD access log as metadata only, so that access to personal data is traceable.
38. As a developer, I want this report to reuse the Processos por Reclamado data access, builder and layout, with only the title and the Cliente filter added, so that a fix to one report reaches the other.
39. As a developer, I want the existing Processos por Reclamado endpoint and its output to stay unchanged, so that the new variant can't regress it.

## Implementation Decisions

### Entry point

- A per-row button on `/clientes` that opens a selection dialog (decided with the user). No popup asking for a typed id, no button on `/reclamados`, no entry on the Relatórios page.
- The filter is **Cliente + Reclamado**, both required (decided with the user): the report is never "all of the Cliente's Processos across Reclamados".

### API contract

Two routes, mirroring the Contrato por Cliente pair (`/reports/contrato/{id_cliente}/processos` + `/reports/contrato/{id_cliente}?id_processo=`). Both gated by `require_vinculo()` (any papel), under `/reports/*` so the LGPD audit middleware already logs them.

- **`GET /reports/processos-por-cliente/{id_cliente}/reclamados`** — options for the dialog.
  - 422 "id_cliente em formato inválido" (shared UUID-parsing helper).
  - 404 "Cliente não encontrado ou não pertence ao seu escritório" (reuse the existing tenant-checked Cliente lookup used by the Contrato routes, with its message).
  - 200 `{"reclamados": [{"reclamado_id": str, "nome": str, "quantidade_processos": int}]}`, one entry per distinct Reclamado among the Cliente's Processos in the tenant, sorted by `nome` (case-insensitive), ties by `reclamado_id`. `nome` comes from `reclamado_display_name`. An empty list when the Cliente has no Processos (the dialog shows the empty message; not a 404).
  - Never returns documents, valores or observações. Processos whose Reclamado row is missing are skipped.
- **`GET /reports/processos-por-cliente/{id_cliente}?id_reclamado={uuid}`** — the PDF.
  - 422 "id_cliente em formato inválido" / "id_reclamado em formato inválido"; a missing `id_reclamado` is FastAPI's default 422, as for `id_processo` in the Contrato route.
  - 404 "Cliente não encontrado ou não pertence ao seu escritório".
  - 404 "Reclamado não encontrado ou não pertence ao seu escritório".
  - 404 "Nenhum processo deste cliente contra este reclamado".
  - 404 "Escritório do usuário não encontrado".
  - 500 "Não foi possível decifrar os dados sensíveis do reclamado" or "… do cliente" (the existing `UnreadablePartyError` mapping).
  - On success: `Content-Type: application/pdf`, `Content-Disposition: attachment; filename=processos_por_cliente_{id_cliente}_{id_reclamado}.pdf`.
  - Route steps mirror the Processos por Reclamado route: parse both ids → load the Cliente (tenant check) → load the Reclamado (tenant check) → list the Reclamado's Processos filtered by the Cliente → load the Escritório → build DTOs with the existing builder → read the logo → generate with the "Processo por Cliente" title and `datetime.now(America/Fortaleza)`.
  - Valor da causa: hidden when `user["role"] == "assistente"`, through the builder's existing `mostrar_valor_causa` flag.
- `GET /reports/processos-por-reclamado/{id_reclamado}` stays unchanged (contract and PDF).

### Data access

- The existing "Processos of one Reclamado in the tenant, each with its Cliente" function gains an **optional Cliente filter**. Without it, behavior is exactly today's (Processos por Reclamado). With it, only rows whose `id_cliente` matches. Same ordering (`data_autua` desc nulls last, then `created_at` asc), unpaginated.
- The dialog options are derived from the existing "Processos of one Cliente in the tenant, each with its Reclamado" function (used by the Contrato dialog), grouped by Reclamado in the route or in a small infra helper (implementer's choice). Counts are per Reclamado for this Cliente only.
- **No schema change.**

### Module design

- **Shared builder** (`build_processos_por_reclamado`): reused as is. It already takes a Reclamado and a list of `(Processo, Cliente)`; the filtered list is passed in.
- **Layout module** (Processos por Reclamado): the title becomes a parameter of the generation, defaulting to "Processo por Reclamado", used both on page 1 and in the continuation-page header. A second public entry point (or a `titulo` keyword) produces the "Processo por Cliente" variant. No other geometry, label or format change; the title stays centered, bold 14, grey, at the same positions.
- No new DTOs, formatters or fonts.

### Fixed texts

- PDF title: `Processo por Cliente`.
- Button: "Processos por Cliente"; accessible name "Gerar Processos por Cliente para {nome_completo}".
- Dialog title: "Processos por Cliente — {nome_completo}"; field label "Escolha o reclamado"; option label "{nome} · {n} processo(s)" (`1 processo` / `n processos`).
- Dialog states: "Carregando reclamados...", "Este cliente não possui processos cadastrados.", errors prefixed "Erro: ".
- Default error messages: "Erro ao carregar reclamados do cliente", "Erro ao gerar relatório de processos por cliente".
- Buttons: "Cancelar", "Gerar" / "Gerando...".

### Frontend

- `ClienteList` gets a "Processos por Cliente" button in the actions column, next to Contrato. The click stops propagation and opens the new dialog for that Cliente. It shares the list's "one report at a time" busy state: while the dialog is generating, every report button in the list is disabled (the dialog reports generating start/end to the list, as the Contrato dialog does).
- New dialog component in the `clientes` feature, built like the Contrato por Cliente dialog: `ui/Modal`, `ui/Button`, a `RadioGroupField` inside `<FormProvider>` with `noValidate`, options fetched with TanStack Query through `apiFetch`, download through `apiDownload` (server filename wins, 401 → `/login` handled by the API layer), errors through `apiErrorMessage`. The modal can't be closed while generating.
- Response types for the options endpoint live with the other API types.
- The button is shown to every papel.
- Theme tokens only (ADR-0011 amendment).

### LGPD and docs

- Both routes are under `/reports/*`, so the audit middleware logs them as metadata. The PDF carries unmasked CPFs and CNPJs, as Processos por Reclamado does; the route never logs PDF bytes or decrypted documents.
- `docs/reports-best-practices.md`: list Processos por Cliente as a variant of Processos por Reclamado and point to this spec.
- `judis-advocacia/GLOSSARY.md`: record **Processos por Cliente**: the Processo por Reclamado PDF narrowed to the Processos of one Reclamado whose autor is one Cliente; any vínculo can issue it; valor da causa hidden for assistentes.

## Testing Decisions

- **Good tests** assert external behavior only: HTTP status, JSON bodies, headers, the text a reader sees in the PDF, its order and pagination; on the frontend, what the user sees and which requests are sent. No assertions on ReportLab internals, private helpers or coordinates.
- **Seams (agreed with the user): two, no new ones.**
  - **Seam 1, the HTTP endpoints (backend):** `TestClient` + in-memory SQLite + `current_user` override. Seed `User` + `VinculoEscritorio`, create Clientes, Reclamados (pf and pj) and Processos through the normal create paths so documents are encrypted. Inspect PDFs with **pypdf**. The layout module and the builder are not tested directly.
  - **Seam 2, the `ClienteList` component (frontend):** Vitest + Testing Library with mocked fetch, opening the dialog from the list, as the existing Contrato por Cliente tests in `ClienteList.test.tsx` do.
- **Backend tests — options endpoint:**
  - Cliente with Processos against two Reclamados (one pf, one pj) and two Processos against one of them → two entries, sorted by name, correct `quantidade_processos`, display names (nome / razão social).
  - Another Cliente's Processos against a third Reclamado don't appear; other tenants' data doesn't appear.
  - Cliente without Processos → 200 with an empty list.
  - The body contains no CPF, CNPJ, valor or observação.
  - Malformed id → 422; other tenant's or nonexistent Cliente → 404; no vínculo → 403; assistente → 200.
- **Backend tests — PDF endpoint:**
  - Contract: 200, `application/pdf`, `%PDF`, filename `processos_por_cliente_{id_cliente}_{id_reclamado}.pdf`.
  - Title "Processo por Cliente" present; "Processo por Reclamado" absent.
  - Filter: a Reclamado with Processos of Cliente A (two) and Cliente B (one) → the report for A lists exactly A's two números, B's número absent; A's Processos against another Reclamado absent.
  - Order: data de autuação descending, undated last.
  - Blocks show the Reclamado (CPF or CNPJ formatted as 000.000.000-00 / 00.000.000/0000-00) and the Cliente (CPF formatted as 000.000.000-00); no ciphertext.
  - Assistente: label "Valor da causa" present, amount absent; advogado and admin self-linked as advogado: amount present.
  - Pagination: enough Processos of the pair for several pages → correct "Página X de Y", each número once, continuation pages carry "Processo por Cliente" and not the letterhead name line.
  - Letterhead is the user's Escritório.
  - Errors: each malformed id → 422; missing `id_reclamado` → 422; Cliente or Reclamado of another tenant or nonexistent → the matching 404; pair without Processos → 404 with the message; no vínculo → 403; undecryptable Reclamado document → 500 reclamado message; undecryptable Cliente CPF → 500 cliente message.
  - LGPD: one access-log row per request, for both routes.
  - Regression: the Processos por Reclamado test file passes unchanged (its title and listing unaffected by the new parameter and filter).
- **Frontend tests:**
  - each row has the button with its accessible name; clicking it opens the dialog and doesn't navigate to the detail page;
  - the dialog requests `/reports/processos-por-cliente/{id}/reclamados` and shows the options with name and count;
  - loading text, empty message and options-error message;
  - Gerar disabled until a Reclamado is picked; picking one and clicking Gerar requests `/reports/processos-por-cliente/{id}?id_reclamado={rid}`;
  - "Gerando..." and the list's report buttons disabled while generating; dialog closes on success;
  - backend error `detail` shown in the dialog, dialog stays open;
  - Cancelar closes without a request;
  - 401 redirects to `/login`.
- **Prior art:**
  - `apps/api/tests/test_api_processos_por_reclamado.py`: seeding, pypdf helpers, pagination, assistente, error cases;
  - `test_api_contrato_por_cliente.py`: the options endpoint + PDF endpoint pair;
  - `test_lgpd_audit_reports.py`, `_auth_stub.py`, `_partes.py`;
  - `apps/web/src/features/clientes/ClienteList.test.tsx`: the Contrato por Cliente dialog describe blocks.

## Out of Scope

- A popup where the user types a Cliente or Reclamado id.
- A report with all of the Cliente's Processos across every Reclamado, or grouping by Reclamado.
- Entry points on `/reclamados`, on the Cliente or Reclamado detail pages, or on the Relatórios page.
- Selecting several Reclamados or several Clientes at once.
- Filters by Área, Rito, status or period.
- Changes to the Processos por Reclamado report or its endpoint.
- Any layout change other than the title.
- Storing or e-mailing PDFs, or formats other than PDF.

## Further Notes

- The user described the Access behavior as "the same report of Processo por Reclamado, but only those where the Cliente is"; the user confirmed the filter is the Cliente + Reclamado pair and that the title is "Processo por Cliente".
- Because the dialog only offers Reclamados with Processos for the Cliente, the "Nenhum processo deste cliente contra este reclamado" 404 is only reachable through a stale dialog (a Processo deleted meanwhile) or a hand-built URL.
- The dialog options sort by display name (case-insensitive); Reclamados with the same name are ordered by `reclamado_id`, so the order is deterministic.
- `current_user` resolves the Escritório from the user's **oldest** vínculo; the papel check and the tenant filters use that Escritório.
- Domain vocabulary follows `judis-advocacia/GLOSSARY.md` (Cliente, Reclamado, Processo, Área, Rito, Escritório, Vínculo) and ADR-0001, ADR-0008, ADR-0009.
