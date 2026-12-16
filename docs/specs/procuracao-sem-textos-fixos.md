# Spec: Procuração por Cliente — só o texto do Escritório no corpo

> **Status:** `ready-for-agent`
> **Area:** backend only. The Procuração por Cliente layout (`GET /reports/procuracao/{id_cliente}`). No schema, API contract or frontend change. Builds on `escritorio-logo-e-textos-de-relatorio` (the `outorgado` text of the Escritório) and `procuracao-por-cliente-access` (the Access layout replica).

## Problem Statement

Since `escritorio-logo-e-textos-de-relatorio`, the body of "2 - OUTORGADO" in the **Procuração por Cliente** is the Escritório's own `outorgado` text. But after that text the report still prints wording no Escritório can change:

- the agreement paragraph "As partes concordam com o seguinte contrato de serviços advocatícios, na forma e condições, abaixo que, mutualmente, aceitam, ratificam, e outorgam, por si, herdeiros e sucessores:";
- the bulleted list of eight powers ("Pelo presente instrumento particular de procuração passada nesta cidade de Mossoró…" through "Tudo pelo qual o outorgante, dar como firme e valioso…").

That text is copied from the Access report of one office. It hardcodes the city (Mossoró), calls a procuração a "contrato de serviços advocatícios", and fixes the powers granted. An Escritório that grants different powers, or works in another city, cannot print its own procuração: the fixed text always follows whatever it writes in Outorgado, so the document contradicts itself or repeats clauses.

## Solution

The Procuração prints, after the "2 - OUTORGADO" heading, only the Escritório's `outorgado` text. The agreement paragraph and the eight bulleted powers are removed from the report. The office writes the qualification of the outorgados and the powers it grants, in whatever wording it wants, in the Outorgado field it already edits in the Escritório form.

Everything else stays: letterhead, title, "1 - OUTORGANTE" with the client's ficha, the "2 - OUTORGADO" rule and heading, the date line, the signature line with the outorgante's name, the footer and pagination, and the emission rules (only an `advogado` vínculo with **Oab**).

## User Stories

1. As an advogado, I want the Procuração to print only the Escritório's Outorgado text after "2 - OUTORGADO", so that the document says exactly what my office wrote.
2. As an advogado, I want the paragraph "As partes concordam…" gone from the Procuração, so that a procuração is not described as a service contract.
3. As an advogado, I want the fixed list of powers gone from the Procuração, so that the client does not grant powers my office did not choose.
4. As an advogado of an office outside Mossoró, I want no hardcoded "nesta cidade de Mossoró" in the body, so that the procuração names the right city (when the office writes it).
5. As an admin, I want to write the powers granted by the procuração in the Outorgado field, so that my office controls the whole body of the document from one place.
6. As an admin, I want each line I write in Outorgado to remain a separate paragraph, so that I can lay out the qualification and the powers as I like.
7. As an admin, I want the text I write printed literally (no markup interpretation), so that characters like `<`, `&` or `•` show as typed.
8. As an advogado, I want the date line to still follow the body, so that the procuração is dated.
9. As an advogado, I want the signature line with the outorgante's name to stay, so that the client signs the document.
10. As an advogado, I want the letterhead, title, outorgante ficha and footer unchanged, so that the procuração still looks like the office's documents.
11. As an advogado, I want an Escritório with no Outorgado text to produce a Procuração with only the "2 - OUTORGADO" heading followed by the date and signature, so that the gap is visible and an admin knows to fill it.
12. As an advogado, I want a long Outorgado text to flow onto further pages without splitting a paragraph, so that the document stays readable as before.
13. As an advogado, I want the date and signature to keep their spacing below the body, so that the page layout stays balanced when the fixed text is gone.
14. As an advogado, I want two Escritórios to print different procurações, each with only its own text, so that one office's wording never leaks into another's.
15. As an advogado, I want the Contrato por Cliente unchanged, so that removing text from the Procuração does not alter the contract (which keeps its own agreement paragraph).
16. As an assistente, I still want to get a 403 in Portuguese when trying to emit the Procuração, so that emission rules do not change.
17. As an admin, I want the Outorgado field hint in the Escritório form to keep saying it prints in "2 - OUTORGADO" of the Procuração, so that I know where it goes.

