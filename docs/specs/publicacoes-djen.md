# Spec: Publicações from the DJEN

> **Status:** `ready-for-agent`
> **Area:** backend (new worker, DJEN search, `/publicacoes` routes, `/painel`, `/processos`, `/movimentos`, `PUT /users/{id}/oabs`, new Alembic migrations, a new Docker Compose service) and frontend (new Publicações list and page, Processo detail, Movimentações, Dashboard, sidebar, Usuários).
> **Builds on:** `docs/specs/usuarios-e-escritorios-do-admin.md`. Only the OAB editing depends on it: that part must be built after it, so that an admin edits the OABs of their own people only. Everything else can be built before or in parallel.
> **Decisions:** ADR-0015 (search by OAB, registered Processos only, Publicação as an entity), ADR-0016 (one separate worker, 30-day window), ADR-0017 (text neither encrypted nor masked), ADR-0008 (Escritório as tenant), ADR-0012 (server pagination).
> **Vocabulary:** `judis-advocacia/GLOSSARY.md` §6.2.4 (Publicação, Lida, Tratada, Pendente, Publicação cancelada, Histórico, Movimentação do DJEN, Data de disponibilização).
> **Research:** `docs/research/integracao-djen-e-tribunais.md`. It is a note, not a source of decisions. Where it differs from this spec, this spec wins.

## Problem Statement

The courts publish what happens in a case in the DJEN, and those publications start deadlines. Today someone in the office opens the court sites by hand to see if anything came out. It is slow, it depends on that person remembering, and nobody can tell afterwards whether a publication was seen or dealt with. A missed publication can mean a missed deadline. Whatever is found must also be typed into the system by hand as a Movimentação.

## Solution

Every morning the system searches the DJEN for the OABs of the Escritório's advogados and keeps the publications of the Processos registered in the system.

- **Publicações** is a new screen, one click away in the sidebar, with everything the office still has to deal with. Each person sees what is new to them (**não lida**), and the office shares what is already dealt with (**tratada**).
- Each Publicação is attached to its Processo, which gains a Publicações tab. It also creates a Movimentação on the timeline by itself.
- The Dashboard shows how many Publicações are pending, under "Precisa de atenção".
- When the search fails, everyone sees it. The system never looks up to date when it isn't.

Publications of cases that aren't registered are never kept, shown or counted.

## User Stories

**Inbox**

1. As an advogado, I want the publications of my registered Processos to arrive by themselves every morning, so that nobody has to open the court sites one by one.
2. As an assistente, I want to open one screen with everything still pending in the office, so that I can organise the day.
3. As any member of the Escritório, I want to see the Publicações of the whole office, so that a colleague's absence doesn't hide a deadline.
4. As an advogado, I want a "Minhas" filter with only the Publicações that name one of my OABs, so that I can focus on my own cases.
5. As a user, I want the ones I haven't opened in bold, so that I notice what is new to me even if a colleague already read it.
6. As a user, I want to filter by situação, não lidas, tipo, tribunal and period, so that I can find a Publicação quickly.
7. As a user, I want to search by case number or by words of the text, so that I can find a Publicação I only remember in part.
8. As a user, I want the newest first, so that I see today's before older ones.
9. As a user, I want the filters kept in the page address, so that Back, reload and shared links work as in the other lists.
10. As a user, I want a Publicação to open on its own page, so that I can read long texts comfortably and send the link to a colleague.
11. As a user, I want the text clean and with paragraphs, whichever court it came from, so that I can read it without stray codes.
12. As a user, I want a link to the court's page, so that I can see the original when the text lost a table.
13. As a user, I want to go straight to the next pending one, so that I can work through the morning's list without returning to it.
14. As a user, I want to see the tribunal, órgão, tipo, date, recipients and advogados, so that I know what it is about before reading.

**Lida and tratada**

