# Spec: Escritório — logotipo (SeaweedFS) e textos dos relatórios

> **Status:** `ready-for-agent`
> **Area:** the Escritório entity (model, schema, API, admin form `/admin/escritorios`), the object storage service in Docker, and the three reports that print Escritório text: Declaração de Hipossuficiência, Procuração por Cliente and Contrato por Cliente.

## Problem Statement

Every **Escritório** prints the same documents. The Declaração de Hipossuficiência body, the Procuração's "2 - OUTORGADO" section and the Contrato por Cliente's "CONTRATADO" section and clauses 3 to 8 are either hardcoded in the report layouts or generated from the issuing advogado. The clauses even hardcode the city ("Comarca de Mossoró – Estado do Rio Grande do Norte"). An office cannot change the wording of its own declaração, procuração or contract. A second Escritório in the same installation has to print the first one's text.

The letterhead logo is a single file named by the `REPORT_LOGO_PATH` environment variable, shared by every Escritório. An admin cannot give each office its own logo, and changing it means editing the server's environment and filesystem, not the application.

## Solution

The Escritório gets one new image field, **logo**, and nine new free-text fields of unbounded length:

| Field (UI label) | API / column name | Used in |
|---|---|---|
| Logo | `logo` | Letterhead (timbre) of every report |
| Declaração de Hipossuficiência | `declaracao_hipossuficiencia` | Declaração de Hipossuficiência: the declaration body |
| Outorgado | `outorgado` | Procuração por Cliente: body of "2 - OUTORGADO" |
| Contratado | `contratado` | Contrato por Cliente: body of "CONTRATADO" |
| Atividade | `atividade` | Contrato por Cliente: body of "3 - ATIVIDADE" |
| Das Despesas | `das_despesas` | Contrato por Cliente: body of "4 - DAS DESPESAS" |
| Atos Processuais | `atos_processuais` | Contrato por Cliente: body of "5 - ATOS PROCESSUAIS" |
| Honorários | `honorarios` | Contrato por Cliente: body of "6 - HONORÁRIOS" (replaces the intro sentence **and** the table) |
| Duração e Rescisão | `duracao_e_rescisao` | Contrato por Cliente: body of "7 - DURAÇÃO E RESCISÃO" |
| Foro | `foro` | Contrato por Cliente: body of "8 - FORO" |

An admin edits these texts in the Escritório form and uploads, replaces or removes the logo there. Every report reads its text and its logo from the issuing user's Escritório. Each line of the text becomes a paragraph: lines are trimmed and blank lines are dropped, and an empty field prints its section heading with nothing under it. The logo is stored in a **SeaweedFS** service that runs in Docker Compose. The API stores and serves it, so the storage service is never exposed to the browser.

On deploy, a migration fills the existing Escritórios with today's hardcoded texts, so their documents do not change until an admin edits them.

## User Stories

