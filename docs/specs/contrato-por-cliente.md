# Spec: Contrato por Cliente — contrato de honorários fiel ao relatório do Access

> **Status:** `ready-for-agent`
> **Base:** follows `docs/specs/procuracao-por-cliente-access.md` and `docs/specs/declaracao-hipossuficiencia.md`. It uses the same letterhead, author block, footer, fonts, logo, two-pass pagination, `America/Fortaleza` timestamp and test seam, through the shared Access-report layout module they produced. It also uses the same "logged-in advogado is the legal party" rule as the Procuração.
> **Visual reference:** `docs/specs/RptContratoPorCliente.pdf`, the output of the Access report `RptContratoPorCliente`.

## Problem Statement

In Access, the office prints a "Contrato de Prestação de Serviços Advocatícios" for each case. The advogado enters the Cliente code and the Reclamado code, and Access fills a two-page fee agreement with:

- the Cliente's identification;
- the lawyer being hired;
- the object of the case (which Rito, against which Reclamado, in which Área);
- the fixed contract clauses and the honorários table;
- the signature and witness lines.

The new system can already produce the Declaração de Hipossuficiência and the Procuração por Cliente from the Clientes list, but not this contract. To sign a new Cliente, the advogado has to go back to Access, or type the contract by hand and re-key data the system already has. In Access the lookup also uses two raw numeric codes, which the user has to look up first.

## Solution

On each row of the Clientes list (`/clientes`), add a **"Contrato por Cliente"** button next to the existing report buttons:

1. Clicking it opens a dialog that lists the Cliente's **Processos**. Each line shows the Reclamado, Área, Rito, número and data de autuação.
2. The advogado picks one Processo and clicks **"Gerar"**.
3. The browser downloads the PDF.

Picking a Processo replaces the Access pair (Cliente code, Reclamado code). It cannot be ambiguous when the same Cliente has several Processos against the same Reclamado.

The backend draws the contract as a **fixed-position A4 portrait layout** that reproduces the Access report. Normally it is **2 pages**:

**Page 1**

1. **Letterhead** (shared): logo, "Setor Jurídico - {nome do Escritório}", the Escritório's address and phone, and a rule.
2. **Title**: "CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS", in bold grey capitals, centered, with **no** letter-spacing.
3. **"1- DAS PARTES"**:
   - **"CONTRATANTE"**: the shared author block, with Informações do Autor / Estado Civil / Profissão, then Endereço / CPF, then Observações. Here Observações are the **Processo's**, not the Cliente's (see Implementation Decisions). A rule closes the block.
   - **"CONTRATADO"**: the logged-in advogado's qualification sentence, then the fixed agreement paragraph. A rule closes the block. _(Superseded by `procuracao-sem-textos-fixos`: the Contrato no longer prints the agreement paragraph; after "CONTRATADO" only the Escritório's `contratado` text prints, then rule 3.)_
4. **"2 - O OBJETO DO CONTRATO"**: four label/value lines:
   - "O advogado prestará serviço para propor ação judicial de:" → Rito;
   - "A ser movida contra:" → Reclamado's name;
   - "CPF ou CNPJ:" → Reclamado's document, decrypted and masked;
   - "Cujo objeto consiste em:" → Área.
5. **"3 - ATIVIDADE"**, **"4 - DAS DESPESAS"** and **"5 - ATOS PROCESSUAIS"**: fixed paragraphs.
6. **"6 - HONORÁRIOS"**: the fixed intro line.

**Page 2**

7. The **honorários table**: 12 bordered rows with a light-green fill and two columns. The five numeric cells are **printed blank**, so the advogado fills them in by hand.
8. **"7 - DURAÇÃO E RESCISÃO"** and **"8 - FORO"**: fixed paragraphs.
9. The place and date/time line, centered: "Mossoró - RN, DD/MM/AAAA HH:MM:SS".
10. Signature lines:
    - the Cliente: "{nome} - CPF: {cpf}", in italics;
    - the advogado: "{nome}" and "OAB/{UF} - {número}", in italics;
    - two witnesses: "Testemunha 1:" and "Testemunha 2:", each with an empty "CPF:" line.

**Every page** ends with a footer: a rule and "Página X de Y".

**Who can generate it:** only a user whose vínculo with the Escritório is `advogado` can generate the contract, as with the Procuração. The advogado who generates it is the CONTRATADO.

## User Stories