## Implementation Decisions

- **Procuração layout module**: stop drawing the agreement paragraph and the powers list. Drop the module's fixed powers text and the bullet marker constant, and stop importing the shared agreement text there. The body after the "2 - OUTORGADO" section is the Escritório's `outorgado` paragraphs only (one paragraph per non-blank line, escaped, as today).
- **Date spacing**: the date line now follows the last paragraph of the Outorgado section (or the heading, when Outorgado is empty) with the same gap it used to keep below the last power (≈ 40 pt between baselines). The gap constant is renamed to say it is measured from the body, not from the powers. Date → signature spacing is unchanged.
- **Shared agreement text stays** in the shared Access report module: the Contrato por Cliente still prints "As partes concordam…". Its comment, which says the paragraph is common to both reports, is updated to say it is the Contrato's only.
- **No change** to the `generate_procuracao_por_cliente` signature, the endpoint, the Escritório schema, the admin form, or the emission rules.
- **Docs**: the `procuracao-por-cliente-access` spec's agreement/powers items and the `escritorio-logo-e-textos-de-relatorio` line saying "the powers paragraphs … are unchanged" are superseded by this spec; add a short "Superseded by `procuracao-sem-textos-fixos`" note next to them rather than rewriting history. The glossary's **Procuração por Cliente** entry already says the outorgado comes from the Escritório; add that the body after "2 - OUTORGADO" is only that text (no fixed powers).

## Testing Decisions

- **One seam**: the HTTP endpoint `GET /reports/procuracao/{id_cliente}`, asserting on the text and positions extracted from the returned PDF — the same seam and helpers (`_texto`, `_trechos`, `_y_de`, the `pdf_referencia` fixture) already used by the Procuração tests. No new seam.
- Good tests check what the PDF says and the reading order, not how the layout module builds it.
- Changes to the existing Procuração test module (prior art: its own tests and the Contrato por Cliente test module):
  - Replace the test that asserts the agreement paragraph and the eight powers appear once each with one asserting that neither "As partes concordam" nor any of the former powers (nor a "•" marker) appears, while the Outorgado text does.
  - Update the reading-order test: … "2 - OUTORGADO" → Outorgado text → date line → signer → footer.
  - Remove the bullet/indent test (no bulleted items remain).
  - Add: an Outorgado text containing several lines (e.g. a qualification line and a powers line) prints those lines, in order, directly followed by the date line, with nothing between.
  - Add: with Outorgado null, the PDF has "2 - OUTORGADO", then the date line and the signature, and no fixed text.
  - Keep the pagination tests (long Outorgado moves whole to the next page; a page break never splits a block) passing.
- Contrato por Cliente tests are not touched and must stay green, proving the shared agreement text still prints there.

## Out of Scope

- Removing or making configurable the Contrato por Cliente's "As partes concordam…" paragraph.
- Making the place in the date line ("Mossoró - RN") configurable per Escritório.
- Seeding existing Escritórios' `outorgado` with the removed powers text, or any data migration.
- Changing the Escritório form (fields, hints, validation) or adding a separate "Poderes" field.
- Rich formatting (bullets, bold) in the Outorgado text.

## Further Notes

- Deploy impact: Escritórios whose procurações relied on the fixed powers will print a procuração with no powers until an admin writes them into Outorgado. Tell the office before releasing; the removed text is in git history and in the `procuracao-por-cliente-access` spec if they want to paste it.
- The Access reference PDF (`docs/specs/RptProcuraçãoPorCliente.pdf`) still shows the old fixed text; it remains the reference for geometry only.
