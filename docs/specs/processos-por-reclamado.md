# Spec: Processos por Reclamado — relatório fiel ao `RptProcessosPorReclamadoIndividual` do Access

> **Status:** `ready-for-agent`
> **Base:** follows `docs/specs/contrato-por-cliente.md`, `docs/specs/procuracao-por-cliente-access.md` and `docs/specs/declaracao-hipossuficiencia.md`. It uses the same letterhead, fonts (Carlito), logo, two-pass pagination, `America/Fortaleza` timestamp and test seam, through the shared Access-report layout module.
> **Visual reference:** `docs/specs/RptProcessosPorReclamadoIndividual.pdf`, the output of the Access report `RptProcessosPorReclamadoIndividual`.

## Problem Statement

In Access, the office prints a "Processo por Reclamado" report. The user clicks the report, types the Reclamado code in a popup, and Access lists every Processo against that Reclamado. Each Processo shows its número, Rito, the Reclamado and its CPF or CNPJ, the Cliente (autor) and their CPF, the Área, the data de autuação, the valor da causa and the Observações.

The office uses it to answer "what do we have running against this company/person?", for example before a hearing or a settlement talk with the Reclamado. The new system has a Reclamados list (`/reclamados`) and a Processos list, but no way to print this per-Reclamado overview. Users have to go back to Access or assemble it by hand. In Access the lookup also needs the raw Reclamado code, which the user has to look up first.

## Solution

On each row of the Reclamados list (`/reclamados`), next to "Ver", add a **"Processos por Reclamado"** button. Clicking it downloads the PDF for that Reclamado right away; no popup and no typing of an id. The row itself identifies the Reclamado, which replaces the Access "type the code" popup (a Reclamado id is a 36-character UUID, so typing it would be error-prone).

The backend draws the report as a **fixed-position A4 portrait layout** that reproduces the Access report:

1. **Letterhead** (shared): logo, "Setor Jurídico - {nome do Escritório}", the Escritório's address and phone, and a rule.
2. **Title**: "Processo por Reclamado", bold grey, centered, no letter-spacing.
3. **One block per Processo** of the Reclamado, in a fixed grid:
   - row 1: "Identificação do Processo" → número do processo · "Rito" → "Ação sobre {Área} - Rito {Rito}";
   - row 2: "Informações do Réu (Reclamado)" → Reclamado name · "CPF ou CNPJ" → masked document;
   - row 3: "Informações do Autor" → Cliente name · "CPF" → masked CPF;
   - row 4: "Área de autuação" → Área · "Data da autuação" → DD/MM/AAAA · "Valor da causa" → `100.000,00` · "Nome do rito" → Rito;
   - row 5: "Observações" → the Processo's observação, wrapped.
4. **Every page** ends with a footer: a rule, the generation date in long Portuguese form at the left ("quarta-feira, 9 de dezembro de 2026") and "Página X de Y" at the right.

**Who can generate it:** any user with a vínculo to the Escritório (advogado or assistente). For an assistente the **Valor da causa** value is printed blank (the label stays), matching how `GET /processos` hides `valor_causa` from assistentes.

## User Stories