1. As an admin, I want to upload a logo for an Escritório, so that its reports carry that office's own letterhead.
2. As an admin, I want to replace an Escritório's logo by uploading a new one, so that a rebrand needs no server access.
3. As an admin, I want to remove an Escritório's logo, so that its reports print a letterhead without an image.
4. As an admin, I want to see the current logo in the Escritório form, so that I know which image the reports will use.
5. As an admin, I want a clear error when I upload a file that is not PNG or JPEG, so that I don't store something the reports cannot draw.
6. As an admin, I want a clear error when I upload a logo over 2 MB, so that the storage and the PDFs stay small.
7. As an admin, I want an upload of a renamed non-image file (e.g. `virus.exe` renamed `logo.png`) to be rejected, so that only real images are stored.
8. As an admin, I want each Escritório's logo kept separately, so that uploading a logo for one office never changes another's.
9. As an admin, I want deleting an Escritório to delete its logo from storage too, so that no orphan files pile up.
10. As a user linked to an Escritório (advogado or assistente), I want to see my Escritório's logo, so that the app can show it in the UI.
11. As a user, I must not be able to fetch another Escritório's logo, so that tenant isolation (ADR-0008) holds for files too.
12. As an advogado, I want the Declaração de Hipossuficiência, Procuração and Contrato I issue to show my Escritório's logo, so that the documents carry my office's identity.
13. As an advogado of an Escritório without a logo, I want the reports to still be generated, with the letterhead text moved up into the logo's space, so that a missing logo never blocks a document.
14. As an advogado, I want a report to still be generated if the storage service is unreachable, printed without the logo, so that a storage outage does not stop document issuing.
15. As an admin, I want to write the Escritório's "Declaração de Hipossuficiência" text, so that clients sign the wording my office uses.
16. As an admin, I want to write the "Outorgado" text, so that the Procuração names the office's procuradores exactly as we want, including several advogados if needed.
17. As an admin, I want to write the "Contratado" text, so that the Contrato qualifies the contracted party the way my office wants.
18. As an admin, I want to write the "Atividade", "Das Despesas", "Atos Processuais", "Duração e Rescisão" and "Foro" clause texts, so that the Contrato reflects my office's terms and comarca.
19. As an admin, I want to write the "Honorários" text, so that I set my office's fee terms instead of the fixed table.
20. As an admin, I want these texts to have no length limit, so that long clauses are never cut off.
21. As an admin, I want line breaks in a text to become separate paragraphs in the PDF, so that I control the layout of multi-paragraph clauses.
22. As an admin, I want a text I leave empty to print an empty section under its heading, so that the document shows exactly what the Escritório configured and nothing hidden.
23. As an admin, I want a text made only of spaces to count as empty, so that stray whitespace does not change how the report looks.
24. As an admin, I want large text areas in the Escritório form, grouped by the document they belong to, so that I can tell where each text is printed.
25. As an admin of an Escritório that existed before this change, I want its texts pre-filled with today's report wording, so that documents keep looking the same until I decide to edit them.
26. As an admin creating a new Escritório, I want the texts to start empty, so that I write the new office's own wording.
27. As an admin, I want editing the texts to keep the logo unchanged, and uploading a logo to keep the texts unchanged, so that the two operations never overwrite each other.
28. As an advogado, I want the Contrato signature caption (my name and OAB) to stay generated from my user, so that the person signing is still identified correctly even when the Contratado text is customised. (The Procuração's only signature caption is the client's name; it no longer prints the advogado anywhere unless the admin writes them into Outorgado.)
29. As an assistente, I want to keep being refused when I try to issue Procuração or Contrato, so that the existing emission rules do not change.
30. As a developer, I want `docker compose up` to start SeaweedFS with a persistent volume and the API already configured for it, so that logo upload works locally with no manual setup.
31. As a developer, I want the API to create the logo bucket on its own if it is missing, so that a fresh environment needs no manual setup.
32. As a developer, I want the backend tests to run without SeaweedFS, so that the test suite stays fast and needs no Docker.
33. As an operator, I want the API to boot even when the storage service is down, with logo endpoints answering 503, so that the rest of the system stays available.
34. As an operator, I want `REPORT_LOGO_PATH` gone, so that there is one source of truth for logos.

## Implementation Decisions

### Domain and docs