15. As a user, I want a Publicação to become lida for me when I open it, so that I don't mark it by hand.
16. As a member, I want to mark a Publicação as tratada with an optional note, so that the office knows it was dealt with and how.
17. As a member, I want to see who marked it and when, so that I know whom to ask.
18. As a member, I want to undo tratada, so that a mistake doesn't hide a deadline.
19. As a member, I want to mark several at once, or all the filtered ones, so that the first day's 30 days of items don't take hours.
20. As a member, I want the bulk action to show how many items it will change before it does, so that I don't clear the list by accident.

**Processo and Movimentações**

21. As a user, I want a Publicações tab on the Processo, so that I can see everything published about that case.
22. As a user, I want each new Publicação to add a Movimentação by itself, so that the timeline is complete without typing.
23. As a user, I want DJEN Movimentações to be marked and to link to the text, so that I can tell them from the ones we typed.
24. As an advogado, I want a Publicação never to change the Processo's status, so that only people decide that.
25. As a user, I want a Processo that received a Publicação to leave "Processos parados", so that the alert shows only cases where nothing happens.
26. As a user registering a Processo with its number, I want all its past Publicações to be fetched, so that I start with the case's history.
27. As a user filling in the missing number of an existing Processo, I want the same, so that it behaves like a new one.
28. As a user, I want Publicações older than 30 days to arrive as Histórico, already tratadas, so that old items don't ask for attention.
29. As a user, I want to see that the history is still being fetched, or failed, so that I don't believe a Processo has none.
30. As a user correcting a wrong number, I want a warning with how many Publicações will be removed, so that I know what I lose.
31. As an advogado with two Clientes in one lawsuit, I want both Processos to receive the Publicação, so that both timelines are complete.
32. As an advogado deleting a Processo, I want its Publicações deleted too, so that no case content is left behind.

**Cancelled publications**

33. As a user, I want a cancelled Publicação to stay visible with its reason and original text, so that I understand what changed.
34. As a user, I want a cancelled Publicação that was tratada to become pending again and unread for everyone, so that someone notices the deadline may no longer exist.

**Search status and failures**

35. As a user, I want to see when the last search finished, so that I know whether the list is up to date.
36. As a user, I want a clear warning on the Dashboard and on Publicações when the search hasn't worked, saying since when, so that I check the DJEN by hand.
37. As a user, I want the warning even when the search program itself is stopped, so that silence never looks like "nothing came out".
38. As a user, I want the warning to name the advogados whose search failed, so that I know what to check.
39. As a member, I want a "Buscar agora" button, so that I don't wait for the next morning after a failure.
40. As a member, I want to be told how long to wait when a search was just requested, so that I understand why the button refuses.
41. As a user of an office where no advogado has an OAB, I want to be told the search can't run, so that I don't wait for publications that will never come.
42. As a user, I want a permanent note saying what the search doesn't cover, so that I keep checking the court sites when needed.

**Dashboard and sidebar**

43. As a user, I want the pending count on the Dashboard, with how many I haven't opened, so that I see at once whether there is something to do.
44. As a user, I want each number to open the list already filtered, so that I get there in one click.
45. As a user, I want the pending count beside the sidebar item, so that I see it from any screen.

**OABs**

46. As an admin, I want to add, correct and remove a user's OABs, so that a typing mistake doesn't stop their publications.
47. As an admin, I want to register OABs from other states, so that an advogado's cases there are found too.
48. As an admin, I want to choose which OAB is the main one, so that Procuração and Contrato keep printing the right one.
49. As an admin, I want a new OAB searched right away, so that I don't wait for the next morning to see it work.
50. As an admin removing or deactivating an advogado, I want a warning that cases found only through their OAB will stop receiving Publicações, so that I can arrange a replacement.

**Isolation, privacy and operation**

