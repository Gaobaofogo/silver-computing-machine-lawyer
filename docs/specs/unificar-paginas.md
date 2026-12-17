# Spec: Merge Processos + Movimentações, Clientes + Reclamados, Usuários + Vínculos, and fix the Escritório selector

> **Status:** `ready-for-agent`
> **Area:** frontend (sidebar, routes, the lists Processos, Movimentações, Clientes and Reclamados, the Cliente and Reclamado forms, the admin pages Usuários and Vínculos, the Escritório selector) and backend (how the active Escritório of a request is decided, the audit log, removal of `POST /escritorios/{id}/ativar`). No schema change.
> **Builds on:** `docs/specs/filtros-instantaneos-nas-listas.md`, `docs/specs/limpar-filtros-em-todas-as-listas.md`, `docs/specs/processo-cadastro-modal.md`, `docs/specs/usuarios-cadastro-modal.md`, `docs/specs/vinculos-escritorio-atual.md`.
> **Decisions:** ADR-0007 (RBAC), ADR-0008 (Escritório and Vínculo; amended by this spec), ADR-0011 (UI building blocks and folders), ADR-0012 (list state in the URL).

## Problem Statement

The sidebar has nine items for an admin, and three pairs of them are about the same subject:

- **Processos and Movimentações.** A Movimentação only exists inside a Processo, yet the two lists are separate menu items.
- **Clientes and Reclamados.** Both are the people and companies in a Processo. Looking for one means first deciding which menu item to open. Neither list has a button to add a record: the forms are only reachable from the "Novo Processo" dialog or by typing the URL.
- **Usuários and Vínculos.** To see whether a User has access to the current Escritório, the admin compares two tables on two pages. To give access, they memorise a login on Usuários and type it on Vínculos.

Besides that, **the Escritório selector doesn't work**. A User with Vínculos in several Escritórios picks another one and stays in the oldest. There are two causes:

- The choice is saved in an HttpOnly cookie, which the frontend tries to read from JavaScript and can't. The selector goes back to the oldest Vínculo.
- The API ignores that cookie and always uses the User's oldest Vínculo. This was reproduced with a test: after activating Escritório B, a new Reclamado and its audit log row were still saved in Escritório A.

The merged pages depend on the selected Escritório, above all the "Neste escritório" column on Usuários, so this spec fixes the selector too.

## Solution

**The active Escritório is decided by a query parameter**, `escritorio_id`, in the page address and in every API request. No cookie or browser storage is involved.

- Picking another Escritório in the selector changes the address, and the page reloads its data for that Escritório.
- A reload, a bookmark or a link sent to a colleague opens the same Escritório.
- Two browser tabs can work in two Escritórios at the same time.
- An address without the parameter opens the User's oldest Vínculo, and the parameter is then added to the address. This is also what happens after login.
- The API accepts the parameter only for an Escritório where the User has a Vínculo.

Three merged pages. The sidebar goes from nine items to six (from five to three for non-admins): **Dashboard, Processos, Partes**, and for admins **Escritórios, Auditoria, Usuários**.

**Processos** has the tabs **Processos** and **Movimentações**. **Partes** has the tabs **Clientes** and **Reclamados**. Each tab keeps the filters, columns, buttons and pagination it has today.

```
Processos                                  Partes
[Processos] [Movimentações]                [Clientes] [Reclamados]
═══════════──────────────────────          ══════════──────────────────────────
Cliente[...] Reclamado[...] Área[v] ...    Nome[...] CPF[...] Estado Civil[v] ...
          [Gerar PDF] [Novo Processo]                              [Novo Cliente]
┌───────────────────────────────────┐      ┌───────────────────────────────────┐
│ table, as today                   │      │ table, as today                   │
└───────────────────────────────────┘      └───────────────────────────────────┘
```

- A tab keeps its filters and page when you switch to the other tab and come back. They are forgotten when you leave the merged page or change Escritório.
- **Novo Cliente** and **Novo Reclamado** open the current forms in a dialog over the list, like "Novo Processo".

**Usuários** is one table with one row per User. It shows the User's Vínculo in the **current Escritório** and lets the admin create or remove it there. The Vínculos page is gone.

