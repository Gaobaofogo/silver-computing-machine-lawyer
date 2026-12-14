# Spec: Relatório do Processo — fiel ao `RptProcessoPorCliente` do Access, no "Exportar PDF" de cada linha

> **Status:** `ready-for-agent`
> **Base:** follows `docs/specs/processos-por-reclamado.md` and `docs/specs/processos-filtro-por-nome.md`. It reuses the shared Access-report layout module (letterhead, Carlito fonts, logo, footer, pagination, `America/Fortaleza` timestamp) and the Processos-por-Reclamado data builder.
> **Visual reference:** `docs/specs/RptProcessoPorCliente.pdf`, the output of the Access report `RptProcessoPorCliente`.

## Problem Statement

The backend has a "Relatório de Processos" endpoint (`GET /api/reports/generate`) that doesn't match any report the office uses. It prints a table of every Processo. The table is wider than the page, so half the columns are cut off. Cliente, Reclamado and Escritório always say "N/A". The "Período" line is fixed at 2024. The first column shows internal UUIDs. There is no letterhead. No screen calls it. The frontend can't even reach it: the dev proxy strips `/api` from the path.

In Access, the office prints a one-page sheet for a single Processo, `RptProcessoPorCliente`. It shows the kind of action, the número do processo, the autor (Cliente) and the réu (Reclamado) with their documents, the Área, data de autuação, valor da causa, Rito and Observações, under the Escritório's letterhead. Staff use it to attach to a folder, or to hand a lawyer a quick summary of one case.

The new system's Processos list (`/processos`) has an "Exportar PDF" button on each row, but it only prints the row's raw columns through the browser's print dialog. That printout has none of the information or the look of the Access sheet.

## Solution

Replace the old endpoint with a report for **one Processo**, `GET /reports/processo/{id_processo}`. It draws an A4 portrait page that reproduces `RptProcessoPorCliente`:

1. **Letterhead** (shared): logo, "Setor Jurídico - {nome do Escritório}", the Escritório's address and phone, and a rule.
2. **Heading**, centered:
   - "Ação sobre {Área} - Rito {Rito}" (regular, 14 pt);
   - the small label "Identificação do número do Processo";
   - the número do processo in bold 14 pt, with a thin rule under it.
3. **Parties and data**, in a fixed grid:
   - "Informações do Autor" → Cliente's nome completo · "CPF" → masked CPF;
   - "Informações do Réu" → Reclamado display name · "CPF ou CNPJ" → masked document;
   - "Área de autuação" → Área · "Data da autuação" → DD/MM/AAAA · "Valor da causa" → `100.000,00` · "Nome do rito" → Rito;
   - "Observações" → the Processo's observação, bold, wrapped.
4. **Footer**: a rule, the generation date in long Portuguese form at the left ("sexta-feira, 11 de dezembro de 2026") and "Página 1 de 1" at the right.

On `/processos`, each row's **"Exportar PDF"** button now calls this endpoint and downloads the PDF. It no longer uses the browser print.

**Who can generate it:** any user with a vínculo to the Escritório (advogado or assistente). For an assistente the **Valor da causa** value is printed blank (the label stays), matching `GET /processos` and the Processos-por-Reclamado report.

## User Stories