51. As the person responsible for an Escritório, I want no other Escritório to see our Publicações, so that our Clientes stay private.
52. As an advogado with two Escritórios, I want each Publicação to appear only where its Processo is registered, so that the offices don't mix.
53. As an admin, I want access to Publicações in the audit log, so that it follows the same LGPD rule as the other case data.
54. As an operator, I want the search to respect the DJEN's request limit, so that our address isn't blocked.
55. As an operator, I want restarting the server or the search program never to lose or duplicate a Publicação, so that updates are safe.
56. As an operator, I want development machines not to call the real DJEN unless told to, so that test data isn't sent there.
57. As a keyboard or screen-reader user, I want unread, tratada and cancelada to be told in text and not only by colour or weight, so that I can use the list.

## Implementation Decisions

### Domain rules

- A Publicação belongs to exactly one Processo, and through it to one Escritório. It has no Escritório of its own that could disagree with the Processo's.
- **Pendente** means not tratada. **Não lida** counts and filters consider only pending Publicações that the user hasn't opened. So items a colleague dealt with, and everything from before a new member joined and already tratado, don't show up as unread.
- A Publicação never changes `StatusProcesso`.
- **Histórico**: `data_disponibilizacao` more than 30 days before the day of the import. It arrives tratada without an author, isn't unread and creates no Movimentação.
- "Today" is always the one from `domain/calendario` (America/Sao_Paulo).

### Data model (new Alembic migrations, idempotent like the existing ones)

- **`publicacoes`**: Processo; DJEN id and hash; data de disponibilização; tribunal; órgão; tipo; tipo de documento; classe; meio; link; original text as received; clean text; recipients (name and polo) and advogados (name, OAB, UF); a searchable normalised form of the advogados' OABs, for "Minhas"; cancelled at, and reason; tratada at, by whom, and note; Histórico flag; created and updated.
  - **Unique: Processo + DJEN id.** This is what makes repeating a search harmless.
  - Indexed for the list: Processo, data de disponibilização, tratada.
- **`publicacao_leituras`**: Publicação, user, read at. Unique per Publicação and user.
- **`oabs_suplementares`**: user, number, UF. Unique per user, number and UF. The main OAB stays in the user's existing columns, so Procuração, Contrato and the "advogado needs an OAB" rule don't change.
- **`buscas_djen`**: the queue and the record of searches. Kind (`oab` or `processo`); what to search; origin (automatic, "Buscar agora", new OAB, new number); the Escritório that asked, when there is one; status (`pendente`, `em_andamento`, `concluida`, `falhou`); attempts; next attempt at; a short technical error; created, started and finished.
- **`movimentos_processuais`** gains an optional `publicacao_id`, unique. Empty means typed by hand.
- The new models must be registered wherever `init_db()` and `drop_db()` list the models, and the existing migration tests must keep passing.

### Which OABs are searched

- The main and extra OABs of every **active** user with at least one `advogado` Vínculo. The papel that counts is the Vínculo's, not the user's global role, so an admin linked as advogado is included.
- An OAB is searched once per run even if several users have it.
- **Normal form:** digits without dots and leading zeros, plus the optional letter ("12345", "12345-A"). DJEN treats "12345" and "12345-A" as different registrations, so the letter is never dropped. An OAB with a letter is searched as "12345-A" and as "12345A", because courts write both.
- An existing main OAB that can't be put in this form isn't searched and appears in the search status as invalid. It isn't silently skipped.

### Matching

- A result is compared by the 20 digits of its number with the Processos of the Escritórios where the users of that OAB have an `advogado` Vínculo. All statuses count.
- Every Processo that matches gets its own Publicação, including two Processos with the same number in one Escritório.
- Results that match nothing are dropped in memory. They are not saved, counted, or written to any log.

### Saving a result

- **New:** save it, turn the text into clean text, and create its Movimentação (unless Histórico) in the same commit. The Movimentação has `data_movimento` = data de disponibilização, `tipo` = tipo da Publicação, a short `descricao` with órgão and tipo de documento, and no status. It never copies the text (ADR-0017).
- **Already saved, not cancelled:** nothing changes.
- **Already saved, now cancelled:** record when and why, keep the original text, undo tratada (author, date and note), and delete the reads. This happens once: a later search that sees the same cancellation changes nothing, so an item marked tratada after the cancellation stays tratada.
- **Cancelled before we ever saved it:** save it as cancelada and already tratada, without a Movimentação. There is no deadline and no original text to show.
- **A saved Publicação missing from a later result** is not treated as cancelled.

