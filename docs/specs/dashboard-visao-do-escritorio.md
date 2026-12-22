# Spec: Dashboard — what needs attention first, then an overview of the Escritório

> **Status:** `ready-for-agent`
> **Area:** full stack: a new aggregated endpoint `GET /painel`, two new filters on `GET /processos` and `GET /reports/processos`, the Dashboard screen (`/dashboard`) and the Processos list (`/processos`).
> **Builds on:** ADR-0008 (Escritório as tenant, active Escritório via `escritorio_id`), ADR-0007 (RBAC: `assistente` never sees `valorCausa`), ADR-0011 (UI building blocks, theme tokens), ADR-0012 (list state in the URL, server pagination), LGPD access log (`logs_acesso`), `docs/specs/filtros-instantaneos-nas-listas.md` (instant filters), `docs/specs/registrar-movimento-tipo-por-status.md` (Registrar Movimentação modal).

## Problem Statement

The Dashboard is the first screen after login and after every Escritório switch, but it tells the user almost nothing they can act on. Today it shows four plain counts (Processos, Clientes, Reclamados, Movimentações) and the five most recently registered Processos.

- **Nothing points at work to do.** A Processo that has had no Movimentação for months looks exactly like one that moved yesterday. Lawyers find forgotten cases only by scrolling the Processos list and opening each one.
- **Missing data stays hidden.** Processos registered without a número CNJ (allowed, since the number can come later) are never brought back to anyone's attention, so they can stay without a number for good.
- **The numbers lead nowhere.** The count cards are not links. To see "the Processos em andamento" or "the Trabalhista ones" the user has to go to the list and rebuild the filter by hand. For status they can't, because the list has no Status filter.
- **No sense of the Escritório as a whole.** There is no breakdown by StatusProcesso or Área, no trend of new Processos over time, and no total value at stake, which are the first things a partner looks for.
- **"Processos Recentes" repeats the Processos list.** It shows the five newest records, which the Processos list already shows newest-first, and it says nothing about what is happening on them.
- **It is slow to build.** The page makes five separate list requests to show four numbers and five rows. Each of those requests also writes an LGPD access-log row.

## Solution

The Dashboard is reorganized around one question: **"what needs me, and how is the Escritório doing?"**. Following common dashboard practice, items that need action come first, every number links to the list behind it, and charts are few and simple.

From top to bottom:

1. **Heading and shortcuts.** An `h1` "Dashboard" and three buttons: **Novo Processo**, **Novo Cliente**, **Novo Reclamado**. Each opens the existing creation modal on its list (the `?novo=1` behaviour `/processos/novo`, `/clientes/novo` and `/reclamados/novo` already have).
2. **Precisa de atenção** (needs attention):
   - **Processos parados.** The number of **Processos ativos** whose last Movimentação (or, if there is none, the date the Processo was registered) is **30 days or more** in the past. Below it, up to **10** of them, the longest-stalled first. Each row shows the número CNJ (or "Sem número"), Cliente × Reclamado names, StatusProcesso badge, the date of the last Movimentação (or "Nenhuma movimentação") and "há N dias". The row links to the Processo. A **Registrar movimentação** button opens the existing Registrar Movimentação modal for that Processo. When the modal saves, the Dashboard reloads and the Processo leaves the list. When nothing is stalled the block says "Nenhum processo parado há 30 dias ou mais."
   - **Processos sem número CNJ.** How many Processos have no número CNJ. The block links to the Processos list filtered by **Sem número CNJ**. When the count is zero the block says "Todos os processos têm número CNJ."
