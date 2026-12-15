# Spec: Vínculos: work on the current Escritório only, one ownership rule for admins

> **Status:** `ready-for-agent`
> **Area:** frontend (Admin "Gestão de Vínculos" page, `/admin/vinculos`) and backend (`POST /vinculos`, `DELETE /vinculos/{id}`, `GET /vinculos/escritorio/{id}`).
> **Builds on:** `docs/specs/usuarios-vinculo-ao-criar-e-filtro-instantaneo.md`. That spec made the Usuários page link new Users to the current Escritório and put the ownership rule in `services/usuario.py`. This spec reuses both. It ships on the same feature branch.
> **Decisions:** ADR-0008 §2 (Vínculo N:N with papel) and §5 ("Admin enxerga apenas seus escritórios").

## Problem Statement

On the Vínculos page the admin types a login, picks a Papel and picks an **Escritório** from a dropdown. The dropdown lists **every** Escritório in the system, including other admins' offices, and the backend accepts any of them. `POST /vinculos` only checks that the Escritório exists. One admin can link anyone into another admin's office, which breaks ADR-0008 §5. Listing an office's Vínculos has the same gap: every admin passes the check. Removing a Vínculo already enforces an owner rule, but a different one (responsável only), so the three operations disagree.

The page also doesn't match the rest of admin, which now works on the **current Escritório**, the one active in the office selector. The Usuários page links new Users to the current Escritório without asking. On Vínculos the admin picks an office by hand. If they leave the dropdown empty, the page silently uses the first office in the list.

The table lists only the admin's **own** Vínculos (`/vinculos/me`), not the Vínculos of the office being managed. A Vínculo created for someone else never shows up on the page that created it, so the admin can't see or remove it.

The filters need a "Filtrar" click, unlike the Usuários page.

## Solution

- **No "Escritório" field.** The form has "Login do usuário", "Papel" and "Vincular". A Vínculo is always created in the **current Escritório**. A note above the form names it: "Os vínculos são criados no escritório *Nome Fantasia*."
- **No current Escritório.** If the admin has no current Escritório (they belong to no office), the form is disabled. The note says: "Sem escritório ativo: vincule-se a um escritório para gerenciar vínculos." The table is not loaded.
- **The table lists the current Escritório's Vínculos** (every User linked to it), not the admin's own. Changing the office in the selector reloads the table for the new office.
- **Filters apply instantly.** The "Filtrar por escritório" filter is removed, since the table is now a single office. "Filtrar por papel" applies the moment it changes, and the "Filtrar" button is removed, as on the Usuários page.
- **One ownership rule on the backend.** An admin manages an Escritório when they are its **responsável** or have a **Vínculo** in it. The same rule applies to:
  - creating a User with a Vínculo (`POST /users`, already),
  - creating a Vínculo (`POST /vinculos`),
  - removing a Vínculo (`DELETE /vinculos/{id}`),
  - listing an Escritório's Vínculos as an admin (`GET /vinculos/escritorio/{id}`).

  An office outside the rule answers **404**, the same as an office that doesn't exist, so the API doesn't reveal which offices exist.

## User Stories

