# Spec: Escritório — Seções dos Documentos em texto formatado

> **Status:** `ready-for-agent`
> **Area:** the Escritório entity (model, schema, API, admin form `/admin/escritorios`), the three **Documentos do Escritório** (Declaração de Hipossuficiência, Procuração por Cliente, Contrato por Cliente) and their PDF layouts.
> **Decisions:** ADR-0014 (Seções em texto formatado); glossary terms **Seção**, **Texto formatado**, **Documento do Escritório** (`judis-advocacia/GLOSSARY.md` §6.1).
> **Supersedes:** the nine free-text fields of spec `escritorio-logo-e-textos-de-relatorio` (the logo part of that spec stays as is).

## Problem Statement

Today an **Escritório** has nine fixed plain-text fields, each wired to one heading that is written into a report layout: the Declaração body, "2 - OUTORGADO" in the Procuração, "CONTRATADO" and clauses "3 - ATIVIDADE" to "8 - FORO" in the Contrato. The admin can only change the wording inside those boxes. They cannot:

- add a clause the office needs (e.g. "CONFIDENCIALIDADE"), remove one it doesn't use, or change their order;
- rename a heading;
- format the text the way a lawyer writes a legal document: bold party names, underlined amounts, numbered lists of powers, a fee table, a forced page break before the signatures.

Every line break is a paragraph and nothing else, so the documents come out as flat walls of text. The PO asked that each document get a list of sections the office defines itself, each with a title and a body written in a "Google Docs-like" editor.

## Solution

Each Escritório gets, for each **Documento do Escritório**, one ordered list of **Seções**. A Seção has an optional title and a body in **texto formatado**: paragraphs with alignment, bold, italic, underline, strikethrough, yellow highlight, a fixed set of sizes and colors, bulleted and numbered lists, simple tables and manual page breaks.

On the admin Escritório page, below the cadastro fields, three tabs ("Declaração de Hipossuficiência", "Procuração por Cliente", "Contrato por Cliente") each hold that document's list. The admin adds, edits, removes and reorders Seções (drag and drop or ↑/↓) and saves each tab on its own. In the Contrato tab, the **CONTRATADO** body sits above the list and is edited with the same editor.

The PDFs keep every block built from data exactly where it is today (letterhead, client details, "1 - OUTORGANTE", "1 - DAS PARTES", "2 - O OBJETO DO CONTRATO", date, signatures, witnesses). The Seções take the place of the old free texts:

| Documento | Where the Seções print | Numbering |
|---|---|---|
| Declaração de Hipossuficiência | after the client details (where the declaration body was) | none |
| Procuração por Cliente | after "1 - OUTORGANTE" (where "2 - OUTORGADO" was) | from 2 |
| Contrato por Cliente | after "2 - O OBJETO DO CONTRATO" (where clauses 3 to 8 were) | from 3 |

A titled Seção prints as "N - TÍTULO": title in uppercase, in the document's existing heading style, numbered by its position among the titled Seções. A Seção without a title prints only its body and takes no number.

On deploy, a migration turns each Escritório's current texts into Seções with today's headings. Existing PDFs look the same until an admin edits them.

## User Stories

### Managing Seções