### Clean text

- The original is always kept. The clean text is produced once, when saving: tags removed, scripts and styles dropped with their content, entities decoded, paragraph and line breaks kept, repeated blank space collapsed. Table cells are separated so that words don't run together.
- The API returns only the clean text, and the frontend shows it as plain text. No screen may render court HTML.
- The link to the court is shown only when it is `http` or `https`, and opens in a new tab without passing the referrer.

### Worker (ADR-0016)

- A new process with the same code and image as the API, and a new Compose service that starts after the API is healthy, so migrations have already run.
- It is the only component that talks to the DJEN. The API only adds rows to `buscas_djen`.
- Only one may work at a time: it takes a Postgres advisory lock, and a second copy waits.
- Each cycle:
  1. If it is 05:00 or later and today's automatic searches don't exist yet, create one per OAB. A server that was off at 05:00 therefore catches up when it starts.
  2. Take the next search whose time has come. "Buscar agora", new OABs and new numbers go before automatic ones.
  3. Run it and record the result.
- Searches found `em_andamento` when the worker starts were interrupted, and go back to `pendente`.
- **By OAB:** from 30 days ago until today. **By number:** no dates, all of the case's history.
- **Paging:** 100 per page, until a page comes back with fewer than 100. `count` is not trusted. Each page is saved as it arrives, and the search is `concluida` only when every page was read.
- **Pace:** at least 3 seconds between requests. On a 429, wait 1 minute. Timeout of 90 seconds.
- **Failures** (429, 5xx, timeout, network, unreadable answer): up to 3 quick attempts per request, then the search is `falhou` and is tried again in 30 minutes, until it works or a newer search for the same OAB replaces it. A 422 is a mistake of ours: it follows the same path and is logged as an error.
- One OAB failing doesn't stop the others.
- Requests identify themselves with a generic client name, with no office, user or contact details.
- Logs contain counts, durations and error types. Never text, names or case numbers.
- **Configuration:** the DJEN base address, and a switch that turns the search on. The switch is **off** in the repository's Compose file, like its other development-only values, and must be turned on in production. When it is off, the status shows it (below), so it can't be forgotten silently.

### Search status

- Computed by the API from `buscas_djen` and the clock, never from a flag the worker writes, so a stopped worker is noticed.
- For each OAB of the Escritório, the last `concluida` search by OAB counts. After 08:00 it must have finished since 05:00 today. Before 08:00, since 05:00 yesterday. An OAB added after that moment has 3 hours to finish its first search.
- States of the Escritório:
  - **em dia:** "Atualizado hoje às 05:06", with the oldest of the OABs' last searches.
  - **buscando:** a search of this Escritório is waiting or running, and nothing is late.
  - **atrasada:** "Não foi possível buscar publicações desde 27/12. Confira no DJEN.", with a link to the public DJEN site and the names of the advogados affected when it isn't all of them.
  - **sem OAB:** no advogado in the Escritório has a valid OAB.
  - **desligada:** the search is off in this installation.
- Each state has its own text for people. Technical error details stay in the table and logs.

### API

All `/publicacoes` routes use `require_vinculo()`, take the Escritório from the active one, and are open to `advogado` and `assistente` alike. A Publicação of another Escritório answers 404 `publicacao nao encontrada`, the same as one that doesn't exist. Error messages follow `docs/glossario-erros.md`, which must be updated.