1. As an advogado, I want the "Exportar PDF" button on a Processo's row to download that Processo's report, so that I get the same sheet I used to print from Access.
2. As an advogado, I want the download to start straight away, with no dialog or extra choice, so that one click gives me the document.
3. As an advogado, I want clicking "Exportar PDF" not to open the Processo detail page, so that the download and the row navigation don't collide.
4. As an advogado, I want the button to show "Gerando..." and the other rows' "Exportar PDF" buttons to be disabled while the PDF is generated, so that I don't produce duplicates.
5. As an advogado, I want the PDF to download with a meaningful filename, so that I can file it with the case documents.
6. As an advogado, I want backend errors (403, 404, 422, 500) shown in Portuguese above the list, as on the Reclamados list, so that I understand why the report wasn't generated.
7. As an advogado, I want the report to look like the one I printed from Access, so that staff recognise the document.
8. As an advogado, I want the letterhead to show my own Escritório's name, address and phone, so that multi-tenant offices never print another office's data.
9. As an advogado, I want the heading "Ação sobre Direito do Trabalho - Rito Ordinário" centered under the letterhead, so that the nature of the action reads first, as in Access.
10. As an advogado, I want the Área in readable form ("Direito do Trabalho") and the Rito with accents ("Ordinário"), so that the report reads like legal prose, not enum values.
11. As an advogado, I want the número do processo printed exactly as registered, large and bold, with a rule under it, so that I can find it at a glance and search it in the court systems.
12. As an advogado, I want the Cliente (autor) shown with their nome completo and masked CPF (`000.000.000-00`), so that I know who we represent.
13. As an advogado, I want the Reclamado (réu) shown by razão social and CNPJ (`00.000.000/0000-00`) when it is a pessoa jurídica, and by nome and CPF when it is a pessoa física, so that the opposing party is named correctly.
14. As an advogado, I want the Cliente's and the Reclamado's documents decrypted and masked, never shown as ciphertext, so that the report is usable.
15. As an advogado, I want the data de autuação as DD/MM/AAAA and the valor da causa as `100.000,00` (Brazilian separators, two decimals), so that the figures read naturally.
16. As an advogado, I want the valor da causa printed from its exact decimal value, never through floating point, so that amounts are never off by a cent.
17. As an advogado, I want the Observações printed bold under their label and wrapped inside the page width, so that case notes reach the report like in Access.
18. As an advogado, I want Observações up to the system's maximum length (2000 characters) to fit on the single page above the footer, so that the report is never cut off or spills onto a second page.
19. As an advogado, I want empty optional values (data de autuação, observações, a missing Cliente or Reclamado) left blank with their labels kept and no "Não informado" or "N/A", so that the document looks clean.
20. As an advogado, I want a footer with the generation date in full and "Página 1 de 1", so that I know when it was printed.
21. As an advogado, I want the date in Fortaleza time, so that a report printed late at night isn't dated tomorrow.
22. As an advogado, I want accented characters to render correctly, so that "CONSTRUÇÕES", "Autuação" and "Observações" print properly.
23. As an advogado, I want the report to still generate when no logo is configured, so that a missing asset never blocks it.
24. As an assistente, I want to generate the report too, so that I can prepare case folders without asking a lawyer.
25. As an assistente, I want the Valor da causa printed blank with its label kept, so that the report respects the same visibility rule as the Processos list.
26. As a global admin self-linked as `advogado` (ADR-0008), I want to generate the report with the valor da causa, so that my global role doesn't block me.
27. As a user without a vínculo, I want to be refused (403), so that unlinked accounts can't pull Processo data.
28. As an advogado, I want a Processo from another Escritório to look like it doesn't exist (404), so that tenant isolation is kept.
29. As an advogado, I want a malformed id to return a clear 422, so that I understand what went wrong.
30. As a DPO, I want every generation (the PDF carries CPFs and CNPJs) recorded in the LGPD access log as metadata only, so that access to personal data is traceable.
31. As a developer, I want the old `/api/reports/generate` endpoint and its table generator removed, so that there is one Processo report and no misleading dead code.
32. As a developer, I want the report built on the shared Access-report module and the existing Processo-data builder, so that letterhead, fonts, footer and formatting fixes reach every report.

## Implementation Decisions

### Entry point

- The per-row "Exportar PDF" button on `/processos` (added by `processos-filtro-por-nome`) is the only entry point. No toolbar button, no dialog. The row identifies the Processo.

### API contract

- `GET /reports/processo/{id_processo}`, gated by `require_vinculo()` (any vínculo).
- Success: `200`, `application/pdf`, `Content-Disposition: attachment; filename=processo_{id_processo}.pdf`.
- Errors (Portuguese `detail`, same wording style as the Processos-por-Reclamado routes):
  - `422` when `id_processo` is not a UUID (shared UUID parsing helper);
  - `404` "Processo não encontrado ou não pertence ao seu escritório" when it doesn't exist or belongs to another Escritório;
  - `404` "Escritório do usuário não encontrado" when the user's Escritório row is missing;
  - `500` "Não foi possível decifrar os dados sensíveis do cliente" / "…do reclamado" when a document doesn't decrypt (the existing `UnreadablePartyError` mapping).
  - `403` for users without a vínculo, from `require_vinculo()`.
- The path is under `/reports`, so the LGPD audit middleware already logs it and the Vite dev proxy already forwards it. No middleware or proxy change.
- **Removed:** `GET /api/reports/generate`, `ReportService` with `generate_process_summary` and its stubs (`generate_client_list`, `generate_movements_report`, `generate_combined_report`), and the helpers used only by them. The public font helper `ensure_fonts()` stays, because the shared Access-report module uses it as the fallback when Carlito is missing. The tests of the old endpoint go with it.

### Data access

- Load the Processo by id, and check its tenant against the user's Escritório. Then load its Cliente and its Reclamado, each only if it belongs to the same Escritório; otherwise treat that party as missing. Either party can be missing, and its fields are then blank.

### Data mapping

