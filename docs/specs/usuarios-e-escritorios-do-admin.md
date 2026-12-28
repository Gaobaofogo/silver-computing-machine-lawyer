# Spec: Admins see only the Usuários and Escritórios they administer

> **Status:** `ready-for-agent`
> **Area:** backend (`GET /users`, `POST /users`, `PATCH /users/{id}/desativar`, `POST /users/{id}/resetar-senha`, `POST /vinculos`, `DELETE /vinculos/{id}`, every `/escritorios` admin route, a new Alembic migration, a new `manage.py` command) and frontend (Usuários page, "Novo usuário" modal, "Remover vínculo").
> **Builds on:** `docs/specs/vinculos-escritorio-atual.md`. That spec introduced the ownership rule (the admin is the Escritório's Responsável or has a Vínculo in it) for the Vínculo routes and left the `/escritorios` routes out of scope. This spec extends the same rule to Usuários and Escritórios.
> **Decisions:** ADR-0008 §2 (Vínculo N:N with papel), §5 ("Admin enxerga apenas seus escritórios") and §6 (activating an Escritório requires a Vínculo). This spec amends §5 (see Implementation Decisions).

## Problem Statement

On the Usuários page (`/admin/usuarios`) an admin sees **every** User in the system, including people who work only in other admins' Escritórios and with whom they have no relationship. The backend returns all Users to any admin. Deactivating a User or resetting their password also works on any User id. One admin can lock out, or take over the password of, another admin's people. The Escritórios admin page has the same gap. It lists every Escritório, and any admin can edit or delete any Escritório, its logo and its Documentos do Escritório. All of this breaks ADR-0008 §5.

Separately, an admin can't link a User to some of their own Escritórios. "Vincular" only links into the **active** Escritório, and the sidebar selector only offers Escritórios where the admin has a Vínculo. Until the recent fix ("vincular o Responsável ao Escritório criado"), creating an Escritório did not link its Responsável. Existing data was never updated, so an Escritório created before that fix never appears in the selector. Its Responsável can never activate it and can't link anyone to it.

Making the Usuários list depend on Vínculos creates one more problem. A User with no Vínculo anywhere would vanish for every admin and could never be linked again. Today that happens when a User is created with no active Escritório or as an admin, or when their last Vínculo is removed.

## Solution

- **One ownership rule everywhere.** An admin **administers** an Escritório when they are its Responsável or have a Vínculo in it. The Vínculo routes already use this rule. Usuários and Escritórios now follow it too.
- **Usuários page lists only my people.** The list shows the Users with a Vínculo in at least one Escritório the admin administers, whichever Escritório is active. The admin always sees themselves. Another global admin appears only when they have a Vínculo in one of those Escritórios. The "Neste escritório" column, its filter and the "Vincular" / "Remover vínculo" actions still refer to the active Escritório. "Sem vínculo" in that filter now means "linked to one of my Escritórios, but not to this one".
- **Actions on users follow the list.** "Desativar" and "Resetar senha" work only on Users the admin can see in the list. Any other User answers 404, the same as an unknown id. A User shared with another admin's Escritório can still be deactivated or reset by either admin. To cut access only from my Escritório, I use "Remover vínculo".
- **Escritórios page lists only my Escritórios.** The list, consulting, editing, deleting, the logo and the Documentos do Escritório all follow the rule. Any other Escritório answers 404, the same as one that doesn't exist.
- **Every advogado and assistente always has at least one Vínculo.**
  - "Novo usuário" always links the new User to the active Escritório. Without an active Escritório the button is disabled and the page shows the existing note: "Sem escritório ativo: vincule-se a um escritório para gerenciar vínculos."
  - "Novo usuário" no longer offers the papel admin. New global admins come only from `scripts/manage.py create-admin`.
  - "Remover vínculo" on a User's last Vínculo is refused with the message "Último vínculo do usuário: desative o usuário em vez de remover o vínculo." The admin uses "Desativar" instead.
- **Old Escritórios become reachable.** A migration gives every existing Escritório's Responsável the Vínculo they are missing. That Escritório then appears in the sidebar selector, so the admin can activate it and link people there. "Vincular" keeps linking only into the active Escritório.
- **Recovering Users who already have no Vínculo.** A new server-side command, `scripts/manage.py link-user`, links a User (by login) to an Escritório with a papel. These Users can't be inferred by the migration and aren't visible in the UI.

## User Stories

1. As an admin, I want the Usuários page to list only people linked to my Escritórios, so that I don't see people I have no relationship with.
2. As an admin with several Escritórios, I want to see the people of all of them in one list, so that I don't have to switch Escritório to find someone.
3. As an admin, I want to see myself in the Usuários list, so that I can link myself to another of my Escritórios.
4. As an admin, I want another admin to appear in my list only when linked to one of my Escritórios, so that the rule is the same for everyone.
5. As an admin, I want the "Neste escritório" column and filter to keep referring to the active Escritório, so that I can tell who already works here.
6. As an admin, I want "Sem vínculo" in the filter to show my people who aren't in the active Escritório, so that I can find who to link here.
7. As an admin, I want to be unable to deactivate a User outside my Escritórios, even by calling the API directly, so that another admin's people are safe from me (ADR-0008 §5).
8. As an admin, I want to be unable to reset the password of a User outside my Escritórios, so that I can't take over someone else's account.
9. As an admin, I want a User outside my Escritórios to look the same as an unknown User (404), so that the API doesn't reveal who exists.
10. As an admin, I want to deactivate or reset a User I share with another admin's Escritório, so that I can act on my own people without asking.
11. As an admin, I want the Escritórios page to list only my Escritórios, so that I don't see other admins' offices.
12. As an admin, I want to be unable to view, edit or delete another admin's Escritório, so that each admin's offices stay separate.
13. As an admin, I want to be unable to change another admin's Escritório logo or Documentos do Escritório, so that their reports can't be altered by me.
14. As an admin, I want an Escritório I don't administer to look the same as one that doesn't exist (404), so that the API doesn't reveal other offices.
15. As an admin, I want every new advogado or assistente linked to the active Escritório, so that nobody is created without an office.
16. As an admin, I want the "Novo usuário" modal to name the Escritório the new User will be linked to, so that I don't create them in the wrong one.
17. As an admin with no active Escritório, I want "Novo usuário" disabled with an explanation, so that I know to link myself first.
18. As an admin, I want "Novo usuário" to offer only Advogado and Assistente, so that I don't create a global admin by accident.
19. As an admin, I want a clear message when I try to remove someone's last Vínculo, so that I deactivate them instead of losing track of them.
20. As an admin, I want "Remover vínculo" to keep working when the User has other Vínculos, so that I can still take someone out of one office.
21. As an admin who created Escritórios before the Responsável fix, I want them to appear in the sidebar selector, so that I can activate them and link people there.
22. As the Responsável of an old Escritório, I want my missing Vínculo to be advogado when I have an OAB and assistente otherwise, so that it matches what creating an Escritório does today.
23. As an operator, I want to link a User to an Escritório from the server, so that I can recover Users who no longer have any Vínculo.
24. As an operator, I want `link-user` to apply the same rules as the API (OAB for advogado, no duplicate Vínculo), so that it can't create invalid data.
25. As an admin choosing an Escritório's Responsável, I want to pick from my own people, so that I can't hand an Escritório to someone I don't administer.
26. As an advogado or assistente, I want nothing to change for me, so that this change doesn't affect daily work.
27. As a keyboard or screen-reader user, I want the disabled "Novo usuário" button and the refusal message to stay accessible, so that I understand why an action isn't available.

## Implementation Decisions

**Domain and documentation**

- Amend ADR-0008 §5. An admin administers an Escritório when they are its Responsável or have a Vínculo in it. The admin sees only those Escritórios, and only the Users with a Vínculo in at least one of them (plus themselves). Anything outside answers 404.
- Add the invariant to `judis-advocacia/GLOSSARY.md`: every advogado and assistente always has at least one Vínculo, and global admins are created only by `create-admin`. Also record the `link-user` command in the same entry.
- Update `docs/glossario-erros.md` for the new and changed responses listed below.

**Backend: visibility of Users**

- Add one service function in the vínculo/usuário service area: "the Users this admin can see". These are the Users with a Vínculo in an Escritório the admin administers (Responsável or Vínculo), plus the admin themselves. It reuses the existing ownership rule (`admin_administra_escritorio`) as its definition and must not grow a second copy of it. Prefer one query over a loop per Escritório.
- Add one check built on it: "this admin can see this User". The list and the two User actions use it.
- `GET /users`: returns only the visible Users, ordered by login as today. The response shape is unchanged.
- `PATCH /users/{id}/desativar` and `POST /users/{id}/resetar-senha`: a User the admin can't see answers 404 `usuario nao encontrado`, before any other check. The "last active admin" 409 rule is unchanged.
- The routes need the calling admin (`current_user`) as well as `require_role("admin")`.

**Backend: creating Users**

- `POST /users`:
  - `escritorio_id` becomes **mandatory**. Missing → 422 `escritorio obrigatorio`.
  - Papel `admin` is no longer accepted. → 422 `papel admin so pode ser criado por create-admin`.
  - Ownership (404 `escritorio nao encontrado`), OAB (422) and duplicate login (409) are unchanged.
  - The User and their Vínculo are still created in one commit.
- The admin-related branches of the user service (admin ignores `escritorio_id`, admin gets no Vínculo) go away with the papel.

**Backend: removing Vínculos**

- `DELETE /vinculos/{id}`: if the Vínculo's User has papel advogado or assistente and this is their only Vínculo → 409 `ultimo vinculo do usuario; desative o usuario`, and nothing is deleted. The ownership 404 comes first.
  - *Decided in review (2026-12-28):* only Vínculos in Escritórios that still exist count. Deleting an Escritório leaves its Vínculos in the database (`DELETE /escritorios` is unchanged), and those don't count as another Vínculo.
- A global admin's last Vínculo can still be removed, because the invariant covers only advogado and assistente. That admin then disappears from other admins' lists, but keeps their global role and the Escritórios where they are Responsável.

**Backend: creating Vínculos** (*decided in review, 2026-12-28*)

- `POST /vinculos`: the target User must be visible to the calling admin. Any other User answers 404 `usuario nao encontrado`, the same as an unknown id. Otherwise an admin who knows the id of another admin's User could link them and then deactivate them or reset their password. Admins can still link themselves, and `link-user` has no such check.

**Backend: Escritórios**

- `GET /escritorios`: lists only the Escritórios the admin administers.
- `GET /escritorios/{id}` already allows members. For an admin caller it uses the ownership rule instead of "any admin passes". `GET /escritorios/{id}/logo` follows the same rule. The existing `_membro_ou_admin` check is the place to change.
- `PUT /escritorios/{id}`, `DELETE /escritorios/{id}`, `PUT` and `DELETE /escritorios/{id}/logo`, and `GET` and `PUT /escritorios/{id}/documentos/{documento}` use the ownership rule. Outside it they answer 404 `escritorio nao encontrado`, before reading or changing anything.
- `POST /escritorios` already links the Responsável. *Decided in review (2026-12-28):* it also links the admin who creates it, when they aren't the Responsável, with the same papel rule (advogado with a complete OAB, otherwise assistente). Without that Vínculo the creator couldn't list the Escritório or upload its logo. An Escritório can have several admins linked to administer it.
- *Decided in review (2026-12-28), from user story 25:* the Responsável must be a User visible to the calling admin (themselves included). `POST /escritorios`, and `PUT /escritorios/{id}` when `responsavel_id` changes, otherwise answer 422 `responsavel nao encontrado`, the same for an unknown id and an invisible User, before writing anything. Otherwise naming another admin's User as Responsável would link them and make them visible to the creator. On `PUT`, an unchanged Responsável stays accepted, even one that isn't a User or isn't visible, and the ownership 404 comes first.
- Add one dependency or helper for "Escritório from the path that this admin administers, or 404" and reuse it on every route. The routes must not repeat the check inline.

**Backend: data migration**

- Add a new Alembic migration. For every Escritório whose Responsável is an existing User without a Vínculo there, create that Vínculo: advogado if the User has a complete OAB, otherwise assistente. This is the same rule as `vincular_responsavel`.
  - A Responsável that isn't a User is skipped.
  - An existing Vínculo is left as is.
  - Running it twice changes nothing.
- The downgrade does nothing, because the migration can't tell its Vínculos apart from ones created later.

**Backend: `manage.py link-user`**

- Add a subcommand: `link-user --login <login> --escritorio <escritorio_id> --papel <advogado|assistente>`. It calls the same service function the API uses to create a Vínculo (OAB check, duplicate check) and needs no ownership check, because it runs on the server.
- Exit codes and messages:
  - unknown login or Escritório → message and non-zero exit;
  - missing OAB for advogado → the API's OAB message and non-zero exit;
  - existing Vínculo → `vinculo ja existe` and non-zero exit;
  - success → prints the new Vínculo.

**Frontend: Usuários page**

- The list keeps loading `/users` in `mode: 'client'`. The visible rows change because the backend changed, and the page needs no new filter.
- Its tests must reflect that the "Sem vínculo" filter value now means "not in the active Escritório" among the admin's own Users. The label and the value in the address stay the same.
- "Novo usuário" is disabled when there is no active Escritório, with the existing no-office note next to it.
- "Remover vínculo" shows the API's 409 message in the error toast. The row and its Vínculo stay as they were.
- The Usuários page and its hook need no change to their request path. `dev-proxy.test.ts` must still pass.

**Frontend: "Novo usuário" modal**

- The Papel options are Advogado and Assistente only, and the default stays Advogado. Remove the admin option and the admin note ("Administradores não recebem vínculo").
- The request always sends the active Escritório's `escritorio_id`.
- The note always names the Escritório: "O usuário será vinculado ao escritório *Nome Fantasia*." Use "ao escritório ativo" when the name didn't load.
- The success toast always says the User was created and linked.

**Frontend: Escritório form (Responsável)**

- The Responsável dropdown keeps using `/users`, so it now offers only the admin's visible Users. This needs no code change, but its tests must not assume Users outside the admin's Escritórios are listed.

## Testing Decisions

Test external behaviour only. For the backend that means HTTP status, response body and the rows that exist afterwards. For the frontend it means what the admin sees and what goes over the network.

**Backend seam: the HTTP routes through `TestClient`** (prior art: `test_users_crud_create_list.py`, `test_users_crud_desativar_reset.py`, `test_users_create_com_vinculo.py`, `test_vinculo_delete.py`, `test_vinculos_posse_admin.py`, `test_escritorio.py`, `test_api_escritorio_logo.py`, `test_api_documentos_escritorio.py`). Build the data with two admins, each the Responsável of their own Escritório, plus Users linked to one, to both, or to neither. Cover:

- `GET /users`:
  - Admin A sees their own Users, Users shared with admin B's Escritório, and themselves.
  - Admin A doesn't see B's exclusive Users, Users with no Vínculo, or admin B (unless B is linked to one of A's Escritórios).
  - An admin who is linked to an Escritório without being its Responsável sees that Escritório's Users.
- Desativar and resetar-senha: a visible User → 200. A shared User → 200. A User outside A's Escritórios → 404, and the row is unchanged (still active, same password hash).
- `POST /users`: no `escritorio_id` → 422 and no row. Papel admin → 422 and no row. The existing success, OAB, duplicate-login and other-office 404 cases keep passing.
- `DELETE /vinculos/{id}`:
  - The last Vínculo of an advogado or assistente → 409, and the row still exists.
  - A Vínculo of someone who has another → 200.
  - The last Vínculo of a global admin → 200.
  - Another admin's Escritório → 404 (unchanged).
- Escritórios:
  - The list returns only A's Escritórios.
  - Each per-id admin route (consult, edit, delete, logo upload/removal/read, Documentos read/write) → 404 for B's Escritório, with the data unchanged.
  - The same routes succeed for A's Escritório, both as Responsável and as an admin who has a Vínculo there.
  - A member advogado still reads their own Escritório and its logo.
- Update the existing tests that call these routes as an admin who doesn't administer the Escritório or User, by setting that admin up as Responsável or as linked. Don't change what they assert.

**Backend seam: the migration** (prior art: `test_migracao_0004_textos_escritorio.py`, `test_migracao_0007_retira_textos_escritorio.py`):

- A Responsável with an OAB and no Vínculo gets an advogado Vínculo. One without an OAB gets an assistente Vínculo.
- An existing Vínculo is untouched, a Responsável that isn't a User is skipped, and a second run changes nothing.

**Backend seam: the CLI** (prior art: `test_manage_cli.py`):

- `link-user` creates the Vínculo.
- An unknown login, an unknown Escritório, advogado without an OAB, and a duplicate each exit non-zero with their message and create no row.

**Frontend seam: the `AdminUsuarios` and `NovoUsuarioModal` components** under Vitest + Testing Library with mocked fetch and `useCurrentOffice` mocked (prior art: `AdminUsuarios.test.tsx`). Cover:

- The modal's Papel options are Advogado and Assistente only, and the request always carries the active `escritorio_id`.
- "Novo usuário" is disabled with the no-office note when there is no active Escritório.
- A 409 on "Remover vínculo" shows the API message, and the row keeps its Vínculo.
- Rewrite the existing tests that create an admin through the modal, or create a User without an active Escritório, for the new behaviour. Don't keep them as they are.

## Out of Scope

- Linking a User into an Escritório other than the active one from the UI. Switch Escritório first.
- A "criado por" field on User, or any other way to see Users who have no Vínculo in the UI.
- Creating global admins from the UI, or listing all global admins.
- Changing who may deactivate a User shared between admins (either admin may).
- Changing the sidebar selector, `GET /vinculos/me`, `GET /me` or the JWT.
- Moving an Escritório to another Responsável and linking the new one automatically when the Responsável is edited.

## Further Notes

- The ownership rule (`admin_administra_escritorio`) is now the single definition behind Vínculos, Usuários and Escritórios. If ADR-0008 §5 later changes (e.g. "Responsável only"), it changes in one place.
- The order of delivery matters. The migration and `link-user` should ship before or with the list change. Otherwise Responsáveis of old Escritórios briefly lose sight of their own people.
- After the migration, an Escritório whose Responsável isn't a User remains unreachable from the selector. `link-user` is the way to fix it.
- The 409 on the last Vínculo applies only to advogado and assistente. Global admins are outside the "at least one Vínculo" rule because they are global by definition.
