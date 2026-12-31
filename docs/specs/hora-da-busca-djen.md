# Spec: Each advogado chooses the hour of their DJEN search

> **Status:** `ready-for-agent`
> **Area:** backend (worker, search status, "Buscar agora", one new route, small migrations from 0013 on) and frontend (Publicações status bar, a new dialog, Dashboard warning).
> **Builds on:** `docs/specs/publicacoes-djen.md`. Where they differ, this spec wins; see "What this replaces".
> **Decisions:** ADR-0016, amendment of 2026-12-30.
> **Vocabulary:** `judis-advocacia/GLOSSARY.md` §6.2.4 (Busca diária, Hora da busca, Buscar agora).

## Problem Statement

The system searches the DJEN for everyone at 05:00. Advogados work at different hours, and each one wants their Publicações to arrive when it suits them. Today nobody can change the hour, because it is a constant in the code.

## Solution

Each advogado chooses the hour of their own daily search, on the Publicações screen. Whoever never chooses keeps 05:00. There is still one automatic search a day, and changing the hour never leaves a day without one. When a change would leave more than 24 hours between two searches, one extra search runs, once, to shorten the gap: at the last 05:00 before the new hour or, if there is none, at the moment of the change.

The search status becomes personal too: an advogado sees when **their** OABs were last searched, and is warned about **their** failures. An assistente keeps seeing the whole Escritório.

## User Stories

1. As an advogado, I want to choose the hour of my daily search, so that my Publicações arrive when I start working on them.
2. As an advogado who never changed it, I want the search to stay at 05:00, so that nothing changes for me.
3. As an advogado, I want one hour for all my OABs and Escritórios, so that I set it only once.
4. As an advogado, I want today's search to run right away if my new hour has already passed and today's hasn't been done, so that no day goes without a search.
5. As an advogado whose search already ran today, I want the new hour to start tomorrow, and to be told so, so that I know when to expect the next one.
6. As an advogado who moved the hour to later, I want one extra search before the new hour starts, so that I don't go almost two days without a search.
7. As an advogado, I want to see my hour and when the next search is, so that I know if today's Publicações are still to come.
8. As an advogado, I want the status and the warnings to be about my OABs, so that a colleague's later hour doesn't make mine look old.
9. As an advogado, I want "Buscar agora" to search my OABs, so that I don't wait for my hour when I need it sooner.
10. As an assistente, I want to keep seeing the oldest search and every failure in the Escritório, so that I notice when a colleague's search stops working.
11. As an advogado, I want to know why I can't choose 01:00, so that I don't think it is a mistake.
12. As the person responsible for an Escritório, I want another Escritório's choice never to delay, or reveal anything about, our searches.
13. As an operator, I want changing the hour many times not to pile up searches, so that our address isn't blocked by the DJEN.

## Implementation Decisions

### The rule

- The hour is a time of day from **03:00 to 23:59**, to the minute, in America/Sao_Paulo. Empty means 05:00.
- It belongs to the **User**. It covers the main and extra OABs in every Escritório where they have an `advogado` Vínculo.
- The hour is when the search **enters the queue**, not when results are ready. Queue order, pace, attempts, the 30-minute retry and the 30-day window don't change.
- "Buscar agora", new-OAB and new-number searches don't count as the daily search.

### Changing the hour

**A change never leaves a day without a search.** "Today's search was done" means that the hour in force came today and its search entered the queue, whatever its status: if it failed, it keeps its own retry every 30 minutes, and the change doesn't stop it. With more than one OAB, no OAB that the person already had at that hour may be missing its search. An OAB or Vínculo newer than that owes nothing: its first search is asked for separately.

| Today's search | New hour | What happens |
|---|---|---|
| Not done | Later today | It runs today, at the new hour. If the hour moved later, there is also an extra search (below). |
| Not done | Already passed today | **It runs at that very moment**, and the new hour applies from tomorrow. Without this, the next search would only be tomorrow and today would have none. |
| Done | Any | The new hour applies from tomorrow. |

Examples, with the change made at 10:00:

| From → to | Today's search | Next searches |
|---|---|---|
| 14:00 → 05:00 | Not done | Now (10:00), then tomorrow 05:00 |
| 16:00 → 14:00 | Not done | Today 14:00, then every day at 14:00 |
| 14:00 → 23:59 | Not done | **Now (10:00, extra)** and today 23:59, then every day at 23:59 |
| 05:00 → 04:00 | Done at 05:00 | Tomorrow 04:00 |
| 05:00 → 14:00 | Done at 05:00 | Tomorrow **05:00 (extra)** and 14:00, then every day at 14:00 |
| 05:00 → 23:59 | Done at 05:00 | Tomorrow **05:00 (extra)** and 23:59, then every day at 23:59 |
| 14:00 → 05:00 → 16:00 | Done at 10:00, by the first change | Tomorrow **05:00 (extra)** and 16:00, then every day at 16:00 |