```
Usuários
Os vínculos são do escritório *Nome Fantasia*.
Filtrar usuários[login ou nome]  Neste escritório[Todos v]  [Limpar filtros]
                                                                      [Novo Usuário]
┌───────┬──────────┬────────────┬──────────┬─────────────────────────┬───────────────────────────────────────────────┐
│ Login │ Nome     │ Papel      │ Situação │ Neste escritório        │ Ações                                         │
│ ana   │ Ana Lima │ advogado   │ Ativo    │ Advogado                │ [Remover vínculo] [Desativar] [Resetar senha] │
│       │          │            │          │ desde 02/12/2026        │                                               │
│ joao  │ João R.  │ assistente │ Ativo    │ Sem vínculo             │ [Vincular]        [Desativar] [Resetar senha] │
└───────┴──────────┴────────────┴──────────┴─────────────────────────┴───────────────────────────────────────────────┘

┌─ Vincular usuário ──────────────────────────────┐
│ João R. (joao) será vinculado ao escritório     │
│ Nome Fantasia.                                  │
│ Papel [assistente v]                            │
│                        [Cancelar] [Vincular]    │
└─────────────────────────────────────────────────┘
```

Links and bookmarks to the old pages keep working.

## User Stories

**Navigation**

1. As a lawyer, I want one "Processos" item in the sidebar for Processos and Movimentações, so that the menu is shorter and related lists are together.
2. As a lawyer, I want one "Partes" item for Clientes and Reclamados, so that I don't have to pick the side of the Processo before opening the menu.
3. As an admin, I want one "Usuários" item for Users and their Vínculos, so that I manage access in one place.
4. As an assistente or advogado, I want the admin items to stay hidden, so that I only see what I can use.
5. As a user, I want "Processos" highlighted on the Movimentações tab and on a Processo's detail page, so that I know where I am.
6. As a user, I want "Partes" highlighted on both tabs and on a Cliente's or Reclamado's detail page, so that I know where I am.
7. As a user, I want my bookmarks to `/movimentacoes`, `/clientes` and `/reclamados`, with or without filters, to open the right tab with those filters, so that old links keep working.
8. As an admin, I want a bookmark to the old Vínculos page to open Usuários showing the Users linked to the current Escritório, so that I land on the same information.
9. As a user, I want to reload the page and stay on the same tab with the same filters, so that a reload never loses my place.

**Tabs**

10. As a lawyer, I want to search all Movimentações of the Escritório in their own tab, so that I keep the office-wide view I have today.
11. As a lawyer, I want each tab to keep its own filters, so that a CPF typed on Clientes is not applied to Reclamados.
12. As a lawyer, I want a tab to show the same filters and page when I come back to it, so that I can check the other tab without redoing my search.
13. As a lawyer, I want the remembered filters to be forgotten when I leave the merged page, so that I don't come back later to a list that is unexpectedly filtered.
14. As a lawyer with more than one Escritório, I want both tabs' filters cleared when I change Escritório, so that a Cliente chosen in one Escritório doesn't filter the other.
15. As a user, I want one Back press to undo one tab switch, so that browser history behaves as I expect.
16. As a lawyer, I want an open "Novo Processo" or "Novo Cliente" dialog not to reopen by itself when I come back to a tab, so that only filters and page are remembered.
17. As a keyboard user, I want to move between tabs with the arrow keys, Home and End, so that I can work without a mouse.
18. As a screen-reader user, I want the tabs announced as tabs with the selected one identified, so that I know which list I'm reading.

**Clientes and Reclamados**

