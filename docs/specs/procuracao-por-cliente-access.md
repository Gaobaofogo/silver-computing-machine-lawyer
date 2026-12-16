# Spec: Procuração por Cliente — layout fiel ao relatório do Access

> **Status:** `ready-for-agent`
> **Substitui:** `docs/specs/procuracao-por-cliente.md`. A implementação atual do PDF é descartada e reescrita. O endpoint, a autorização e o botão na lista de Clientes continuam como estão.
> **Base:** segue as decisões de `docs/specs/declaracao-hipossuficiencia.md` (mesmo timbre, ficha, rodapé, fontes, logotipo e seam de teste) e reaproveita o código que ela gerou.
> **Referência visual:** `docs/specs/RptProcuraçãoPorCliente.pdf` (saída do relatório `RptProcuraçãoPorCliente` do Access).

## Problem Statement

O advogado já consegue clicar em "Procuração por Cliente" na lista de Clientes e baixar um PDF. O documento gerado, porém, não serve para uso real:

- **Não se parece com a procuração que o escritório usa no Access.** Faltam o logotipo, o título "P R O C U R A Ç Ã O" com espaço entre as letras, as seções "1 - OUTORGANTE" e "2 - OUTORGADO", a ficha do outorgante em colunas e a lista de poderes. A data não tem hora e não há rodapé com paginação.
- **Falta o conteúdo jurídico.** O PDF atual traz duas frases inventadas ("Eu, {nome}, por este instrumento particular de procuração…" e "Declaro, para os devidos fins, que outorgou procuração ao advogado…"). Não identifica os outorgados (advogados, OAB, endereço profissional) nem lista os poderes concedidos ("ad-judicia" e "extra-judicia", substabelecimento, renúncia ao excedente do teto dos Juizados etc.). Sem isso o documento não tem valor de procuração.
- **Mostra informações erradas.** O CPF é criptografado em repouso (ADR-0009), mas o gerador fatia a coluna bruta. O PDF imprime pedaços do texto cifrado em vez de `123.456.789-00`. O telefone do escritório é inventado ("(84) 3333-4444"). O estado civil sai como o valor do enum (`casado`) em vez de "Casado(a)".
- **Usa "Não informado" em campos vazios**, o que fica estranho num documento assinado. Também imprime o telefone do Cliente, que o original não mostra.
- **O timbre está fixo no código.** O sistema é multi-escritório (ADR-0008), então qualquer Escritório sairia com o nome e o endereço da Diniz Macedo.

O advogado quer imprimir o PDF, colher a assinatura do Cliente e juntá-lo ao processo sem retoques, com a mesma aparência e o mesmo texto da procuração do Access.

## Solution

Reescrever a geração da Procuração por Cliente como um **layout de posição fixa** que reproduz o relatório do Access em A4 retrato. Ele usa os mesmos blocos que a Declaração de Hipossuficiência já desenha:

1. **Timbre** (topo, centralizado): logotipo, "Setor Jurídico - {nome do Escritório}", endereço e telefone do Escritório e uma régua em toda a largura útil. É idêntico ao da Declaração.
2. **Título**: "P R O C U R A Ç Ã O", em caixa alta, negrito, cinza, com espaço entre as letras, centralizado.
3. **Seção "1 - OUTORGANTE"**: a ficha do Cliente sem bordas, com rótulos pequenos em cinza claro e valores em negrito.
   - Linha 1: Informações do Autor (nome), Estado Civil e Profissão.
   - Linha 2: Endereço e CPF.
   - Linha 3: Observações, em toda a largura.
   - Diferente da Declaração, esta ficha **não tem Telefone**. Uma régua fecha o bloco.
