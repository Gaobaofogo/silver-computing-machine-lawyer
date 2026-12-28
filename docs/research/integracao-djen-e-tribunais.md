# Research: integrating with DJEN and other Brazilian court systems

> **This is a research note, not a spec.** Nothing here is decided or built. It records what was found so the work can be picked up later.
> **Checked on:** 2026-12-28, by calling the public APIs and reading official pages. Items marked *(secondary source)* come from third-party sites and were not confirmed officially.

## Summary

- The integration is feasible. **DJEN is the best starting point**: national, free, no login, searchable by OAB or case number, and it returns the full publication text.
- **DataJud** (CNJ) adds movement history, but it lags, is slow, and its terms allow only non-commercial use.
- **MNI** is the only official route found for case documents and filing petitions. Access is negotiated court by court.
- No source returns a status equivalent to our `StatusProcesso`. Status can be suggested, not synced.
- Deadlines can be suggested, but a lawyer must confirm them.

## Sources compared

| Source | Provides | Access | Verdict |
|---|---|---|---|
| DJEN | Publications: text, parties, lawyers, court, link, PDF certificate | Public, no login | Build first |
| DataJud | Class, subjects, court unit, filing date, movements. No parties or documents | Public key | Optional, with caveats |
| TPU (CNJ procedural tables) | Official codes for movements, classes, subjects | Public, no login | Use with DataJud |
| MNI | Case data, documents, pending notices, filing petitions | Per court | Later |
| Domicílio Judicial Eletrônico | Summonses and personal notices addressed to a company | That company's own credentials | Only for corporate clients |
| Jus.br / PDPJ | Unified case lookup | No programme for outside developers found | Not available for now |
| Paid providers | Wide coverage, including case files | Contract | Fallback |

## DJEN

### How it is organised

One national system run by the CNJ, with one API for all courts. Each court sends its own publications. The API's court list had 93 courts and bodies, including all 24 TRTs, all 6 TRFs, the state courts, STJ and TST. **STF is not listed.**

### Endpoints we would use

Base: `https://comunicaapi.pje.jus.br/api/v1` · Spec: <https://comunicaapi.pje.jus.br/swagger/djen.yml>

| Endpoint | Use |
|---|---|
| `GET /comunicacao` | Search publications |
| `GET /comunicacao/{hash}/certidao` | Official certificate (PDF) |
| `GET /comunicacao/tribunal` | Courts and the date each last sent data |
| `GET /caderno/{sigla_tribunal}/{data}/{meio}` | One court's full daily file. The download URL lasts 5 minutes; the current day's file is available from 03:00 |

The login, create and cancel endpoints are for courts only.

**Search parameters:** `numeroOab`, `ufOab`, `nomeAdvogado`, `nomeParte`, `numeroProcesso`, `dataDisponibilizacaoInicio`, `dataDisponibilizacaoFim` (`yyyy-mm-dd`), `siglaTribunal`, `numeroComunicacao`, `orgaoId`, `meio` (`D` gazette, `E` edital), `pagina`, `itensPorPagina` (documented values: 5 and 100).

**Main response fields:** `id`, `hash`, `data_disponibilizacao`, `siglaTribunal`, `tipoComunicacao`, `tipoDocumento`, `nomeOrgao`, `texto`, `numero_processo` (20 digits), `numeroprocessocommascara` (same format as our `numero_processo`), `nomeClasse`, `codigoClasse`, `link`, `ativo`, `motivo_cancelamento`, `data_cancelamento`, `destinatarios` (`nome`, `polo`), `destinatarioadvogados` (`advogado.nome`, `numero_oab`, `uf_oab`).

### Limits

- Rate limit is per IP. The headers `x-ratelimit-limit` and `x-ratelimit-remaining` showed a limit of 20; the window length is not stated.
- On a 429, the spec says to wait 1 minute. Using several IPs to get around the limit is treated as abuse and can lead to blocking.
- Searches by OAB, name, text, case number or date range are capped at 10,000 results.

### What the tests showed