19. As a lawyer, I want a "Novo Cliente" button on the Clientes tab, so that I can add a Cliente from the list.
20. As a lawyer, I want a "Novo Reclamado" button on the Reclamados tab, so that I can add a Reclamado from the list.
21. As a lawyer, I want the form to open in a dialog over the list, so that I keep my filters and place.
22. As a lawyer, I want the dialog to close after saving, a success message to appear and the list to reload, so that I know the record was saved.
23. As a lawyer, I want an API error to show inside the dialog with everything I typed kept, so that I can fix it and try again.
24. As a lawyer, I want the dialog not to close while it is saving, so that I don't lose track of the result.
25. As a lawyer, I want Cancelar, the X and Escape to close the dialog without saving, so that I can give up safely.
26. As a lawyer, I want the same fields, masks and validations as today's forms, so that the data rules don't change.
27. As a lawyer, I want a Cliente or Reclamado I just added to be available in the "Novo Processo" pickers, so that I can use it right away.
28. As a lawyer, I want "Cadastrar novo cliente" and "Cadastrar novo reclamado" in the "Novo Processo" dialog to open the new dialogs, so that those links keep working.
29. As an assistente, I want not to see "Novo Cliente" and "Novo Reclamado", so that I'm not offered a form that is closed to me today.
30. As a lawyer, I want the PDF buttons on each Cliente and Reclamado to work as today, so that the merge doesn't cost me any document.

**Usuários**

31. As an admin, I want to see each User's papel in the current Escritório next to their data, so that I don't have to compare two tables.
32. As an admin, I want to see since when the User has been linked, so that I keep the information the Vínculos table showed.
33. As an admin, I want "Sem vínculo" written on Users without access to the current Escritório, so that I can spot them.
34. As an admin, I want to click "Vincular" on a User's row, so that I don't have to type a login.
35. As an admin, I want the dialog to name the User and the Escritório before I confirm, so that I don't give access to the wrong person or office.
36. As an admin, I want the papel pre-selected from the User's own papel, so that the usual case takes one click.
37. As an admin, I want to choose a different papel in the dialog, so that a User can act as advogado in one Escritório and assistente in another.
38. As an admin, I want errors such as a missing OAB to show inside the dialog, so that I understand why the Vínculo was refused and can pick another papel.
39. As an admin, I want the row to update right after linking, so that I know it worked.
40. As an admin, I want to remove a Vínculo from the User's row after confirming, so that I can revoke access without doing it by accident.
41. As an admin, I want the confirmation to name the User and the Escritório, so that I know exactly what I'm removing.
42. As an admin, I want to filter by Vínculo in the current Escritório (linked, advogado, assistente or none), so that I can list who works there or who is missing.
43. As an admin, I want that filter to combine with the login/nome search, so that I can narrow down a long list.
44. As an admin, I want the column to follow the office selector, so that switching Escritório shows that Escritório's Vínculos.
45. As an admin, I want a User created with "Novo Usuário" to appear already linked, so that the table matches what was saved.
46. As an admin, I want the Users to stay visible if the Vínculos can't be loaded, with a message saying so, so that I can still deactivate a User or reset a password.
47. As an admin without a current Escritório, I want to be told why I can't link anyone, so that I know what to do first.
48. As an admin, I want "Desativar", "Resetar senha" and "Novo Usuário" to work as today, so that nothing else changes.

**Active Escritório**

49. As a lawyer with several Escritórios, I want the selector to really switch Escritório, so that I see and save data in the one I picked.
50. As a lawyer, I want every list, detail page, total and PDF to come from the selected Escritório, so that I never mix two Escritórios' data.
51. As a lawyer, I want a Cliente, Reclamado, Processo or Movimentação I add to be saved in the selected Escritório, so that it isn't filed in the wrong one.
52. As a lawyer, I want a reload to keep the selected Escritório, so that I don't have to pick it again.
53. As a lawyer, I want to open two Escritórios in two browser tabs, so that I can compare or work in both without one tab changing the other.
54. As a lawyer, I want to open a link in a new browser tab and stay in the same Escritório, so that the new tab shows what I expected.
55. As a lawyer, I want a link I send to a colleague to open in the Escritório I was in, so that they see the same record.
56. As a lawyer, I want to be told when a link points to an Escritório I have no Vínculo in, so that I understand why I don't see it.
57. As a lawyer, I want Back after switching Escritório to return to the previous one, with the address, selector and data all matching.
58. As a lawyer, I want none of the previous Escritório's data left on screen after I switch, so that I don't act on the wrong record.
59. As a lawyer on a Processo's detail page, I want switching Escritório to take me to the Processos list, so that I don't land on "Processo não encontrado".
60. As a User with a single Escritório, I want everything to work as before without choosing anything.
61. As an advogado in one Escritório and assistente in another, I want the Contrato and Procuração rules to follow my papel in the selected Escritório, so that each Escritório's rules apply.
62. As the owner of an Escritório, I want the API to refuse a User without a Vínculo there, even if they change the address by hand, so that my data stays isolated (ADR-0008).
63. As an admin reading the audit log, I want each row to show the Escritório that was really accessed, so that the LGPD record is correct.