3. **Atividade recente**: **Últimas movimentações**, the 10 most recent Movimentações of the Escritório. Each shows its date, Tipo, the número CNJ of its Processo (or "Sem número") and the status change when there is one ("Cadastrado → Em Andamento"). Each links to its Processo. A "Ver todas" link opens the Movimentações tab (`/movimentacoes`).
4. **Visão geral** (overview):
   - **The four totals** (Processos, Clientes, Reclamados, Movimentações), kept as a compact row and now clickable: they open `/processos`, `/clientes`, `/reclamados` and `/movimentacoes`.
   - **Processos por status.** One count per StatusProcesso (Cadastrado, Em Andamento, Concluído, Arquivado), with the same badge colours as the Processos list. Each count opens the Processos list filtered by that status.
   - **Valor total em causa.** The sum of `valorCausa` of the Processos ativos, in reais (R$). **Hidden for `assistente`**, who never sees `valorCausa`.
   - **Processos ativos por Área.** A small horizontal bar chart with one bar per Área, including Áreas with zero. Each bar opens the Processos list filtered by that Área and by Status **Ativos**, so the list shows the same number as the bar.
   - **Novos processos por mês.** A column chart of the last **12 months** (the current month included), counting Processos by their **data de autuação**. Processos without a data de autuação are not counted, and a note under the chart says so. Each month opens the Processos list filtered by Data de autuação from the first to the last day of that month.
5. The old **"Processos Recentes"** list is **removed**.

**Processos list, two new filters** (needed for the Dashboard links, useful on their own):

- **Status**: Todos (default), **Ativos**, Cadastrado, Em Andamento, Concluído, Arquivado.
- **Sem número CNJ**: a checkbox that keeps only Processos without a número CNJ.

Both behave like the list's other filters: they apply instantly, live in the page URL, go back to page 1, are cleared by "Limpar filtros", and are carried into the filtered PDF ("Gerar PDF"), whose filter line mentions them.

**New domain terms** (added to `judis-advocacia/GLOSSARY.md`):

- **Processo ativo**: a Processo whose StatusProcesso is **Cadastrado** or **Em Andamento**. Concluído and Arquivado Processos are not ativos.
- **Processo parado**: a Processo ativo whose last Movimentação (by `dataMovimento`), or the date it was registered if it has none, is 30 days or more before today.

The page loads with **one request** (`GET /painel`) instead of five.

## User Stories