**The extra search.** Moving the hour later can leave a long gap: without this rule, 05:00 → 23:59 would go about 43 hours without a search.

- **When it is needed:** the first search under the new hour would be more than 24 hours after the last one was due.
- **When it runs:**
  1. At the last 05:00 before the new hour's first search, if it comes after the change.
  2. Otherwise, if today's search wasn't done, **at the moment of the change**. At 06:00, 07:00 → 23:59 searches at 06:00 (extra) and at 23:59.
  3. Otherwise there is none: today's search was done and the new hour is 05:00 or earlier, so the gap is at most 26 hours (03:00 → 05:00).
- **The 05:00 is usually tomorrow's.** It is today's when the change is made before 05:00 and today's search wasn't done: at 04:00, 05:00 → 23:59 searches today at 05:00 (extra) and at 23:59. With today's done, it is tomorrow's even then: at 04:00, 03:00 → 23:59 searches tomorrow at 05:00 (extra) and at 23:59.
- **Once.** From the first search under the new hour on, there is only the daily one.
- **At most one is waiting.** Changing the hour again works everything out again and replaces an extra search that hasn't come yet.
- **It counts as that day's search** if the hour is changed again after it entered the queue.
- The 05:00 is fixed, even if the previous hour was another one.
- At 05:00 it is an ordinary automatic search. At the moment of the change it is a `hora_alterada` search, like the one that runs when the new hour has already passed. Retries and the late warning are the same for both.

**The longest gap** a change can leave is 26 hours, or 29 when the hour is changed several times and one of those changes ran a search between 00:00 and 05:00. No day has more than two of these searches. The screen always says when the next search is, and "Buscar agora" covers whoever can't wait.

Saving the hour already in force changes nothing.

### Data model

Each ticket that changes the database adds its own small migration, with the next free number (from 0013), idempotent like the others. No ticket edits a migration already merged.

- **`users`** gains six optional columns, all empty for existing users:
  - `hora_busca`: the chosen time of day. Empty means 05:00.
  - `hora_busca_desde`: the moment of the first search under this hour (now, later today or tomorrow, from the table above). Empty means it always applied.
  - `busca_extra_em`: when the extra search is due (a 05:00, or the moment of the change). Empty when the change doesn't need one. It is always before `hora_busca_desde`.
  - `hora_busca_anterior_em`: the last time a search was due before the change. Used to measure the 24 hours and by the late warning. When the hour is changed again before any search under the new one was due, extra included, it stays as it was.
  - `hora_busca_penultima_em` and `hora_busca_antepenultima_em`: the times a search was due before `hora_busca_anterior_em`, newest first. "One day before it" is wrong after two changes close together, and the late warning would be false; there are two because an extra search and the first one under the new hour can both still be within their 3 hours.
- **`buscas_djen`** gains an optional `user_id`: who asked for the search. It is empty for the worker's own searches and for old rows.
- `origem` gains `hora_alterada`: a search that a change of hour asked to run right away.
- Each downgrade removes its own columns. The one for `hora_alterada` turns those rows into `automatica`, because older code can't read the new origin.

### Schedule: one shared module

A new module without database or HTTP replaces the constant `HORA_DA_BUSCA`. From an advogado's four columns and the current time, it answers:

- **When was the last search due?** The most recent time the hour came, never before `hora_busca_desde`, or `busca_extra_em` if that is more recent. Before both, none.
- **When is the next one?** The extra one included.
- **Since when must the last search have worked?** (See "Search status".)
- **What does a change of hour do?** The table and the extra search above.

The worker, the status and the new route all use it. None of them may work out the hour by itself, or the worker and the warning will disagree.

"Last due" can be yesterday: at 00:10, a 23:50 search missed while the server was off is still due, and runs.

### Worker

- Each cycle, for each advogado and each of their OABs, it creates an automatic search if one is due and none has been created since it was due. A `hora_alterada` search counts as the daily one for the person who asked.
- An OAB that two accounts have is searched at each account's hour. If one search was created after both were due, it serves both.
- A new `advogado` Vínculo or OAB doesn't wait for the hour: as today, if no search has looked at it yet, one is created. This now applies at any time of day, and not only after 05:00.
- **Priority:** `hora_alterada` goes with the requested searches, before the automatic ones.
- **Retries:** a failed search is replaced by a newer one of the same OAB that is automatic, or asked by the same person or the same Escritório. Exception: a `hora_alterada` search is its owner's daily search, in every Escritório of theirs, so another person's request never replaces it; only a newer automatic one, or one by the same person, does.
- Logs stay the same: counts, durations and error types, never the person or the hour.

