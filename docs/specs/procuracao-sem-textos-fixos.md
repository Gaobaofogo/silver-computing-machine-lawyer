# Spec: Procuração e Contrato por Cliente — só o texto do Escritório, sem textos fixos

> **Status:** `ready-for-agent`
> **Area:** backend only. The Procuração por Cliente layout (`GET /reports/procuracao/{id_cliente}`) and the Contrato por Cliente layout (`GET /reports/contrato/{id_cliente}?id_processo=…`). No schema, API contract or frontend change. Builds on `escritorio-logo-e-textos-de-relatorio` (the `outorgado` and `contratado` texts of the Escritório), `procuracao-por-cliente-access` and `contrato-por-cliente` (the Access layout replicas).
>
> **Progress:** the Procuração part is implemented (ticket `pstf-01`), and the Contrato part too (ticket `pstf-02`).

## Problem Statement

Since `escritorio-logo-e-textos-de-relatorio`, the body of "2 - OUTORGADO" in the **Procuração por Cliente** is the Escritório's own `outorgado` text. But after that text the report still prints wording no Escritório can change:

- the agreement paragraph "As partes concordam com o seguinte contrato de serviços advocatícios, na forma e condições, abaixo que, mutualmente, aceitam, ratificam, e outorgam, por si, herdeiros e sucessores:";
- the bulleted list of eight powers ("Pelo presente instrumento particular de procuração passada nesta cidade de Mossoró…" through "Tudo pelo qual o outorgante, dar como firme e valioso…").

That text is copied from the Access report of one office. It hardcodes the city (Mossoró), calls a procuração a "contrato de serviços advocatícios", and fixes the powers granted. An Escritório that grants different powers, or works in another city, cannot print its own procuração: the fixed text always follows whatever it writes in Outorgado, so the document contradicts itself or repeats clauses.

The **Contrato por Cliente** has the same problem. Its "CONTRATADO" body is the Escritório's `contratado` text, but the report then prints the same fixed agreement paragraph ("As partes concordam com o seguinte contrato de serviços advocatícios…") before the rule that closes "1- DAS PARTES". An Escritório that wants different wording, or none, cannot remove it, and its own Contratado text cannot replace it.

## Solution

The Procuração prints, after the "2 - OUTORGADO" heading, only the Escritório's `outorgado` text. The agreement paragraph and the eight bulleted powers are removed from the report. The office writes the qualification of the outorgados and the powers it grants, in whatever wording it wants, in the Outorgado field it already edits in the Escritório form.

The Contrato prints, after the "CONTRATADO" heading, only the Escritório's `contratado` text, then the rule that closes "1- DAS PARTES" and "2 - O OBJETO DO CONTRATO" as today. The agreement paragraph is removed. An office that wants an agreement sentence writes it into Contratado.

In the Procuração, everything else stays: letterhead, title, "1 - OUTORGANTE" with the client's ficha, the "2 - OUTORGADO" rule and heading, the date line, the signature line with the outorgante's name, the footer and pagination, and the emission rules (only an `advogado` vínculo with **Oab**). In the Contrato, everything except the agreement paragraph stays: the rule after "1- DAS PARTES", the objeto, sections 3 to 8, date, signatures, witnesses, footer, pagination and emission rules.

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
15. As an assistente, I still want to get a 403 in Portuguese when trying to emit the Procuração, so that emission rules do not change.
16. As an admin, I want the Outorgado field hint in the Escritório form to keep saying it prints in "2 - OUTORGADO" of the Procuração, so that I know where it goes.
17. As an advogado, I want the paragraph "As partes concordam…" gone from the Contrato por Cliente, so that the contract says only what my office wrote in Contratado.
18. As an admin, I want to write any agreement wording I need into the Contratado field, so that my office decides whether the contract has such a sentence and how it reads.
19. As an advogado, I want the rule that closes "1- DAS PARTES" to stay right below the Contratado text, so that the parties block is still visually separated from "2 - O OBJETO DO CONTRATO".
20. As an advogado, I want an Escritório with no Contratado text to produce a Contrato with the "CONTRATADO" heading followed directly by that rule and the objeto, so that the gap is visible and an admin knows to fill it.
21. As an advogado, I want a long Contratado text to flow onto further pages without splitting a paragraph, and the rule never to be stranded alone at the top of a page, so that the contract stays readable.
22. As an advogado, I want sections 3 to 8, the date, the signatures (client and advogado with OAB) and the witnesses unchanged in the Contrato, so that only the fixed paragraph disappears.
23. As an advogado, I want the Contrato's emission rules unchanged (403 for assistente, 409 without OAB), so that removing text changes nothing else.

## Implementation Decisions