1. As an advogado, I want the Dashboard to show me first which Processos need attention, so that I start my day with the cases that need action rather than with totals.
2. As an advogado, I want to see how many Processos ativos have had no Movimentação for 30 days or more, so that I know how much forgotten work there is.
3. As an advogado, I want the stalled Processos listed with the longest-stalled first, so that I deal with the oldest neglect first.
4. As an advogado, I want each stalled Processo to show the número CNJ, Cliente and Reclamado names, so that I recognise the case without opening it.
5. As an advogado, I want each stalled Processo to show the date of its last Movimentação and how many days ago that was, so that I see how serious the delay is.
6. As an advogado, I want a stalled Processo that never had a Movimentação to count from the day it was registered and say "Nenhuma movimentação", so that new cases that were never worked on also show up.
7. As an advogado, I want to open a stalled Processo from the Dashboard, so that I can review it in one click.
8. As an advogado, I want to register a Movimentação for a stalled Processo straight from the Dashboard, so that I don't have to open the Processo first.
9. As an advogado, I want a Processo to leave the stalled list as soon as I register a Movimentação for it, so that the list reflects what is still pending.
10. As an advogado, I want Concluído and Arquivado Processos never to appear as stalled, so that finished cases don't create false alarms.
11. As an assistente, I want to see the stalled Processos and register Movimentações for them too, so that I can help keep cases moving.
12. As an assistente, I want the Registrar Movimentação modal opened from the Dashboard to offer the same Tipos as on the Processo page, so that my permissions are the same everywhere.
13. As a user, I want a calm message when nothing is stalled, so that I know the block is empty because all is fine, not because it failed.
14. As an advogado, I want to see how many Processos have no número CNJ, so that missing numbers get filled in.
15. As an advogado, I want to open the Processos list filtered to those without a número CNJ, so that I can fix them one by one.
16. As a user, I want the "sem número CNJ" block to say that all Processos have a number when the count is zero, so that I know there is nothing to do.
17. As an advogado, I want to see the latest Movimentações of the whole Escritório, so that I know what happened recently across all cases.
18. As an advogado, I want each recent Movimentação to show its date, Tipo, the Processo's número CNJ and the status change, so that I understand it without opening anything.
19. As an advogado, I want to open the Processo of a recent Movimentação, so that I can see its context.
20. As an advogado, I want a "Ver todas" link to the Movimentações tab, so that I can go beyond the last 10.
21. As a user, I want the shortcuts Novo Processo, Novo Cliente and Novo Reclamado on the Dashboard, so that I can start the most common tasks from the first screen.
22. As a user, I want each shortcut to open the same creation modal the list uses, so that creating works exactly the same everywhere.
23. As a user, I want the four totals (Processos, Clientes, Reclamados, Movimentações) to stay on the Dashboard, so that I still see the size of the Escritório at a glance.
24. As a user, I want each total to open its list, so that a number is always a way into the data behind it.
25. As an advogado, I want to see how many Processos are in each StatusProcesso, so that I know the shape of the caseload.
26. As an advogado, I want to click a status count and land on the Processos list filtered by that status, so that I see exactly those Processos.
27. As a user, I want the status counts to use the same colours as the status badges in the Processos list, so that the meaning carries over.
28. As an advogado, I want to see the total valor da causa of the Processos ativos, so that I know how much is at stake in the Escritório.
29. As an assistente, I want the valor total em causa block not to be shown to me, so that the rule that assistentes never see `valorCausa` holds on the Dashboard too.
30. As an assistente, I want the API never to send me the valor total em causa, so that hiding it is not just cosmetic.
31. As an advogado, I want a chart of Processos ativos per Área, so that I see which areas carry the work.
32. As an advogado, I want every Área in the chart, even with zero Processos, so that the chart has the same shape in every Escritório and month.
33. As an advogado, I want to click an Área bar and land on the Processos list filtered by that Área and Status Ativos, so that the list matches the number on the bar.
34. As a partner, I want a chart of new Processos per month over the last 12 months, by data de autuação, so that I see whether intake is growing or shrinking.
35. As a partner, I want months with no new Processos to show as zero, so that gaps are visible instead of skipped.
36. As a partner, I want to know that Processos without a data de autuação are not in the monthly chart, so that I don't misread the total.
37. As a partner, I want to click a month and land on the Processos list filtered by that month's data de autuação, so that I see which Processos came in.
38. As an advogado, I want a Status filter on the Processos list (Todos, Ativos, Cadastrado, Em Andamento, Concluído, Arquivado), so that I can narrow the list by situation even without the Dashboard.
39. As an advogado, I want a "Sem número CNJ" filter on the Processos list, so that I can find Processos still missing their number.
40. As a user, I want the new filters to apply instantly, live in the URL and be cleared by "Limpar filtros", like the other filters, so that the list behaves the same as before.
41. As an advogado, I want "Gerar PDF" on the Processos list to respect the Status and Sem número CNJ filters and print them in its filter line, so that the printed report matches the screen.
42. As a user, I want everything on the Dashboard to belong to the Escritório selected in the sidebar, so that I never see another Escritório's data.
43. As a user, I want the Dashboard to reload with the new Escritório's data when I switch Escritório, so that numbers never mix.
44. As a user, I want links from the Dashboard to keep the active Escritório, also when opened in a new tab, so that I land on the same Escritório's data.
45. As a user in an Escritório with no data yet, I want a welcome state with the shortcuts to create the first Cliente and Processo, so that I know where to begin.
46. As a user, I want the Dashboard to show a loading placeholder in each block while it loads, so that the layout does not jump.
47. As a user, I want a clear error message with a "Tentar novamente" button if the Dashboard fails to load, so that a temporary failure doesn't leave an empty page.
48. As a user, I want the Dashboard to load in a single request, so that it opens fast.
49. As a keyboard or screen-reader user, I want every count, bar and month to be a real link with a readable name (e.g. "Trabalhista: 12 processos ativos"), so that charts are usable without a mouse or sight.
50. As a user on a narrow screen, I want the blocks to stack in a single column in the same order, so that "needs attention" stays first.
51. As the encarregado de dados (LGPD), I want each Dashboard load to write an access-log row like the other domain reads, so that access to Cliente names and Processo data stays traceable.
52. As the encarregado de dados, I want the Dashboard never to show or return CPF, CNPJ or other Dados Sensíveis, so that its exposure stays minimal.
53. As a global admin without a Vínculo in the active Escritório, I want the Dashboard request to be refused like any other business route, so that tenant isolation holds.