- **`GET /publicacoes`**: paginated (ADR-0012), newest `data_disponibilizacao` first, DJEN id as tie-breaker.
  - Filters: `situacao` (`pendentes` by default, `tratadas`, `canceladas`, `todas`), `nao_lidas`, `minhas`, `tipo`, `tribunal`, `data_de`, `data_ate`, `busca` (case number or words of the clean text) and `processo_id`.
  - Rows carry a short excerpt, never the whole text, plus the Processo's id and number, and whether this user has read it.
  - `limit=0` returns only the total, as in the other lists.
- **`GET /publicacoes/{id}`**: the whole Publicação, who marked it tratada, and the id of the next pending one in list order (or none). It records the read for this user.
- **`POST /publicacoes/{id}/tratar`**: optional note (up to 2,000 characters). It also records the read. Already tratada → 409 `publicacao ja tratada`, so the first author isn't overwritten.
- **`POST /publicacoes/{id}/reabrir`**: undoes it, removing author, date and note. On a pending one it changes nothing and answers 200.
- **`POST /publicacoes/tratar-em-lote`**: either a list of ids (up to 100) or the same filters as the list together with the total the user saw. One commit, all or nothing.
  - Any id outside the Escritório → 404, and nothing changes.
  - If the filtered total is no longer the one sent → 409 `a lista mudou; confira e tente de novo`, and nothing changes.
  - Items already tratadas are left as they are. The answer says how many changed.
- **`GET /publicacoes/busca`**: the search status above, and when "Buscar agora" is available again.
- **`POST /publicacoes/busca`**: asks for a search of the Escritório's OABs. 202 when accepted. Less than 15 minutes since this Escritório's last request → 429 with the minutes left. No valid OAB, or search off → 409.
- **`GET /painel`** gains `publicacoes: {pendentes, nao_lidas}`. It needs the user as well as the Escritório.
- **`GET /movimentos`** gains `publicacao_id` and whether that Publicação is cancelada.
- **`GET /processos/{id}`** gains the state of its history search (none, waiting, done or failing).
- **`POST /processos`** and **`PUT /processos/{id}`**: when the Processo ends up with a number it didn't have before, ask for the search by number. The comparison uses digits only, so changing only the format isn't a change. If it had another number, delete the old number's Publicações, their reads and their Movimentações, and cancel its waiting search, all in the same commit. Clearing the number does the same without a new search. A DJEN problem can never make saving a Processo fail.
- **`DELETE /processos/{id}`** also deletes its Publicações, their reads, its searches and all its Movimentações, typed by hand or from the DJEN, so that no case content is left behind (LGPD).
- **`PUT /users/{id}/oabs`** (admin only): replaces the main OAB and the list of extras.
  - A user the admin can't see → 404, following the rule of `usuarios-e-escritorios-do-admin`.
  - Invalid format, or the same OAB twice for this user → 422.
  - Removing the main OAB of a user with an `advogado` Vínculo → 409.
  - Each OAB that is new, for a user who qualifies to be searched, asks for a search right away.
  - The same OAB on two users is allowed, and the answer doesn't reveal it.
- **`GET /users`** also returns the extra OABs.
- **LGPD audit:** `/publicacoes` joins the audited paths, and the path list in the project docs is updated.

### Frontend

- **`features/publicacoes/`** holds the list, the page, the status bar and the texts. Other features don't import from it, except through what `App.tsx`, the Dashboard and the Processo detail compose. If the Processo tab needs the list, the shared piece takes its data and links by props.
- **List (`/publicacoes`)** uses `useEntityList`, `ListToolbar`, `FilterChip` and `DataTable`.
  - Above it: the status bar with "Buscar agora", then the permanent note "Confira também os sites dos tribunais. A busca não inclui o STF nem processos não cadastrados."
  - Columns: date, tipo, Processo, tribunal and órgão, excerpt, situação.
  - Unread rows are bold and also say "Não lida". Cancelada has a danger badge.
  - No `situacao` in the address means pendentes, the same as the API's default.
  - Selection: a checkbox per row and one for the page. When the whole page is ticked, offer "Selecionar todas as N filtradas". "Marcar como tratadas" confirms with the number. Selection is lost when filters or page change.