1. As an admin, I want a tab for each Documento do Escritório on the Escritório page, so that I configure each document separately.
2. As an admin, I want to add a Seção to a document's list, so that the document gets a section it didn't have.
3. As an admin, I want to give a Seção a title, so that it prints as a numbered heading.
4. As an admin, I want to leave a Seção's title empty, so that its body prints as a plain block without a heading or number (as the Declaração body does today).
5. As an admin, I want to type the title without a number, so that I don't have to renumber anything by hand.
6. As an admin, I want titles printed in uppercase even if I type "Honorários", so that the documents keep their current look.
7. As an admin, I want to remove a Seção, so that the document stops printing it.
8. As an admin, I want to reorder Seções by dragging them, so that reordering a long list is quick.
9. As an admin, I want ↑/↓ buttons on each Seção, so that I can reorder with the keyboard or a screen reader.
10. As an admin, I want the PDF numbering to follow the new order automatically, so that moving "FORO" to the end renumbers everything.
11. As an admin, I want a Seção with a title and an empty body to print only its title, so that I can keep a heading as a placeholder (as today's empty fields do).
12. As an admin, I want a clear error when a Seção has neither title nor body, so that I don't save an invisible Seção.
13. As an admin, I want a clear error when a document has more than 50 Seções, a title over 200 characters or a body that is too large, so that the limits are explicit.
14. As an admin, I want each tab to have its own Salvar button, so that I save one document without touching the others.
15. As an admin, I want a confirmation when I switch tabs with unsaved changes, so that I don't lose edits by accident.
16. As an admin, I want the browser to warn me when I close or reload the page with unsaved Seção changes, so that I don't lose edits by accident.
17. As an admin, I want a success toast after saving a tab, so that I know the change is live for the next PDF.
18. As an admin, I want API errors on save shown on the tab, with my edits kept, so that I can fix them and save again.
19. As an admin creating a new Escritório, I want the document tabs shown disabled with the hint "Salve o Escritório para configurar os documentos", so that I understand why I can't fill them in yet.
20. As an admin, I want a new Escritório to start with empty lists and an empty CONTRATADO, so that no office inherits another's wording.

### Formatting the body

21. As an admin, I want to make text bold, italic, underlined or struck through, so that I can stress names, amounts and obligations.
22. As an admin, I want to highlight text in yellow, so that I can mark something the client must notice.
23. As an admin, I want to align each paragraph left, center, right or justified (justified by default), so that headings and signature-like lines can be centered.
24. As an admin, I want to pick a size (Pequeno, Normal, Grande, Título) for text, so that I can write sub-headings or fine print without breaking the layout.
25. As an admin, I want to pick a text color from a short palette (default grey, black, dark red, dark blue, dark green), so that the documents stay sober and consistent.
26. As an admin, I want bulleted and numbered lists, so that I can list the powers in a Procuração or obligations in a Contrato.
27. As an admin, I want to insert a simple table and add or remove rows and columns, so that I can write a fee table in "HONORÁRIOS".
28. As an admin, I want to insert a page break, so that a Seção or the signatures start on a new page.
29. As an admin, I want the editor to show the formatting as I type, so that I see roughly how the PDF will look.
30. As an admin, I want pasted text from Word or Google Docs to keep only the formatting the PDF supports, so that I never save something that can't be printed.
31. As an admin, I want the CONTRATADO body edited with the same editor, so that the whole contract can be formatted the same way.

### Printing

32. As an advogado, I want the Declaração de Hipossuficiência to print my Escritório's Seções after the client details, so that the declaration says what my office wrote.
33. As an advogado, I want the Procuração por Cliente to print my Escritório's Seções after "1 - OUTORGANTE", numbered from 2, so that the outorgado and the powers are my office's.
34. As an advogado, I want the Contrato por Cliente to print the CONTRATADO body in "1 - DAS PARTES" and the Seções after "2 - O OBJETO DO CONTRATO", numbered from 3, so that the contract follows my office's model.
35. As an advogado, I want the bold, italic, underline, strikethrough, highlight, sizes, colors, alignment, lists and tables to appear in the PDF as in the editor, so that the document looks the way the office wrote it.
36. As an advogado, I want long Seções and tables to flow onto continuation pages with the usual footer and page number, so that nothing is cut off.
37. As an advogado, I want a table that crosses a page to split between rows, so that no row is cut in half.
38. As an advogado, I want a page break written by the admin to start a new page in the PDF, so that the layout the office planned is kept.
39. As an advogado, I want a document whose list is empty to still print its fixed blocks, so that I can still emit it.
40. As an advogado of Escritório A, I want my PDFs to use only Escritório A's Seções, so that another office's wording never reaches my clients (ADR-0008).

### Migration

41. As an admin of an existing Escritório, I want my current texts converted into Seções with the same headings, so that my documents don't change on deploy.
42. As an admin of an existing Escritório, I want each line of my old text to become its own paragraph, justified, so that the converted body matches what used to print.
43. As an admin of an existing Escritório, I want the old Contrato clauses that were empty to become title-only Seções, so that their headings still print as they did.
44. As an admin of an existing Escritório, I want my old CONTRATADO text converted to the CONTRATADO body, so that "1 - DAS PARTES" is unchanged.

### Access

45. As the system, I want only the admin to read and change the Seções, so that the RBAC matrix (ADR-0007) is unchanged.
46. As an assistente or advogado, I want the Seções endpoints to answer 403, so that office boilerplate is only changed in one place.

## Implementation Decisions

### Domain and persistence

- New entity **Seção**, in a child table of the Escritório (`secoes_documento`): `escritorio_id` (FK, cascade delete with the Escritório), `documento` (enum: `declaracao_hipossuficiencia`, `procuracao`, `contrato`), `posicao` (0-based int, unique per Escritório + documento), `titulo` (nullable string, max 200), `corpo` (nullable JSON).
- The Escritório gains `contratado` as a nullable JSON column with the same texto formatado format; the old plain-text `contratado` column is replaced by it.
- The nine plain-text columns (`declaracao_hipossuficiencia`, `outorgado`, `contratado`, `atividade`, `das_despesas`, `atos_processuais`, `honorarios`, `duracao_e_rescisao`, `foro`) and the `TEXTOS_ESCRITORIO` tuple are removed from the model, the schema, `create_/update_escritorio` and `escritorio_to_dict`.
- Seções and CONTRATADO are not encrypted (office boilerplate is not personal data, ADR-0009) and are not covered by the LGPD audit middleware (they live under `/escritorios`).
- A document's list is always replaced as a whole in one transaction. There is no per-Seção id or CRUD. Concurrent saves are last-write-wins, as with the rest of the Escritório form.

### Texto formatado (new deep module, backend)

One module owns the format end to end. Its interface:

- **validate(corpo) → corpo normalized | error**: checks a TipTap/ProseMirror JSON document against the allowlist. A body with no visible content (no text, no table, no page break) normalizes to `null`. Anything outside the allowlist is an error with a Portuguese message naming the offending node/mark/attribute. The API maps it to 422.
- **render(corpo, body_style) → ReportLab blocks** (`RenderedBlock`: a `Paragraph` per paragraph and per paragraph of each list item, a `TableRow` per table row, a `PageBreak` per page break), where `body_style` carries the document's body font size (the "Normal" size), leading, default color and width. Each layout passes its own `body_style`, so "Normal" is 9.7 pt in today's three documents and the default color is each document's current body grey.
- **from_plain_text(texto) → corpo**: one justified paragraph per non-blank trimmed line, the same rule as today's `text_paragraphs`. The migration uses it.

Allowlist (anything else → 422):

| Kind | Allowed | Attributes |
|---|---|---|
| Root | `doc` | — |
| Blocks | `paragraph` | `textAlign`: `left` \| `center` \| `right` \| `justify` (default `justify`) |
| | `bulletList`, `orderedList` (`start` ≥ 1), `listItem` | — |
| | `table`, `tableRow`, `tableCell` | `colspan` = `rowspan` = 1 only; cells contain paragraphs only |
| | `pageBreak` (custom node) | — |
| | `hardBreak` | — |
| Inline | `text` | — |
| Marks | `bold`, `italic`, `underline`, `strike` | — |
| | `highlight` | yellow only |
| | `textStyle` | `fontSize` ∈ {`pequeno` 8, `normal` (the document's body size), `grande` 12, `titulo` 14}; `color` ∈ {default grey, black, dark red, dark blue, dark green}, as fixed hex values defined once on the backend and mirrored by the editor |

- Lists nest at most 3 levels. Tables are not allowed inside lists or other tables.
- Font family is always Carlito (with the existing `ensure_fonts` fallback). Bold/italic map to the existing Carlito faces.
- Rendering must work with the layouts' `Flow`: each paragraph, each paragraph of a list item and each table row is its own flowable, so the Flow can move it to a continuation page; a page can therefore break in the middle of a list or between two rows of a table (no repeated header). The rows of a table are glued to each other, without the paragraph gap. A single paragraph or table row taller than a whole page is split inside (a row splits inside its cells) into glued pieces, so nothing is drawn past the footer. A list item whose first child is a nested list gets a line with only its marker.
- Page breaks: a `pageBreak` closes the current page (footer + page number) and the next block starts on a continuation page. The break only takes effect when a next block arrives, so consecutive breaks (also across Seções) collapse into one, and a break at the end of the last body adds no blank page. A break at the start of a Seção's body moves the whole Seção, heading included, to the next page (the heading never stays alone at the bottom of a page).

### Layouts

- The three layouts drop their hard-coded clause headings. They receive a list of Seções (`titulo`, `corpo`) and, for the Contrato, the CONTRATADO `corpo`.
- One shared helper in the Access report base draws a list of Seções in a Flow: heading "N - TÍTULO" in uppercase in the layout's heading style (size, grey, x position), numbered from the document's first number (Procuração 2, Contrato 3, Declaração unnumbered), counting only titled Seções; then the rendered body. A Seção with an empty body draws only the heading, as today's empty fields do. The spacing constants each layout uses today (heading → body, body → next heading) stay per layout.
- The Procuração "2 - OUTORGADO" heading constant and the Contrato `CLAUSES` table and `TextosContrato` DTO are removed. The DTO built by `build_report_inputs` carries the Seções of the issuing user's Escritório for the requested document.
- Emission rules, the letterhead, the fixed blocks, the date and the signatures are unchanged.

### API

- `GET /escritorios/{id}/documentos/{documento}` → `200 {"documento": "...", "secoes": [{"titulo": str|null, "corpo": json|null}, ...], "contratado": json|null}`. `contratado` is present only for `contrato`. The list is ordered by `posicao`.
- `PUT /escritorios/{id}/documentos/{documento}` with the same body (without `documento`) replaces the list (and CONTRATADO for `contrato`); it returns the saved state, normalized.
- Path `documento` ∈ `declaracao-hipossuficiencia`, `procuracao`, `contrato`; anything else → 404.
- Both routes are `require_role("admin")`, the same rule as `PUT /escritorios/{id}`. A missing Escritório → 404 `"escritorio nao encontrado"`.
- Validation (422, Portuguese messages): more than 50 Seções; title over 200 characters; serialized body over 200 KB; a Seção with neither title nor body (blank title is trimmed to null); `contratado` sent for a document other than `contrato`; invalid texto formatado (see allowlist).
- `GET /escritorios/{id}` and `GET /escritorios` no longer return the nine texts. `POST`/`PUT /escritorios` reject them (the schema already forbids extra fields → 422).

### Migration (Alembic, next revision after 0005)

- Create `secoes_documento` and the JSON `contratado` column.
- For each existing Escritório:
  - **Declaração:** if `declaracao_hipossuficiencia` is non-empty, one untitled Seção with `from_plain_text(texto)`; otherwise no Seção.
  - **Procuração:** one Seção titled "OUTORGADO" with `from_plain_text(outorgado)` (empty body if null), matching today's always-printed "2 - OUTORGADO".
  - **Contrato:** Seções "ATIVIDADE", "DAS DESPESAS", "ATOS PROCESSUAIS", "HONORÁRIOS", "DURAÇÃO E RESCISÃO", "FORO" in that order, each with `from_plain_text` of its column (empty body if null); `contratado` becomes `from_plain_text(contratado)`.
- Drop the nine old columns.
- The downgrade recreates the columns and writes back the plain text of the matching Seções (one line per paragraph; formatting and extra Seções are lost).
- The migration carries its own frozen copy of the plain-text conversion and imports no application code, so later changes to the module can't change it (migration 0004 is self-contained the same way).

### Frontend

- New dependencies: TipTap (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit` plus the underline, text-align, text-style, color, highlight and table extensions) and a drag-and-drop library (dnd-kit). StarterKit features outside the allowlist (headings, code, blockquote, horizontal rule) are disabled; a custom `fontSize` mark attribute uses the size tokens, and a custom `pageBreak` node is added.
- A **rich-text field** in the form field module: toolbar (bold, italic, underline, strike, highlight, alignment, size, color, lists, table insert/add/remove row/column, page break) plus editor, controlled through React Hook Form (`Controller`) with the TipTap JSON as value. It has no domain knowledge. Pasted content is reduced to the allowlist by the editor schema. Toolbar buttons have accessible names in Portuguese.
- In the admin feature, a **Documentos do Escritório** section below the cadastro form: Radix Tabs, one per document, each with its own form, its own query (`GET`) and mutation (`PUT`), and its own Salvar. In create mode the tabs are disabled with the hint "Salve o Escritório para configurar os documentos".
- Each Seção row: title input (optional), rich-text field, ↑/↓ buttons, drag handle, Remover (with `useConfirm`). Below the list, "Adicionar seção". The Contrato tab shows the CONTRATADO rich-text field above the list.
- The form for each tab uses `useFieldArray`; drag-and-drop and ↑/↓ both call `move`.
- Unsaved changes: switching tabs while the current tab is dirty asks `useConfirm` ("Descartar alterações não salvas?"); a dirty tab registers a `beforeunload` handler. The app uses `BrowserRouter`, so React Router's `useBlocker` is not available. In-app navigation away from the page (sidebar links) is guarded only where the page owns the control (its Voltar/Cancelar button); a full router migration is out of scope.
- The nine textareas and their grouping are removed from the Escritório cadastro form, which no longer sends them.
- `/escritorios/{id}/documentos/...` is already covered by the `/escritorios` proxy prefix; `dev-proxy.test.ts` must stay green.

## Testing Decisions

A good test exercises behavior through a public seam and asserts what a user or API client can observe: HTTP status and JSON, the text and styling in the generated PDF, what the admin sees and what the page sends. It does not assert private helpers, ORM rows when the API can answer, or TipTap internals.

The four seams:

1. **HTTP API (TestClient; conftest's in-memory SQLite; `_auth_stub` for roles).**
   - Documents endpoints: round trip per document; order preserved; replace-as-whole (fewer Seções after PUT); `contratado` only for `contrato`; all 422 cases; 404 for unknown documento or Escritório; 403 for advogado/assistente; the cadastro endpoints no longer return or accept the old texts.
   - Report endpoints, PDF read with `pypdf`: numbering from 2 / from 3 / none; uppercase titles; untitled Seções take no number; title-only Seção prints the heading; Seções of another Escritório never appear; empty list still emits; a page break moves the next text to page 2; a long table spreads across pages with all rows present.
   - Prior art: `test_escritorio_textos.py`, `test_api_contrato_por_cliente.py`, `test_api_procuracao_access.py`, `test_api_declaracao_hipossuficiencia.py`.
2. **Migration**: run the new revision over an `escritorios` table in the 0005 format with existing rows (filled, partly empty and empty texts); assert the Seções, titles, order, paragraphs and CONTRATADO produced, the old columns dropped, and the downgrade round trip of plain text. Prior art: `test_migracao_0004_textos_escritorio.py`.
3. **Admin Escritório page (Vitest + RTL, mocked `apiFetch`)**: tabs disabled in create mode; each tab loads and shows its Seções; add / remove (with confirmation) / ↑↓ reorder then Salvar sends the expected PUT body; an empty title is sent as null; the Contrato tab sends `contratado`; switching a dirty tab asks for confirmation; API errors show on the tab and keep the edits; the cadastro PUT no longer carries the texts. Toolbar commands are tested on the rich-text field: clicking Negrito with text selected makes the emitted JSON carry `bold`; insert table/page break emit the nodes. If jsdom can't drive a TipTap command, test that command through the editor instance the field exposes for tests rather than skipping it. Prior art: `AdminEscritorioForm.test.tsx`, `EscritorioLogo.test.tsx`.
4. **Texto formatado module (new)**: `validate` accepts every allowlisted node/mark/attribute and rejects each disallowed case (unknown node, heading, image, link, free color, free size, merged cell, nested table, list depth 4, table in list) with a Portuguese message; empty bodies normalize to null. `render` produces the right flowables for each feature: bold/italic Carlito faces, underline/strike/highlight, size tokens → points with "normal" = `body_style` size, color tokens → hex, alignment, bullet/numbered lists with `start`, tables with the right cell texts and row splitting, page break. `from_plain_text` matches today's paragraph rule. This is a pure module, so no prior art; style tests like the layouts' pure helpers.

Tests are written first (TDD, per `AGENTS.md`).

## Out of Scope

- Merge fields in bodies (`{{cliente.nome}}`, `{{processo.numero}}`); the JSON format leaves room for a variable node later.
- Several named templates per document (e.g. "Contrato trabalhista" vs "Contrato cível") and choosing one when emitting.
- PDF preview on the Escritório page.
- Editing Seções by advogados or assistentes.
- Images, links, headings, block quotes, code, font families other than Carlito, free sizes or colors, merged table cells, table headers that repeat on each page.
- Making the fixed blocks (client details, Objeto do Contrato, date, signatures, witnesses, document title, place "Mossoró - RN") editable or movable.
- Applying Seções to the listing reports (Processos por Reclamado/Cliente, Processos filtrados, Relatório do Processo).
- Migrating the app to a data router to block all in-app navigation with unsaved changes.
- Versioning or history of Seções; optimistic locking between two admins.

## Further Notes

- The section headings now come from data. The migration keeps today's wording, without the numbers ("2 - OUTORGADO" → "OUTORGADO"); the numbers are added by position when the PDF is drawn.
- The "Normal" size is each document's body size (9.7 pt today in all three), so the converted Seções print at the same size as today's text.
- The old spec `escritorio-logo-e-textos-de-relatorio` and `procuracao-sem-textos-fixos` describe the nine fields. Their logo and "no fixed agreement paragraph" decisions still hold; their text-field parts are superseded by this spec.
- Tickets should be cut vertically. Suggested order: texto formatado module → Seções API + migration → layouts printing Seções → rich-text field → admin tabs.
