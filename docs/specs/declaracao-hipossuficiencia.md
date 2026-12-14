# Spec: Declaração de Hipossuficiência — layout fiel ao relatório do Access

> **Status:** `ready-for-agent`
> **Substitui:** `docs/specs/relatorio-hipossuficiencia.md` (a implementação atual do PDF é descartada e reescrita; endpoint, autorização e botão na lista de Clientes permanecem).
> **Referência visual:** `docs/specs/RptDeclaraçãoHipossuficiência.pdf` (saída do relatório `RptDeclaraçãoHipossuficiência` do Access).

## Problem Statement

O advogado já consegue clicar em "Declaração de Hipossuficiência" na lista de Clientes e baixar um PDF, mas o documento gerado não serve para uso real:

- Não se parece com o documento que o escritório usa há anos no Access. Falta o logotipo. O título não tem o espaçamento entre letras. A ficha do autor vira uma tabela genérica. O texto da declaração é outro. A linha de data não tem hora. Não há rodapé com paginação. As fontes e as cores não batem.
- Ele mostra informações erradas. O telefone do escritório está inventado ("(84) 3333-4444"). Como o CPF é criptografado em repouso (ADR-0009) e o gerador lê a coluna bruta, o PDF imprime o texto cifrado em vez de `123.456.789-00`.
- O campo **Observações**, que aparece no original, foi removido.
- Ele inclui um parágrafo "Eu, {nome}, declaro…" que não existe no original, e usa "Não informado" em campos vazios, o que fica estranho num documento assinado.
- O cabeçalho do escritório está fixo no código. O sistema é multi-escritório (ADR-0008), então qualquer Escritório sairia com o timbre da Diniz Macedo.

O advogado quer imprimir o PDF, levar o Cliente a assiná-lo e juntá-lo ao processo sem retoques, com a mesma aparência do documento do Access.

## Solution

Reescrever a geração da Declaração de Hipossuficiência como um **layout de posição fixa** que reproduz o relatório do Access em A4 retrato:

1. **Timbre** (topo, centralizado): logotipo do escritório, "Setor Jurídico - {nome do Escritório}", endereço e telefone(s) do Escritório, e uma linha horizontal em toda a largura útil.
2. **Título**: "DECLARAÇÃO DE HIPOSSUFICIÊNCIA", em caixa alta, negrito, cinza, com espaçamento largo entre letras, centralizado.
3. **Ficha do autor**: bloco sem bordas com rótulos pequenos em cinza claro e valores em negrito escuro. Coluna larga à esquerda: Informações do Autor (nome), Endereço e Observações. Colunas à direita: Estado Civil, Profissão, CPF e Telefone. Uma linha horizontal fecha o bloco.
4. **Texto da declaração**, exatamente o do Access: "Declaro para os fins de direito, que devido ao estado de hipossuficiência que me encontro, não tenho recursos financeiros para litigar ou peticionar em juízo, sem prejuízo próprio e/ou da família."
5. **Local e data/hora**, centralizado: "Mossoró - RN, DD/MM/AAAA HH:MM:SS" (horário de `America/Fortaleza`).
6. **Assinatura**: linha centralizada e, abaixo dela, o nome do Cliente em itálico.
7. **Rodapé de página**: linha horizontal e "Página X de Y" alinhado à direita.

Os dados do Cliente vêm descriptografados. Os do timbre vêm do Escritório do usuário logado. O resultado normal é **uma única página**. A segunda página em branco do PDF de referência é um artefato do Access e não deve ser reproduzida.

## User Stories