- **Page (`/publicacoes/:id`)** shows details, clean text, link to the court and to the Processo, tratada with its note, author and date, and "Próxima pendente".
  - Marking as tratada stays on the page and offers the next one.
  - The tratada and unread figures elsewhere are refreshed after opening, treating or reopening.
- **`DataTable`** gains optional row selection and an optional emphasised row. Tables that don't use them don't change.
- **Processo detail** gains the Publicações tab, with every situação, Histórico marked, and the state of the history search.
- **Editar Processo:** if the number changed and the Processo has Publicações, confirm before saving: "N publicações do número antigo serão removidas, com suas movimentações."
- **Movimentações** (list and Processo timeline): DJEN items get a "DJEN" badge and a link to the Publicação, plus "Cancelada" when it applies.
- **Dashboard:** a "Publicações" block, first under "Precisa de atenção", with the pending count (link to the list) and "N não lidas por você" (link with `nao_lidas`). The late, "sem OAB" and "desligada" states appear in it too. An Escritório without records keeps today's empty screen.
- **Sidebar:** a "Publicações" item after Dashboard, with the pending count as a badge whose accessible name says what it is. It loads when the Escritório becomes active and after actions, and when the window regains focus if older than 5 minutes. There is no polling. If it can't load, the item appears without a number.
- **Usuários:** an "OABs" row action opens a dialog with the main OAB and the extras. "Remover vínculo" and "Desativar" of a user with an OAB add to their confirmation: "Processos encontrados só pela OAB desta pessoa deixarão de receber publicações."
- **Escritório switching:** on `/publicacoes/:id` it opens `/publicacoes`, like the other detail pages. Links use `useOfficeLink()`.
- **Dev proxy:** forward `/publicacoes`.

### Documentation

- `docs/glossario-erros.md`: the new answers above.
- ADR-0012: note that Publicações are ordered by data de disponibilização, and not by creation.
- `CLAUDE.md`: the worker, how to run it, its settings, and the audited paths.

## Testing Decisions

Test what can be seen from outside: HTTP answers, rows that exist afterwards, requests the DJEN would receive, and what people see on screen. Don't test internal functions of the worker. No automated test may reach the real DJEN.

**New seam: an imitation DJEN behind the worker.** The tests run worker cycles against an HTTP transport that answers from a script, with a fake clock and fake waiting, so nothing really sleeps. One seam covers the whole path from the DJEN's answer to the saved rows. Sample answers are invented, never copied from real cases. Cover:

- Keeps a matching result and drops the others, leaving no trace of them.
- Matching: only Escritórios where the OAB's owner is `advogado`; an `assistente` Vínculo doesn't count; two Escritórios with the number get one each; two Processos with the number in one Escritório get one each; archived Processos match; formatted and unformatted numbers match.
- Running twice creates nothing new, in Publicações or Movimentações.
- Paging: 100, then 100, then fewer; `count` lying; a failure on page 2 keeps page 1, doesn't finish the search, and completes on retry without duplicates.
- 429, 500, timeout and unreadable answers: waiting times, number of attempts, retry after 30 minutes. One OAB failing doesn't stop the next.
- Pace: never less than 3 seconds between requests.
- Schedule: nothing before 05:00; once per day; catches up when started late; an interrupted search is taken up again; priority of requested searches.
- OABs: inactive user, no advogado Vínculo, shared OAB searched once, letter searched in both spellings, unusable OAB not searched.
- Cancellation: pending, tratada and read before; seen twice; tratada again afterwards; first seen already cancelled.
- History by number: 30 days exactly and 31 days, Movimentações only for the recent ones.
- Clean text: labour-court HTML, plain text, a text of 45,000 characters, scripts, entities and tables.

**Existing seam: HTTP routes through `TestClient`** (prior art: `test_api_painel.py`, `test_tenant_isolation.py`, `test_listagem_movimentos_paginacao.py`, `test_lgpd_audit_reports.py`, `test_users_crud_desativar_reset.py`). Cover:

