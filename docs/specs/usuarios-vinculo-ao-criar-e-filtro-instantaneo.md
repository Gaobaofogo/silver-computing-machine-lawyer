# Spec: Usuários: link the new User to the current Escritório, and filter users as you type

> **Status:** `ready-for-agent`
> **Area:** frontend (Admin "Usuários" page, `/admin/usuarios`) and backend (`POST /users`).
> **Builds on:** `docs/specs/02-associar-usuario-escritorio.md` (Vínculos page, `POST /vinculos`, OAB guard). ADR-0008 (Escritório as tenant boundary), ADR-0006 (password policy), ADR-0012 (list state in the URL).

## Problem Statement

When an admin registers a new User on the Usuários page, that User is created with no **Vínculo** to any **Escritório**. Every business route answers a User without a Vínculo with 403, so the new User logs in and lands on the no-vínculo welcome page. To make the User usable, the admin has to open the Vínculos page, look the User up again by login, pick the Escritório and the papel, and submit a second form. In practice the admin almost always wants the new User in the Escritório they are working in right now. The second step is busywork, and it is easy to forget.

A new **advogado** cannot be linked as advogado either way. The Vínculo guard requires the User's **Oab** (number and UF), and no screen lets the admin enter it.

The "Filtrar usuários" field also needs an extra click. The admin types part of a login or name and then has to press "Filtrar" before the table changes. The list is small and filtered in memory, so the button adds nothing.

## Solution

- The create form on the Usuários page links the new User to the **current Escritório** (the one active in the office selector) in the same step:
  - Papel `advogado` → User created and linked to the current Escritório with papel `advogado`. The form gets two new fields, **"OAB nº"** and **"UF da OAB"**. Both are required when Papel is `advogado` and are stored on the User.
  - Papel `assistente` → User created and linked with papel `assistente`. No OAB needed; the OAB fields are hidden.
  - Papel `admin` → User created **without** a Vínculo. The glossary says the global admin never appears in a Vínculo; an admin who needs to work in an Escritório self-links on the Vínculos page, as today.
- Creating the User and the Vínculo is **one operation**. If the Vínculo can't be created (missing OAB, Escritório not found), the User is not created either, and the admin sees the error.
- The form says where the User will land: a short note under the form names the current Escritório ("O usuário será vinculado ao escritório *Nome Fantasia*."). If there is no current Escritório (the admin has no Vínculo yet), the note says so ("Sem escritório ativo: o usuário será criado sem vínculo."). The User is then created without a Vínculo, and creation still succeeds.
- The success toast reflects what happened: "Usuário criado e vinculado a *Nome Fantasia*." or "Usuário criado." when no Vínculo was made.
- The "Filtrar" button is removed. The table filters on every keystroke in "Filtrar usuários" (case-insensitive match on login or nome, as today). Clearing the field shows every User again.

## User Stories

1. As an admin, I want a User I register on the Usuários page to be linked to the Escritório I'm working in, so that the User can start working without a second step on the Vínculos page.
2. As an admin, I want the Vínculo papel to follow the Papel I chose for the new User (advogado or assistente), so that I don't pick the same role twice.
3. As an admin, I want to see which Escritório the new User will be linked to before I click "Criar", so that I don't link someone to the wrong office.
4. As an admin, I want to switch the current Escritório in the office selector and have the Usuários form follow it, so that I can register Users for any office I belong to.
5. As an admin, I want to enter the new advogado's OAB number and UF in the same form, so that the advogado Vínculo can be created.
6. As an admin, I want "OAB nº" and "UF da OAB" to be required only when Papel is advogado, so that I'm not asked for OAB for an assistente or an admin.
7. As an admin, I want an inline error on the OAB fields when Papel is advogado and they are empty, so that I fix the form before it is sent.
8. As an admin, I want the OAB fields to disappear when I change Papel away from advogado, so that the form only shows what applies.
9. As an admin, I want a new admin User to be created without a Vínculo, so that the global admin role stays out of the tenant, as the glossary says.
10. As an admin with no current Escritório, I want to still be able to create Users, so that I can set up the system before linking myself anywhere.
11. As an admin with no current Escritório, I want the form to tell me the User will be created without a Vínculo, so that I'm not surprised later.
12. As an admin, I want the User and the Vínculo created together, so that a failure never leaves a half-registered User without an office.
13. As an admin, I want a clear error message when creation fails (login already exists, weak password, missing OAB, Escritório not found), so that I know what to fix.
14. As an admin, I want the success message to name the Escritório the User was linked to, so that I know the link was made.
15. As an admin, I want the Vínculos page to show the new Vínculo without reloading, so that both admin screens agree.
16. As a newly registered advogado or assistente, I want to land on the normal app after my first login instead of the no-vínculo welcome page, so that I can start working right away.
17. As an admin, I want the Users table to narrow down as I type in "Filtrar usuários", so that I find a User without pressing a button.
18. As an admin, I want the filter to match login or nome, ignoring case, so that it behaves as it does today.
19. As an admin, I want clearing "Filtrar usuários" to show every User again, so that I can get back to the full list quickly.
20. As an admin, I want the filter kept in the page URL, so that reloading or sharing the link keeps the filtered view (ADR-0012).
21. As an admin, I want typing in the filter not to add a browser history entry per keystroke, so that Back leaves the page instead of undoing letters.
22. As an admin, I want the filter to go back to page 1 of the table when it changes, so that I never look at an empty later page.
23. As an admin, I want pressing Enter in "Filtrar usuários" to do nothing special, so that I don't submit the create form by accident.
24. As a keyboard or screen-reader user, I want "Filtrar usuários" to keep its visible label and accessible name, so that I can still find the field.