1. As an advogado, I want the Declaração de Hipossuficiência PDF to look like the one I printed from Access, so that judges, clients and staff recognize the document and I don't need to retouch it.
2. As an advogado, I want the PDF to fit on a single A4 page for a typical Cliente, so that the client signs only one sheet.
3. As an advogado, I want the office logo centered at the top, so that the document carries the firm's visual identity.
4. As an advogado, I want the letterhead to read "Setor Jurídico - {nome do meu Escritório}", so that the document identifies the issuing office.
5. As an advogado, I want the office address and phone number under the firm name, taken from my Escritório's registration, so that they're always current and never made up.
6. As an advogado in a different Escritório, I want my own office's data in the letterhead and not Diniz Macedo's, so that the multi-tenant system issues documents in the right name.
7. As an advogado, I want a horizontal rule under the letterhead, so that the header is visually separated from the body as in the original.
8. As an advogado, I want the title "DECLARAÇÃO DE HIPOSSUFICIÊNCIA" in spaced-out bold grey capitals, so that it matches the original's typography.
9. As an advogado, I want the Cliente's full name under the label "Informações do Autor", so that the declarant is identified the way the original does it.
10. As an advogado, I want the Cliente's marital status shown in the neutral Access form ("Casado(a)", "Solteiro(a)", "Divorciado(a)", "Viúvo(a)", "Separado(a) Judicialmente"), so that it reads naturally for any client.
11. As an advogado, I want the Cliente's profession under "Profissão", so that the court sees their occupation.
12. As an advogado, I want the Cliente's full address on one line in the Access format "Logradouro, Número - Bairro - Cidade - UF - CEP - Complemento", so that it matches the legacy output.
13. As an advogado, I want missing address parts (for example no complemento) omitted together with their separators, so that the line never ends in a dangling " - ".
14. As an advogado, I want the real CPF shown in the mask `000.000.000-00`, so that the declaration is legally valid.
15. As an advogado, I want the CPF never shown as encrypted text, so that the document is never unusable.
16. As an advogado, I want the Cliente's phone formatted as `(84) 99999-1234` or `(84) 3321-4225`, so that it's readable.
17. As an advogado, I want the Cliente's Observações printed under "Observações", wrapping over as many lines as needed, so that relevant notes reach the document like in Access.
18. As an advogado, I want empty optional fields (profissão, telefone, observações) left blank with the label still in place, so that the layout stays stable and nothing like "Não informado" appears on a signed document.
19. As an advogado, I want a horizontal rule after the author block, so that the data is separated from the declaration text as in the original.
20. As an advogado, I want the declaration text to be word-for-word the Access text, so that its legal wording doesn't change.
21. As an advogado, I want the place and the date and time of generation ("Mossoró - RN, 03/12/2026 14:50:26") centered under the text, in Fortaleza time, so that the document is dated like the original.
22. As a Cliente, I want a signature line with my name in italics below it, so that I know where to sign.
23. As an advogado, I want a footer with a rule and "Página 1 de 1" on the right, so that the page count is clear.
24. As an advogado, I want very long Observações to flow onto a second page, with the title repeated at the top and the footer updated to "Página X de Y", so that no content is cut off or overlaps.
25. As an advogado, I want accented characters (ç, ã, ê, í, ó) to render correctly everywhere, so that names like "Petrópolis" and "Declaração" print properly.
26. As an advogado, I want a font close to the original's Calibri look, so that the document matches the legacy appearance.
27. As an advogado, I want the document to still generate when no logo is configured, with the letterhead text moved up, so that a missing asset never blocks a declaration.
28. As an advogado, I want to keep using the existing "Declaração de Hipossuficiência" button on the Clientes list, so that my workflow doesn't change.
29. As an assistente linked to the Escritório, I want to generate the declaration too, so that I can prepare documents for the advogado.
30. As a user without a vínculo, I want to be refused (403), so that unlinked accounts can't pull client documents.
31. As an advogado, I want a Cliente from another Escritório to look like it doesn't exist (404), so that tenant isolation is kept.
32. As an advogado, I want an invalid Cliente id to return a clear 422 error, so that I understand what went wrong.
33. As a DPO, I want every generation of this document (which carries a full, unmasked CPF) recorded in the LGPD access log, without document content, so that access to personal data is traceable.
34. As a developer, I want the layout to be a self-contained module that takes plain, already-formatted declarant and office data, so that other Access reports (such as the Procuração por Cliente) can reuse the letterhead, footer and author block later.