1. As an advogado, I want a "Contrato por Cliente" button on each row of the Clientes list, so that I can issue the fee agreement from where I already issue the Declaração and the Procuração.
2. As an advogado, I want clicking the button to open a dialog listing the Cliente's Processos, so that I choose which case the contract is for.
3. As an advogado, I want each Processo in the dialog identified by Reclamado, Área, Rito, número do processo and data de autuação, so that I can tell apart several cases of the same Cliente.
4. As an advogado, I want Processos against the same Reclamado to appear as separate choices, so that I never get the contract of the wrong case.
5. As an advogado, I want the dialog to tell me "Este cliente não possui processos cadastrados." when there are none, so that I know I must register a Processo first.
6. As an advogado, I want the "Gerar" action disabled until I pick a Processo, so that I can't request an incomplete contract.
7. As an advogado, I want the PDF to download with a meaningful filename, so that I can file it with the case documents.
8. As an advogado, I want the button and the dialog to show a busy state while the PDF is generated and to block a second click, so that I don't produce duplicates.
9. As an advogado, I want backend errors (403, 404, 409, 500) shown in Portuguese in the list, as for the other reports, so that I understand why the contract wasn't generated.
10. As an advogado, I want the contract to look like the one I printed from Access, so that clients and staff recognize the document.
11. As an advogado, I want the letterhead to show my own Escritório's name, address and phone, so that multi-tenant offices never print Diniz Macedo's data unless it's theirs.
12. As an advogado, I want the title "CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS" centered in bold grey, so that it matches the original.
13. As an advogado, I want the "1- DAS PARTES" and "CONTRATANTE" headings above the Cliente block, so that the parties are labelled as in Access.
14. As an advogado, I want the Cliente's name, marital status ("Divorciado(a)"…), profession, Access-format address and masked CPF in the CONTRATANTE block, so that the hiring party is fully qualified.
15. As an advogado, I want the Processo's Observações under "Observações", wrapping across the full width, so that notes about this specific case reach the contract like in Access.
16. As an advogado, I want empty optional fields (profissão, complemento, observações) left blank with labels kept and no "Não informado", so that the signed document looks clean.
17. As an advogado, I want the CONTRATADO paragraph to qualify me by name (bold, upper case), OAB, and my Escritório's address, phone and e-mail, so that the hired lawyer is the one issuing the contract.
18. As an advogado without a registered OAB, I want generation refused with "OAB do advogado não cadastrada", so that no contract is issued without a valid CONTRATADO.
19. As an advogado, I want the fixed agreement paragraph ("As partes concordam…") word-for-word as in Access, so that the legal text doesn't drift. _(Superseded by `procuracao-sem-textos-fixos`: the Contrato no longer prints the agreement paragraph; after "CONTRATADO" only the Escritório's `contratado` text prints, then rule 3.)_
20. As an advogado, I want "2 - O OBJETO DO CONTRATO" to state the Rito, the Reclamado's name, the Reclamado's CPF or CNPJ and the Área, so that the object of the engagement is unambiguous.
21. As an advogado, I want the Reclamado's document decrypted and shown as `000.000.000-00` (pessoa física) or `00.000.000/0000-00` (pessoa jurídica), never as ciphertext, so that the contract is valid.
22. As an advogado, I want a pessoa jurídica Reclamado identified by its razão social, so that the company is named correctly.
23. As an advogado, I want the Área shown in readable form ("Direito do Trabalho") and the Rito with accents ("Ordinário"), so that the object reads like legal prose, not enum values.
24. As an advogado, I want clauses 3 (Atividade), 4 (Despesas), 5 (Atos Processuais), 7 (Duração e Rescisão) and 8 (Foro) word-for-word as in Access, so that the contract keeps its legal wording.
25. As an advogado, I want the honorários table with all 12 rows and their texts, so that every fee condition the office uses is in the contract.
26. As an advogado, I want the five amount cells of the honorários table (consultoria, advocacia, êxito, prolabore, pagamento) printed empty, so that I write the agreed values by hand and the system never prints invented amounts.
27. As an advogado, I want the table drawn with borders and a light-green fill, wrapping long texts inside their cells, so that it is as readable as the original.
28. As an advogado, I want the place and date/time line in Fortaleza time, so that the contract is dated like the original.
29. As a Cliente, I want a signature line with my name and CPF under it, so that I know where to sign.
30. As an advogado, I want a signature line with my name and OAB under it, so that I sign as CONTRATADO.
31. As an advogado, I want two witness lines, each with a CPF line, so that the contract can be an extrajudicial executive title (clause "Do Título Executivo Extrajudicial").
32. As an advogado, I want a footer with "Página X de Y" on every page, so that the page count is clear.
33. As an advogado, I want continuation pages to start without the letterhead or title, as in Access, so that page 2 has room for the table and signatures.
34. As an advogado, I want a page break never to split a paragraph, a table row, a heading from its first line, or a signature line from its caption, so that the printed document reads cleanly.
35. As an advogado, I want long Observações to push content to a third page with correct "Página X de Y", so that nothing is cut off or overlaps.
36. As an advogado, I want accented characters to render correctly, so that "Petrópolis", "Rescisão" and "Código" print properly.
37. As an advogado, I want the contract to still generate when no logo is configured, so that a missing asset never blocks it.
38. As an assistente, I want to be refused (403) with a clear Portuguese message, both when opening the dialog and when generating, so that only a lawyer, who is the contracting party, issues the contract.
39. As a user without a vínculo, I want to be refused (403), so that unlinked accounts can't pull client documents.
40. As a global admin self-linked as `advogado` (ADR-0008), I want to generate the contract, so that my global role doesn't block me.
41. As an advogado, I want a Cliente or Processo from another Escritório to look like it doesn't exist (404), so that tenant isolation is kept.
42. As an advogado, I want a Processo that belongs to a different Cliente refused with 404, so that a contract never mixes one Cliente with another Cliente's case.
43. As an advogado, I want malformed ids to return a clear 422, so that I understand what went wrong.
44. As a DPO, I want every listing and every generation (the PDF carries unmasked CPF and CNPJ) recorded in the LGPD access log as metadata only, so that access to personal data is traceable.
45. As a developer, I want the contract built on the shared Access-report module, so that letterhead, author block, footer and pagination fixes reach all three reports.