1. As an admin, I want Vínculos created in the Escritório I'm working in, so that I never have to pick the office by hand.
2. As an admin, I want to see which Escritório a new Vínculo will go to before I click "Vincular", so that I don't link someone to the wrong office.
3. As an admin, I want the Vínculos page to follow the office selector, so that switching office switches what I manage.
4. As an admin, I want the table to list every Vínculo of the current Escritório, so that I can see who works there.
5. As an admin, I want a Vínculo I just created to appear in the table right away, so that I know it worked.
6. As an admin, I want to remove any Vínculo of the current Escritório from the table, so that I can revoke access.
7. As an admin, I want the table to show each Vínculo's User login, Papel and creation date, so that I can tell the rows apart.
8. As an admin, I want "Filtrar por papel" to apply the moment I change it, so that I don't need an extra click.
9. As an admin, I want the papel filter kept in the URL, so that a reload keeps my view (ADR-0012).
10. As an admin, I want changing the papel filter not to add a history entry per change, so that Back leaves the page.
11. As an admin with no current Escritório, I want the page to tell me why I can't create Vínculos, so that I know to link myself first.
12. As an admin with no current Escritório, I want the "Vincular" button disabled, so that I can't send a request that would fail.
13. As an admin, I want the same error messages as today for an unknown login, missing OAB for advogado, and duplicate Vínculo, so that I know what to fix.
14. As an admin, I want to be unable to create a Vínculo in an office I don't manage, even by calling the API directly, so that each admin's offices stay separate (ADR-0008 §5).
15. As an admin, I want to be unable to remove a Vínculo from an office I don't manage, so that another admin can't revoke my people.
16. As an admin, I want to be unable to list the Vínculos of an office I don't manage, so that I can't see who works for another admin.
17. As an admin who was linked into an office but isn't its responsável, I want to manage its Vínculos like the responsável, so that the rule is the same on every screen.
18. As an admin, I want an office I don't manage to look the same as one that doesn't exist (404), so that the API doesn't reveal other offices.
19. As an advogado or assistente, I want to keep seeing my own office's Vínculos as today, so that this change doesn't lock members out.
20. As a keyboard or screen-reader user, I want the form, the note and the papel filter to keep visible labels and accessible names, so that I can use the page.

## Implementation Decisions

**Backend: one ownership rule**

- Move the rule "the admin manages this Escritório" (responsável **or** has a Vínculo there) out of `services/usuario.py`, where it is a private helper today, into one shared function in the vínculo service area. Every place that needs it calls this function. It answers "not found" both when the Escritório doesn't exist and when the admin doesn't manage it.
- `POST /vinculos`: needs the calling admin (`current_user`) as well as `require_role("admin")`. Order of checks:
  1. target User not found → 404 `usuario nao encontrado` (unchanged);
  2. Escritório not found **or** not managed by the caller → 404 `escritorio nao encontrado`;
  3. OAB rule → 422 (unchanged message);
  4. duplicate → 409 `vinculo ja existe` (unchanged).

  The request body is unchanged: `user_id`, `escritorio_id`, `role`. The frontend sends the current Escritório's id. Following `docs/backend-patterns.md`, the rules live in a service function and the route only maps that function's exceptions to HTTP, as `POST /users` now does.
- `DELETE /vinculos/{id}`: replace the "responsável only" check with the shared rule. A Vínculo in an office the caller doesn't manage, or that doesn't exist → 404 `vinculo nao encontrado` (unchanged message). Removing a Vínculo is now also allowed for an admin who has a Vínculo in that office without being its responsável. The user chose to loosen it this way so that all four operations follow one rule.
- `GET /vinculos/escritorio/{id}`: for a caller with role admin, use the shared rule instead of "any admin passes". Non-admin callers keep today's rule (they must be a member). The error stays 404 `escritorio nao encontrado`.
- `GET /vinculos/me` is unchanged (the office context uses it).
- Update `docs/glossario-erros.md` for the changed status codes on the three routes.
- Existing backend tests that create, list or delete Vínculos as an admin who doesn't manage the office must be updated to set the admin up as responsável or as a member. Their assertions don't change.

**Frontend: Vínculos page (`AdminVinculos`)**