## Implementation Decisions

### Endpoint (contract kept)

- The route `GET /reports/hipossufencia/{id_cliente}` keeps its path, its `require_vinculo()` gate, its 422 / 404 / cross-tenant 404 behavior, `Content-Type: application/pdf`, and `Content-Disposition: attachment; filename=declaracao_hipossufencia_{id}.pdf`. The frontend button and its download handler stay as they are.
- The route also loads the **Escritório** of the logged-in user (`user["escritorio_id"]`) for the letterhead. If it can't be found, return 404 with a Portuguese message.
- The route builds the two input objects below (decrypting the CPF through the existing app-level crypto helper) and hands them to the new layout module. **The layout module never sees the ORM model or ciphertext.**

### New deep module: Declaração de Hipossuficiência layout

- It replaces `ReportService.generate_hipossufencia_declaration`. The old method and its "Eu, …" / "Não informado" / table-based code are deleted.
- Its interface is one function. It takes a `TimbreEscritorio`, a `DadosDeclarante` and a generation timestamp (`datetime`, timezone-aware), and returns PDF `bytes`. The timestamp is injectable so callers (and future tests) can pin it. The route passes "now" in `America/Fortaleza`.
- Input shapes (all values are already display-ready strings, empty string when absent):

  ```text
  TimbreEscritorio: nome (str), endereco (str), contato (str), logo (bytes | None)
  DadosDeclarante:  nome, estado_civil, profissao, endereco, cpf, telefone, observacoes (str)
  ```

- Formatting (pure functions, side by side with the module, reusable by the Procuração report):
  - **CPF**: 11 digits → `000.000.000-00`. Anything else is printed as-is, digits only.
  - **Telefone**: 11 digits → `(DD) 9XXXX-XXXX`, 10 digits → `(DD) XXXX-XXXX`, otherwise as-is.
  - **Estado civil**: map `EstadoCivil` to the neutral Access nomenclature: Solteiro(a), Casado(a), Divorciado(a), Viúvo(a), Separado(a) Judicialmente.
  - **Endereço**: `"{logradouro}, {numero} - {bairro} - {cidade} - {uf} - {cep} - {complemento}"`. Empty parts are dropped with their separator. The CEP is printed as stored, digits only, like the original.
  - **Contato do Escritório**: "Telefone {telefone}", or empty when the Escritório has no phone.
