# Spec: Cadastro de Usuário em modal, com a política de senha visível

> **Status:** `ready-for-agent`
> **Scope:** frontend only (the admin page `/admin/usuarios`). No change to `POST /users` or `GET /users`.
> **Builds on:** `docs/specs/usuarios-vinculo-ao-criar-e-filtro-instantaneo.md` (branch `feature/usuarios-vinculo-ao-criar-e-filtro-instantaneo`). That feature must be merged into `develop` before this one starts. It already makes "Filtrar usuários" filter as you type. It also adds OAB nº / UF da OAB, the Escritório note and the Escritório-aware toast to the create form. This spec keeps all of that and moves the form into a modal.

## Problem Statement

An admin manages users on the **Usuários** page (`/admin/usuarios`). Registering a user is awkward:

- **The registration form is always open at the top of the page.** Login, Nome, Papel, Senha, the OAB fields (for advogado), "Criar" and the Escritório note sit above the list. They take up space and compete with the list, even though the admin creates a user only now and then. Other screens already use a "Novo …" button that opens a modal (for example "Novo Processo"), so this page also looks different from them.
- **The admin doesn't learn the password rules until the request fails.** The system's password policy (ADR-0006 §5) requires at least 10 characters, 1 number, 1 symbol and 1 uppercase letter. The form doesn't show these rules or check them. The admin types a password, clicks "Criar", and the API rejects it with 422.
- **When the API rejects the password, the page doesn't say why.** `POST /users` returns the broken rules as a list of plain strings in `detail` (for example `["senha deve ter ao menos 10 caracteres"]`). The frontend's error helper only reads string details and `{ msg }` objects, so it drops these and shows the generic "Erro na operação.". The admin has to guess what is wrong.
- **Errors appear in a toast, away from the form.** A duplicate login or a missing OAB is reported in a toast that disappears. The admin has to remember it while fixing the form.

## Solution

On the Usuários page:

1. **A "Novo Usuário" button** sits in a right-aligned action row above the table, as "Novo Processo" does on the Processos list. The inline registration form and its note are removed from the page.
2. **The button opens a "Novo Usuário" modal** with the same form as today:
   - Login, Nome, Papel (advogado, assistente, admin; default advogado) and Senha.
   - "OAB nº" and "UF da OAB": shown and required only while Papel is advogado.
   - The note saying where the user will land ("O usuário será vinculado ao escritório *Nome Fantasia*.", "Sem escritório ativo: o usuário será criado sem vínculo." or the admin text). It updates when Papel changes.

   The footer has "Cancelar" and "Criar". What is sent to `POST /users` doesn't change: `escritorio_id` for advogado/assistente when there is a current Escritório, and OAB only for advogado.
3. **Saving:**
   - While the request runs, "Criar" shows a busy state and the modal can't be closed.
   - **On success** the modal closes, the list refreshes and shows the new user, the Vínculo queries are refreshed, and the toast appears as today: "Usuário criado e vinculado a *Nome Fantasia*." or "Usuário criado.".
   - **On error** the modal stays open, keeps what was typed and shows the backend's Portuguese message inside the modal instead of a toast. This covers 409 "login ja existe", 404 Escritório, 422 OAB, and a 422 password response listing every broken rule.
   - "Cancelar", the X, Escape and a click on the backdrop close the modal without saving. The next time it opens, the form is empty.
4. **The Senha field shows the password rules as a live checklist** right below it, one item per rule from ADR-0006 §5:
   - "Ao menos 10 caracteres"
   - "Ao menos 1 número"
   - "Ao menos 1 símbolo"
   - "Ao menos 1 letra maiúscula"

   Each item updates on every keystroke and shows its state with an icon *and* text, not color alone: pending (neutral) or met (success). If the admin clicks "Criar" while a rule is unmet, the request isn't sent. The unmet items turn to the error state, and the field shows the inline error "Senha não atende à política de senha.". The checklist is visible as soon as the modal opens, so the admin sees the rules before typing.

Nothing else on the page changes: "Filtrar usuários" (already live), the table columns, "Desativar", "Resetar senha" and the temporary-password banner.

## User Stories