- Each `/publicacoes` route: other Escritório → 404 and no change; no Vínculo → 403; `advogado` and `assistente` → allowed.
- Every filter alone and combined, the default situação, order, pagination and `limit=0`.
- Read is per user. Tratada is shared. Reopening. Treating twice.
- Bulk: ids, filters, changed total, a foreign id among valid ones.
- Search status in every state, with the clock fixed on both sides of 05:00 and 08:00, including a worker that never ran.
- "Buscar agora": accepted, too soon, per Escritório, no OAB, off.
- Processo: created with and without number; number filled, changed, cleared, only reformatted; deleted. Check which rows remain, including hand-typed Movimentações.
- `/painel` numbers per user and per Escritório. Access log rows for `/publicacoes`.
- `PUT /users/{id}/oabs`: each refusal above, and the search it asks for.

**Existing seam: migrations** (prior art: `test_migracao_0006_secoes_documento.py`): upgrade on a database with data, twice, and downgrade.

**Existing seam: React components** under Vitest and Testing Library with mocked fetch (prior art: `ProcessoList.test.tsx`, `MovimentacaoList.test.tsx`, `ProcessoDetalhe.test.tsx`, `Dashboard.test.tsx`, `Sidebar.test.tsx`, `AdminUsuarios.test.tsx`, `DataTable.test.tsx`, `dev-proxy.test.ts`). Cover the list, selection and bulk confirmation, the page and next pending, every search state, text shown as text even if it contains tags, the number-change confirmation, the Dashboard block, the sidebar count and its failure, and the OAB dialog.

**Manual check, outside the test suite:** a command that searches the real DJEN once with an OAB the operator types, and prints only counts and timings. It saves nothing.

## Out of Scope

- **Kept for later:** deadline suggestions and calendar; suggesting missing CNJ numbers; official certificate PDF; importing the history of Processos registered before this feature (they get the last 30 days by OAB); assigning a Publicação to someone; PDF reports; AI summary, after an LGPD review.
- **Dropped:** email notifications; detecting new cases from "Lista de distribuição".
- DataJud, MNI, Domicílio Judicial Eletrônico, paid providers and STF.
- Any notice about publications of unregistered cases, even a count.
- Suggesting or changing the Processo's status.
- A switch per Escritório, or editing or deleting a Publicação.
- Letting an advogado edit their own OABs.

## Further Notes

- **Build order:** (1) tables, DJEN access and clean text; (2) worker, matching and Movimentações; (3) list, page, tratada and bulk; (4) search status, "Buscar agora", Dashboard and sidebar; (5) Processo tab, history, number change and deletion; (6) OAB editing, after `usuarios-e-escritorios-do-admin`; (7) trial.
- **Migration numbers:** `usuarios-e-escritorios-do-admin` also adds a migration. Whichever is built second must follow the other's.
- **Trial before trusting it:** for some weeks, one office compares the list with its manual check. This is how to learn which courts matter, how many publications an OAB search misses (2 of 39 in a small sample), and what a cancelled publication really looks like. No cancelled one appeared in the samples, so that part follows the DJEN's documentation.
- **Accepted risks (ADR-0015):** an unregistered case, or one with a wrong number, gives no warning. A publication that doesn't name a searched OAB is found only by the search by number, when the Processo is registered. A cancellation more than 30 days old isn't noticed.
- **DJEN facts measured on 2026-12-28:** 20 requests per window, renewed about every 15 seconds; answers from 0.3 to 39 seconds; occasional error 500; texts up to about 45,000 characters; HTML in 6 of 10 courts sampled; one publication per recipient in some courts.
- **Open legal points, for a lawyer:** whether keeping the text unencrypted, unmasked and without a deletion deadline meets the LGPD (ADR-0017), and whether DJEN data may be used in a product that is sold. The second should be answered before selling to other offices.