### Search status

- **Advogado view** (`advogado` Vínculo in the active Escritório): only this person's OABs. State, last search, late warning, invalid OABs and "in progress" are all about them.
- **Office view** (`assistente` Vínculo): all the OABs of the Escritório, as today, with names. Each OAB is judged by its own owner's hour.
- The Vínculo in the active Escritório decides, not the global role. Someone who is advogado in one Escritório and assistente in another sees each view in its place.
- **Late:** a search has 3 hours from when it was due, even past midnight. An OAB is late when its last `concluida` search finished before the most recent due time whose 3 hours are over.
- **Around a change of hour**, until 3 hours after the first search under it (the extra one, if there is one), the reference is `hora_busca_anterior_em`, or the saved due time before it while its own 3 hours are not over. So a change **never clears a warning** already showing, and never causes a false one, such as at 10:00 right after 14:00 → 05:00.
- A new OAB or Vínculo has 3 hours from its creation to finish its first search.
- **Which searches count for an OAB:** the automatic ones, those of this Escritório, and those asked by the OAB's owner in any Escritório. A search asked by someone else in another Escritório never counts, and nothing reveals it.

### API

- **`PUT /publicacoes/busca/hora`** with `{"hora": "14:00"}` changes the user's own hour.
  - Only for an `advogado` Vínculo in the active Escritório, including an admin linked as advogado: use `require_vinculo_role`, not the global role. Others → 403.
  - There is no user id in the path or body: nobody changes someone else's hour, not even an admin.
  - Not "HH:MM", or an unknown field → 422. From 00:00 to 02:59 → 422 `Escolha uma hora entre 03:00 e 23:59. Antes das 03:00, as publicações do dia podem ainda não estar no DJEN.`
  - Answers 200 with the same body as `GET /publicacoes/busca`, so the screen knows the next search.
  - When a search must run now (the new hour has passed, or the extra search has no 05:00 to wait for), the route itself adds the `hora_alterada` searches, one per valid OAB, in the same commit. It never calls the DJEN: the worker does the search.
  - It locks the user's row, so that two changes at once can't ask for two searches.
  - It works with the search off or without a valid OAB: the hour is saved and nothing is queued.
- **`GET /publicacoes/busca`** gains:
  - `visao`: `propria` or `escritorio`.
  - `hora_busca`: "HH:MM"; empty in the office view.
  - `proxima_busca_em`: the next search, which can be the extra one; empty in the office view, with the search off, or without a valid OAB.
  - `busca_extra_em`: only while the extra search hasn't come; then the screen can name both times. Empty in the same cases as `proxima_busca_em`.
- **`POST /publicacoes/busca`** searches only the user's own OABs.
  - `assistente` → 403.
  - The 15 minutes count per person, in all their Escritórios.
  - No valid OAB → 409 `Você não tem uma OAB válida cadastrada.`

### Frontend

- **Status bar, advogado view:**
  - "Suas publicações: atualizadas hoje às 07:02." The text always says it is about the user's own, because the list below is the whole Escritório's.
  - Then "Busca diária às 18:00. Próxima: hoje às 18:00." and an "Alterar hora" button. Without a next search, only the hour appears. While an extra search is ahead: "Busca diária às 23:59. Próxima: amanhã às 05:00 (busca extra)."
  - Late, failed, invalid-OAB and no-OAB texts speak to the person ("Não foi possível buscar suas publicações desde 27/12. Confira no DJEN."). The last two say to ask an administrator to correct the OAB.
- **Status bar, office view:** today's texts, without "Buscar agora" and without the hour.
- **Dialog "Hora da busca":** one time field, in `fields/` style, with the current value.
  - Help text: "Entre 03:00 e 23:59, no horário de Brasília. Vale para todas as suas OABs, em todos os seus escritórios. A busca começa nesta hora; os resultados podem levar alguns minutos."
  - It also says, before saving: "Se a busca de hoje já foi feita, a nova hora vale a partir de amanhã. Se ainda não foi e a hora já passou, a busca começa agora. Se o intervalo entre as buscas passar de 24 horas, fazemos uma busca extra antes da nova hora."
  - After saving, a toast with what the API answered: "Hora alterada. Buscando agora; a próxima será amanhã às 05:00." (or "hoje às 23:59", after an extra search now), "Hora alterada. Próxima busca: hoje às 14:00." or "Hora alterada. Haverá uma busca extra amanhã às 05:00; depois, todo dia às 23:59."