## Implementation Decisions

**Active Escritório: API**

- Every route that needs an active Escritório takes it from the `escritorio_id` query parameter. One shared function resolves it, and `current_user`, the audit middleware and `GET /me` all use it:
  1. Parameter present and the User has a Vínculo there → that Escritório.
  2. Parameter present but malformed, unknown, or of an Escritório where the User has no Vínculo → **no active Escritório**. It never falls back to another one.
  3. Parameter absent → the User's oldest Vínculo, as today. This keeps single-Escritório Users and existing API calls working.
- In case 2, business routes answer the existing 403 `sem vínculo com o escritório` from `require_vinculo`. An unknown Escritório and one the User can't access get the same answer, so the API doesn't reveal which exist. Global admin routes don't depend on the active Escritório and keep working.
- Being the responsável of an Escritório, or a global admin, is not enough to make it active: a Vínculo is required (ADR-0008 §6).
- `require_vinculo_role` (Contrato, Procuração) checks the papel of the Vínculo in the resolved Escritório. It already reads that Vínculo, so only its input changes.
- The audit row stores the resolved Escritório. A request refused by case 2 is logged with no Escritório and status 403. The refused id is not stored.
- `POST /escritorios/{id}/ativar` and the `active_escritorio_id` cookie are removed. The frontend was their only user. A cookie left in a browser is ignored.
- Routes with an Escritório id in the path or body (`/escritorios/{id}`, `/vinculos/escritorio/{id}`, `POST /vinculos`, `POST /users`) keep using that id and their own ownership rules.

**Active Escritório: frontend**

- The office context is the only place that decides the active Escritório: the address's `escritorio_id`; without it, the one already active in this browser tab; without that, the oldest Vínculo. `document.cookie`, `localStorage` and `sessionStorage` are not used.
- When a signed-in page is opened without the parameter, the context adds it with a replace. So `navigate('/processos/123')` keeps working as it is and stays in the same Escritório, with no extra history entry and no request to another Escritório in between.
- Real links (sidebar, Dashboard, dialogs, admin) carry the parameter in their `href`, through one helper from the context, because "open in new tab" starts without any memory of the active Escritório.
- `/login` and `/welcome` never get the parameter. Logging out forgets the active Escritório.
- The shared fetch and download functions add `escritorio_id` to every request, so screens don't deal with it. The exceptions are `/auth/login`, `/me` and `/vinculos/me`, which run before the Escritório is known. While the Vínculos are still loading, a request uses the parameter from the address, if there is one.
- The requests sent right after a switch must already carry the new Escritório.
- **Switching** pushes the same path with only the new `escritorio_id`: filters and open dialogs are dropped, since their ids belong to the previous Escritório. From a Processo, Cliente or Reclamado detail page it goes to that list. Unsaved text on the Escritório edit screen is lost, as it is today when the user clicks another sidebar item.
- Whenever the active Escritório changes from one to another, by the selector, Back or a link, the query cache is cleared and the routed screen is mounted again. That covers every screen, including the remembered tab filters below, without a list of queries to invalidate.
- **Address with an Escritório where the User has no Vínculo:** toast "Você não tem vínculo com o escritório deste link.", then replace with the Dashboard of the oldest Vínculo. Without any Vínculo, `/welcome` as today.
- The old `OfficeSelector` component isn't used by any screen (the sidebar has its own selector) and is deleted with its test.

**Routes**