## Implementation Decisions

### Selection: Processo instead of (Cliente, Reclamado)

- The Access query is parameterized by Cliente and Reclamado and joins `Processos`, so its unit is the Processo. A Cliente × Reclamado pair can have several Processos, and the Access query would then return several rows. Here the user picks **one Processo**, scoped by the Cliente.
- The honorários values aren't in the query or the schema. **No schema change.** The amount cells are printed blank (see Out of Scope).

### API contract (two routes, both under `/reports`)

Both routes use the Procuração gate, `require_vinculo_role("advogado", …)`, with the message "apenas advogados vinculados ao escritório podem gerar o contrato".

- **`GET /reports/contrato/{id_cliente}/processos`** lists the selectable Processos of the Cliente, for the dialog.
  - 422 if `id_cliente` isn't a UUID. 404 if the Cliente doesn't exist or belongs to another tenant (same message as the other reports).
  - Response:

    ```text
    { "processos": [ { processo_id, numero_processo|null, data_autua|null (ISO),
                       area, rito, reclamado_nome } ] }
    ```

  - `area` and `rito` are display labels (see formatters). `reclamado_nome` is the Reclamado's `nome` (pessoa física) or `razao` (pessoa jurídica).
  - The response never includes `valor_causa`, documents or observações.
  - Order: `data_autua` descending (nulls last), then `created_at` descending.
  - An empty list is `200` with `[]`.
  - It needs a data-access function that lists the Processos of one Cliente within the tenant, in `infra/database.py`. `GET /processos` doesn't filter by Cliente and doesn't return the Reclamado's name. This route is purpose-built for the dialog and leaves `/processos` unchanged.
- **`GET /reports/contrato/{id_cliente}?id_processo={uuid}`** returns the PDF.
  - 422 if either id is malformed or `id_processo` is missing.
  - 404 "Cliente não encontrado ou não pertence ao seu escritório", as the other reports.
  - 404 "Processo não encontrado para este cliente" when the Processo doesn't exist, belongs to another tenant, or its `id_cliente` isn't this Cliente.
  - 404 "Reclamado do processo não encontrado" if the Reclamado row is missing.
  - 404 "Escritório do usuário não encontrado".
  - 409 "OAB do advogado não cadastrada".
  - 500 "Não foi possível decifrar os dados sensíveis do cliente" or "… do reclamado" when a `SensitiveDataError` is raised.
  - On success: `Content-Type: application/pdf` and `Content-Disposition: attachment; filename=contrato_por_cliente_{id_cliente}_{id_processo}.pdf`.
- Route steps mirror the Procuração route:
  1. validate the ids;
  2. load the Cliente (tenant check);
  3. load the Processo (tenant and Cliente check);
  4. load the Reclamado, the Escritório and the logged-in User (OAB check);
  5. build the DTOs through the shared builders;
  6. read the logo;
  7. call the generator with `datetime.now(America/Fortaleza)`.