- **Layout technique:** draw directly on the canvas at fixed coordinates, like an Access band report, not as a flowing document. Wrapped text (Endereço, Observações, declaration) uses paragraph objects drawn at fixed x and width. The vertical position flows only *within* the author block, because Observações can grow.
- **Geometry**, measured from the reference PDF (A4 = 595 × 842 pt, y counted from the top of the page). Treat these as targets, ±3 pt:

  | Element | Position / style |
  |---|---|
  | Side margins | 43 pt left / 43 pt right; rules span 43 → 552 pt |
  | Logo | centered, top ≈ 22 pt, box ≈ 100 × 62 pt, aspect preserved |
  | Firm name "Setor Jurídico - {nome}" | centered, baseline ≈ 100 pt, bold ≈ 15 pt, dark grey (~#595959) |
  | Address / contact lines | centered, baselines ≈ 116 / 127 pt, regular ≈ 8 pt, grey |
  | Rule 1 | y ≈ 135 pt, 0.75 pt, black |
  | Title | centered, baseline ≈ 195 pt, bold ≈ 13 pt, grey (~#595959), letter-spacing ≈ 4 pt, upper-case |
  | Author block columns | left x ≈ 50 pt (width ≈ 370 pt for Endereço/Observações; ≈ 270 pt for Nome); Estado Civil x ≈ 325 pt; right column x ≈ 425 pt (Profissão, CPF, Telefone) |
  | Author block rows (label baseline) | row 1 ≈ 247 pt (Informações do Autor / Estado Civil / Profissão); row 2 ≈ 278 pt (Endereço / CPF); row 3 ≈ 311 pt (Observações / Telefone) |
  | Labels | regular ≈ 7.5 pt, light grey (~#7F7F7F) |
  | Values | bold ≈ 8.5 pt, dark grey (~#404040), value baseline ≈ 11 pt below its label |
  | Rule 2 | ≈ 40 pt below the last line of the author block (≈ 386 pt with a 3-line Observações), 0.75 pt |
  | Declaration text | x 50 → 555 pt, justified-left, regular ≈ 8.5 pt, black, first baseline ≈ 45 pt below rule 2 |
  | Place/date line | centered, ≈ 77 pt below the declaration, regular ≈ 8 pt |
  | Signature line | centered, 177 → 425 pt, 0.5 pt, ≈ 50 pt below the date line |
  | Signer name | centered, ≈ 11 pt below the signature line, italic ≈ 8 pt |
  | Footer | rule at y ≈ 808 pt (43 → 552 pt); "Página X de Y" right-aligned at x 552 pt, baseline ≈ 822 pt, ≈ 7.5 pt |

- **Pagination:** total pages are known before the final render (a two-pass draw, or a "Página X de Y" counter that is filled in afterwards). The footer is drawn on every page. If the content after the author block doesn't fit above the footer, it continues on a new page that starts with the title (no letterhead), as the Access page header does. The rest follows in order. The page break never splits a signature line from the signer's name.
- **Fonts:** bundle **Carlito** (OFL, metric-compatible with Calibri, which the original uses) with the API (regular, bold, italic, bold-italic) and register it as the family for this report. If the files are missing, fall back to the existing `_ensure_fonts()` chain (DejaVu → Vera → Helvetica). The bundled font must be available in the Docker image.
- **Logo:** the logo is a binary asset that isn't stored in the database yet. For now it's read from a path configured by environment variable (superseded: the logo is now per Escritório in object storage, see `escritorio-logo-e-textos-de-relatorio.md`). If it's unset or unreadable, the letterhead text moves up into the logo's space and the report still generates. The current Diniz Macedo logo (`DM` mark) is the one to configure in their deployment; it must **not** be committed as a default for every tenant.
- **Place of the date line:** "Mossoró - RN" stays fixed (Escritório has no structured city/UF field). Moving it to Escritório data is listed as a follow-up.
- **LGPD:** the PDF intentionally contains the unmasked CPF, since it's a legal document to be signed. The LGPD audit middleware's covered prefixes gain `/reports`, so each generation is logged (metadata only). The route never logs the PDF bytes or the decrypted CPF.
- **Docs:** update the "Layout visual padrão" section of `docs/reports-best-practices.md` to point to this spec, and remove the contradictory guidance there (Observações removed, "Eu, …" paragraph, invented phone). Mark `docs/specs/relatorio-hipossuficiencia.md` as superseded by this spec.

## Testing Decisions

- **Single seam: the HTTP endpoint.** Tests call `GET /reports/hipossufencia/{id}` through the existing `TestClient` + in-memory SQLite + `current_user` override setup and inspect the returned PDF. They don't call the layout module directly, and they don't assert ReportLab internals, draw-call order or private helpers.
- **How to inspect the PDF:** extract text and word positions with `pypdf` or `pymupdf` (both are in the venv today). Add the chosen one to the backend requirements as a test dependency. Positional checks compare **relative order and alignment** (A above B, value under its label, text centered within a tolerance), not exact coordinates, so small tuning of the geometry doesn't break tests.
- What good tests assert (external behavior only):
  - Status, content type, `Content-Disposition` (keep the existing tests in `test_api_hipossufencia.py`), and that the body starts with `%PDF`.
  - Exactly **1 page** for a standard Cliente, and the footer text "Página 1 de 1".
  - The letterhead shows "Setor Jurídico - {Escritório.nome_fantasia}", plus the Escritório's address and phone. A Cliente in a second Escritório gets that Escritório's letterhead, and "Diniz Macedo" never appears unless it's the Escritório's name.
  - The title text is present (letter-spaced text may extract with spaces, so normalize whitespace before comparing).
  - All labels are present: Informações do Autor, Estado Civil, Profissão, Endereço, CPF, Observações, Telefone.
  - Values: the name; "Casado(a)" for `CASADO`; the profession; the address in Access format; the CPF **decrypted and masked** (`123.456.789-00`, with the fixture created through the normal create path so it's stored encrypted); the formatted phone; the Observações text.
  - No ciphertext and no "Não informado" anywhere in the extracted text.
  - A Cliente with no complemento, profissão, telefone or observações: generation succeeds, labels are present, and the address doesn't end in "-".
  - The declaration sentence matches the Access wording exactly.
  - The date line matches `Mossoró - RN, \d{2}/\d{2}/\d{4} \d{2}:\d{2}:\d{2}`.
  - The signer's name appears below the date line and below the declaration text, in reading order: letterhead → title → author block → declaration → date → signature name → footer.
  - Observações near the 2000-character maximum: 2 pages, "Página 1 de 2" and "Página 2 de 2", title repeated on page 2, and the signature name present exactly once.
  - Generation succeeds without a configured logo.
  - 403 without a vínculo, 404 for another tenant's Cliente, 422 for an invalid id (already covered, kept).
  - A request to the report produces an LGPD access-log row.
- **Prior art:** `apps/api/tests/test_api_hipossufencia.py` and `apps/api/tests/test_api_procuracao.py` (fixtures, tenant override, 403/404/422 cases); `apps/api/tests/_auth_stub.py` for role and tenant simulation.
- **Visual fidelity** can't be fully automated. Before closing, render a PDF for the reference data (Carlos Drumond de Andrade, Casado(a), Escritor, Rua das Acácias, 123 - Petrópolis - Natal - RN - 59064365 - Apartamento 1001, CPF 123.456.789-00, (84) 99999-1234, with the reference Observações) and compare it side by side with `RptDeclaraçãoHipossuficiência.pdf` by eye. Attach the rendered PDF or a screenshot to the ticket or PR.

## Out of Scope

- Changing the Procuração por Cliente report. It can adopt the shared letterhead, author-block and footer pieces in a later spec.
- Storing a logo per Escritório (upload, database or object storage) and a second "WhatsApp" phone or structured CEP/city on the Escritório. Until then the letterhead shows the Escritório's single phone and its free-text address.
- Deriving the "Mossoró - RN" place from the Escritório.
- Fixing the `hipossufencia` misspelling in the route and filename (it's a contract change for the frontend and its tests; do it separately if wanted).
- Changing the frontend button, its placement or its download behavior.
- Digital signature, e-mail delivery, storage of generated PDFs, or formats other than PDF.
- Editing the declaration text from the UI.

## Further Notes

- The previous spec deliberately dropped **Observações**. This spec puts it back, because the request is now to match the Access original, which shows it. If that field shouldn't appear on signed declarations, revisit only that row; the layout keeps its place regardless.
- The CPF ciphertext bug comes from passing the ORM row straight to the generator. Building plain input objects at the route, with decryption in one place, removes that class of bug for every future report.
- The second, blank page of the reference PDF comes from the Access page header and footer overflowing. It's not a requirement.
- The reference PDF shows "Watt´s (84) 9 9472 9613" on the letterhead. That line can be reproduced once Escritório stores a second contact (see Out of Scope).
- Domain vocabulary follows `judis-advocacia/GLOSSARY.md` (Cliente, Escritório, EstadoCivil) and ADR-0001 (Cliente is always pessoa física with CPF and EstadoCivil), ADR-0008 (tenant), and ADR-0009 (encryption at rest).