- **Procuração layout module**: stop drawing the agreement paragraph and the powers list. Drop the module's fixed powers text and the bullet marker constant, and stop importing the shared agreement text there. The body after the "2 - OUTORGADO" section is the Escritório's `outorgado` paragraphs only (one paragraph per non-blank line, escaped, as today).
- **Date spacing**: the date line now follows the last paragraph of the Outorgado section (or the heading, when Outorgado is empty) with the same gap it used to keep below the last power (≈ 40 pt between baselines). The gap constant is renamed to say it is measured from the body, not from the powers. Date → signature spacing is unchanged.
- **Contrato layout module**: stop drawing the agreement paragraph. The rule that closed "1- DAS PARTES" used to be drawn as part of the agreement block (≈ 8.5 pt below the paragraph's last line); it becomes its own block that follows the CONTRATADO section with the same distance below the last Contratado line (or below the heading, when Contratado is empty). The rule → "2 - O OBJETO DO CONTRATO" spacing is unchanged. The rule must not be separated from the Contratado body by a page break when avoidable: keep it in the same indivisible block as the body's last paragraph, or otherwise ensure it never opens a page alone. Rename/re-comment the spacing constants that mention the agreement paragraph.
- **Shared agreement text is deleted**: with no report printing it, the agreement constant is removed from the shared Access report module along with its comment; the module docstrings that list "parágrafo de acordo" among the shared pieces are updated.
- **No change** to the `generate_procuracao_por_cliente` / `generate_contrato_por_cliente` signatures, the endpoint, the Escritório schema, the admin form, or the emission rules.
- **Docs**: the `procuracao-por-cliente-access` spec's agreement/powers items and the `escritorio-logo-e-textos-de-relatorio` line saying "the powers paragraphs … are unchanged" are superseded by this spec; add a short "Superseded by `procuracao-sem-textos-fixos`" note next to them rather than rewriting history. The glossary's **Procuração por Cliente** entry already says the outorgado comes from the Escritório; add that the body after "2 - OUTORGADO" is only that text (no fixed powers). Likewise for the Contrato: add a "Superseded by `procuracao-sem-textos-fixos`" note to user story 19 of the `contrato-por-cliente` spec (and to its agreement-paragraph layout item, if any); the glossary's **Contrato por Cliente** entry says the CONTRATADO body is only the `contratado` text, with no fixed agreement paragraph; fix the Contrato bullet in the reports best-practices doc, which also still says CONTRATADO carries the logged-in advogado's qualification.

## Testing Decisions

- **One seam per report**: the HTTP endpoints `GET /reports/procuracao/{id_cliente}` and `GET /reports/contrato/{id_cliente}?id_processo=…`, asserting on the text and positions extracted from the returned PDF — the same seam and helpers (`_texto`, `_trechos`, `_y_de`, the `pdf_referencia` fixture) already used by the Procuração tests, and their counterparts in the Contrato por Cliente test module. No new seam.
- Good tests check what the PDF says and the reading order, not how the layout module builds it.
- Changes to the existing Procuração test module (prior art: its own tests and the Contrato por Cliente test module):
  - Replace the test that asserts the agreement paragraph and the eight powers appear once each with one asserting that neither "As partes concordam" nor any of the former powers (nor a "•" marker) appears, while the Outorgado text does.
  - Update the reading-order test: … "2 - OUTORGADO" → Outorgado text → date line → signer → footer.
  - Remove the bullet/indent test (no bulleted items remain).
  - Add: an Outorgado text containing several lines (e.g. a qualification line and a powers line) prints those lines, in order, directly followed by the date line, with nothing between.
  - Add: with Outorgado null, the PDF has "2 - OUTORGADO", then the date line and the signature, and no fixed text.
  - Keep the pagination tests (long Outorgado moves whole to the next page; a page break never splits a block) passing.
- Changes to the existing Contrato por Cliente test module:
  - Replace the assertions that "As partes concordam…" appears once (reference PDF, and the "no Escritório text" case) with assertions that it never appears.
  - Update the order assertion: "CONTRATADO" → Contratado text → "2 - O OBJETO DO CONTRATO".
  - Update the section-end mapping: what follows the "CONTRATADO" section is now "2 - O OBJETO DO CONTRATO", not the agreement paragraph.
  - Add: the closing rule of "1- DAS PARTES" is drawn between the last Contratado line and "2 - O OBJETO DO CONTRATO" (prior art: the existing rule/position assertions in that module), both with Contratado filled and with it null.
  - Keep the pagination tests passing; check that the Contrato's page-break cases still produce the page breaks they were written for (the document is shorter now), adjusting their sizes if not, as was done for the Procuração.

## Out of Scope

- Other fixed texts of the Contrato (objeto labels, witness captions, "Mossoró - RN" in the date line).
- Making the place in the date line ("Mossoró - RN") configurable per Escritório.
- Seeding existing Escritórios' `outorgado` / `contratado` with the removed texts, or any data migration.
- Changing the Escritório form (fields, hints, validation) or adding a separate "Poderes" field.
- Rich formatting (bullets, bold) in the Outorgado text.

## Further Notes

- Deploy impact: Escritórios whose procurações relied on the fixed powers will print a procuração with no powers until an admin writes them into Outorgado. Tell the office before releasing; the removed text is in git history and in the `procuracao-por-cliente-access` spec if they want to paste it.
- Deploy impact (Contrato): contracts lose the "As partes concordam…" sentence until an admin adds it to Contratado, if the office wants it.
- The Access reference PDFs (`docs/specs/RptProcuraçãoPorCliente.pdf`, `docs/specs/RptContratoPorCliente.pdf`) still show the old fixed text; they remain the reference for geometry only.