### Data mapping from the Access SQL

| Access column | Source here | Printed as |
|---|---|---|
| Cliente.Nome | Cliente nome | "Informações do Autor" value; signature caption |
| Cliente.CPF | Cliente CPF (decrypted) | `format_cpf`, in the CPF field and in the signature caption. The original prints raw digits in the caption; we mask it consistently (deliberate deviation) |
| EstadoCivil.Nomenclatura | **Cliente's** estado civil via `format_estado_civil` | The Access join `EstadoCivil.IdArea = Processos.IdArea` is a legacy bug; the intent is the Cliente's marital status |
| Cliente.Profissão | Cliente profissão | as is |
| Logradouro (concatenation) | Cliente endereço via `format_endereco` | Access format, missing parts dropped with their separators |
| Processos.Observações | **Processo** observação | "Observações" value of the CONTRATANTE block (unlike the Procuração, which uses the Cliente's) |
| Rito.Nomedorito | Processo rito | display label: Ordinario → "Ordinário", Sumario → "Sumário", Especial → "Especial" |
| Area.Nomenclatura | Processo área | display label: Trabalhista → "Direito do Trabalho", Civel → "Direito Civil", Previdenciario → "Direito Previdenciário", Tributario → "Direito Tributário", Penal → "Direito Penal" |
| Reclamado.Nome | Reclamado `nome` (pf) / `razao` (pj) | as stored |
| Reclamado.CPFCNPJ | Reclamado CPF or CNPJ (decrypted) | `format_cpf` / new `format_cnpj` |
| Processos.ValorCausa, Processos.DataAutuação | — | **Not printed.** In the reference they're hidden controls (ValorCausa is in the text layer but invisible). This also avoids exposing `valor_causa`, which assistentes may not see |
| Cliente.PISPASEP, CTPS, Série, RG, Órgão | — | Selected by the query but not shown on the report, so not printed |

### Module design

- **Shared module, small additions:**
  - `DadosObjetoContrato` DTO, with display-ready strings and empty values when absent: `rito`, `reclamado_nome`, `reclamado_documento`, `area`.
  - A builder `Processo + Reclamado → DadosObjetoContrato`. It decrypts the Reclamado document and raises `SensitiveDataError` on failure. It sits next to the existing Cliente and outorgado builders.
  - The existing Cliente builder's DTO is reused for the CONTRATANTE. The route substitutes `observacoes` with the Processo's observação, through a builder parameter or a `dataclasses.replace`; the layout never reads ORM rows.
  - `Flow` gains an option for what a continuation page starts with. The contract passes "nothing", while the Procuração and the Declaração keep "repeat the title". Their test suites must pass unchanged.
- **`report_format`** gains:
  - `format_cnpj`;
  - `format_area` and `format_rito`, the label tables above. Unknown values fall back to the raw value.
- **The new contract module** holds the fixed texts, the geometry constants, a bordered/filled table-row primitive (local to this module unless a second report needs it) and one public function:

  ```text
  generate_contrato_por_cliente(timbre: TimbreEscritorio, contratante: DadosCliente,
                                contratado: DadosOutorgado, objeto: DadosObjetoContrato,
                                generated_at: datetime) -> bytes
  ```

  It never sees ORM models or ciphertext, and `generated_at` is injectable.
- **The CONTRATADO sentence** reuses the Procuração's qualification sentence, rendered from `DadosOutorgado` with the same escaping and the same dropped "Fone"/"e-mail" clauses. It ends with ", na forma e condição abaixo que, mutualmente, aceitam, ratificam, e outorgam, por si, herdeiros e sucessores:" instead of a period. Factor the sentence builder so both reports share it. It is followed by the same agreement paragraph constant the Procuração uses. _(Superseded by `procuracao-sem-textos-fixos`: the Contrato no longer prints the agreement paragraph; after "CONTRATADO" only the Escritório's `contratado` text prints, then rule 3.)_

### Fixed texts (word-for-word from the reference; typos kept on purpose, as in the Procuração spec)