- **Escritório** gains `logo` (optional reference to an image in object storage) and nine optional free-text attributes: `declaracao_hipossuficiencia`, `outorgado`, `contratado`, `atividade`, `das_despesas`, `atos_processuais`, `honorarios`, `duracao_e_rescisao`, `foro`.
- **"Objetivo do Contrato" is intentionally not added.** Section "2 - O OBJETO DO CONTRATO" of the Contrato por Cliente keeps its four labelled rows filled from the Processo, unchanged.
- `judis-advocacia/GLOSSARY.md` gains an attribute table for the Escritório: the existing attributes plus the new ones, each with the report section it feeds. Section 6.1 updates the **Procuração por Cliente** and **Contrato por Cliente** entries: the **outorgado**/**Contratado** *qualification text* now comes from the Escritório, while the emission rule (only an `advogado` link with **Oab**) stays tied to the issuing user, and so does the Contrato's advogado signature caption (name + OAB). The Procuração's signature caption is the client's name.
- A new ADR, **0013 — Armazenamento de objetos (SeaweedFS via S3)**, records: binary files (starting with the logo) live in object storage, not in Postgres or on the API's filesystem. Access goes through the S3 API, so the backend can move to another S3 provider (MinIO, AWS S3) with configuration only. The browser never talks to storage: the API proxies every file after its own auth and tenant checks.

### Schema and migration

- Nine new `TEXT` columns on `escritorios`, all nullable, with no length limit. They are not encrypted: office boilerplate is not personal data under ADR-0009.
- New nullable column `logo` holding the **object key** of the image, not the bytes. Key convention: `escritorios/<escritorio_id>/logo`. The image's content type is stored as object metadata in S3.
- A new Alembic migration adds the columns and **backfills every existing row** with today's hardcoded texts, word for word (the Access typos included):
  - `declaracao_hipossuficiencia` ← the current declaration sentence.
  - `atividade`, `das_despesas`, `atos_processuais`, `duracao_e_rescisao`, `foro` ← the current paragraphs of those clauses, joined with line breaks.
  - `honorarios` ← the current intro sentence followed by one line per table row, written `<left cell>: <right cell>`.
  - `outorgado`, `contratado` and `logo` stay null: they used to be generated per advogado or come from the environment, so there is nothing per office to copy. Consequence on deploy: the Procuração's "2 - OUTORGADO" and the Contrato's "CONTRATADO" print with an empty body (heading only) until an admin fills them in.
  - The backfill does not depend on deploy order: the migration adds only the columns that are missing (`init_db()`'s `create_all` may have created them first) and fills every row whose nine texts are all null.
- New Escritórios start with every new field null. The hardcoded constants leave the report modules and live only in the migration.

### Storage port

- A small **object storage** module exposes a narrow interface: put an object (key, bytes, content type), get it (bytes + content type, or "not found"), delete it (idempotent). The S3 implementation uses `boto3` against the SeaweedFS S3 gateway. It is configured by env vars `S3_ENDPOINT_URL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` and `S3_BUCKET` (default `judis-arquivos`).
- The store is provided to routes through a FastAPI dependency, so tests swap in an in-memory fake through `app.dependency_overrides`, the same way they already override `current_user` and `get_db`.
- The bucket is created when missing, lazily on first use and idempotently. Startup does not depend on storage: the API boots with SeaweedFS down, logo endpoints answer **503** `"armazenamento indisponivel"`, and reports print without a logo (a warning is logged).
- `boto3` is added to the API's runtime requirements.

### Docker Compose

- New service `seaweedfs` (official `chrislusf/seaweedfs` image) running `server -s3` with master, volume, filer and S3 gateway in one container. It stores its data in a named volume `seaweedfs_data` and has a healthcheck on the S3 port.
- The S3 gateway runs with an identities config that defines one access key/secret pair. It is development-only, documented as such, and overridden by env in production, the same pattern as `APP_CRYPTO_KEY`.
- The S3 port is **not** published to the host. Only the `api` service reaches it over the compose network. `api` gets the `S3_*` env vars and `depends_on: seaweedfs` (service_healthy).
- `REPORT_LOGO_PATH` is removed from code, compose and docs.

### API contract

- `EscritorioSchema` (POST/PUT `/escritorios`) gains the nine text fields as optional strings with no max length, default `null`. Strings that are empty or whitespace-only are normalised to `null`. `logo` is **not** part of the JSON schema (`extra="forbid"` still rejects it). The logo has its own endpoints, so a JSON save never touches it and an upload never touches the texts.
- PUT stays a full replacement: an omitted text field becomes `null`. The frontend always sends all nine.
- `escritorio_to_dict` returns the nine texts and `logo_url`: `"/escritorios/<id>/logo"` when a logo exists, otherwise `null`. The object key is never exposed.
- New endpoints, all under `/escritorios`, so the dev proxy already forwards them (verify `dev-proxy.test.ts` still passes):
  - `PUT /escritorios/{id}/logo`: admin only (`require_role("admin")`), `multipart/form-data` with field `arquivo`. It checks the **real content**: the bytes must decode as PNG or JPEG (Pillow), whatever the extension or the declared content type, and be ≤ 2 MB. It stores the image under the fixed key (overwriting), sets `logo` and returns the updated Escritório. Errors: 404 `"escritorio nao encontrado"`, 413 `"logo excede 2 MB"`, 422 `"logo deve ser PNG ou JPEG"`, 503 when storage is down.
  - `DELETE /escritorios/{id}/logo`: admin only. It deletes the object, sets `logo` to null and returns the updated Escritório. It is idempotent: removing an absent logo still answers 200.
  - `GET /escritorios/{id}/logo`: same visibility as `GET /escritorios/{id}` (global admin or member, via `_membro_ou_admin`). It streams the bytes with the stored content type and `Cache-Control: private, no-cache`. It answers 404 when the Escritório is not visible to the user or has no logo.
- `DELETE /escritorios/{id}` also deletes the logo object. If storage is down, the row is still deleted and the failure is logged.
- Pillow moves from the dev requirements to the runtime requirements because it is used for validation.

### Reports

- The report input builders read text and logo from the issuing user's Escritório: the letterhead's `TimbreEscritorio.logo` comes from the storage port (key in `Escritorio.logo`), never from the environment.
- Text rule shared by every section: the field is split on line breaks into paragraphs, each line is trimmed, blank lines are dropped, each paragraph is escaped and drawn with that section's existing body style and justification, and the existing block/pagination flow is kept. A null field draws the section heading with an empty body: the heading and its spacing stay, and no paragraph is drawn.
- **Declaração de Hipossuficiência**: the declaration body comes from `declaracao_hipossuficiencia`. The title, client ficha, date line and signature are unchanged.
- **Procuração por Cliente**: the body of "2 - OUTORGADO" is `outorgado` (text rule above), with no generated qualification. The powers paragraphs, date and signature are unchanged; the signature caption is the client's (outorgante) name, so the Procuração no longer prints the issuing advogado's name or OAB unless the admin writes them into Outorgado. Emission rules (advogado with Oab) are unchanged. _(Superseded by `procuracao-sem-textos-fixos`: the powers paragraphs and the agreement paragraph were removed; after "2 - OUTORGADO" only `outorgado` prints, then the date and signature.)_
- **Contrato por Cliente**:
  - The body of "CONTRATADO" is `contratado` (text rule above). The generated qualification goes away together with its closing clause ("…, na forma e condição abaixo que, mutualmente, aceitam, ratificam, e outorgam, por si, herdeiros e sucessores:"); an office that wants that wording writes it into Contratado. The fixed agreement paragraph after it is unchanged. _(Superseded by `procuracao-sem-textos-fixos`: the agreement paragraph was removed; after "CONTRATADO" only `contratado` prints, then the rule that closes "1- DAS PARTES".)_
  - Clauses 3, 4, 5, 7 and 8 take their bodies from the corresponding fields.
  - "6 - HONORÁRIOS": `honorarios` **replaces both** the intro sentence and the bordered table. The table is no longer drawn.
  - Section 2 (Objeto), the date line, the witnesses and the signature captions (client name + CPF; advogado name + OAB from the issuing user) are unchanged.
- The `PLACE` constants ("Mossoró - RN" in the date lines) are **not** part of this spec (see Out of Scope).

### Frontend

- `AdminEscritorioForm` gets:
  - A **Logo** block: preview of `logo_url` when present, file picker that accepts `image/png,image/jpeg`, "Remover logo" with `useConfirm`. Upload and remove call the logo endpoints right away (edit mode only), show a toast and invalidate `['escritorio', id]`. In create mode the block shows a hint that the logo can be uploaded after saving.
  - Grouped `TextareaField`s with no `maxLength`: group "Declaração de Hipossuficiência" (1 field), group "Procuração" (Outorgado), group "Contrato" (Contratado, Atividade, Das Despesas, Atos Processuais, Honorários, Duração e Rescisão, Foro). Each field has a hint saying which section it prints in and that an empty field prints an empty section.
- `toPayload` sends the nine texts, whitespace-only as `null`. The response type and `EMPTY_FORM` include them.
- The 413/422/503 error messages from the logo endpoints are shown in a toast (Portuguese, from the API `detail`).
- The image is loaded through the API path (`/escritorios/{id}/logo`, cookie auth), never a storage URL. A cache-busting query param based on `updated_at` makes a replaced logo show at once.

## Testing Decisions

- Good tests here exercise **external behaviour only**: HTTP status codes and JSON shape, which bytes come back for a logo, which text ends up in the generated PDF. They do not test how the store is called or how layout helpers are composed. Each test must break if the behaviour breaks, and only then.
- **Seam 1 — HTTP API (pytest + TestClient)**, on the existing `conftest.py` in-memory SQLite and the `_auth_stub.py` role/tenant overrides:
  - Escritório CRUD round-trips the nine texts. Whitespace-only becomes null. Unlimited length is accepted (e.g. a 50 000-char clause). `logo` in the JSON body is rejected (extra forbid). PUT without the texts nulls them.
  - Logo upload/replace/remove/get: admin-only writes (403 for advogado/assistente), member-or-admin reads, 404 for another tenant's Escritório and for "no logo", a renamed non-image refused with 422, a > 2 MB file refused with 413, PNG and JPEG accepted and served back byte-identical with the right content type. Deleting an Escritório removes its object. A JSON PUT after an upload keeps `logo_url`.
  - Storage down (a fake that raises): logo endpoints answer 503, and the report endpoints still answer 200.
  - Prior art: `test_api_cliente.py` and the existing `/escritorios` and `/vinculos` API tests.
- **Seam 2 — object storage port**: an in-memory fake injected through `app.dependency_overrides` in every API/report test, so no SeaweedFS is needed. The real S3 adapter has no unit tests (it is a thin `boto3` wrapper) and is covered by running the stack.
- **Seam 3 — report PDFs (pypdf text extraction)**, through the existing report endpoints:
  - Each of the nine fields shows up in its section and in no other. Line breaks become separate paragraphs. A null field leaves the heading with no body. The Honorários table is gone when `honorarios` is set and when it is null. Outorgado/Contratado text replaces the generated qualification, while the Contrato's advogado signature caption still shows the issuing advogado's name and OAB (the Procuração's caption is the client's name).
  - A logo from the fake store is embedded in the letterhead (image present on page 1), and without a logo none is.
  - Prior art: the existing tests for Declaração de Hipossuficiência, Procuração por Cliente and Contrato por Cliente, which already extract text and positions with pypdf and generate PNG logos with Pillow. Their fixtures switch from `REPORT_LOGO_PATH` to the fake store, and their expected texts now come from the Escritório fixture.
- **Migration**: one test that runs the new Alembic revision on a row created before it and checks the backfilled texts match the previous report constants. Prior art: any existing migration test; otherwise a small one modelled on `0003_add_cliente_campos_opcionais`.
- **Seam 4 — admin form (Vitest + RTL, mocked `apiFetch`)**, next to `AdminEscritorioForm.test.tsx`: the texts load into textareas, are sent in the PUT/POST payload (blank → null), the logo preview renders from `logo_url`, upload sends multipart to the logo endpoint, remove asks for confirmation and calls DELETE, and API errors show a toast. Prior art: the existing `AdminEscritorioForm.test.tsx`.

## Out of Scope

- **"Objetivo do Contrato"**: removed from this plan. Section 2 of the Contrato keeps the four Processo-driven rows.
- Placeholders/templating inside the texts (e.g. `{nome_advogado}`): texts print as-is.
- Making `PLACE` ("Mossoró - RN"), the Procuração powers paragraphs, the Contrato agreement paragraph and the report titles configurable.
- Rich text or formatting (bold, lists) inside the texts. Only line breaks are honoured.
- Showing the logo outside the admin form (sidebar, office selector, login).
- SVG or other image formats, and server-side resizing or compression of the logo.
- Storing any other file in SeaweedFS (attachments, generated PDFs). ADR-0013 makes room for it, but nothing else moves now.
- Production deployment of SeaweedFS (replication, backups, TLS, secret management) beyond the compose service and env vars.
- Versioning or history of the texts and the logo.

## Further Notes

- Removing the hardcoded fallback is deliberate (user decision): an Escritório's documents show exactly its configured text. The backfill is what keeps existing offices' documents unchanged after deploy, and new Escritórios must be filled in by an admin before their documents are useful.
- Outorgado and Contratado no longer qualify the issuing advogado automatically. An office that wants the advogado's OAB in those sections writes it into the text. The Contrato's signature lines still identify the advogado who issued it; the Procuração's only signature line is the client's.
- `/escritorios` is not in the LGPD audit middleware's path list, and the logo is not personal data, so no audit change is needed.
- Branch per AGENTS.md gitflow: `feature/escritorio-logo-e-textos-de-relatorio` from `develop`, tickets from it, via `/to-tickets`.