1. As an admin, I want a "Novo Usuário" button on the Usuários page, so that I can start registering a user from where I manage users.
2. As an admin, I want the registration form out of the page until I ask for it, so that the list of users is the first thing I see.
3. As an admin, I want the "Novo Usuário" button to look and sit like the "Novo …" buttons on other screens, so that the system feels consistent.
4. As an admin, I want the button to open a modal titled "Novo Usuário", so that it's clear what I'm about to do.
5. As an admin, I want the modal to have Login, Nome, Papel and Senha, so that I can register a user just as I could before.
6. As an admin, I want Papel to default to advogado, so that the most common case needs one less choice.
7. As an admin, I want "OAB nº" and "UF da OAB" to appear in the modal only when Papel is advogado, so that I'm asked for the OAB only when it's needed.
8. As an admin, I want the OAB fields to disappear and be left out of the request when I switch to another papel, so that a stray OAB isn't stored.
9. As an admin, I want the modal to tell me which Escritório the new user will be linked to, or that there won't be a Vínculo, so that I know the result before I save.
10. As an admin, I want that note to follow the Papel I choose (admins never get a Vínculo), so that it's always accurate.
11. As an admin, I want Login, Nome, Senha (and the OAB fields for advogado) marked as required, with an inline error when left empty, so that I fix missing data before anything is sent.
12. As an admin, I want to see the password rules as soon as the modal opens, so that I know what's needed before I type.
13. As an admin, I want each rule to show as met as soon as my password satisfies it, so that I get feedback while typing.
14. As an admin, I want a rule to go back to pending when I delete the character that satisfied it, so that the checklist always matches what's in the field.
15. As an admin, I want the length rule to require at least 10 characters, so that it matches what the server enforces.
16. As an admin, I want the number rule to be met by any digit, so that it matches what the server enforces.
17. As an admin, I want the symbol rule to be met by any character that isn't a letter or a digit (including a space), so that it matches what the server enforces.
18. As an admin, I want the uppercase rule to be met by any uppercase letter, accented ones included, so that it matches what the server enforces.
19. As an admin, I want each rule's state shown with an icon and text, not only color, so that I can read it whatever my color vision.
20. As an admin who uses a screen reader, I want the checklist to be a list tied to the Senha field and each item to say whether it is met, so that I get the same feedback.
21. As an admin, I want "Criar" to refuse a password that breaks any rule, so that I don't make a request I know will fail.
22. As an admin, I want the unmet rules highlighted as errors when I try to submit, so that I see what's left to fix.
23. As an admin, I want an inline error on the Senha field when the password breaks the policy, so that the field itself tells me it's wrong.
24. As an admin, I want "Criar" to show a busy state while the request runs, so that I don't submit twice.
25. As an admin, I want the modal to stay open while the request runs, so that I don't lose track of the result.
26. As an admin, I want the modal to close after a successful registration, so that I'm back at the list.
27. As an admin, I want the toast to say whether the user was linked and to which Escritório, so that I know what was created.
28. As an admin, I want the list to refresh and show the new user after a registration, so that I can check it at once.
29. As an admin, I want the Vínculos data refreshed after a registration, so that the Vínculos page and the office selector are correct.
30. As an admin, I want the form to be empty the next time I open the modal, so that the last user's data doesn't leak into a new registration.
31. As an admin, I want a duplicate login, a missing OAB or an unknown Escritório reported inside the modal, so that I can fix it without retyping everything.
32. As an admin, I want every password rule the server rejected listed inside the modal, so that I know why it failed even if the frontend check was bypassed or got out of step.
33. As an admin, I want what I typed kept after an error, so that I only change what's wrong.
34. As an admin, I want an earlier error message cleared when I submit again or reopen the modal, so that I don't read a stale error.
35. As an admin, I want "Cancelar", the X, Escape and the backdrop to close the modal without saving, so that I can drop a registration I started by mistake.
36. As an admin, I want closing to be blocked while a request runs, so that I don't miss its result.
37. As an admin, I want keyboard focus to move into the modal when it opens and back to the page when it closes, so that I can do it all by keyboard.
38. As an admin, I want "Filtrar usuários", "Desativar", "Resetar senha" and the temporary-password banner to work as before, so that this change breaks nothing I rely on.

## Implementation Decisions

- **Frontend only.** No API, schema or migration change. `POST /users` keeps enforcing `password_policy` (ADR-0006 §5) and stays the source of truth; the frontend check is a convenience that mirrors it.
- **Modal component.** The form moves into a `NovoUsuarioModal` in the `admin` feature, built on the shared `Modal` (Radix Dialog, ADR-0011) like `NovoProcessoModal`: props `onSuccess` and `onCancel`. Into it go:
  - the form: its React Hook Form instance (`login`, `nome`, `role`, `password`, `oab_numero`, `oab_uf`), the OAB fields shown by Papel, and the Escritório note;
  - the request: the body builder (`criarBody`), the create mutation, the success toast and the Users + Vínculos invalidation;
  - the modal state: the busy state and the in-modal error.

  The modal reads the current Escritório from the office context itself. The footer holds "Cancelar" (secondary) and "Criar" (primary, `type="submit"` tied to the form by `form` id). `closeDisabled` is true while the mutation is pending. The form uses `<FormProvider>` with `noValidate` and the `fields/` components (`Field`, `SelectField`), as ADR-0010's amendment requires.