- Title: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS`.
- Headings: `1- DAS PARTES` (no space before the hyphen, as in the original), `CONTRATANTE`, `CONTRATADO`, `2 - O OBJETO DO CONTRATO`, `3 - ATIVIDADE`, `4 - DAS DESPESAS`, `5 - ATOS PROCESSUAIS`, `6 - HONORÁRIOS`, `7 - DURAÇÃO E RESCISÃO`, `8 - FORO`.
- Objeto labels: "O advogado prestará serviço para propor ação judicial de:", "A ser movida contra:", "CPF ou CNPJ:", "Cujo objeto consiste em:".
- 3: "O advogado realizará todas as ações relacionadas a profissão, que são obrigações de meio, e não de fim, de acordo com as normas da OAB e procuração concedida pelo cliente."
- 4: "O (A) contratante arcará com o pagamento de todas as despesas processuais, além pagamento de eventuais ônus sucumbenciais em caso de indeferimento do pedido de gratuidade bem com, em caso de improcedência de cada pedido."
- 5: "O advogado será responsável pela gestão do processo e poderá repassar os poderes, aqui conferidos, a outro advogado, se necessário."
- 6 intro: "Disposição das obrigações a respeito dos honorários:"
- Honorários table: left cell | right cell. `[ ]` is a blank amount cell, right-aligned in the original.
  1. Valor do serviço da consultoria | R$ `[ ]`
  2. Valor do Serviço de Advocacia | R$ `[ ]`
  3. Valor do Serviço da advocacia no êxito | Percentual sobre o valor da condenação: `[ ]`
  4. Valor mínimo a título de prolabore | Fixado da tabela da OAB – 30 URV `[ ]`
  5. Formas de Pagamento | Cartão de crédito no ato da contratação `[ ]`
  6. Morte ou incapacidade do advogado | Seus sucessores honorários proporcionais ao trabalho realizados
  7. Em caso de desistência da ação | Multa de 10%, acrescidos de juros de mora de 5% ao mês, calculadas sobre o valor da causa e atualizados pelo Indice IGPM
  8. Atraso superior à 30 (trinta) dias | Possibilidade de rescisão contratual, e cobrança das obrigações pendentes.
  9. Se necessário ação judicial para cobrança de honorários | Acrescimento de juros, multas e honorários advocatícios (20% do valor cobrado)
  10. Negócio jurídico processual | Com base no art. 190 do Código de Processo Civil, a parte contratante concorda e autoriza, a realização arresto cautelar e penhora de 30% do salário vencimento que estiver recebendo, aí incluso o próprio provento do BPC/LOAS. Portanto, a partir do ajustado, o contratante, renuncia a impenhorabilidade de seu salário/vencimento até o limite de 30%.
  11. Da faculdade de retenção de honorários | Os honorários pactuados, poderá ficar retido nos autos do processo, mediante simples requerimento das partes acordantes
  12. Do Título Executivo Extrajudicial | O contrato assim formalizado valerá como título extrajudicial e dará direito à execução por quantia certa.
- 7: "O contrato é valido até o cumprimento das obrigações e pode ser rescindido por ambas as partes com aviso prévio de 30 dias." / "Se o advogado rescindir antecipadamente, cobrará honorários proporcionais aos serviços prestados." / "O cliente, autoriza o advogado a tratar e armazenar seus dados digitais, conforme a lei 13.709/2018, podendo ser revogada a qualquer momento."
- 8: "Em caso de disputa, as partes resolverão no foro da Comarca de Mossoró – Estado do Rio Grande do Norte" / "As partes assinam este contrato em duas vias de igual teor."
- Signatures: "{nome do Cliente} - CPF: {cpf}"; "{nome do advogado}" + "OAB/{UF} - {número}" (the name as stored, not in upper case); "Testemunha 1:", "CPF:", "Testemunha 2:", "CPF:".
- "Mossoró - RN" and "Comarca de Mossoró" stay fixed, as in the other two reports.

### Geometry (measured from the reference PDF, which wins over earlier estimates; A4 595 × 842 pt, y from the top, baselines, ±3 pt targets; colors and fonts as the shared constants)

| Element | Position / style |
|---|---|
| Letterhead + rule 1 | identical to the Declaração / Procuração |
| Title | centered, baseline 159, bold 16, grey, **no** letter-spacing |
| "1- DAS PARTES" | x 50, 185, regular 11, grey |
| "CONTRATANTE" | x 50, 205, regular 11, grey |
| Author block | same columns as the Procuração (Estado Civil x 324, Profissão x 417, CPF x 433); label rows 223, 254.5, 286.5 (a row moves down when the previous one grew); label → value 14.5, value leading 12.1, last value line → next label ≥ 17 |
| Rule 2 → "CONTRATADO" | rule 19.5 below the last Observações line, "CONTRATADO" 16.5 below it |
| CONTRATADO body | x 50 → 557, regular 9.7, justified, leading 11.9; qualification 19.5 below "CONTRATADO"; agreement paragraph one leading + 6 below the qualification; rule 3 8.5 below the agreement paragraph _(superseded by `procuracao-sem-textos-fixos`: no agreement paragraph; rule 3 is 8.5 below the last `contratado` line, or below "CONTRATADO" when it is empty)_ |
| "2 - O OBJETO DO CONTRATO" | 18.5 below rule 3; first row 19 below the heading, four rows 15 apart; size 10; labels regular grey x 50, values bold x 303 |
| Sections 3–6 | heading regular 11 grey, x 50; body regular 9.7, justified; 20 between a heading baseline and its first line; 20.5 from the last Objeto row to "3 - ATIVIDADE"; 23.5 between the end of a body and the next heading; 22 between paragraphs of one section |
| Honorários table | x 46.5 → 555, column split 285; borders 0.5 `#262626`; fill `#E2EFD9`; top border 14 below the "Disposição…" line; cell text regular 9.2, leading 11.8, left column left-aligned, right column justified; padding 4; first baseline 12 below the top border, bottom border 5.2 below the last baseline (single-line row 17.2 high); rows grow with wrapped text, the shorter cell centered vertically |
| Continuation page top | no letterhead and no title; the first block starts at y 24 (a table row's top border, as in the reference, or a heading/paragraph baseline) |
| "7 - DURAÇÃO E RESCISÃO" / "8 - FORO" | as the other sections; heading 7 is 22 below the table's bottom border |
| Date line | centered, regular 9, 33 below the last paragraph of 8 |
| Cliente signature | line 173 → 420.5, 37 below the date line; caption italic 9, 11.7 below the line, centered on the line |
| Advogado signature | line 42.3 below the Cliente caption; name and OAB in italics on two lines, 11 apart |
| Witnesses | first "Testemunha 1:" 28.5 below the OAB caption; "Testemunha N:" x 53.5, regular 9 grey, its line 114 → 448.3; "CPF:" right-aligned at x 108, line 114 → 306.5; lines 1.2 above their baseline; 21 between a Testemunha baseline and its CPF baseline, 21.7 between a CPF baseline and the next Testemunha |
| Footer | rule 786.6 (42.5 → 558.6); "Página X de Y" right-aligned at x 551, baseline 799, regular 9 |

### Flow and pagination

- The author block grows with Observações. Everything after it is placed through the shared `Flow` as indivisible blocks:
  1. rule 2 + "CONTRATADO" + qualification;
  2. agreement paragraph + rule 3; _(superseded by `procuracao-sem-textos-fixos`: no agreement paragraph; rule 3 joins the block of the last CONTRATADO paragraph, or of the heading when empty, so it never opens a page alone)_
  3. heading 2 + its four rows;
  4. each of sections 3, 4 and 5 (heading + body);
  5. heading 6 + intro line;
  6. **each table row separately**, so the table may split between rows, never inside a row;
  7. heading 7 + its first paragraph, then each further paragraph of 7;
  8. heading 8 + its first paragraph, then the closing sentence;
  9. date line;
  10. Cliente signature (line + caption);
  11. advogado signature (line + two captions);
  12. both witnesses.
- The author block itself is never split (as in the Procuração). Observações with up to about 40 line breaks still fit on page 1; more than that is a known limitation shared with the Procuração (the block would run into the footer), and the Processo Observações rarely have that many lines.
- With the reference data this gives the reference break: page 1 ends after the "6 - HONORÁRIOS" intro, and page 2 starts with the table. In the reference the "6" heading and its intro line are separated from the table; this is accepted.

### LGPD and docs

- `/reports/*` is already covered by the audit middleware, so both routes are logged as metadata.
- The PDF intentionally contains the unmasked CPF and CNPJ. The routes never log PDF bytes, decrypted documents or the OAB.
- In `docs/reports-best-practices.md`, add the Contrato por Cliente to the list of Access-replica reports and point to this spec.
- In `judis-advocacia/GLOSSARY.md`, record:
  - **Contrato por Cliente**: the fee agreement for one Processo, issued by an advogado vinculado, who is its Contratado;
  - **Contratante** = the Cliente.

### Frontend

- `ClienteList` gets a third action, "Contrato por Cliente". It has its own flow and doesn't fit the direct-download `REPORTS` map, so it opens a dialog built on the existing `ui/Modal`:
  - **Opening:** the dialog queries `/reports/contrato/{id}/processos` through `apiFetch`, keyed per Cliente in TanStack Query. While loading it shows a skeleton or loading text. On error it shows the backend `detail`. With no Processos it shows the empty message.
  - **Choosing:** the Processos are listed as a radio group. Each label is `{reclamado_nome} · {area} · {rito}`, followed by `nº {numero_processo}` and `autuado em DD/MM/AAAA` when present.
  - **Generating:** "Gerar" is disabled until a Processo is selected. It calls `/reports/contrato/{id}?id_processo=…` and downloads with the server's filename, falling back to `contrato_por_cliente_{id}_{processo}.pdf`. It reuses the existing blob-download helper and the 401 → `/login` behavior of `apiFetch`. It shows "Gerando..." and disables while busy, closes on success, and shows the backend `detail` inside the dialog on error.
  - "Cancelar" closes the dialog without a request.
- Accessible names: the row button is "Gerar Contrato por Cliente para {nome}". The dialog title is "Contrato por Cliente — {nome}".
- The button is shown to every user, as the Procuração's is. Assistentes get the 403 message in the dialog.

## Testing Decisions

- **Seam 1, the HTTP endpoints (backend).** Tests call both routes through `TestClient` + in-memory SQLite + the `current_user` override.
  - Each test seeds a matching `User` (with OAB) and `VinculoEscritorio`, and creates the Cliente, Reclamado (pf and pj) and Processo through the normal create paths, so documents are stored encrypted.
  - Tests inspect the PDF with **pypdf**; pymupdf can't be used in this venv.
  - Tests don't call the layout module directly or assert ReportLab internals.
- **Seam 2, the `ClienteList` component (frontend).** It is tested with the existing Vitest + Testing Library setup and a mocked `apiFetch`/fetch, as in the current Declaração/Procuração tests. No new seams.
- Positional checks assert relative order and alignment within tolerances, never exact coordinates.
- **Backend tests (external behavior only):**
  - Listing route:
    - only this Cliente's Processos, from this tenant;
    - display labels for área and rito;
    - `reclamado_nome` from `nome` (pf) or `razao` (pj);
    - ordering;
    - no `valor_causa`, CPF or CNPJ keys;
    - empty list → 200 `[]`;
    - 422, 404 for another tenant's Cliente, 403 assistente, 403 without vínculo.
  - PDF contract:
    - 200, `application/pdf`, `%PDF` magic bytes, the filename pattern;
    - **2 pages** for the reference-like data, "Página 1 de 2" / "Página 2 de 2".
  - Letterhead: the Escritório's data; a second Escritório gets its own letterhead and its own advogado as CONTRATADO.
  - Texts:
    - title, all ten headings, all objeto labels;
    - clauses 3, 4, 5, 7 and 8 and the agreement paragraph, matched whitespace-normalized _(superseded by `procuracao-sem-textos-fixos`: the agreement paragraph is no longer printed; the test asserts it never appears)_;
    - all 12 left-column table texts and the 7 full right-column texts.
  - Amounts: none of the honorários amount cells contains a number. Check that "R$" is followed by no digits on its row, and that no "5000" appears.
  - CONTRATANTE:
    - name, "Divorciado(a)", profissão, Access-format address, masked CPF;
    - the **Processo's** Observações, and **not** the Cliente's when they differ.
  - Objeto: rito label, Reclamado name, CPF masked (pf) or CNPJ masked (pj), and "Direito do Trabalho" for Trabalhista.
  - CONTRATADO:
    - the logged-in advogado in upper case with "OAB/{UF} sob o nº {número}", the Escritório's address, phone and e-mail;
    - two advogados of the same Escritório produce different CONTRATADOs;
    - an Escritório without phone or e-mail drops those clauses cleanly;
    - markup-like characters in names print literally.
  - Signatures: "{nome} - CPF: {masked}", the advogado's name and "OAB/{UF} - {número}", "Testemunha 1:", "Testemunha 2:" and two "CPF:" captions.
  - Date: the line matches `Mossoró - RN, \d{2}/\d{2}/\d{4} \d{2}:\d{2}:\d{2}`.
  - Reading order: letterhead → title → DAS PARTES → CONTRATANTE → CONTRATADO → OBJETO → 3 → 4 → 5 → 6 → table → 7 → 8 → date → signatures → witnesses.
  - Continuation pages: page 2 contains neither the letterhead name line nor the title.
  - Valor da causa and data de autuação don't appear. No ciphertext, no "Não informado".
  - Sparse data: a Cliente without complemento or profissão and a Processo without observação still generate, the labels stay, and the address has no trailing "-".
  - Long text: Processo Observações near 2000 characters → 3 pages with correct numbering, no table row split across pages, signature captions present exactly once.
  - Errors:
    - assistente → 403 with the contract message; admin self-linked as advogado → 200;
    - advogado without OAB → 409;
    - Processo from another tenant, from another Cliente of the same tenant, or nonexistent → 404 "Processo não encontrado para este cliente";
    - missing `id_processo` or malformed ids → 422;
    - Cliente ciphertext that can't be decrypted → 500 cliente message; Reclamado ciphertext → 500 reclamado message.
  - Generation works with and without a logo, and the Carlito family is embedded.
  - LGPD: one access-log row per request to each route.
  - **Regression:** the Declaração de Hipossuficiência and Procuração test files pass unchanged after the `Flow` and qualification-sentence changes.
- **Frontend tests:**
  - the button opens the dialog and requests the listing for that Cliente;
  - Processo options are rendered with their labels;
  - the empty-state message appears;
  - "Gerar" is disabled until a selection, then calls the PDF endpoint with `id_processo` and downloads with the server filename;
  - "Gerando..." appears and the action is disabled while busy;
  - the backend error `detail` is shown in the dialog;
  - a 401 redirects to `/login`;
  - "Cancelar" makes no request.
- **Prior art:**
  - `apps/api/tests/test_api_procuracao_access.py` and `test_api_declaracao_hipossuficiencia.py`: pypdf text and position helpers, seeding, pagination, logo, fonts, tenants;
  - `test_lgpd_audit_reports.py`;
  - `_auth_stub.py`;
  - `apps/web/src/components/ClienteList.test.tsx`: the report-button describe blocks.
- **Visual fidelity check before closing:** render the reference data and compare it by eye with `RptContratoPorCliente.pdf`. Attach the rendered PDF or a screenshot to the PR. The reference data is:
  - Cliente Carlos Drumond de Andrade, Divorciado(a), Escritor, Rua das Acácias, 123 - Petrópolis - Natal - RN - 59064365 - Apartamento 1001, CPF 123.456.789-00;
  - a Trabalhista Processo with the reference Observações, against ZORTEA CONSTRUÇÕES LTDA, CNPJ 83.693.366/0012-73;
  - advogado Joel Martins de Macedo Filho, OAB/RN 1.851.

## Out of Scope

- Storing honorários (consultoria, advocacia, êxito %, prolabore, forma de pagamento) on the Processo, or typing them in the dialog. The cells stay blank for handwriting; persisting them is a follow-up with a schema change.
- Printing Valor da causa or Data de autuação, which are hidden in the Access report.
- Several CONTRATADOs (the Access text names four Diniz Macedo lawyers), or choosing a CONTRATADO other than the logged-in advogado. The same limitation applies to nationality and marital status of the advogado as in the Procuração.
- Editing the clause texts or the honorários table per Escritório, or revising the legal wording or typos.
- Deriving "Mossoró - RN" and "Comarca de Mossoró" from the Escritório.
- Generating the contract from the Processo screens. Only the `/clientes` entry point is in scope.
- Hiding the button from assistentes.
- Filling in witness names, digital signature, storing or e-mailing generated PDFs, or formats other than PDF.
- Fixing the Access SQL's `EstadoCivil.IdArea = Processos.IdArea` join. It is noted and intentionally not reproduced.

## Further Notes

- In the reference, the honorários table on page 2 and the CONTRATADO/clause paragraphs are partly embedded images. The texts above were transcribed from them, and our PDF draws everything as real text.
- The numbers in the reference table (5000, 5000, 10, 5, 5) come from neither the SQL nor any table in our schema; they're per-contract values typed in Access. Leaving them blank is the agreed decision.
- In the reference the value next to "propor ação judicial de:" is "5", the test data's Rito name. Here it is the Rito label ("Ordinário"…).
- `current_user` resolves the Escritório from the user's **oldest** vínculo. The papel check, the tenant filter and the CONTRATADO all use that same Escritório.
- Domain vocabulary follows `judis-advocacia/GLOSSARY.md`: Cliente, Reclamado, Processo, Área, Rito, EstadoCivil, Escritório, Vínculo and Oab. The spec also follows ADR-0001 (Cliente is pessoa física with CPF and EstadoCivil; Reclamado is pf or pj), ADR-0008 (tenant) and ADR-0009 (encryption at rest, which covers the Reclamado's CPF/CNPJ too).