4. **Seção "2 - OUTORGADO"**, em três partes:
   - **Qualificação do outorgado**: o **advogado logado** que gera o documento, com o nome em negrito, a OAB, o endereço profissional, o telefone e o e-mail. O texto é montado a partir do seu cadastro de usuário (`User`) e do seu Escritório.
   - **Parágrafo de acordo**: "As partes concordam…", texto fixo.
   - **Lista de poderes**: oito itens com marcador, texto fixo, idêntico ao do Access. _(Superseded by `procuracao-sem-textos-fixos`: the Procuração no longer prints the agreement paragraph nor the fixed powers; the body after "2 - OUTORGADO" is only the Escritório's `outorgado` text.)_
5. **Local e data/hora**, centralizado: "Mossoró - RN, DD/MM/AAAA HH:MM:SS", no horário de `America/Fortaleza`.
6. **Assinatura**: uma linha centralizada e, abaixo dela, o nome do Cliente em itálico.
7. **Rodapé de página**: uma régua e "Página X de Y" alinhado à direita.

Os dados do Cliente chegam ao layout já descriptografados e formatados. O timbre vem do Escritório do usuário logado. A qualificação do outorgado vem do próprio usuário logado.

**Só quem tem vínculo `advogado` com o Escritório pode gerar a procuração.** Um assistente recebe 403. O resultado normal é **uma única página**. Se as Observações forem longas, o conteúdo continua numa segunda página, que começa repetindo o título.

## User Stories

1. As an advogado, I want the Procuração por Cliente PDF to look like the one I printed from Access, so that judges, clients and staff recognize the document and I don't need to retouch it.
2. As an advogado, I want the PDF to fit on a single A4 page for a typical Cliente, so that the client signs only one sheet.
3. As an advogado, I want the office logo centered at the top, so that the document carries the firm's visual identity.
4. As an advogado, I want the letterhead to read "Setor Jurídico - {nome do meu Escritório}", with my Escritório's address and phone below it, so that the issuing office is identified with current data and nothing is made up.
5. As an advogado in a different Escritório, I want my own office's letterhead and myself as outorgado, never Diniz Macedo's lawyers, so that the multi-tenant system issues the power of attorney in the right name.
6. As an advogado, I want a horizontal rule under the letterhead, so that the header is visually separated from the body as in the original.
7. As an advogado, I want the title "P R O C U R A Ç Ã O" in spaced-out bold grey capitals, so that it matches the original's typography.
8. As an advogado, I want a "1 - OUTORGANTE" heading above the client block, so that the grantor section is labelled like the original.
9. As an advogado, I want the Cliente's full name under "Informações do Autor", so that the grantor is identified the way the original does it.
10. As an advogado, I want the Cliente's marital status in the neutral Access form ("Casado(a)", "Solteiro(a)", "Divorciado(a)", "Viúvo(a)", "Separado(a) Judicialmente"), so that it reads naturally for any client.
11. As an advogado, I want the Cliente's profession under "Profissão", so that the grantor is fully qualified.
12. As an advogado, I want the Cliente's full address on one line in the Access format "Logradouro, Número - Bairro - Cidade - UF - CEP - Complemento", so that it matches the legacy output.
13. As an advogado, I want missing address parts omitted together with their separators, so that the line never ends in a dangling " - ".
14. As an advogado, I want the real CPF shown in the mask `000.000.000-00` and never as encrypted text, so that the power of attorney is legally valid.
15. As an advogado, I want the Cliente's Observações printed across the full width under "Observações", wrapping as needed, so that relevant notes reach the document like in Access.
16. As an advogado, I want the Cliente's phone left out of the procuração, so that the document carries exactly the fields of the original.
17. As an advogado, I want empty optional fields (profissão, observações) left blank with the label still in place, so that the layout stays stable and "Não informado" never appears on a signed document.
18. As an advogado, I want a rule after the outorgante block and a "2 - OUTORGADO" heading, so that the two parties are clearly separated as in the original.
19. As an advogado, I want to be the outorgado of the procuração I generate, qualified with my name in bold, my OAB (UF and number), my Escritório's address, phone and e-mail, so that the lawyer receiving the powers is the one handling the Cliente.
20. As an advogado, I want my qualification built from my user registration, so that updating my name or OAB updates every procuração I generate afterwards without a code change.
21. As an advogado whose OAB is missing from the registration, I want generation to fail with a clear Portuguese message, so that a procuração without a valid outorgado is never issued.
22. As an advogado, I want the agreement paragraph ("As partes concordam…") word-for-word as in Access, so that its legal wording doesn't change.
23. As an advogado, I want the eight powers listed with bullets, hanging indentation and justified text, word-for-word as in Access, so that the scope of the mandate is exactly the one the firm uses.
24. As an advogado, I want the place and the date and time of generation ("Mossoró - RN, 04/12/2026 12:31:50") centered under the powers, in Fortaleza time, so that the document is dated like the original.
25. As a Cliente, I want a signature line with my name in italics below it, so that I know where to sign.
26. As an advogado, I want a footer with a rule and "Página 1 de 1" on the right, so that the page count is clear.
27. As an advogado, I want long Observações to push the content onto a second page that repeats the title, with "Página X de Y" updated, so that nothing is cut off or overlaps.
28. As an advogado, I want a page break never to split a bullet item, separate the "2 - OUTORGADO" heading from its first paragraph, or separate the signature line from the signer's name, so that the printed document reads cleanly.
29. As an advogado, I want accented characters (ç, ã, ê, í, ó, º) to render correctly everywhere, so that names like "Petrópolis", "Súmula" and "nº" print properly.
30. As an advogado, I want the same Calibri-like font as the Declaração de Hipossuficiência, so that both documents look like they come from the same system.
31. As an advogado, I want the document to still generate when no logo is configured, with the letterhead text moved up, so that a missing asset never blocks a procuração.
32. As an advogado, I want to keep using the existing "Procuração por Cliente" button on the Clientes list, so that my workflow doesn't change.
33. As an assistente linked to the Escritório, I want to be refused (403) with a clear Portuguese message, so that only a lawyer, who can actually receive the powers, issues a procuração.
34. As a user without a vínculo, I want to be refused (403), so that unlinked accounts can't pull client documents.
35. As a global admin self-linked as `advogado` to the Escritório (ADR-0008), I want to generate the procuração as its outorgado, so that the admin who also practices law isn't blocked by their global role.
36. As an advogado, I want a Cliente from another Escritório to look like it doesn't exist (404), so that tenant isolation is kept.
37. As an advogado, I want an invalid Cliente id to return a clear 422 error, so that I understand what went wrong.
38. As a DPO, I want every generation of this document (which carries a full, unmasked CPF) recorded in the LGPD access log without document content, so that access to personal data is traceable.
39. As a developer, I want the letterhead, title, author-block, footer, pagination, fonts and logo code shared by both Access reports, so that a fix in one document reaches the other and future Access reports start from the same pieces.

## Implementation Decisions

### Endpoint (contract kept)

- The route `GET /reports/procuracao/{id_cliente}` keeps these, unchanged:
  - its path;
  - its 422, 404 and cross-tenant 404 responses;
  - `Content-Type: application/pdf`;
  - `Content-Disposition: attachment; filename=procuracao_por_cliente_{id}.pdf`.

  The frontend button and its download handler stay as they are.
- **Gate: vínculo `advogado`.** The route replaces `require_vinculo()` with a check on the **papel of the user's vínculo** with the Escritório resolved by `current_user`, not on the global `User.role`:
  - no vínculo → 403 "sem vínculo com o escritório" (as today);
  - vínculo `assistente` → 403 "apenas advogados vinculados ao escritório podem gerar a procuração";
  - vínculo `advogado` → allowed, including a global admin self-linked as `advogado`.

  The existing `require_vinculo(role=…)` compares the **global** role, so it would wrongly refuse the self-linked admin. Add a dependency (or a `require_vinculo` option) that reads `VinculoEscritorio.role` for `(user_id, escritorio_id)` through a `infra/database.py` function. Other routes keep their current gates.
- The route follows the Hipossuficiência route step by step:
  1. It loads the user's **Escritório**. If none is found, it returns 404 "Escritório do usuário não encontrado".
  2. It loads the logged-in **User** to build the outorgado (see below).
  3. It builds the input objects through the shared builder, which decrypts the CPF. A `SensitiveDataError` becomes 500 "Não foi possível decifrar os dados sensíveis do cliente".
  4. It reads the logo through the shared letterhead logo reader (now the Escritório logo in object storage, see `escritorio-logo-e-textos-de-relatorio.md`).
  5. It passes the current time in `America/Fortaleza` to the layout.
- New error: if the logged-in advogado has no `oab_numero` or `oab_uf` (possible for vínculos created before the OAB guard in the vínculo service), the route returns **409** with "OAB do advogado não cadastrada" and doesn't generate the PDF. The existing frontend handler already shows the `detail` of the JSON error, so the 403 and 409 messages reach the user without frontend changes.
- `ReportService.generate_procuracao_declaration` is deleted, along with its "Eu, …", "Declaro…" and "Não informado" texts, its hard-coded letterhead and its CPF slicing. The route's dead `if not pdf_bytes` branch goes too.

### Outorgado: the logged-in advogado

- **No schema change.** The outorgado is built from data that already exists:
  - `User.nome`, printed in upper case and bold, as the names in the original;
  - `User.oab_uf` and `User.oab_numero` (a vínculo `advogado` already requires them);
  - the Escritório's `endereco`, `telefone` and `email` as the professional address and contacts.
- New DTO in the shared module, display-ready strings, empty when absent:

  ```text
  DadosOutorgado: nome, oab_uf, oab_numero, endereco_profissional, telefone, email (str)
  ```

  The shared builder gains a function `User + Escritório → DadosOutorgado`, next to the Cliente + Escritório builder. If the OAB is ever stored encrypted (the glossary says it should be; the column is plain today), decryption happens there, the same way as the CPF.
- **Qualification sentence**, rendered by the layout from `DadosOutorgado` (singular, since there is one outorgado):

  > **{NOME EM CAIXA ALTA}**, advogado(a), inscrito(a) na OAB/{UF} sob o nº {número}, com escritório profissional situado à {endereço do Escritório}, Fone: {telefone}, e-mail {email}.

  - "Fone: …" and "e-mail …" are dropped with their commas when the Escritório has no phone or e-mail. The phone goes through `format_phone`.
  - Nationality and marital status ("brasileiro, casado") appear in the original but the system doesn't store them for users, so they are left out. Gender isn't stored either, hence "advogado(a)" and "inscrito(a)".
  - Every value is escaped before it reaches the ReportLab paragraph. Only the name is bold.
- Generating as the outorgado means the procuração names **whoever clicked the button**. That's intended: the lawyer handling the Cliente generates it. Choosing a different or several outorgados is out of scope.

### Shared Access-report layout (refactor of the Hipossuficiência module)

- Extract the report-independent parts of the Declaração de Hipossuficiência module into a shared Access-report layout module. These parts are:
  - the page/canvas helper, with text, paragraph, rule and character-spaced text;
  - font selection (Carlito, falling back to the `ensure_fonts()` chain);
  - the logo box and the letterhead;
  - the spaced title, now parameterized by its text and baseline;
  - the label + value field and an author block driven by a row/column description;
  - the footer, now parameterized by its rule and number positions;
  - the block flow with page breaks and repeated title;
  - the two-pass "Página X de Y" render;
  - the `TimbreEscritorio` DTO, `read_escritorio_logo()` and the Cliente + Escritório → DTO builder.

  `report_format` keeps the pure formatters (`format_cpf`, `format_phone`, `format_estado_civil`, `format_endereco`, `format_office_contact`).
- The Declaração de Hipossuficiência must render **exactly as today** after the refactor. Its whole existing test suite is the regression guard and must pass unchanged.
- **The new Procuração module stays small.** It holds the Procuração's fixed texts, its geometry constants and one public function:

  ```text
  generate_procuracao_por_cliente(timbre: TimbreEscritorio, outorgante: DadosDeclarante,
                                  outorgado: DadosOutorgado, generated_at: datetime) -> bytes
  ```

  - It reuses `DadosDeclarante` and simply doesn't draw `telefone`.
  - `generated_at` is timezone-aware and injectable.
  - The module never sees the ORM model or ciphertext.
- **Fixed texts**, word-for-word from the reference PDF (the "OUTORGADO" body is an image there, transcribed here). They mention "os Outorgados" in the plural; they are kept as is (see Further Notes):
  - Section headings: `1 - OUTORGANTE`, `2 - OUTORGADO`.
  - _Superseded by `procuracao-sem-textos-fixos`: the agreement paragraph and the powers below are no longer printed in the Procuração (kept here as the original Access wording)._
  - Agreement paragraph: "As partes concordam com o seguinte contrato de serviços advocatícios, na forma e condições, abaixo que, mutualmente, aceitam, ratificam, e outorgam, por si, herdeiros e sucessores:"
  - Powers, one bullet each:
    1. "Pelo presente instrumento particular de procuração passada nesta cidade de Mossoró, Município do RN, o (a) outorgante acima qualificado (a) firmando esta, de seu próprio punho, constitui e nomeia os Outorgados, supramencionados, como seus procuradores e advogados, a quem concede todos os amplos poderes da cláusula “ad-judicia” e “extra-judicia”, para o foro em geral. Inclusive representar o outorgante, perante cartórios e prefeitura, ficam aqui considerados, bem como, declarar hipossuficiência financeira, requerendo o reconhecimento dessa condição em juízo ou fora dele. A procuração, assim firmada dará poderes adicionais para:"
    2. "Requerer, em nome do outorgante em processos administrativo; e em órgãos públicos, empresa de economia mista, e privados, ajuizar, e acompanhar processos em todas as fases; Interpor Recursos em todas as instâncias; em nome do outorgante, solicitar cópias de documentos e registros cartorários e em órgãos públicos e privados;"
    3. "Poderes para transigir, desistir, receber e dar quitação, firmar compromisso, inclusive de inventariante;"
    4. "Requerer retenção de honorários advocatícios e diligências que se façam necessárias durante a tramitação administrativa e/ou processual."
    5. "O outorgado, poderá nomear preposto, assinando o respectivo termo, do que tudo lhes concede o outorgante, inclusive requerer revisão de sentença."
    6. "Com poderes especiais, para renunciar ao excedente ao teto dos Juizados Especiais, tendo em vista a inexistência de renúncia tácita, conforme Súmula 17 da TNU."
    7. "Poderes para Substabelecimento: O outorgado, poderá substabelecer os poderes aqui estabelecidos, com ou sem reserva de Poderes."
    8. "Tudo pelo qual o outorgante, dar como firme e valioso, para que produza seus efeitos legais."
  - The original's typos and wording ("mutualmente", "processos administrativo", "dar como firme") are kept on purpose: this spec reproduces the legacy legal text and doesn't revise it. Typographic quotes “ ” are kept.
- **Geometry**, measured from the reference PDF (body leading, paragraph gaps and date offset re-measured in ticket 02; the table holds the values in `procuracao_por_cliente.py`) (A4 = 595 × 842 pt, y counted from the top of the page, baselines unless noted). Treat these as targets, ±3 pt. Colors and font sizes match the Hipossuficiência constants: letterhead and title grey `#666666`, labels `#666666`, values `#404040`.

  | Element | Position / style |
  |---|---|
  | Letterhead (logo, name, address, contact, rule 1) | identical to the Declaração: name ≈ 102, address ≈ 117, contact ≈ 128, rule ≈ 134 (43 → 552, ≈ 0.17 pt) |
  | Title "P R O C U R A Ç Ã O" | centered, baseline ≈ 158, bold 16, one space between letters |
  | "1 - OUTORGANTE" | x ≈ 49, baseline ≈ 191, regular 11, grey |
  | Labels | regular 9, grey; value baseline ≈ 14.5 below its label; values bold 10, leading ≈ 12.5 |
  | Row 1 (label baseline ≈ 209) | Informações do Autor x ≈ 50 (width ≈ 270); Estado Civil x ≈ 324; Profissão x ≈ 417 |
  | Row 2 (≈ 241) | Endereço x ≈ 50 (width ≈ 378); CPF x ≈ 433 |
  | Row 3 (≈ 273) | Observações x ≈ 50, full width to ≈ 552 |
  | Rule 2 | ≈ 19 below the last Observações line (≈ 331 with 3 lines), 43 → 552, thin |
  | "2 - OUTORGADO" | x ≈ 50, ≈ 17 below rule 2 (≈ 348), regular 11, grey |
  | Outorgado body | x 50 → 557, regular ≈ 9.7, black, leading ≈ 11.8, justified, first baseline ≈ 17 below the heading; ≈ 6 pt extra gap only after the qualificação and after the agreement paragraph (bullet items follow each other with the plain leading, no gap); bullets: "•" at x ≈ 52, item text indented to x ≈ 69, wrapped lines aligned with the text, not the bullet |
  | Place/date line | centered, ≈ 40 below the last power's baseline (≈ 699 in the reference), regular 9 |
  | Signature line | centered, 172 → 419, ≈ 36 below the date line, thin |
  | Signer name | centered, ≈ 13 below the signature line, italic 9 |
  | Footer | rule at ≈ 787 (43 → 552); "Página X de Y" right-aligned at x ≈ 551, baseline ≈ 799, regular 9 |

- **Flow and pagination:** the author block grows with Observações. Everything after it flows as indivisible blocks, using the shared flow:
  1. rule 2 + "2 - OUTORGADO" heading + qualificação;
  2. the agreement paragraph;
  3. each bullet item, one block each;
  4. the date line;
  5. the signature line + signer name.

  A block that doesn't fit above the footer moves to a new page. That page starts with the title (no letterhead) and the footer shows the right "Página X de Y" on every page.
- **Place:** "Mossoró - RN" in the date line and "nesta cidade de Mossoró, Município do RN" in the first power stay fixed, as in the Declaração. Moving them to Escritório data is a follow-up.
- **LGPD:** `/reports` is already covered by the audit middleware (done for the Declaração), so each generation is logged as metadata only. The PDF intentionally contains the unmasked CPF. The route never logs the PDF bytes, the decrypted CPF or the advogado's OAB.
- **Docs:**
  - In `docs/reports-best-practices.md`, point the layout section to this spec for the Procuração.
  - Mark `docs/specs/procuracao-por-cliente.md` as superseded by this spec. Its "template reutilizável" guidance (Access SQL translation, "Não informado", fixed firm header) no longer applies.
  - In `judis-advocacia/GLOSSARY.md`, record that the Procuração por Cliente is issued by an advogado vinculado, who is its outorgado.

## Testing Decisions

- **Single seam: the HTTP endpoint.** Tests call `GET /reports/procuracao/{id}` through the existing `TestClient` + in-memory SQLite + `current_user` override setup and inspect the returned PDF with **pypdf**, which is already in `requirements-dev.txt`. pymupdf is not an option: it fails to import in the current venv because `libstdc++` is missing. Tests don't call the layout module directly, and they don't assert ReportLab internals, draw-call order or private helpers.
- The tests simulate the logged-in user through the `current_user` override **and** seed a matching `User` and `VinculoEscritorio` row, because the route reads the vínculo papel and the user's OAB from the database.
- Positional checks compare **relative order and alignment**, not exact coordinates: A above B, value under its label, text centered within a tolerance. Small geometry tuning then doesn't break tests.
- What good tests assert (external behavior only):
  - Status, content type, `Content-Disposition` and `%PDF` magic bytes. Keep the contract tests in `test_api_procuracao.py`, and update their fixture to seed an advogado `User` with OAB and a vínculo `advogado`.
  - Exactly **1 page** for a standard Cliente, with "Página 1 de 1".
  - The letterhead shows "Setor Jurídico - {nome_fantasia}" and the Escritório's address and phone. A Cliente in a second Escritório, generated by that Escritório's advogado, gets that Escritório's letterhead and that advogado as outorgado. "Diniz Macedo" never appears unless it's in the Escritório's data.
  - The title is present (normalize whitespace, because of letter-spacing), and so are "1 - OUTORGANTE" and "2 - OUTORGADO".
  - Labels Informações do Autor, Estado Civil, Profissão, Endereço, CPF and Observações are present. **"Telefone" is absent**, and so is the Cliente's phone number.
  - Values: the name; "Casado(a)"; the profession; the Access-format address; the CPF **decrypted and masked** (fixture created through the normal create path so it's stored encrypted); the Observações.
  - No ciphertext, no "Não informado", no "Eu, " and no "Declaro" anywhere.
  - The outorgado is the logged-in advogado: their name in upper case, "OAB/{UF} sob o nº {número}", the Escritório's address, formatted phone and e-mail. Generated by two different advogados of the same Escritório, the PDFs name different outorgados.
  - Escritório without phone or e-mail: the sentence drops those clauses with no dangling commas.
  - A user name with markup-like characters (`<b>`, `&`) prints literally and doesn't break generation.
  - The agreement paragraph and all eight powers match the fixed texts (whitespace-normalized), each item once.
  - The date line matches `Mossoró - RN, \d{2}/\d{2}/\d{4} \d{2}:\d{2}:\d{2}`.
  - Reading order: letterhead → title → OUTORGANTE → author block → OUTORGADO → qualificação → powers → date → signer name → footer.
  - A Cliente without complemento, profissão or observações: generation succeeds, labels stay, and the address doesn't end in "-".
  - Observações near the 2000-character maximum: 2 pages, "Página 1 de 2" and "Página 2 de 2", title repeated on page 2, no bullet item split across pages, signer name present exactly once.
  - Vínculo `assistente` → 403 with the Portuguese message. Admin (global role) self-linked as `advogado` → 200. Advogado without OAB → 409 "OAB do advogado não cadastrada". Escritório not found → 404. CPF that can't be decrypted → 500 in Portuguese.
  - Generation works with and without a configured logo. The Carlito family is embedded.
  - 403 without a vínculo, 404 for another tenant's Cliente, 422 for an invalid id.
  - A request produces an LGPD access-log row.
  - **Regression:** the full Declaração de Hipossuficiência test file passes unchanged after the shared-module refactor.
- **Prior art:**
  - `apps/api/tests/test_api_declaracao_hipossuficiencia.py`: pypdf text and position helpers, seeding helpers, logo, font, pagination and cross-tenant cases. Copy its structure.
  - `apps/api/tests/test_api_procuracao.py`: the existing contract tests.
  - `apps/api/tests/test_lgpd_audit_reports.py`: the audit row.
  - `apps/api/tests/_auth_stub.py`: role and tenant simulation.
- **Visual fidelity** can't be fully automated. Before closing, render a PDF for the reference data and compare it side by side with `RptProcuraçãoPorCliente.pdf` by eye:
  - Cliente: Carlos Drumond de Andrade, Casado(a), Escritor, Rua das Acácias, 123 - Petrópolis - Natal - RN - 59064365 - Apartamento 1001, CPF 123.456.789-00, with the reference Observações.
  - Escritório: Diniz Macedo; logged-in advogado: Joel Martins de Macedo Filho, OAB/RN 1.851.

  Attach the rendered PDF or a screenshot to the ticket or PR.

## Out of Scope

- Several outorgados on one procuração (the original lists four lawyers), or choosing an outorgado other than the logged-in advogado.
- Storing nationality, marital status or gender for users, to reproduce "brasileiro, casado, advogado, inscrito".
- Hiding the "Procuração por Cliente" button from assistentes in the frontend. They get the 403 message from the existing handler; hiding it is a frontend follow-up.
- Storing a logo per Escritório, a second "WhatsApp" phone, or structured CEP/city on the Escritório.
- Deriving "Mossoró - RN" and "Mossoró, Município do RN" from the Escritório.
- Revising the legal wording of the powers, or making it editable per Escritório.
- Choosing which outorgados go on a given procuração (per Cliente or per Processo).
- Changing the frontend button, its placement or its download behavior.
- Digital signature, e-mail delivery, storage of generated PDFs, or formats other than PDF.
- The Access SQL translation checklist from the superseded spec. Data comes from the ORM through the shared builder, not from translated Access queries.

## Further Notes

- In the reference PDF, the whole "2 - OUTORGADO" body (qualificação, agreement paragraph and powers) is an embedded **image**, about 516 × 315 pt at x ≈ 45, y ≈ 354 → 669, not text. The texts above were transcribed from it. Our PDF must draw them as real text, so they can be selected, searched and tested.
- **Difference from the reference on purpose:** the Access procuração names four lawyers of Diniz Macedo with nationality and marital status. Ours names only the advogado who generates it, without those two attributes, because the system doesn't store them. The fixed powers still say "os Outorgados" in the plural; adapting that wording to a single outorgado is a legal-text revision, left out of scope.
- For reference, the original qualification was: "JOEL MARTINS DE MACEDO FILHO, brasileiro, casado, advogado, inscrito na OAB/RN sob o nº 1.851, LUCY DINIZ MACEDO, MONICA DINIZ MACEDO, brasileiras, casadas, advogadas, inscritas na OAB/RN, sob o nº 7.984 e 7.955, ADRIANO GENTIL DE LIMA, brasileiro, casado advogado, inscrito na OAB/RN, 7.619, respectivamente, com escritório profissional situado à Avenida Professor Antônio Campos, 400, Bairro Costa e Silva, Mossoró – RN. CEP: 59.625-620, Fone: (84) 3321 4225, e-mail jmacedoadvogados@hotmail.com."
- `current_user` resolves the Escritório from the user's **oldest** vínculo. The papel check must read the vínculo for that same Escritório, so the gate and the tenant always agree.
- The reference letterhead shows "Telefone (84) 3321 4225 – Watt´s (84) 9 9472 9613", and its address line includes "– CEP 59.625-620". As in the Declaração, the CEP comes from the Escritório's free-text address and the second phone waits for a second contact field (see Out of Scope).
- The CPF bug here is the same class as in the old Declaração: the ORM row is passed straight to the generator. Building the inputs in the shared builder removes it.
- Domain vocabulary follows `judis-advocacia/GLOSSARY.md`: Cliente, Escritório, EstadoCivil, Oab, and Outorgante = the Cliente who signs. It also follows ADR-0001 (Cliente is pessoa física with CPF and EstadoCivil), ADR-0008 (tenant) and ADR-0009 (encryption at rest).