- One lawyer's OAB, 1–28 December: 278 publications. The first 100 came from TRT7, TST, TRT1, STJ and TRF5, and all carried the searched OAB.
- Searching by case number returned that case's full list of publications, including its distribution.
- The certificate endpoint returned a PDF.

Text size, from 100 publications per court on 2026-12-18:

| Court | Median characters | Longest | Over 2,000 characters | Contains HTML |
|---|---|---|---|---|
| TRT7 | 1,137 | 29,192 | 28% | 100% |
| TJCE | 3,211 | 40,043 | 71% | 0% |
| TRF5 | 673 | 45,266 | 43% | 0% |

### Traps for the implementation

- **`count` is not always the total.** A TRT7 one-day search returned `count: 100`, while that day's file reported 4,868. Keep requesting pages until one comes back short or empty.
- **HTML in `texto`**: sanitise it before displaying.
- **Publications can be cancelled**, and there is no "changed since" filter. Search an overlapping window of recent days each time.
- **No filter by type**: filter `tipoComunicacao` on our side.
- **OAB is per state.** A lawyer with a supplementary registration needs one search per number.
- **Failures must be visible.** A silent failure could mean a missed deadline.

## DataJud

- One endpoint per court: `POST https://api-publica.datajud.cnj.jus.br/api_publica_<sigla>/_search` (Elasticsearch queries). There is no `stf` index.
- The public key is on the [wiki](https://datajud-wiki.cnj.jus.br/api-publica/acesso). The CNJ can change it at any time, so keep it in configuration.
- **Lag:** newest records were from 10 Dec (TRT7), 13 Dec (TRF5) and 15 Dec (TJCE). The year-end recess may be part of the cause, so measure again in a normal month.
- **Slow:** successful queries took 15–25 seconds; the TST one timed out at 30.
- **Incomplete:** one of the three recent cases searched was not found.
- **One record per court level.** One case had "Baixa Definitiva" on appeal (2023) while the first-instance record had movements in October 2026.
- **Date formats vary**, for example `20261110141309` and `2023-06-05T08:30:57.000Z`.
- **[Terms of use](https://formularios.cnj.jus.br/wp-content/uploads/2023/11/Termos-de-uso-api-publica-V1.2.pdf):** non-commercial use only (3.3), no commercial exploitation of the data (3.8), at most 120 requests per minute (3.13), no guarantee of accuracy (3.6). Get legal advice before relying on it.

TPU lookups worked without login, for example `https://gateway.cloud.pje.jus.br/tpu/api/v1/publico/consulta/detalhada/movimentos?codigo=26`.

## MNI

A SOAP service run by each court. Operations: `consultarProcesso`, `consultarAvisosPendentes`, `consultarTeorComunicacao`, `consultarAlteracao`, `confirmarRecebimento`, `entregarManifestacaoProcessual` (file a petition).

No operation was tested, because that needs credentials. Only the public service description (WSDL) was checked:

| Court | Result | Known rule |
|---|---|---|
| TJCE, TRF5, TJSP | WSDL public | Access rules not checked |
| TRT7, TJDFT | Blocked (403) at the address tried | Not checked; the TRT7 address was a guess |
| TRF1 | Blocked (403) | [Formal approval and registered IP; individuals not allowed](https://trf1.jus.br/trf1/conteudo/NUGTI/MNI_Orienta%C3%A7%C3%B5es.pdf) |
| TJMG | WSDL not found at the address tried | [ICP-Brasil certificate; law firms are included](https://www.tjmg.jus.br/portal-tjmg/acoes-e-programas/gestao-de-primeira/processo-judicial-eletronico-fluxo-unificado-civel/modelo-nacional-de-interoperabilidade-mni-pje.htm) |

Lawyers' court passwords and certificates would be highly sensitive to store.

## Other sources

- **Domicílio Judicial Eletrônico:** API access changed, with a [31 March 2026 deadline](https://www.cnj.jus.br/cnj-alerta-para-atualizacao-no-domicilio-judicial-eletronico/) to move to the new credentials.
- **Jus.br / PDPJ:** the [documentation](https://docs.pdpj.jus.br/servicos-estruturantes/) opens publicly but describes services for systems inside the platform. The lack of an outside developer programme is from a *(secondary source)*.
- **Paid provider example:** [Judit](https://judit.io/planos-api/), at its R$1,000/month tier, listed R$0.25 per case lookup, R$1.50 per monitoring transaction, R$1.35 per case/month for DJEN monitoring, and R$3.50 for case files. Prices change, and other providers were not compared.

## Deadlines

[CNJ rule](https://www.cnj.jus.br/cnj-alerta-tribunais-sobre-novas-regras-de-contagem-de-prazos-processuais/) for DJEN: available in the system → **published** the next business day → deadline **starts** the business day after that.

- The API gives the availability date. It has no field for the number of days, which is at most in the text.
- National holidays are easy to obtain. State, city and court holidays, recess and suspensions are not covered by any source checked.
- An article argues that [Resolution 569/2024](https://www.migalhas.com.br/depeso/438582/a-invalidade-da-resolucao-56924-e-seus-impactos-na-contagem-de-prazos) conflicts with federal law. Have a lawyer validate the rule before building it.

## Feature ideas

**First version**
1. Publications inbox: daily search by OAB; unread, read and handled states; filters.
2. Automatic link to the Processo by CNJ number, with a "Publicações" tab and a review list for unmatched items.
3. Automatic Movimentações, marked as coming from DJEN.
4. Unread count in the Dashboard's "Precisa de atenção".

**Second version**
5. Deadline suggestions with lawyer confirmation, and a calendar.
6. Notifications: daily email summary and deadline reminders.
7. Detection of new cases from "Lista de distribuição", opening Novo Processo pre-filled.
8. Suggested CNJ numbers for "Processos sem número CNJ", by party name, with confirmation.

**Extras**
9. Official certificate PDF.
10. Import of past publications.
11. Assigning publications to an assistente.
12. AI summary (paid, and needs an LGPD review because case data goes to a provider).
13. PDF reports by period, lawyer or Cliente.

**DJEN can't provide:** every case movement, case files, petition filing, an official status, or STF publications. Content of sealed cases may be limited.

## Impact on our code

**Already there**
- `Processo.numero_processo` in CNJ format, but optional (`apps/api/src/models/processo.py`).
- `User.oab_numero` and `User.oab_uf` (`apps/api/src/models/auth.py`).
- `httpx` in the API requirements.

**Gaps**

| Gap | Why it matters |
|---|---|
| No scheduled job or worker | The daily search needs one |
| No Publicação entity | Needs `hash` or `id` as a unique key, read state and cancellation |
| `MovimentoProcessual` has no origin or external ID | Can't mark DJEN items or prevent duplicates |
| `descricao` holds 2,000 characters, `tipo` 50 | Many publications are longer; keep the full text in the Publicação |
| One OAB per user | Supplementary registrations need several |
| `Rito` has no Sumaríssimo | Common in labour cases |
| `TRANSITION_ALLOWED` (`apps/api/src/services/processo.py`) | Em Andamento can't go straight to Arquivado, and Arquivado can't reopen. A "Baixa Definitiva" suggestion must respect this or the rule must change |

**Tenant isolation (ADR-0008):** an OAB search returns all of a lawyer's cases, and a lawyer may belong to several Escritórios. Unmatched publications must not be shown to the wrong Escritório.

**LGPD:** publications contain names and case content. Consider encryption, retention and masking. `middleware/lgpd_audit.py` logs a fixed list of paths, so any new route must be added.

## Open questions

1. Which courts hold most of the cases?
2. Is the system only for our own office, or will it be sold? This decides whether DataJud is usable.
3. Is a publication a new entity, a type of Movimentação, or both? This needs a glossary entry and probably an ADR.
4. Who sees unmatched publications when a lawyer has more than one Escritório?
5. Should every publication create a Movimentação, or only some types?
6. How long should publications be kept?
7. Which channel for notifications?

## Where to continue

1. Answer questions 1–5.
2. Try the real lawyers' OABs for a few weeks and compare with how the office tracks publications today, to confirm nothing is missed.
3. Write the spec for the first version in `docs/specs/`.