- The tabs keep today's addresses: `/processos` and `/movimentacoes`, `/clientes` and `/reclamados`. There is no new address for "Partes" and no `?aba=` parameter. Both lists of a pair use the URL keys `page` and, on Partes, `cpf`, so separate paths keep one tab's values out of the other.
- Detail pages keep their addresses and don't show the list tabs.
- `/clientes/novo` and `/reclamados/novo` redirect (replace) to `/clientes?novo=1` and `/reclamados?novo=1`, following `/processos/novo`.
- Redirects keep the `escritorio_id` they were opened with.
- `/admin/vinculos` redirects (replace) to `/admin/usuarios?vinculo=vinculados`. An old `?role=advogado` or `?role=assistente` becomes `?vinculo=advogado` or `?vinculo=assistente`. The route stays admin-only.
- `/relatorios` keeps redirecting to `/processos` with its query string.

**Tabbed page (new layout module)**

- One layout module serves both merged pages. Its interface is a title and a list of tabs (label and path). It renders the `h1`, the existing `Tabs` from `ui/`, and the active child route as the tab panel. It knows nothing about the domain, so it lives in `layout/`, and the route table says which lists go together. `features/processos` doesn't import `features/movimentos`, nor `features/clientes` `features/reclamados`.
- It is the parent route of the pair, so it stays mounted while switching tabs and is unmounted when the user leaves the merged page.
- The active tab comes from the path. Selecting a tab adds one history entry.
- **Remembered filters:** when a tab is left, the module keeps that tab's query string in memory, without `novo` and `escritorio_id`. Selecting the tab again navigates to its path with the remembered query string. Nothing goes to `localStorage` or `sessionStorage`, because filters can hold a name or CPF (LGPD). The URL always wins: Back, Forward and links open exactly what they say.
- Clicking the sidebar item opens the first tab without filters, as today.
- A change of Escritório clears both tabs, because the screen is mounted again and the switch drops the filters (see above). The module needs no code for it. The first load of the Escritório, from none to one, must not clear a link's filters.
- The four list components lose their own `h1`, subtitle and outer padding, which now belong to the layout. Everything else in them stays, except for the new buttons below.

**Sidebar**

- Items in order: Dashboard, Processos, Partes, then for admins Escritórios, Auditoria, Usuários.
- "Partes" opens `/clientes`. An item can own more than one path prefix: Processos owns `/processos` and `/movimentacoes`; Partes owns `/clientes` and `/reclamados`. On any of them the item has the active style and `aria-current="page"`.
- Remove icons that are no longer used.

**Novo Cliente and Novo Reclamado dialogs**

- They follow "Novo Processo": the open state is `?novo=1`, the dialog uses the shared `Modal`, and its footer has "Cancelar" and "Cadastrar", which becomes "Salvando…" while saving. While saving, the dialog can't be closed.
- The two existing forms move into the dialogs and their own submit buttons go away. Fields, masks, validations and the request body don't change. Short fields sit in two columns on wide screens, as in the other dialogs.
- API errors show inside the dialog, with the API's message, instead of as a toast.
- On success: close, show the toast ("Cliente cadastrado." or "Reclamado cadastrado."), reload the list, and invalidate the options of the "Novo Processo" pickers. The user stays on the list. Today the form page goes to the new record's detail page, and this replaces that.
- The buttons show only when the User's papel is `admin` or `advogado`, the same rule as today's form routes. For anyone else `?novo=1` is ignored.
- The links in the "Novo Processo" dialog point to the new addresses. Leaving that dialog still loses what was typed there, as accepted in its spec.

**Usuários page**

