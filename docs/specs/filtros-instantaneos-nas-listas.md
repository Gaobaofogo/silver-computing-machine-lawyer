# Spec: Instant filters on every list (no more "Filtrar" button)

> **Status:** `ready-for-agent`
> **Area:** frontend only: the list pages Clientes (`/clientes`), Reclamados (`/reclamados`), Movimentações (`/movimentos`), Escritórios (`/admin/escritorios`) and Auditoria LGPD (`/admin/auditoria`), plus the shared list hook `useEntityList`.
> **Builds on:** `docs/specs/usuarios-vinculo-ao-criar-e-filtro-instantaneo.md` (instant filter on Usuários, `setFilters(..., { replace: true })`) and `docs/specs/vinculos-escritorio-atual.md` (instant "Filtrar por papel" on Vínculos). ADR-0012 (list state in the URL, server pagination), ADR-0007 / LGPD access log, ADR-0011 (UI building blocks).

## Problem Statement

On Usuários, Vínculos and Processos the table follows the filter fields: pick a Papel, type part of a login or choose an Área and the list changes right away. On five other lists the user still fills the fields and then has to click **"Filtrar"** before anything happens:

- **Clientes**: Nome Completo, CPF, Estado Civil, Status, Área.
- **Reclamados**: Tipo, Nome, Razão Social, CPF, CNPJ.
- **Movimentações**: the search box, Tipo, Data de, Data até.
- **Escritórios** (admin): "Filtrar escritórios".
- **Auditoria LGPD** (admin): "Buscar (operação ou path)".

The app now behaves two ways. Users change a select on Clientes, expect the table to react as it does on Vínculos, and see nothing until they find the button. Forgetting the click also leaves the fields and the table out of step: the fields show one filter and the table another, which is easy to misread, for example when a lawyer believes they are looking at only the "Ativo" Clientes.

## Solution

- The **"Filtrar" button is removed** from the five pages. Changing any filter field updates the table on its own, as on Vínculos.
- **Selects and date fields** (Estado Civil, Status, Área, Tipo, Data de, Data até) apply **as soon as the value changes**.
- **Text fields** (Nome Completo, CPF, Nome, Razão Social, CNPJ, Tipo on Movimentações, the search boxes):
  - On the **server-filtered** lists (Clientes, Reclamados, Movimentações, Auditoria) they apply once the user **stops typing for 300 ms**. Each request to `/clientes`, `/reclamados` and `/movimentos` costs a query and writes an LGPD access-log row, so one request per pause is enough. The field always shows what was typed at once; only the table waits.
  - On **Escritórios** (filtered in memory, no request) the filter applies on **every keystroke**, as on Usuários.
  - Pressing **Enter** in a text field applies the pending value at once, without waiting, and does nothing else: no page reload, no form submit.
- Every filter change still **goes back to page 1** and is **written to the page URL**, so reload, Back and shared links keep the filtered view (ADR-0012). These URL writes **replace** the current history entry, so Back leaves the page instead of undoing filter changes one by one.
- Clearing a field shows the unfiltered list again. On Movimentações, removing an active-filter chip or clicking "Limpar filtros" clears the matching fields straight away and drops any change still waiting for the 300 ms pause.
- Labels, ids, placeholders and the layout of the fields stay as they are. Only the button goes away.

## User Stories