## Implementation Decisions

### Backend — `GET /painel`

- New route `GET /painel`, guarded by `require_vinculo()` like the other business routes. It reads only the **active Escritório** (`user["escritorio_id"]`) and returns 403 without one. It is named `/painel`, not `/dashboard`, so it never shares a path with the SPA route `/dashboard`.
- All figures are computed in the database layer (aggregate queries: counts, sums, group-bys), never by loading whole lists into Python. The route calls new data-access functions in the centralized data module, following the existing `list_*`/`*_to_dict` style.
- "Today" is the current date in the America/Sao_Paulo time zone. "Last 12 months" is the current month and the 11 before it.
- Response contract (key names in Portuguese, as in the other endpoints):

  ```jsonc
  {
    "status": "ok",
    "totais": { "processos": 0, "clientes": 0, "reclamados": 0, "movimentos": 0 },
    "por_status": { "Cadastrado": 0, "Em Andamento": 0, "Concluido": 0, "Arquivado": 0 },
    "por_area": [ { "area": "Trabalhista", "total": 0 } /* every Área, enum order, Processos ativos only */ ],
    "novos_por_mes": [ { "mes": "2026-01", "total": 0 } /* 12 items, oldest first, by data_autua */ ],
    "sem_numero": 0,                       // all statuses; numero_processo null, empty or blank
    "parados": {
      "dias": 30,
      "total": 0,
      "processos": [                       // at most 10, longest-stalled first, then processo_id
        { "processo_id": "…", "numero_processo": null, "status": "Em Andamento",
          "nome_cliente": "…", "nome_reclamado": "…",
          "ultima_movimentacao": "2026-10-01",   // null when it never had one
          "referencia": "2026-10-01",            // ultima_movimentacao, or the created_at date
          "dias_parado": 82 }
      ]
    },
    "ultimas_movimentacoes": [             // at most 10, data_movimento desc, created_at desc
      { "movimento_id": "…", "processo_id": "…", "numero_processo": null,
        "data_movimento": "2026-12-20", "tipo": "…",
        "status_anterior": null, "status_novo": null }
    ],
    "valor_ativo": "0.00"                  // decimal string; key ABSENT for assistente
  }
  ```

- `por_status` always has the four keys and `por_area` always lists all five Áreas, with zero where there is nothing.
- `parados` covers only Processos ativos whose `referencia` is 30 or more days before today. `ultima_movimentacao` is the latest `data_movimento` of the Processo. `referencia` falls back to the date part of `created_at` when there are no Movimentações. Part names use the same rule as the Processos list (`nome_cliente`/`nome_reclamado`, empty for a part missing or from another Escritório).
- `valor_ativo` is the sum of `valor_causa` over Processos ativos. For `assistente` the key is **left out** of the response, the same way the Processos list removes `valor_causa`.
- The response never contains CPF, CNPJ, RG, CTPS, PIS/PASEP or `observacao`.
- **LGPD audit:** `/painel` is added to the paths the access-log middleware tracks, so each load writes one metadata-only `logs_acesso` row with the active Escritório.

### Backend — Processos filters

- The shared, already-validated Processos filters (used by `GET /processos` and `GET /reports/processos`) gain:
  - `status`: one of the four StatusProcesso values or `ativos` (Cadastrado + Em Andamento). Any other value is rejected with 422 and a Portuguese message, as invalid Área/Rito values already are.
  - `sem_numero`: boolean. When true, only Processos whose `numero_processo` is null, empty or blank.
- `list_processos` already accepts a `status` argument. It is extended to accept the "ativos" set and the "sem número" condition, so the list, the total and the PDF all use the same filter.
- The filtered PDF's filter line ("linha de filtros") names the new filters, e.g. "Status: Ativos" and "Sem número CNJ", in the same format as Área/Rito/período.