- **Open state.** The page holds a local `open` boolean. The modal is mounted only while open, so each opening starts with an empty form and no stale error. Unlike Processos, there is no `?novo=1` URL parameter: no old URL has to survive.
- **Button placement.** The "Novo Usuário" `Button` (primary) goes in a right-aligned action row (`flex justify-end`) between the filter and the table, the same way the Processos list places "Novo Processo".
- **On success** the modal shows the toast (same texts as today), invalidates the Users queries and the Vínculo queries (as the page does today), then calls `onSuccess`, and the page closes it.
- **On error** the modal shows `apiErrorMessage(err, 'Erro ao cadastrar usuário.')` in a `role="alert"` paragraph inside the modal, not a toast. It keeps the form values. "Desativar" and "Resetar senha" keep their toasts.
- **`apiErrorMessage` reads plain-string arrays.** It now also accepts `detail` arrays whose items are plain strings, not only `{ msg }` objects (FastAPI validation). Messages are joined with "; ". This is what lets the 422 from `POST /users` (a list of policy messages) reach the admin. Existing behavior for string details and `{ msg }` arrays doesn't change.
- **Password rules as a pure module.** A single list of rules sits next to the other validators in `lib/validators.ts`, citing ADR-0006 §5. Each rule has an id, the checklist label and a predicate, and a helper returns which rules a password meets. The predicates mirror the Python ones:
  - length: `length >= 10` (characters as JavaScript counts them; the edge case of astral characters is accepted);
  - number: any Unicode decimal digit (`\p{Nd}`);
  - symbol: any character that isn't a letter or a number (`[^\p{L}\p{N}]`), so a space counts, as with Python's `not c.isalnum()`;
  - uppercase: any uppercase letter (`\p{Lu}`).

  The Senha field's validation rule uses this module (fails with "Senha não atende à política de senha." when any rule is unmet). So does the checklist, and the two can't drift apart.
- **Password checklist component.** A `SenhaPolicyChecklist` (a small presentational component in the `admin` feature, since only this form uses it today) reads the password with `useWatch` (so only it re-renders on each keystroke) and renders a `<ul>` linked to the Senha input through `aria-describedby`. Each `<li>` shows an icon and the label, plus visually hidden text "atendido" / "não atendido". States: pending (`text-muted`), met (`text-success`), and unmet after a submit attempt (`text-error`, driven by the form's `isSubmitted`/field error). Colors use Tailwind theme names only (no hex or raw palette classes), as the ADR-0011 amendment requires.
- **Unchanged.** "Filtrar usuários" (live, URL `?busca=` with history replace), table columns, "Desativar", "Resetar senha", the temporary-password banner, `useUsers`, the request body rules and the route guard (`RequireRole roles={['admin']}`).

## Testing Decisions

- **One seam: the Usuários page.** All behavior is tested by rendering `AdminUsuarios` with a mocked `fetch`, `QueryClientProvider`, `ToastProvider`, a `MemoryRouter` and the current-Escritório setup that `AdminUsuarios.test.tsx` already uses. No separate unit tests for the rules module, the checklist or `apiErrorMessage`; they are covered through the page.
- **Good tests check what the admin sees and what goes over the wire:** roles and accessible names (`getByRole('dialog', { name: 'Novo Usuário' })`, `getByRole('button', { name: 'Novo Usuário' })`), visible text, and the body of the `POST /users` request. Not component state, hook calls or query keys.
- **Existing create-form tests move into the modal:** each first clicks "Novo Usuário" and asserts inside the dialog. Each also uses a password that meets the policy, since some current fixtures (for example `Secreta1!`, 9 characters) would now be blocked on the client. Their assertions on bodies, OAB fields, the Escritório note and toasts stay. API-error cases now expect the message inside the modal, not in a toast.
- **New cases:**
  - the inline form and note are gone: no Login/Senha fields on the page until "Novo Usuário" is clicked;
  - opening the modal shows the four rules, all pending;
  - typing a password marks each rule met or pending, including going back to pending on deletion; a space counts as a symbol and an accented uppercase letter counts as uppercase;
  - submitting with an unmet rule sends no `POST`, shows "Senha não atende à política de senha." and marks the unmet rules as errors;
  - a valid submit closes the modal, shows the toast and refetches the list;
  - 409 `{ detail: 'login ja existe' }` keeps the modal open with the values and shows the message inside it;
  - 422 `{ detail: ['senha deve ter ao menos 10 caracteres', 'senha deve conter ao menos 1 símbolo'] }` shows both messages inside the modal (bypassing the client check with a mocked response to a valid-looking password);
  - "Cancelar" closes without a `POST`, and reopening shows an empty form with Papel back to advogado;
  - the filter, "Desativar", "Resetar senha" and temporary-password tests keep passing unchanged.
- **Prior art:** `AdminUsuarios.test.tsx` (this page, including its office-context setup); `ProcessoList.novo.test.tsx` for the modal flow and the busy, success and error states.

## Out of Scope

- Any backend change: password policy rules, messages, `POST /users` responses or `GET /users`.
- "Filtrar usuários": already filters as you type (previous feature).
- A password-strength meter beyond the four policy rules, a "show password" toggle, or password confirmation (typing it twice).
- Using the checklist anywhere else (login, a user changing their own password, the temporary password from "Resetar senha"). The rules module can be reused later.
- Editing an existing user from the modal.

## Further Notes

- ADR-0006 §5 is the source of the policy. If it changes, both `password_policy` on the backend and the frontend rules module must change together.
- The `apiErrorMessage` fix also improves any other endpoint that returns `detail` as a list of plain strings.
- Domain vocabulary: **User** (Usuário) and its global **papel** (`admin`, `advogado`, `assistente`); **Vínculo** with the current **Escritório**; the **Oab** required for an `advogado` Vínculo.