- Reuse the data builder that the Processos-por-Reclamado report already uses for one Processo. It already produces the Área/Rito readable names, "Ação sobre {Área} - Rito {Rito}", masked CPF of the autor, DD/MM/AAAA date, `Decimal` valor da causa with Brazilian separators (blank when `mostrar_valor_causa` is false), and observações.
- The Reclamado name and document come from the same display-name and document rules as that report: `razao` + CNPJ for `pj`, `nome` + CPF for `pf`.
- Minimal change to support a missing Reclamado: the builder (or a thin single-Processo wrapper around it) yields blank Reclamado fields instead of failing.
- `mostrar_valor_causa` is false only for role `assistente`.

### Module design

- A new layout module for this report, next to the Processos-por-Reclamado one. It holds only the fixed texts, the geometry and one public function: `generate_relatorio_processo(timbre, reclamado, processo, generated_at) -> bytes`. It receives already formatted and decrypted DTOs, never ORM models or ciphertext.
- It uses the shared module for letterhead, fonts (Carlito, with the existing fallback chain), text/paragraph drawing, footer and PDF rendering. It doesn't use the multi-block `Flow`: the report is always one page.
- The route follows the shape of the Processos-por-Reclamado route: parse the id, tenant-check, build DTOs, `build_timbre(escritorio, read_escritorio_logo(store, escritorio))`, timestamp `datetime.now(ZoneInfo("America/Fortaleza"))`.

### Fixed texts

- Heading label: "Identificação do número do Processo".
- Field labels: "Informações do Autor", "CPF", "Informações do Réu", "CPF ou CNPJ", "Área de autuação", "Data da autuação", "Valor da causa", "Nome do rito", "Observações".
- PDF document title (metadata): "Processo".

### Geometry

All measured from the reference PDF (A4 595.4 × 842 pt). `y` = baseline measured from the **top** of the page, as in the other Access-report modules. Labels are regular 9 pt, `LABEL_GREY`. Values are bold **11 pt** (not the 10 pt the Processos-por-Reclamado grid uses), `VALUE_GREY`.

| Element | Font | x | y (baseline) |
|---|---|---|---|
| Letterhead (shared) | — | — | name 102.4, address 116.7, phone 127.6, rule 134.3 |
| "Ação sobre … - Rito …" | regular 14, centered | centre 293.2 | 172.4 |
| "Identificação do número do Processo" | regular 9, centered | centre 299.3 | 195.9 |
| número do processo | bold 14, centered | centre 297.7 | 215.2 |
| rule under número | 0.12 pt | 170.2 → 428.4 | 220.9 |
| row 1 labels: Autor / CPF | regular 9 | 54.6 / 355.2 | 277.5 |
| row 1 values | bold 11 | 54.6 / 355.2 | 293.0 |
| row 2 labels: Réu / CPF ou CNPJ | regular 9 | 54.6 / 355.2 | 316.6 |
| row 2 values | bold 11 | 54.6 / 355.2 | 332.6 |
| row 3 labels: Área / Data / Valor / Nome do rito | regular 9 | 54.6 / 267.8 / 355.2 / 437.4 | 356.8 |
| row 3 values | bold 11 | 54.6 / 267.8 / 355.2 / 437.4 | 372.5 |
| "Observações" label | regular 9 | 54.6 | 396.0 |
| observações text | bold 11, leading 13.45 | 54.6, width 472 | first line 411.8 |
| footer rule | 0.1 pt | 42.5 → 558.9 | 786.7 |
| footer date (left) / "Página 1 de 1" (right-aligned) | regular 9 | 46.0 / right edge 551.7 | 799.2 |

- The three headings are not centred on the common page axis (≈ 300.5): in the reference each box has its own centre, measured as 293.2 (heading line), 299.3 (label) and 297.7 (número). The code uses those centres, which put the text starts at 158.8 / 231.4 / 217.2 as in the reference.
- The Observações width is 472 pt, not the reference box (≈ 491.7 pt): with Carlito the reference sample only breaks like Access ("conhecido como" | "numeração automática") between 457.2 and 487.6 pt, so the code uses the middle of that range.
- The footer here sits higher than in the Processos-por-Reclamado report (rule 786.7 / text 799.2, versus 804.7 / 817.2). Pass these values through the existing `draw_footer` parameters; don't change the shared defaults.
- Single-line values are cut to their column width without ellipsis, using the same fit rule as the Processos-por-Reclamado layout. Column widths run to the next column minus a 5 pt gap; the last column runs to the right margin.
- Observações wrap at the width above. Check the width against the reference: its sample text must break after "conhecido como" and after "numeração automática". Text that would cross the footer is cut at the last line that fits. With 2000 characters at 11 pt this doesn't happen, but the guard keeps the page single.