1. As a lawyer, I want the Clientes table to update as soon as I pick a Status, so that I don't need to look for a "Filtrar" button.
2. As a lawyer, I want the Clientes table to update when I pick an Estado Civil or an Área, so that every select on the page behaves the same.
3. As a lawyer, I want the Clientes table to narrow down while I type part of a name in "Nome Completo", so that I find a Cliente quickly.
4. As a lawyer, I want the Clientes table to narrow down while I type part of a CPF, with or without punctuation, so that I can search by document as I do today.
5. As a lawyer, I want the Reclamados table to update when I pick a Tipo (PF/PJ), so that I can switch between people and companies in one click.
6. As a lawyer, I want the Reclamados table to narrow down while I type a Nome, Razão Social, CPF or CNPJ, so that I find a Reclamado without an extra click.
7. As a lawyer, I want the Movimentações table to narrow down while I type in the search box or in "Tipo", so that I find a movimento quickly.
8. As a lawyer, I want the Movimentações table to update as soon as I set "Data de" or "Data até", so that I can scan a period without an extra click.
9. As an admin, I want the Escritórios table to narrow down on every keystroke in "Filtrar escritórios", so that it behaves like the Usuários filter.
10. As an admin, I want the Auditoria table to narrow down while I type an operação or a path, so that I can check accesses quickly.
11. As a user, I want what I type to appear in the field at once even when the table waits for me to pause, so that typing never feels slow.
12. As a user, I want the server-filtered tables to wait until I pause typing, so that the list doesn't flicker through results for every letter.
13. As an office, I want typing a name not to send one request per letter, so that the server and the LGPD access log aren't flooded with meaningless rows.
14. As a user, I want pressing Enter in a filter field to apply what I typed right away, so that I don't have to wait when I'm done.
15. As a user, I want pressing Enter in a filter field not to reload the page or submit anything else, so that I never lose what I'm doing.
16. As a user, I want clearing a filter field to bring back the full list, so that I can undo a filter quickly.
17. As a user, I want every filter change to take me back to page 1, so that I never land on an empty later page.
18. As a user, I want the filters kept in the page URL, so that reloading or sharing the link keeps the same filtered view.
19. As a user, I want filter changes not to pile up browser history entries, so that Back takes me to the previous page instead of undoing my filters one step at a time.
20. As a user, I want the fields to show the filters of the URL when I open a shared link or come back with Back, so that the fields and the table always agree.
21. As a user, I want the fields and the table never to show different filters, so that I don't misread the table as filtered when it isn't.
22. As a user, I want removing an active-filter chip on Movimentações to clear the matching field at once, so that the chip, the field and the table agree.
23. As a user, I want "Limpar filtros" on Movimentações to empty every field and show the full list at once, even if I was still typing, so that a late keystroke doesn't bring a filter back.
24. As a user, I want a select change to also apply whatever I was still typing in a text field, so that the table reflects every field I filled.
25. As a user, I want leaving the page while I'm still typing not to change the URL of the page I go to, so that navigation stays predictable.
26. As a keyboard or screen-reader user, I want every filter field to keep its visible label and accessible name, so that I can still find and use it.
27. As a keyboard user, I want one less tab stop in the filter row, so that I reach the table faster.
28. As a user of any list, I want all lists to filter the same way, so that I don't have to remember which pages need a button.

## Implementation Decisions

**Behaviour rules (all five pages)**

- Field kinds:
  - **Immediate** fields apply on change: every `<select>` and every `type="date"` input. Clientes: Estado Civil, Status, Área. Reclamados: Tipo. Movimentações: Data de, Data até.
  - **Typed** fields apply after a **300 ms** pause on server-mode lists, and on every keystroke on client-mode lists. Clientes: Nome Completo, CPF. Reclamados: Nome, Razão Social, CPF, CNPJ. Movimentações: busca (search box), Tipo. Auditoria: busca. Escritórios: busca (client mode, so every keystroke).
  - 300 ms is the delay already used by the Cliente/Reclamado pickers on Processos. Share one constant; don't add a second magic number.
- When a filter is applied, an Immediate change also applies any typed value still waiting for its pause, in the same URL write. The table never mixes an old text filter with a new select value.
- Enter in a typed field applies its pending value at once and prevents the native form submit. The filter row stays a `<form aria-label="Filtros" noValidate>` with a submit handler that only flushes pending values. Tests and screen readers keep finding the "Filtros" form, and Enter never reloads the page.
- Every applied change writes the URL with **replace** (not push) and resets `page`. The existing `setFilters(..., { replace: true })` behaviour stays as it is.
- Values are sent as typed. No trimming or other normalisation is added: the backend matching rules (case-insensitive `ilike`, documents with or without punctuation) are unchanged.
- **URL → fields:** the fields show the URL's filters on first render and whenever the URL's filters change from outside the fields (Back/Forward, a shared link, chip removal, "Limpar filtros"). An external URL change cancels any pending typed value, so a pause timer that started before "Limpar filtros" can't put the old text back.
- Leaving the page (unmount) cancels any pending typed value. Nothing is written to the URL after the page is gone.

**Shared module: `useEntityList` gains live-filter state**

Today each of the five pages copies the URL filters into local `form` state, syncs it back with an effect, and applies it on submit. This spec moves the editing state into the hook that already owns the URL filters, so the pages stop keeping their own mirror and the debounce/flush/cancel rules live in one tested place.