1. As an advogado, I want a "Processos por Reclamado" button on each row of the Reclamados list, so that I can print a Reclamado's cases from where I already find the Reclamado.
2. As an advogado, I want the button to download the PDF straight away, without a popup or typing an id, so that I can't pick the wrong Reclamado by mistyping a code.
3. As an advogado, I want clicking the button not to open the Reclamado detail page (the row click), so that the download and the navigation don't collide.
4. As an advogado, I want the button to show "Gerando..." and block other report buttons while the PDF is generated, so that I don't produce duplicates.
5. As an advogado, I want the PDF to download with a meaningful filename, so that I can file it with the case documents.
6. As an advogado, I want backend errors (403, 404, 422, 500) shown in Portuguese above the list, as for the Clientes reports, so that I understand why the report wasn't generated.
7. As an advogado, I want a Reclamado without Processos to give me the message "Nenhum processo cadastrado para este reclamado", so that I know there is nothing to print instead of getting an empty PDF.
8. As an advogado, I want the report to look like the one I printed from Access, so that staff recognise the document.
9. As an advogado, I want the letterhead to show my own Escritório's name, address and phone, so that multi-tenant offices never print another office's data.
10. As an advogado, I want the title "Processo por Reclamado" centered in bold grey under the letterhead, so that it matches the original.
11. As an advogado, I want every Processo of the Reclamado listed as its own block, so that I see all cases against them at once.
12. As an advogado, I want only Processos of my Escritório listed, so that tenant isolation is kept even if the same company is a Reclamado in another office.
13. As an advogado, I want the Processos ordered by data de autuação, newest first, with undated ones last, so that the most recent cases come first, as in the reference.
14. As an advogado, I want the número do processo printed exactly as registered, so that I can search it in the court systems.
15. As an advogado, I want the Rito line written as "Ação sobre Direito do Trabalho - Rito Ordinário", so that the nature of the action reads as in Access.
16. As an advogado, I want the Área shown in readable form ("Direito do Trabalho") and the Rito with accents ("Ordinário"), so that the report reads like legal prose, not enum values.
17. As an advogado, I want each block to repeat the Reclamado's name and CPF or CNPJ, so that a single page torn from the report still identifies the Reclamado.
18. As an advogado, I want a pessoa jurídica Reclamado identified by its razão social and CNPJ (`00.000.000/0000-00`), and a pessoa física by name and CPF (`000.000.000-00`), so that the party is named correctly.
19. As an advogado, I want the Reclamado's and the Cliente's documents decrypted and masked, never shown as ciphertext, so that the report is usable.
20. As an advogado, I want the Cliente (autor) of each Processo with their CPF, so that I know who we represent in each case.
21. As an advogado, I want the data de autuação as DD/MM/AAAA and the valor da causa as `100.000,00` (Brazilian thousands and decimal separators, two decimals), so that the figures read naturally.
22. As an advogado, I want the valor da causa printed from its exact decimal value, never through floating point, so that amounts are never off by a cent.
23. As an assistente, I want to generate the report too, so that I can prepare hearing material without asking a lawyer.
24. As an assistente, I want the Valor da causa printed blank with its label kept, so that the report respects the same visibility rule as the Processos list.
25. As an advogado, I want the Processo's Observações printed bold under "Observações", wrapping inside their column, so that case notes reach the report like in Access.
26. As an advogado, I want empty optional fields (número, data de autuação, observações) left blank with their labels kept and no "Não informado", so that the document looks clean.
27. As an advogado, I want a footer with the generation date in full ("quarta-feira, 9 de dezembro de 2026") and "Página X de Y" on every page, so that I know when it was printed and how many pages it has.
28. As an advogado, I want the date in Fortaleza time, so that a report printed late at night isn't dated tomorrow.
29. As an advogado, I want a Processo block never to be split between pages, so that each case reads in one piece.
30. As an advogado, I want continuation pages to start with the "Processo por Reclamado" title but no letterhead, so that each page says what it is without wasting space.
31. As an advogado, I want a Reclamado with many Processos to produce as many pages as needed with correct "Página X de Y", so that nothing is cut off or overlaps.
32. As an advogado, I want accented characters to render correctly, so that "CONSTRUÇÕES", "Autuação" and "JÚNIOR" print properly.
33. As an advogado, I want the report to still generate when no logo is configured, so that a missing asset never blocks it.
34. As a user without a vínculo, I want to be refused (403), so that unlinked accounts can't pull Reclamado data.
35. As a global admin self-linked as `advogado` (ADR-0008), I want to generate the report with the valor da causa, so that my global role doesn't block me.
36. As an advogado, I want a Reclamado from another Escritório to look like it doesn't exist (404), so that tenant isolation is kept.
37. As an advogado, I want a malformed id to return a clear 422, so that I understand what went wrong.
38. As a DPO, I want every generation (the PDF carries unmasked CPFs and CNPJs) recorded in the LGPD access log as metadata only, so that access to personal data is traceable.
39. As a developer, I want the report built on the shared Access-report module, so that letterhead, fonts, footer and pagination fixes reach all reports.

## Implementation Decisions

### Entry point

- A per-row button on `/reclamados`, not a toolbar popup asking for the Reclamado id. This was decided with the user: the row already identifies the Reclamado, and UUIDs are not typeable. No popup/dialog is built.

### API contract

- **`GET /reports/processos-por-reclamado/{id_reclamado}`**, gated by `require_vinculo()` (any papel), like the Declaração de Hipossuficiência.
  - 422 "id_reclamado em formato inválido" if the id isn't a UUID (reuse the shared UUID-parsing helper).
  - 404 "Reclamado não encontrado ou não pertence ao seu escritório" if the Reclamado doesn't exist or belongs to another tenant.
  - 404 "Nenhum processo cadastrado para este reclamado" when the Reclamado has no Processos in the tenant.
  - 404 "Escritório do usuário não encontrado".
  - 500 "Não foi possível decifrar os dados sensíveis do reclamado" or "… do cliente" when a `SensitiveDataError` is raised.
  - On success: `Content-Type: application/pdf` and `Content-Disposition: attachment; filename=processos_por_reclamado_{id_reclamado}.pdf`.