### Frontend — Processos list page

- The row's "Exportar PDF" calls the existing download helper (`apiDownload`) with `/reports/processo/{processo_id}` and fallback name `processo_{processo_id}.pdf`. It stops propagation so the row's `onRowClick` doesn't fire.
- One download at a time: while one row is generating, its button reads "Gerando..." with `aria-busy`, and every row's button is disabled. The accessible name stays `Exportar PDF do processo {número}`.
- Errors are shown in a `role="alert"` above the table, through the same API-error-message helper as the Reclamados list, with fallback "Erro ao gerar o relatório do processo". A new click clears the previous error.
- The browser-print path for rows (`printRows` with the row mapping) is removed from this page. The toolbar "Exportar CSV" and its row mapping stay.

### Documentation

- `CLAUDE.md` (Architecture → Reports) and `docs/reports-best-practices.md` stop listing `/api/reports/generate` and list `GET /reports/processo/{id_processo}`.

## Testing Decisions

- Good tests check external behaviour only: the HTTP response and the PDF's text, fonts and positions for given data and roles; and on the page, what the user sees and which download is requested. They don't check layout-module internals or DTO shapes.
- **Backend seam: `GET /reports/processo/{id_processo}` over HTTP** (pytest, in-memory SQLite `conftest`, `_auth_stub` for roles/tenants, `pypdf` for text extraction with positions). Cases:
  - download contract (status, content type, filename);
  - one page; letterhead of the user's Escritório (a second Escritório gets its own);
  - the heading line, the "Identificação do número do Processo" label and the número;
  - every label present once;
  - autor nome + CPF masked; réu `pj` with razão + CNPJ, and `pf` with nome + CPF;
  - formatted values ("28/04/2026", "100.000,00", "1.234.567,89"); Área/Rito readable;
  - observações wrapped; a 2000-character observação still gives one page;
  - blank fields: no data de autuação, no observação, missing Reclamado;
  - footer long date in Fortaleza time and "Página 1 de 1";
  - key baselines/x within ±1 pt of the Geometry table, and value font size 11;
  - assistente gets the label without the amount; advogado and self-linked admin get the amount;
  - 422 malformed id; 404 for unknown id, Processo of another Escritório, and missing Escritório; 403 without vínculo; 500 for each party whose document doesn't decrypt;
  - generation is written to the LGPD access log (prior art `test_lgpd_audit_reports.py`);
  - with and without logo.
  - Prior art: `test_api_processos_por_reclamado.py` (pypdf helpers, reference fixture, roles, errors) and `test_api_processos_por_cliente.py`.
  - `test_api_relatorios.py` (tests of the removed endpoint) is deleted. A test asserts `GET /api/reports/generate` now returns 404.
  - The other report suites (Declaração, Procuração, Contrato, Processos por Reclamado/Cliente) pass unchanged.
- **Frontend seam: the rendered Processos list page** (`ProcessoList.test.tsx`, `apiDownload` mocked). Cases:
  - clicking a row's "Exportar PDF" calls `apiDownload` with `/reports/processo/{id}` and doesn't navigate;
  - while pending: "Gerando..." on that row and all row buttons disabled; re-enabled after;
  - an `ApiError` shows the alert with the backend message;
  - the browser print is no longer called.
  - The existing per-row tests from `processos-filtro-por-nome` are updated, not deleted.
  - Prior art: `ReclamadoList.test.tsx` (download button, busy state, error alert).

## Out of Scope

- A multi-Processo or filtered "Relatório de Processos" (the old table report is removed, not redesigned).
- Movimentações, Escritório-responsible signature, or any field not in the Access reference.
- A report button on the Processo detail page (`/processos/:id`); only the list row calls it in this spec.
- Changes to the Processos-por-Reclamado / Processos-por-Cliente reports, or to the shared footer defaults.
- Changes to "Exportar CSV" or to the `ExportButtons` component.

## Further Notes

- Naming: the Access report is called `RptProcessoPorCliente`, but it shows one Processo. Here it is the "relatório do Processo", to avoid confusion with the existing "Processo por Cliente" report (`/reports/processos-por-cliente/...`), which lists the Processos of a Cliente against a Reclamado.
- Glossary terms: Processo, Cliente (autor, always pessoa física), Reclamado (réu, pessoa física or jurídica), Área, Rito, Escritório (tenant boundary, ADR-0008). LGPD: documents are decrypted only to draw the PDF (ADR-0009); the audit log stores metadata only.
- This spec builds on the integration branch `feature/processos-filtro-por-nome`, where the per-row "Exportar PDF" button exists. It should be implemented after that branch, or on top of it.