### Frontend — Dashboard

- The Dashboard makes a single TanStack Query request to `/painel` through `apiFetch` (which adds `escritorio_id`), keyed by the active Escritório. The query cache is already cleared on Escritório switch. `/painel` is added to the dev proxy table so `dev-proxy.test.ts` keeps passing.
- Sections and order: heading + shortcuts → **Precisa de atenção** (Processos parados, Processos sem número CNJ) → **Atividade recente** (Últimas movimentações) → **Visão geral** (totals row, Processos por status, Valor total em causa, Processos ativos por Área, Novos processos por mês). Each section has an `h2`. On small screens everything stacks in this order.
- Every link uses `useOfficeLink()` so it keeps the Escritório. Drill-down targets:
  - totals → `/processos`, `/clientes`, `/reclamados`, `/movimentacoes`;
  - status count → `/processos?status=<StatusProcesso>`;
  - Área bar → `/processos?area=<Área>&status=ativos`;
  - month → `/processos?data_autuacao_de=<first day>&data_autuacao_ate=<last day>`;
  - sem número CNJ → `/processos?sem_numero=true`;
  - stalled row and recent Movimentação → `/processos/<id>`;
  - shortcuts → `/processos/novo`, `/clientes/novo`, `/reclamados/novo` (existing redirects to `?novo=1`).
- The "Registrar movimentação" action reuses the existing Registrar Movimentação modal with the row's `processo_id` and `status`. `podeArquivar` follows the same rule as on the Processo page (advogado or admin). When the modal closes after saving, the `/painel` query is invalidated.
- The Valor total em causa block renders only when `valor_ativo` is present in the response. The frontend does not check the role for it.
- Charts use Recharts (already a dependency), theme tokens only (no hex or raw palette classes), one colour per chart (not one per bar), and value labels on the bars, so the chart can be read without hovering. Each bar or column is also exposed as a link with an accessible name (e.g. "Trabalhista: 12 processos ativos", "dezembro de 2026: 3 processos"). Status labels and badge tones come from the existing Processo status mapping.
- Money is formatted as BRL and dates as dd/mm/aaaa with the existing formatters.
- States: one skeleton per block while loading; on error a single message with "Tentar novamente" (refetch); when `totais` are all zero, an empty state "Ainda não há registros neste escritório." with the three shortcuts instead of the empty blocks.
- The "Processos Recentes" list and its extra `/processos?limit=5` request are removed, along with the four `limit=0` count requests.

### Frontend — Processos list

- New filter fields: a **Status** select (Todos, Ativos, Cadastrado, Em Andamento, Concluído, Arquivado) and a **Sem número CNJ** checkbox, from the `fields/` module inside the existing filter form. They become part of the list's filter set, so they are kept in the URL, sent to `GET /processos`, carried into "Gerar PDF" and reset by "Limpar filtros", like the existing filters.

### Domain docs

- `judis-advocacia/GLOSSARY.md` gains **Processo ativo** and **Processo parado** as defined above. No ADR is needed: neither term changes the model, they only name a rule.

## Testing Decisions