- Route steps mirror the Contrato route: validate the id → load the Reclamado (tenant check) → list its Processos with their Clientes (tenant-filtered) → load the Escritório → build DTOs through the shared builders → read the logo → call the generator with `datetime.now(America/Fortaleza)`.
- Valor da causa visibility: hidden when `user["role"] == "assistente"`, the same rule as `GET /processos`. The route passes a `mostrar_valor_causa` flag to the builder; the layout only sees an empty string.

### Data access

- New data-access function in the infra layer: list the Processos of one Reclamado within the tenant, each paired with its Cliente (`(Processo, Cliente | None)`). Both rows filtered by the Escritório. Order: `data_autua` descending (nulls last), then `created_at` ascending. Unpaginated: the report needs every Processo.
- `GET /processos?id_reclamado=` is paginated and doesn't return the Cliente; it stays unchanged.
- **No schema change.**

### Data mapping from the Access report

| Access field | Source here | Printed as |
|---|---|---|
| Identificação do Processo | Processo `numero_processo` | as stored; blank if null |
| Rito (composite) | Processo área + rito | "Ação sobre {format_area} - Rito {format_rito}" |
| Informações do Réu (Reclamado) | Reclamado `nome` (pf) / `razao` (pj), via `reclamado_display_name` | as stored |
| CPF ou CNPJ | Reclamado CPF / CNPJ (decrypted) | `format_cpf` / `format_cnpj` |
| Informações do Autor | Cliente `nome_completo` | as stored; blank if the Cliente row is missing |
| CPF (autor) | Cliente CPF (decrypted) | `format_cpf` |
| Área de autuação | Processo área | `format_area` (unknown values fall back to the raw value, e.g. the reference's "Direito Ambiental") |
| Data da autuação | Processo `data_autua` | DD/MM/AAAA; blank if null |
| Valor da causa | Processo `valor_causa` (Decimal) | new `format_valor_causa`: `100.000,00`, no "R$"; blank for assistentes |
| Nome do rito | Processo rito | `format_rito` |
| Observações | **Processo** `observacao` | bold, wrapped; nothing printed if empty |

### Module design

- **Shared module (`access_report`), small additions:**
  - `DadosReclamadoRelatorio` DTO: `nome`, `documento` (display-ready).
  - `DadosProcessoReclamado` DTO, display-ready strings, empty when absent: `numero`, `rito_descricao`, `autor_nome`, `autor_cpf`, `area`, `data_autuacao`, `valor_causa`, `rito`, `observacoes`.
  - A builder `Reclamado + [(Processo, Cliente)] + mostrar_valor_causa → (DadosReclamadoRelatorio, list[DadosProcessoReclamado])`. It decrypts documents and raises `SensitiveDataError` with enough context for the route to choose the "reclamado" or "cliente" message (two builder calls or a distinguishable error, implementer's choice). It sits next to `build_objeto_contrato`, reusing `reclamado_display_name` and the document formatting already there.
  - `draw_footer` gains an optional left-side text (the long date). Existing callers pass nothing; their output and test suites stay unchanged.
- **`report_format`** gains:
  - `format_valor_causa(Decimal | None) -> str` — `Decimal` only, Brazilian grouping, two decimals.
  - `format_data_extenso(date) -> str` — "quarta-feira, 9 de dezembro de 2026", with fixed Portuguese weekday/month tables (no `locale` dependency, the containers don't ship pt_BR).
  - `format_data(date | None) -> str` — DD/MM/AAAA, empty for None (reuse one if it already exists).
- **The new layout module** holds the fixed labels, the geometry constants and one public function:

  ```text
  generate_processos_por_reclamado(timbre: TimbreEscritorio, reclamado: DadosReclamadoRelatorio,
                                   processos: Sequence[DadosProcessoReclamado],
                                   generated_at: datetime) -> bytes
  ```

  It never sees ORM models or ciphertext, and `generated_at` is injectable.

### Fixed texts

- Title: `Processo por Reclamado` (singular, as in the original).
- Labels: "Identificação do Processo", "Rito", "Informações do Réu (Reclamado)", "CPF ou CNPJ", "Informações do Autor", "CPF", "Área de autuação", "Data da autuação", "Valor da causa", "Nome do rito", "Observações".
- Rito line template: "Ação sobre {área} - Rito {rito}".
- Footer: "{dia-da-semana}, {d} de {mês} de {aaaa}" and "Página {X} de {Y}".

### Geometry (measured from the reference PDF; A4 595 × 842 pt, y from the top, text baselines, ±3 pt targets; colors and fonts as the shared constants)

| Element | Position / style |
|---|---|
| Letterhead + rule | identical to the other Access reports (rule at 134.2, x 42.5 → 558.6) |
| Title | centered, baseline 157, bold 14, grey, no letter-spacing |
| First block | first label row at 180.8 |
| Labels | regular 9, label grey |
| Values | bold 10, value grey; value baseline 15.2 below its label |
| Columns | x 54.6 (número, Reclamado, autor, Área, Observações); 219.1 (Rito line); 267.8 (Data da autuação); 355.2 (CPF ou CNPJ, CPF, Valor da causa); 437.4 (Nome do rito) |
| Rows inside a block | label rows 33.8 apart (180.8, 214.6, 248.4, 282.2, 316.1) |
| Observações value | starts 14.8 below its label, width 405 (x 54 → 459), leading 12.1, wraps |
| Between blocks | next block's first label 29.9 below the last Observações line; with empty Observações, count one empty line (reference pitch with 3 lines: 204.2) |
| Value overflow | single-line values are truncated to their column width (the Rito line to 305, names to 252) rather than overlapping the next column |
| Footer rule | 804.7, x 42.5 → 553, thin |
| Footer text | baseline 817.2, regular 9; date left at x 46; "Página X de Y" right-aligned at x 551.7 |
| Continuation page | no letterhead; the title at the top (as on page 1 but higher), first block's first label ~24 below it |

### Pagination

- Each Processo block is one indivisible `Flow` block, with the title as the continuation-page header (`draw_title` set). A block with the 2000-character maximum Observações (~25 lines) still fits a page, so no block ever needs splitting.
- Two-pass rendering through the shared `render_pdf` for correct "Página X de Y".
- The reference (3 Processos) fits on 1 page.

### LGPD and docs

- `/reports/*` is already covered by the audit middleware, so the route is logged as metadata.
- The PDF intentionally contains unmasked CPFs and CNPJs. The route never logs PDF bytes or decrypted documents.
- In `docs/reports-best-practices.md`, add Processos por Reclamado to the list of Access-replica reports and point to this spec.
- In `judis-advocacia/GLOSSARY.md`, record **Processos por Reclamado**: the PDF listing every Processo of the Escritório against one Reclamado, with its Cliente (autor); any vínculo can issue it; valor da causa hidden for assistentes.

### Frontend

- `ReclamadoList` gets a second action in the "Ações" column: "Processos por Reclamado", next to "Ver".
  - Accessible name: "Gerar Processos por Reclamado para {nome exibido}".
  - The click stops propagation (no row navigation), calls `apiDownload('/reports/processos-por-reclamado/{id}', 'processos_por_reclamado_{id}.pdf')`, so the server filename wins and the 401 → `/login` behavior of the API layer applies.
  - While busy the button shows "Gerando..." and all report buttons in the list are disabled (one generation at a time, as in `ClienteList`).
  - On error, show `apiErrorMessage(err, 'Erro ao gerar relatório de processos por reclamado')` above the table, as `ClienteList` does ("Erro: …").
- The button is shown to every user; assistentes get the report with a blank valor.
- Use the shared `ui/Button` and theme tokens only (ADR-0011 amendment).

## Testing Decisions

- **Good tests** assert external behavior only: HTTP status, headers, the text a reader sees in the PDF, its relative order and pagination; and on the frontend what the user sees and which request is sent. No assertions on ReportLab internals, private helpers or exact coordinates.
- **Seam 1, the HTTP endpoint (backend)** — agreed with the user as the only backend seam. Tests call the route through `TestClient` + in-memory SQLite + the `current_user` override.
  - Each test seeds a `User` and `VinculoEscritorio`, and creates Clientes, Reclamados (pf and pj) and Processos through the normal create paths, so documents are stored encrypted.
  - Tests inspect the PDF with **pypdf** (pymupdf can't be used in this venv).
  - The layout module is not tested directly.
- **Seam 2, the `ReclamadoList` component (frontend)**, with the existing Vitest + Testing Library setup and mocked fetch, as in the `ClienteList` report-button tests. No new seams.
- **Backend tests:**
  - Contract: 200, `application/pdf`, `%PDF` magic bytes, the filename pattern; reference-like data → 1 page, "Página 1 de 1".
  - Letterhead: the Escritório's data; a second Escritório gets its own letterhead.
  - Texts: title and all labels; the Rito line "Ação sobre Direito do Trabalho - Rito Ordinário".
  - Blocks: one per Processo of the Reclamado; Processos of other Reclamados and other tenants absent; order by data de autuação descending with undated last.
  - Reclamado pj → razão social + masked CNPJ; pf → nome + masked CPF; repeated in each block.
  - Autor: Cliente name + masked CPF per Processo.
  - Values: "28/04/2026", "100.000,00", "50.000,00", "1.234.567,89" for a value with cents; "Direito do Trabalho", "Ordinário".
  - Assistente: 200, label "Valor da causa" present, the amount absent. Advogado and admin self-linked as advogado: amount present.
  - Observações: printed for the Processo that has them; a Processo without them prints the label and nothing else; no "Não informado"; no ciphertext.
  - Footer: "Página X de Y" on every page, and the date line matches `((segunda|terça|quarta|quinta|sexta)-feira|sábado|domingo), \d{1,2} de [a-zç]+ de \d{4}`. The clock can't be frozen through HTTP, so the test checks the shape only, not the exact date.
  - Pagination: many Processos (e.g. 8) → several pages, correct numbering, each Processo's número appears exactly once, continuation pages contain the title but not the letterhead name line.
  - Errors: malformed id → 422; other tenant's or nonexistent Reclamado → 404; Reclamado without Processos → 404 with the message; user without vínculo → 403; undecryptable Reclamado document → 500 reclamado message; undecryptable Cliente CPF → 500 cliente message.
  - Generation works with and without a logo, and the Carlito family is embedded.
  - LGPD: one access-log row per request.
  - Regression: the Declaração, Procuração and Contrato test files pass unchanged after the `draw_footer` change.
- **Unit tests for the new formatters** (`format_valor_causa`, `format_data_extenso`) are acceptable as pure-function tests, following the existing report-format tests, if any; they are not required where the endpoint tests already cover the output.
- **Frontend tests:**
  - each row has the button with its accessible name;
  - clicking it requests `/reports/processos-por-reclamado/{id}` and does not navigate to the detail page;
  - "Gerando..." appears and buttons are disabled while busy;
  - the backend error `detail` is shown;
  - a 401 redirects to `/login`.
- **Prior art:**
  - `apps/api/tests/test_api_contrato_por_cliente.py`, `test_api_procuracao_access.py`, `test_api_declaracao_hipossuficiencia.py`: pypdf text/position helpers, seeding, pagination, logo, fonts, tenants;
  - `test_lgpd_audit_reports.py`; `_auth_stub.py`; `_partes.py`;
  - `apps/web/src/features/clientes/ClienteList.test.tsx`: report-button describe blocks; `ReclamadoList.test.tsx` for the list setup.
- **Visual fidelity check before closing:** render the reference data (Reclamado ZORTEA CONSTRUÇÕES LTDA, CNPJ 83.693.366/0012-73; the three Processos and autores of the reference) and compare it by eye with `RptProcessosPorReclamadoIndividual.pdf`. Attach the rendered PDF or a screenshot to the PR.

## Out of Scope

- A popup where the user types or searches a Reclamado id (replaced by the per-row button).
- Generating the report from the Reclamado detail page or the Relatórios page.
- Filters (Área, Rito, status, period) or a multi-Reclamado version of the report.
- Showing status or movimentações of each Processo.
- Hiding the button from any papel.
- Totals (e.g. sum of valores da causa) — the Access report has none.
- Formatting the número do processo in CNJ mask when stored unformatted.
- Storing or e-mailing generated PDFs, or formats other than PDF.

## Further Notes

- The Access report is called "Individual" because it takes a single Reclamado code; in the new system the row button plays that role.
- The order of two Processos with the same data de autuação isn't determinable from the reference; `created_at` ascending is a deterministic choice that matches it (1111… then 2222…).
- In the reference, the third block's empty Observações leave only the label; we reproduce that.
- "Direito Ambiental" in the reference isn't one of our Áreas; it shows the formatter's raw-value fallback.
- `current_user` resolves the Escritório from the user's **oldest** vínculo; the papel check (valor hidden for assistente) and the tenant filter use that same Escritório.
- Domain vocabulary follows `judis-advocacia/GLOSSARY.md`: Cliente, Reclamado, Processo, Área, Rito, Escritório, Vínculo. The spec follows ADR-0001 (Reclamado pf or pj), ADR-0008 (tenant) and ADR-0009 (encryption at rest of CPF/CNPJ).