## Implementation Decisions

**Backend — `POST /users` (admin only, unchanged authorization)**

- `UserCreate` gains three optional fields:
  - `escritorio_id` (UUID): the Escritório to link the new User to. When it is absent or null, no Vínculo is created.
  - `oab_numero` (string, max 20) and `oab_uf` (string, exactly 2 letters, stored uppercase): the User's **Oab**. They are stored on the User whenever they are sent, whatever the papel.
  - `extra="forbid"` stays.
- Rules, checked before anything is written:
  - `role = admin` together with `escritorio_id` → no Vínculo is created and `escritorio_id` is ignored. The admin role never becomes a Vínculo (glossary). The frontend never sends it for admin.
  - `escritorio_id` given but the Escritório doesn't exist → 404 `escritorio nao encontrado`. No User is created.
  - `role = advogado` with `escritorio_id` but without both OAB fields → 422 `vinculo com papel advogado exige oab preenchida` (same message as the existing guard). No User is created.
  - The existing checks are unchanged: password policy (422), duplicate login (409 `login ja existe`).
- **Atomicity:** the User row and the Vínculo row are written in one transaction. The service functions that create the User and the Vínculo today each commit on their own. The new path must not commit the User before the Vínculo exists. Either add a single service function "create User with optional Vínculo" that flushes and commits once, or give the existing functions a no-commit mode. The Vínculo papel rule (advogado needs OAB) stays in the vínculo service and is reused, not copied into the route.
- Response: same `UserOut` shape as today (now with `oab_numero`/`oab_uf` filled in), plus a `vinculo` key holding the created Vínculo (`vinculo_to_dict` shape) or `null`. `GET /users` is unchanged.
- The **frontend** sends the current Escritório explicitly; the backend does **not** read the `active_escritorio_id` cookie. A global admin can already link any User to any Escritório through `POST /vinculos`, so trusting the id the client sends grants nothing new, and the route stays easy to test.
- No schema migration: `User.oab_numero` / `User.oab_uf` already exist.

**Frontend — Usuários page (`AdminUsuarios`)**

- Reads the current Escritório from the office context (`useOffice().currentOffice`).
- Form fields: Login, Nome, Papel, Senha, and, only while Papel is `advogado`, **"OAB nº"** (`Field`, required) and **"UF da OAB"** (`SelectField` with the 27 UFs, required). Use the UF list that already exists in the codebase, not a new copy. Built with the existing `fields/` components inside the existing `FormProvider` with `noValidate`. Required-field errors follow the existing pattern ("OAB nº: campo obrigatório.").
- POST body: `{ login, nome, role, password }` plus `escritorio_id: currentOffice.escritorio_id` when Papel is advogado/assistente **and** there is a current Escritório, plus `oab_numero`/`oab_uf` when Papel is advogado. Hidden OAB fields are never sent.
- The note under the form names the current Escritório by `nome_fantasia`, or says there is none (texts in Solution). For Papel admin the note says the User will be created without a Vínculo ("Administradores não recebem vínculo.").
- On success: toast as in Solution, reset the form, invalidate the Users list queries (as today) **and** the Vínculo queries (the `entity-list` for `/vinculos/me` and any `/vinculos/escritorio/...` keys), so the Vínculos page and the office context stay correct.
- On error: toast with the API `detail` (`apiErrorMessage`), as today.

**Frontend — "Filtrar usuários"**