- Read the current Escritório from `useCurrentOffice()`, the same hook the Usuários page uses.
- Remove the "Escritório" `SelectField`, the `escritorio_id` form value, the silent "use the first office" fallback and the `GET /escritorios` query. The office name comes from the current Escritório.
- The note above the form names the current Escritório by `nome_fantasia`, or shows the no-office text from Solution. With no current Escritório the "Vincular" button is disabled.
- Table data: `useEntityList` on `/vinculos/escritorio/{escritorio_id}` of the current Escritório (`mode: 'client'`). With no current Escritório the query is not run, and the table shows the empty state with the no-office text.
- Table columns: Usuário (login), Papel, Criado em, Ações. The "Escritório" column is removed because every row belongs to the current office.
- Filters: only `role`. It applies on change via `setFilters({ role }, { replace: true })`, as the Usuários filter does, with no "Filtrar" button and no filter `<form>`. Remove the local `filtros` mirror state and its sync effect.
- After creating or removing a Vínculo, invalidate the current office's list and the `['vinculos']` queries. If the new Vínculo is the admin's own, the office context picks it up.
- The `user_id` lookup by login is unchanged ("Usuário não encontrado").
- `/vinculos` is already forwarded by the dev proxy as a prefix. Check that `dev-proxy.test.ts` still passes with the new list path.

## Testing Decisions

Test external behaviour only. For the backend that means HTTP status, response body and the rows that exist afterwards. For the frontend it means what the admin sees and what goes over the network.

**Backend seam: `POST /vinculos`, `DELETE /vinculos/{id}` and `GET /vinculos/escritorio/{id}` through `TestClient`** (prior art: `test_vinculo.py`, `test_vinculo_delete.py`, `test_vinculo_oab.py`, `test_users_create_com_vinculo.py`). Cover:
- Create: responsável → 201; admin with a Vínculo who isn't responsável → 201; admin who manages neither → 404 `escritorio nao encontrado` and no row; nonexistent Escritório → the same 404. Unknown user 404, OAB 422 and duplicate 409 still work.
- Delete: responsável → 200; admin member who isn't responsável → 200 (newly allowed); other office → 404 and the row still exists.
- List: admin who manages the office → 200 with every Vínculo of the office (including other Users'); admin who doesn't manage it → 404; a member advogado/assistente → 200 (unchanged); a non-member → 404.
- `POST /users` still passes its tests after the rule moves (no behaviour change).

**Frontend seam: the `AdminVinculos` component** under Vitest + Testing Library with mocked fetch and `useCurrentOffice` mocked, as `AdminUsuarios.test.tsx` does. Cover:
- No "Escritório" field. The note names the current Escritório.
- "Vincular" sends `POST /vinculos` with `user_id`, `role` and the current Escritório's `escritorio_id`, then the toast appears and the table is fetched again.
- The table fetches `/vinculos/escritorio/{current id}` and lists other Users' Vínculos (login, papel, date).
- With no current Escritório: the form is disabled, the note shows the no-office text, and there is no request to `/vinculos/escritorio/...`.
- "Filtrar por papel" narrows the table on change. There is no "Filtrar" button and no "Filtrar por escritório".
- Remove (confirmed and cancelled), unknown login, and the API error toast tests are kept and adapted.
- Rewrite the existing tests that pick an Escritório in the form (e.g. "office selector dropdown appears…", the "form submits … escritorio_id" pair, "filtra vínculos por papel e por escritório") for the new behaviour. Don't keep them as they are.

## Out of Scope

- Creating a Vínculo in an office other than the current one. Switch office first.
- Picking the User from a list instead of typing the login.
- Editing a Vínculo's papel (remove and create again, as today).
- Ownership checks for `/escritorios` routes (list, update, logo), which are a separate ADR-0008 §5 concern.
- Changes to `GET /vinculos/me`, the office selector or the JWT.

## Further Notes

- After this change, every admin operation on Vínculos goes through the one ownership rule. If ADR-0008 §5 is later clarified (e.g. "responsável only"), it changes in one place.
- Removing a Vínculo is now allowed in slightly more cases than before (admin members who aren't responsável). The user chose this.
- An admin with no Vínculo can still create Users (without a Vínculo) on the Usuários page, but can't manage Vínculos here until they are linked to an office, for example by the responsável or through `scripts/manage.py`.