- New return members (names are a suggestion; the behaviour is the contract):
  - `filterInputs`: the values the fields should show. They equal `filters` (the URL) except while a typed value waits for its pause.
  - `editFilters(changes, { debounce?: boolean })`: updates `filterInputs` at once. Without `debounce`, it applies these changes plus any pending ones to the URL right away (replace, page 1). With `debounce: true`, it applies them once no further debounced edit has arrived for 300 ms.
  - `flushFilters()`: applies pending typed values now (used by the form's submit handler for Enter).
- `filters`, `setFilters`, `clearFilters`, `setPage` keep their current meaning. `filters` still drives the query, so the request (server mode) or the in-memory match (client mode) only follows applied values. `clearFilters` and `setFilters` also drop pending edits and bring `filterInputs` back in step with the URL.
- Pages pass `debounce: mode === 'server'` for typed fields, or each page states it directly: the four server-mode pages debounce typed fields, Escritórios doesn't. Pick whichever reads more simply at the call site. The rule from Behaviour rules is what matters.
- The hook's `mode` option and query keys are unchanged. No new query is introduced.

**Pages**

- **Clientes, Reclamados, Movimentações, Auditoria, Escritórios:** remove the "Filtrar" `Button`, the local `form`/`setForm` state, the URL→form sync effect and the old submit handler. Inputs read from `filterInputs` and write through `editFilters`. Ids, labels, placeholders, `aria-label`s and layout are unchanged.
- **Movimentações:** the `ListToolbar` search box writes through `editFilters` (debounced). Active-filter chips keep reading **applied** filters (`filters`), not the pending inputs, so a chip only appears once its filter is really on the table. Chip removal and "Limpar filtros" keep calling `setFilters` / `clearFilters`, with `{ replace: true }` so they replace the history entry instead of pushing a new one.
- **Usuários, Vínculos and Processos** already filter instantly and are not touched. They may move to `editFilters` later, but that isn't required.

**No backend changes.** All endpoints, query parameters, pagination and the LGPD audit middleware stay as they are.

## Testing Decisions

Good tests check what the user sees and what goes over the network: field values, table rows, the URL (`?nome_completo=…`, no `page`), and the request path/query that reaches the mocked `fetch`/`apiFetch`. They don't assert on internal state, effect order or query keys. Use fake timers (`vi.useFakeTimers` + `advanceTimersByTime`) only where the 300 ms pause matters, as `useDebounced.test.tsx` does.

**Seam 1: the five page components** (existing suites: `ClienteList.test.tsx`, `ReclamadoList.test.tsx`, `MovimentacaoList.test.tsx`, `AdminEscritorios.test.tsx`, `AdminAuditoria.test.tsx`; same `MemoryRouter` + `QueryClientProvider` + mocked fetch setup). For each page:
- There is no "Filtrar" button.
- Rewrite the existing tests that click "Filtrar" (e.g. "aplicar um filtro volta para a página 1 e grava na URL", "aplicar filtros chama apiFetch com query string correta", the Escritórios and Auditoria filter tests) to change the field instead.
- Selecting an option (Clientes Status/Estado Civil/Área, Reclamados Tipo) or setting a date (Movimentações) sends the request with that parameter at once, writes it to the URL and drops `page`.
- Server-mode text field: typing several characters sends **no** filtered request before the pause, and exactly **one** with the full value after 300 ms. The field shows the typed text immediately.
- Enter in a text field sends the filtered request at once and doesn't reload the page.
- Clearing a field brings back the unfiltered request/rows.
- Escritórios: typing narrows the table on each keystroke with no timer needed (client mode, no extra request).
- Movimentações: removing a chip or clicking "Limpar filtros" while a typed value is pending clears the field. After 300 ms the old value doesn't come back in the URL or in a request.
- Filters given in the initial URL still fill the fields (the existing "filtros iniciais vêm da URL" tests stay green).

**Seam 2: `useEntityList`** (existing `useEntityList.test.tsx`, prior art for `setFilters(..., { replace: true })`). Cover the shared rules once:
- `editFilters` without debounce writes the URL at once, replaces the history entry and resets `page`.
- With debounce, `filterInputs` updates at once, while `filters`/URL change only after 300 ms of quiet. Consecutive edits restart the wait.
- An immediate edit also applies pending debounced values in the same write.
- `flushFilters` applies pending values at once.
- `clearFilters`, `setFilters` and an external URL change (navigate to another query string) cancel pending values and bring `filterInputs` back in step with the URL.
- Unmounting with a pending value doesn't write the URL.

## Out of Scope

- Usuários, Vínculos and Processos: they already filter instantly.
- Any backend change: new parameters, server-side debounce, or excluding list GETs from the LGPD access log.
- New filters, new fields, changes to matching rules (e.g. accent-insensitive search) or to the layout of the filter rows.
- Validating date ranges on Movimentações ("Data de" after "Data até"). Processos shows an inline error for this. Movimentações keeps today's behaviour (an empty result).
- The Clientes "Área" filter is sent as `area`, but `GET /clientes` doesn't accept that parameter today, so the selection has no effect on the rows. This spec only makes it apply without a button. Making the backend filter by Área is a separate fix.
- Loading indicators beyond what `DataTable` already shows (`keepPreviousData` keeps the previous rows visible while the new page loads).

## Further Notes

- The debounce is about request volume as much as comfort. The LGPD audit middleware writes one `logs_acesso` row per request to `/clientes`, `/reclamados` and `/movimentos`. Per-keystroke requests would fill the log with partial searches.
- After this spec, every list in the app follows the same rule: changing a filter changes the table. A new list should be built that way from the start, through `useEntityList`'s live-filter members, never with a "Filtrar" button.