- The User list stays as it is (`GET /users`, filtered and paginated in memory). The page also loads the current Escritório's Vínculos (`GET /vinculos/escritorio/{id}`) and matches them to Users by `user_id`. It lists **all** Users by default, as today.
- "Papel" stays the User's own papel. "Neste escritório" is the Vínculo's papel with "desde" and the creation date, or "Sem vínculo".
- The filter "Neste escritório" uses the URL key `vinculo`, with: Todos (empty), Vinculados (`vinculados`), Advogado (`advogado`), Assistente (`assistente`), Sem vínculo (`sem`). It applies on change, replaces the history entry, and is cleared by "Limpar filtros" together with the search.
- **Vínculos still loading:** the column shows a loading placeholder and no row offers Vincular or Remover. If the Vínculo filter is active, the table shows its loading state instead of an empty list.
- **Vínculos failed to load:** an alert above the table says so, the column shows "—", and no row offers Vincular or Remover. The other actions still work. If the Vínculo filter is active, the table shows the error instead of unfiltered rows.
- **No current Escritório:** the Vínculos request is not made, the note reads "Sem escritório ativo: vincule-se a um escritório para gerenciar vínculos.", the column shows "—", and the Vínculo filter is disabled and ignored.
- **Vincular** opens a dialog naming the User and the Escritório, with "Papel" pre-selected from the User's papel (`advogado` when the User is `admin`). It sends `POST /vinculos` with `user_id`, the current `escritorio_id` and `role`. On success: close, toast "Vínculo criado.", reload the Vínculos. Errors (OAB, duplicate, not found) show inside the dialog with the API's message, and the next attempt clears the previous one.
- **Remover vínculo** asks for confirmation naming the User and the Escritório, then sends `DELETE /vinculos/{id}`. Toast "Vínculo removido." and reload the Vínculos; errors are a toast, as today.
- When the admin creates or removes **their own** Vínculo, the office context is refreshed too, so that the selector and the sidebar card match. Removing their Vínculo in the active Escritório moves them to their oldest remaining one, without the "link" toast, or to `/welcome`.
- Creating a User also reloads the Vínculos, as today.
- The Vínculos page component, its form and its login lookup are deleted. The users hook stays, because the Escritório form uses it.

**Documentation**

- Add an amendment to ADR-0008: the active Escritório comes from the `escritorio_id` query parameter, checked against the User's Vínculos, with the oldest Vínculo as the default. It replaces the 2026-11-16 correction (oldest Vínculo only). Say also that `logs_acesso.escritorio_id` is empty for refused requests.
- Update `docs/glossario-erros.md`: the 403 `sem vínculo com o escritório` now also covers an `escritorio_id` the User has no Vínculo in. Remove any entry for the activation route.
- Add an amendment to ADR-0011 with the merged screens and the tabbed layout.
- Add "Partes" to `judis-advocacia/GLOSSARY.md`: the Clientes and Reclamados of an Escritório, used as a screen name. It is not a new entity.
- Update `CLAUDE.md`: the tenant isolation paragraph, and the frontend section where it lists `layout/`, the routes and the shared fetch function.

## Testing Decisions

A good test here opens an address or clicks something, then checks what the user sees, the address, and what went over the network. It does not check component state or which component rendered.

The user chose the two frontend seams (1 and 2). The third was added with the Escritório fix, because that one changes the API.

**1. The whole app at a URL, with only `fetch` faked.** Prior art: `App.relatoriosRedirect.test.tsx`, `App.vinculoSemEscritorio.test.tsx`. Cover:

- Sidebar: exact items for an admin and for an advogado, and which one is active on each of the four tab addresses and on the detail pages.
- Each old address opens the right tab, with its filters in the request: `/movimentacoes?tipo=…`, `/reclamados?cpf=…`, `/clientes/novo`, `/reclamados/novo`, `/admin/vinculos` and `/admin/vinculos?role=advogado`.
- Filter a tab and go to page 2, switch, and come back: same fields, same address, same request. The other tab's request has none of those filters.
- Leaving the merged page and returning shows no filters. The first load of a link with filters keeps them.
- Back undoes one tab switch. `novo` is not remembered.
- Tabs have the `tab` role, the selected one is marked, and arrow keys switch.
- Novo Cliente and Novo Reclamado: open, save, error kept in the dialog, locked while saving, cancel, list reloaded; hidden for assistente, also with `?novo=1`.
- Active Escritório, for a User with two Vínculos:
  - Opening an address without the parameter adds it, with the oldest Vínculo, and Back isn't trapped.
  - Opening an address with the second Escritório shows it in the selector, and every business request carries it, including the first ones and a PDF download.
  - Switching in the selector changes the address, both tabs' filters are gone, no request goes to the previous Escritório and none of its rows stay on screen. Back returns to the previous one.
  - Switching on a detail page opens the list.
  - Navigating by row click, tab and sidebar keeps the Escritório. Link `href`s carry it.
  - An Escritório without a Vínculo shows the toast and the Dashboard of the oldest one.