- **Good tests here exercise external behaviour only.** Backend: HTTP requests against the app with the in-memory SQLite fixture, asserting on the JSON or PDF text. Frontend: render the screen with a mocked `fetch` and assert on what the user sees and which URLs are requested or linked. No assertions on SQL, query keys, component internals or Recharts internals.
- **Seams (agreed):**
  1. **`GET /painel` over HTTP** (new endpoint, one test file in the style of the `test_api_*` files, with the `current_user` override from `_auth_stub.py` to switch role and Escritório). Cover:
     - totals, `por_status` and `por_area` with zeros;
     - Área counting only Processos ativos;
     - `novos_por_mes`: 12 months, current one last, Processos without data de autuação and data outside the window not counted;
     - `sem_numero` treating null, empty and blank alike;
     - `parados`: the 30-day boundary (29 days not stalled, 30 stalled), fallback to the registration date, Concluído/Arquivado excluded, ordering, the 10-row cap with the full `total`;
     - `ultimas_movimentacoes`: order and 10-row cap;
     - `valor_ativo` present for advogado and absent for assistente;
     - tenant isolation: data from another Escritório never counted;
     - 403 without an active Escritório (including a global admin without a Vínculo);
     - one `logs_acesso` row per request;
     - no CPF/CNPJ anywhere in the body.
     "Today" must be controllable in the tests (inject or freeze the date) so the boundaries are deterministic.
  2. **`GET /processos` and `GET /reports/processos` over HTTP** for the new filters: each StatusProcesso, `ativos`, an invalid status (422), `sem_numero=true`, combinations with existing filters, correct `total`, and the PDF filter line. Prior art: `test_api_processos_filtro_id_cliente.py`, `test_api_processos_filtro_nome.py`, `test_api_relatorio_processos.py`.
  3. **Dashboard screen** with a mocked `fetch` (prior art: the current Dashboard test). Cover:
     - exactly one request, to `/painel`;
     - each block rendering its data;
     - every drill-down `href` (status, Área with `status=ativos`, month date range, sem número, totals, rows);
     - the Valor block hidden when `valor_ativo` is absent;
     - empty, loading and error/retry states;
     - "Registrar movimentação" opening the modal and the Dashboard refetching after a save.
  4. **Processos list** with a mocked `fetch` (prior art: `ProcessoList.test.tsx`): choosing Status / ticking Sem número CNJ updates the URL and the request, a URL with `?status=ativos&area=…` pre-fills the fields, "Limpar filtros" clears them, and "Gerar PDF" carries them.
- `dev-proxy.test.ts` must stay green with `/painel` added to the proxy table.

## Out of Scope

- Deadlines (prazos), hearings (audiências), tasks, calendars, alerts by e-mail or push: the domain has none of these yet.
- Billing, hours, fees received, or any financial figure beyond the sum of `valorCausa`.
- Per-user views ("my Processos"): Processos have no responsible lawyer yet, so everything is per Escritório.
- A configurable stall threshold (per user or per Escritório); 30 days is fixed. A "see all stalled Processos" list or a "parado" filter on the Processos list.
- Letting users choose, hide or rearrange Dashboard blocks, and other date ranges for the monthly chart.
- A global "Registrar Movimentação" shortcut with a Processo picker.
- Admin-wide dashboards across several Escritórios, and audit/LGPD statistics on the Dashboard.
- Real-time updates. The Dashboard refreshes on load, on Escritório switch, after registering a Movimentação from it, and when the query goes stale.
- Caching or materialized aggregates. Plain aggregate queries are enough at the expected volume.

## Further Notes

- Research behind the layout (vendor guidance, treat as heuristics): items that need action and exceptions beat raw totals; the most important item goes top-left; every number should lead to the list behind it; few charts and few colours. Legal practice tools (Clio, Smokeball, Thomson Reuters Legal Tracker, Dashboard Legal) commonly show matters by status and practice area, new matters over time and an activity timeline. Billing and hours were left out because this domain has no such data.
  - https://www.thoughtspot.com/data-trends/dashboard/operational-dashboard
  - https://www.domo.com/learn/article/dashboard-design-examples-best-practices
  - https://insightsoftware.com/blog/best-practices-for-designing-and-building-a-great-kpi-dashboard/
  - https://www.clio.com/blog/clio-this-month-firm-dashboard/
  - https://community.smokeball.com/product-updates/introducing-the-all-new-smokeball-dashboard-95
  - https://www.thomsonreuters.com/en-us/help/legal-tracker/company/dashboards/firm-dashboard
- Imported data: Processos brought in from the old Access database with no Movimentações will all show as stalled from their registration date. This is intended, because nobody has recorded anything on them in the system. The monthly chart uses data de autuação precisely so that a bulk import doesn't pile up in one month.
- Status values in URLs and in the API use the StatusProcesso values as the API sends them (`Cadastrado`, `Em Andamento`, `Concluido`, `Arquivado`) plus `ativos`. The screen shows them with the existing labels ("Concluído"…).