- `formatMomento` must learn "amanhã às".
- After saving, refresh the status. If a search is in progress, the bar follows it as it already does.
- **Dashboard warning:** the same status, so personal for an advogado and office-wide for an assistente. The pending counts there and in the sidebar stay office-wide.

### What this replaces in `publicacoes-djen.md`

- The 05:00 and 08:00 limits, in the worker and in the status.
- User stories 36 and 38: an advogado is no longer warned about a colleague's failed search. The assistente still is.
- User story 39: "Buscar agora" is for advogados only, and per person.
- "An OAB is searched once per run even if several users have it": now only when their hours fall together.

### Documentation

- `docs/glossario-erros.md`: the new answers, and the 15-minute limit per person.
- `CLAUDE.md`: the DJEN worker paragraph (hour, "Buscar agora" per person, the schedule module).

## Testing Decisions

Test what can be seen from outside, with the existing fixtures (`relogio`, `djen`, `worker`) and never the real DJEN.

**Schedule module**, as a table of cases, because it is where mistakes would hide:

- Each row of the two tables in "Changing the hour".
- One minute before, at, and one minute after the hour. 03:00, 23:50 and 23:59 across midnight.
- Every combination of old hour, new hour and moment of the change, in steps of a few minutes: never more than 26 hours between two searches. Chains of random changes: never more than 29 hours, never a day without a search, never more than two in a day.
- Several changes in the same day: never a day without a search, never more than one extra search waiting, and never a second search run by a change on the same day.
- Extra search: a gap of exactly 24 hours (none) and one minute more (one); a change just before and just after 05:00, with today's done and not done; a new hour at or before 05:00 with today's done (none); no 05:00 before the new hour with today's not done (at the moment of the change); a change after the extra search ran; the day after, only the daily search remains.

**Worker:**

- Two advogados with different hours: each one's OABs are searched at their hour, once a day.
- A 23:50 search missed while the worker was off runs at 00:10, and the next one still runs at 23:50 that day.
- The same OAB on two accounts: different hours give two searches, the same hour gives one.
- 14:00 → 05:00 at 10:00 searches right away, before the automatic ones in the queue, and doesn't search again that day.
- 05:00 → 14:00 after a failed search: the retry goes on, and tomorrow has the extra 05:00 search and the 14:00 one.
- 05:00 → 23:59 after today's search: tomorrow at 05:00 and 23:59, the day after only at 23:59.
- 07:00 → 23:59 at 06:00: searches at 06:00 and at 23:59, and nothing at 07:00.
- Without a chosen hour, the existing 05:00 tests pass. `test_nada_e_buscado_antes_das_5` needs a search from the day before, since a missed one is now caught up at any time.

**Status:**

- Both sides of the 3 hours for 05:00, 18:00 and 23:50.
- A change never clears a warning and never causes a false one.
- Advogado view doesn't show a colleague's late, failed or invalid OAB. Office view shows them all, each judged by its owner's hour.
- One person with both Vínculos sees the right view in each Escritório.
- Nothing changes when another Escritório with the same OAB changes its hour or asks for a search.

**Routes:** 02:59, 03:00, 23:59, 24:00, "7h", empty; `assistente`, no Vínculo, and admin with and without an `advogado` Vínculo; search off; no valid OAB. "Buscar agora": only own OABs, 15 minutes per person across Escritórios, and a colleague isn't blocked.

**Each migration:** upgrade with data, twice, and downgrade.

**Components:** both views of the bar, the dialog with its refusal and the three toasts, the bar with an extra search ahead, the Dashboard warning, and "amanhã às".

## Known Risks

Accepted by the user, and worth telling the PO:

- **In an Escritório with only advogados, nobody is warned when an absent colleague's search fails**, and nobody can ask for it or change the hour for them. A missed Publicação can mean a missed deadline.
- Each move to a later hour can cost one extra search per OAB, against the request limit that every Escritório shares.
- If many people choose the same hour, the last ones in the queue get their results later.

## Out of Scope

- An hour per Escritório, per OAB or per day of the week, and more than one automatic search a day, apart from the extra one.
- An admin changing someone else's hour.
- Turning one's own search off.
- A "Minha conta" page.
- Showing colleagues' hours to anyone.
- Any notice (e-mail or other) when the search ends.