**2. The Usuários page component,** with `fetch` faked and the current Escritório mocked. Prior art: `AdminUsuarios.test.tsx` and `AdminVinculos.test.tsx`. Cover:

- The column for a linked and an unlinked User, and for another User's Vínculo.
- Vincular: pre-selected papel for advogado, assistente and admin Users; the request body; the updated row; a 422 for missing OAB shown in the dialog.
- Remover: confirmed, cancelled, and with an API error.
- Each value of the Vínculo filter, combined with the search, kept in the URL, and cleared by "Limpar filtros".
- Vínculos loading, Vínculos failing (with and without the filter active), and no current Escritório.

**3. The HTTP API through `TestClient`,** with real login and Vínculos, not the `current_user` override. Prior art: `test_tenant_isolation.py`, `test_lgpd_audit_reports.py`. For a User with Vínculos in A (older) and B:

- With `escritorio_id=B`: list, read, create, update, delete, totals and a PDF only touch B. A record of A answers 404.
- Without the parameter: A.
- With an Escritório where the User has no Vínculo, an unknown one, and a malformed id: the same 403, nothing is written, and A's data never comes back. Also for an admin who is only the responsável.
- Advogado in A and assistente in B: Contrato and Procuração work with A and are refused with B.
- Audit rows carry A, B or no Escritório as decided above.
- A leftover `active_escritorio_id` cookie changes nothing, and the activation route is gone.

**Existing tests**

- The list tests keep their behaviour assertions. Only those that look for a list's own `h1`, or click a sidebar item that no longer exists (Clientes, Movimentações, Vínculos), are adapted.
- The sidebar test's list of links is updated.
- The Cliente and Reclamado form tests keep their field, mask and request-body assertions and submit through the dialog's button.
- `AdminVinculos.test.tsx` is deleted once its still-valid cases are covered on the Usuários page. The typed-login cases go away with the field.
- `OfficeContext.test.tsx` simulates the cookie that a browser can't read, which is why it passed while the selector was broken. Replace its cookie and activation cases with address-based ones.
- Tests that check exact link addresses in the sidebar are updated for the parameter.
- Existing backend tests pass unchanged, since they don't send the parameter. `dev-proxy.test.ts` must still pass.

## Out of Scope

- Schema changes, and any API change other than how the active Escritório is decided.
- Putting the Escritório in the path (`/escritorios/{id}/processos`), or remembering the last one used between sessions.
- One mixed list of Clientes and Reclamados, or a search across both tabs.
- Showing a Processo's timeline inside the Processos table.
- Turning the Processo, Cliente or Reclamado detail pages into tabs of the merged pages, or changing them.
- Changing a Vínculo's papel in place (remove and link again, as today).
- Adding a missing OAB to an existing User. There is no screen or endpoint to edit a User.
- Managing Vínculos of an Escritório other than the active one.
- Dashboard changes and the mobile bottom navigation.

## Further Notes

- No data needs fixing because of the selector bug: the screen also went back to the oldest Escritório, so what people saw matched where their records were saved.
- After each login, a User with several Escritórios starts in their oldest one, because nothing is stored in the browser. A bookmark with the parameter is the way to start in another.
- The parameter only says which of the User's own Escritórios to use. It grants nothing: the Vínculo is checked on every request. The id shows up in browser history and server logs, and is not personal data.
- `POST /clientes` and `POST /reclamados` accept any Vínculo, including assistente; only the screens restrict the forms. This spec keeps it that way.
- Tickets are in `.scratch/unificar-paginas/issues/`: (01) the API takes the active Escritório from the parameter; (02) the selector switches through the address, needs 01; (03) links keep the Escritório, needs 02; (04) Processos and Partes tabs, needs 02; (05) Novo Cliente and Novo Reclamado dialogs, needs nothing; (06) Usuários with Vínculos, needs 02.