- Remove the "Filtrar" button and the wrapping filter `<form>`. The field is a plain labelled `Input` (same id, label "Filtrar usuários", placeholder "Login ou nome").
- Every change writes `busca` to the URL straight away through `useEntityList.setFilters`, which already resets `page`. Filtering stays client-side (`mode: 'client'`, same `matchesUser`), so no request is made per keystroke and no debounce is needed.
- Writing to the URL on each keystroke must **replace** the current history entry, not push a new one. Give `useEntityList.setFilters` an optional `{ replace: true }` option that is passed through to `setSearchParams`; the default behaviour of other lists is unchanged.
- The local `filtros` mirror state and its sync effect go away. The input is driven by `list.filters.busca`.

## Testing Decisions

Good tests here check external behaviour only. For the backend that means HTTP status, response body and the rows that exist afterwards. For the frontend it means what the admin sees and what is sent over the network. Don't assert on internal state, hook calls or query keys.

**Backend: seam `POST /users` through `TestClient`** (prior art: `test_users_crud_create_list.py`, `test_vinculo_oab.py`). Cover:
- assistente + `escritorio_id` → 201; User exists; one Vínculo `assistente` in that Escritório; response `vinculo` filled.
- advogado + `escritorio_id` + OAB → 201; User has OAB (UF uppercase); Vínculo `advogado`.
- advogado + `escritorio_id` without OAB → 422 with the guard message; **no User row** with that login (atomicity).
- `escritorio_id` of a non-existent Escritório → 404; no User row.
- admin + `escritorio_id` → 201; no Vínculo created.
- No `escritorio_id` → 201; no Vínculo; `vinculo: null` (current behaviour kept).
- Duplicate login and weak password are still 409/422 and create no Vínculo.
- Invalid `oab_uf` (not 2 letters) → 422.
- Non-admin caller still → 403.
- After creating an assistente with a Vínculo, that User passes a `require_vinculo` route (e.g. `GET /clientes` → 200). This is the end-to-end proof that the new User can work.

**Frontend: seam the `AdminUsuarios` component** under Vitest + Testing Library in a `MemoryRouter`, `QueryClientProvider` and `ToastProvider` with a mocked `fetch` (prior art: `AdminUsuarios.test.tsx`). Give it a current Escritório through the office context, either by rendering inside the real provider with `/vinculos/me` and `/escritorios` mocked, or by providing the context value directly (whichever the existing tests of context consumers already do). Cover:
- The note names the current Escritório; with no current Escritório it says the User will be created without a Vínculo.
- Creating an assistente sends `escritorio_id` of the current Escritório and no OAB keys; the toast names the Escritório.
- Choosing advogado shows "OAB nº" and "UF da OAB"; submitting them empty shows inline required errors and sends nothing; filled → body has `escritorio_id`, `oab_numero`, `oab_uf`.
- Switching Papel from advogado to assistente hides the OAB fields and leaves them out of the body.
- Papel admin → body has no `escritorio_id`.
- No current Escritório → body has no `escritorio_id`; creation still works.
- API error (e.g. 422 OAB, 404 Escritório) → toast with the `detail`.
- Filter: there is no "Filtrar" button; typing "BOB" in "Filtrar usuários" narrows the table to Bob at once (rewrite the existing filter test, which clicks the button); clearing shows all Users; Enter in the filter field does not POST `/users`.
- `useEntityList`: if it gets the `replace` option, add a case to its existing tests showing that `setFilters(..., { replace: true })` replaces the history entry and still resets `page`.

## Out of Scope

- Editing an existing User's OAB, or any other field, from the Usuários page.
- Linking the new User to more than one Escritório, or to an Escritório other than the current one, at creation time (use the Vínculos page).
- A Vínculo papel different from the User's Papel at creation time (e.g. an advogado User linked as assistente).
- Changes to `POST /vinculos`, the Vínculos page, `/me`, the JWT or the office selector.
- Server-side filtering or pagination of `GET /users`.
- Instant filtering on other lists (Clientes, Reclamados, Vínculos, Escritórios, Auditoria). Their "Filtrar" buttons stay.

## Further Notes

- The global `User.role` and the `VinculoEscritorio.role` are still separate concepts. This spec only takes the Vínculo papel from the global Papel **at creation time**, as a shortcut. They can diverge later through the Vínculos page.
- This spec makes the Usuários form the first place where an admin can enter an advogado's **Oab**. Before it, no screen set OAB at all, so advogado Vínculos could only be made for Users whose OAB was set outside the app.
- Error messages stay in Portuguese, the same strings the backend already uses (`vinculo com papel advogado exige oab preenchida`, `escritorio nao encontrado`, `login ja existe`).
