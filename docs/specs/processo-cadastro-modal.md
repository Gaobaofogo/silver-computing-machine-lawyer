# Spec: Cadastro de Processo em modal na lista de Processos

> **Status:** `ready-for-agent`
> **Replaces:** the standalone `/processos/novo` page. Its form moves into a modal opened from `/processos`.

## Problem Statement

There is no usable way to register a Processo from the interface:

- **Nothing on the `/processos` page leads to a creation form.** A `/processos/novo` page exists, but no button or link reaches it.
- **That page asks for the Cliente and the Reclamado as raw UUIDs.** The user would have to find and paste internal identifiers.
- **The page sends `status: "criado"`.** That isn't a valid `StatusProcesso`, so the API would reject the request.
- **The API crashes when valor da causa is left out.** `POST /processos` turns the missing value into a decimal and fails with 500. An assistente is never allowed to send valor da causa, so an assistente can never create a Processo. This is also why six backend tests already fail on `develop`.
- **The API doesn't check where the Cliente and Reclamado come from.** It accepts any UUID for them. A Processo can point to a Cliente or Reclamado that doesn't exist, or that belongs to another Escritório.
- **The Reclamado list has no name for pessoas físicas.** `GET /reclamados` doesn't return their `nome`, so a picker can't label them.

Today the office can't record new cases in the system. That also blocks everything built on Processos, such as the Contrato por Cliente.

## Solution

On the Processos list (`/processos`), add a **"Novo Processo"** button above the table. It opens a modal with the registration form:

- **Cliente:** a required picker, labelled by name and masked CPF.
- **Reclamado:** a required picker, labelled by name or razão social and masked CPF or CNPJ.
- **Área** and **Rito:** required selects showing readable labels.
- **Número do processo (CNJ):** optional, validated against the CNJ pattern.
- **Data de autuação:** optional.
- **Valor da causa:** optional. It is shown only to advogado and admin.
- **Observação:** optional, 2 to 2000 characters.

On submit, the modal shows a busy state. On success it closes, the list refreshes and shows the new Processo, and a confirmation toast appears. On error, the backend's Portuguese message is shown inside the modal and the form keeps what was typed.

The backend is fixed and hardened:

- `POST /processos` no longer crashes without valor da causa.
- It returns 422 when the Cliente or the Reclamado doesn't belong to the user's Escritório.
- `GET /reclamados` returns the Reclamado's `nome`.

The old `/processos/novo` URL redirects to `/processos` with the modal open, so existing bookmarks keep working.

## User Stories

1. As an advogado, I want a "Novo Processo" button on the Processos list, so that I can register a case where I'm already looking at cases.
2. As an advogado, I want the button to open a modal over the list, so that I don't lose my filters or place in the list.
3. As an advogado, I want to choose the Cliente from a list of my Escritório's Clientes by name, so that I never type or paste internal ids.
4. As an advogado, I want each Cliente option to show the name and a masked CPF, so that I can tell apart Clientes with the same name.
5. As an advogado, I want to filter the Cliente options by typing part of the name, so that I can find a Cliente quickly in a long list.
6. As an advogado, I want only active Clientes offered, so that I don't open a case for an inactive or blocked Cliente by mistake.
7. As an advogado, I want to choose the Reclamado from my Escritório's Reclamados, shown by name (pessoa física) or razão social (pessoa jurídica), so that I pick the right defendant.
8. As an advogado, I want each Reclamado option to show a masked CPF or CNPJ, so that I can tell apart Reclamados with the same name.
9. As an advogado, I want to filter the Reclamado options by typing, so that I can find one quickly.
10. As an advogado, I want a link to register a new Cliente or Reclamado when the one I need isn't listed, so that I'm not stuck.
11. As an advogado, I want Área and Rito as selects with readable labels ("Trabalhista", "Ordinário"…), so that I pick valid values.
12. As an advogado, I want the número do processo optional and checked against the CNJ pattern as I submit, so that a case can be registered before it's filed, and filed numbers are always well formed.
13. As an advogado, I want a date picker for the data de autuação, so that the date is entered in a valid format.
14. As an advogado or admin, I want to enter the valor da causa in reais with two decimals, so that the case value is recorded.
15. As an assistente, I want the valor da causa field hidden and never sent, so that I can register Processos without touching a field I'm not allowed to set.
16. As an assistente, I want to register a Processo without valor da causa and get it saved, so that I can do my data-entry work.
17. As an advogado, I want an optional Observação of 2 to 2000 characters with a visible limit, so that I can add notes about the case.
18. As an advogado, I want required fields marked and checked before the request is sent, so that I fix mistakes without waiting for the server.
19. As an advogado, I want the submit button disabled and showing "Salvando…" while the request runs, so that I don't create duplicates.
20. As an advogado, I want the modal to close on success and the list to show the new Processo, so that I can see it was saved.
21. As an advogado, I want a confirmation toast after saving, so that the success is obvious.
22. As an advogado, I want the backend's error message shown inside the modal in Portuguese with what I typed kept, so that I can correct and resubmit.
23. As an advogado, I want "Cancelar", the close button, Escape or the backdrop to close the modal without saving, so that I can back out at any time.
24. As an advogado, I want closing disabled while the request is in flight, so that I don't lose track of whether it was saved.
25. As an advogado, I want the form cleared the next time I open the modal after a successful save, so that I start a fresh case.
26. As an advogado, I want the modal fully usable by keyboard with labelled fields and errors announced, so that the form is accessible.
27. As an advogado, I want a new Processo to start as "Cadastrado", so that its status follows the normal lifecycle.
28. As an advogado, I want the API to refuse a Cliente or Reclamado that isn't in my Escritório with a clear message, so that a case never links to another office's data or to a non-existent record.
29. As an advogado, I want the API to accept a Processo without valor da causa, so that leaving the field empty never causes a server error.
30. As an assistente who sends valor da causa anyway, I want 403 "apenas advogado ou admin pode informar valor da causa", so that the role rule is enforced by the API, not just hidden in the UI.
31. As a user without a vínculo, I want the creation refused (403), so that unlinked accounts can't write data.
32. As a user who opens an old `/processos/novo` bookmark, I want to land on `/processos` with the modal open, so that the bookmark still works.
33. As a DPO, I want Clientes' and Reclamados' documents shown masked in the pickers, so that the form doesn't expose full CPF or CNPJ.

## Implementation Decisions

### Backend: `POST /processos`

- **Crash fix.** When valor da causa is absent, the data-access create function stores the model default (`0.00`) instead of converting `None` to a decimal. Present values keep today's validation: ≥ 0, ≤ 99,999,999.99, at most 2 decimals.
- **Cliente and Reclamado checks (new).** Before creating, the route loads the Cliente and the Reclamado through the `infra/database.py` getters and checks them with the tenant helper:
  - Cliente missing or in another Escritório → **422** "cliente não encontrado no escritório";
  - Reclamado missing or in another Escritório → **422** "reclamado não encontrado no escritório".

  422 is used, not 404, because the request body references an invalid entity; the route's own resource is not missing. Both checks run after the valor da causa permission check, so the existing 403 behavior is unchanged.
- **Unchanged:**
  - the gate (`require_vinculo()`: advogado, assistente and self-linked admin can create);
  - the 403 when an assistente sends valor da causa;
  - CNJ and Observação validation (422);
  - the success response: 201 with `{"status": "criado", "processo": {...}}`;
  - `status` defaults to `Cadastrado` when omitted.
- **Cliente status is not checked by the API.** The UI offers only active Clientes; the API accepts any Cliente of the Escritório, so later status changes don't break existing data flows.
- **`GET /reclamados`** adds `nome` to each item, with no other change to its shape or masking. The serializer gains the field.

### Frontend

- **`ProcessoList`** gets a "Novo Processo" primary button in the toolbar, next to the export buttons. It opens a modal on the shared `ui/Modal`, titled "Novo Processo".
- **The form component** is the old `CriarProcesso` form, reworked to render inside the modal. It:
  - receives `onSuccess` and `onCancel` callbacks instead of navigating;
  - stops sending `status`;
  - replaces the two UUID text inputs with pickers;
  - uses React Hook Form, as the Cliente and Reclamado registration forms do.
- **Pickers:**
  - **Cliente:** data from `GET /clientes?status=Ativo`. The label is `{nome_completo} — {CPF masked}`; the CPF is masked client-side whatever the role.
  - **Reclamado:** data from `GET /reclamados`. The label is `{nome | razao} — {CPF | CNPJ masked}`.
  - Both use an accessible combobox (input + listbox) that filters by text client-side, and submit the selected id. Loading, error and "nenhum resultado" states are shown.
  - Each picker has a link to `/clientes/novo` or `/reclamados/novo`, which opens in the same tab. Unsaved modal data is lost; this is accepted.
- **Labels:** Área and Rito options use readable labels (accents, as in the reports' label tables), while the value sent is the enum value.
- **Valor da causa:** rendered only when the user role is `advogado` or `admin`, as today, and sent as a decimal string.
- **Submit:**
  - client-side checks for required fields, the CNJ pattern and the Observação length;
  - a TanStack Query mutation;
  - on success it invalidates the `['processos']` queries, closes the modal, shows a toast through the shared `ui/Toast` and resets the form;
  - on error it shows `ApiError` detail text in a `role="alert"` element inside the modal and keeps the form values;
  - 401 follows `apiFetch`'s redirect.
- **Closing:** "Cancelar", X, Escape and the backdrop close the modal unless a request is in flight. The `closeDisabled` option added to `ui/Modal` by the Contrato por Cliente work does this.
- **Routing:**
  - `/processos/novo` becomes a redirect to `/processos?novo=1`, with no `RequireRole` wrapper. The modal opens when `novo=1` is present, and the parameter is cleared on close.
  - The standalone page export is deleted.
- **Who sees the button:** every user with a vínculo, since the API allows all three personas to create. The old route's `RequireRole(['admin','advogado'])` restriction is dropped, because it contradicted the API and the RBAC matrix.

## Testing Decisions

- **Seam 1: the `POST /processos` endpoint (and the `GET /reclamados` list)**, through `TestClient` + in-memory SQLite + the `current_user` override, seeding real Clientes and Reclamados through their create routes.
  - Creation without valor da causa → 201, with `valor_causa` "0.00" in the response. All three personas succeed.
  - With valor da causa: advogado and admin → 201, assistente → 403 with the existing message.
  - Cliente from another Escritório, or nonexistent → 422 with the Cliente message. The same for the Reclamado.
  - A Processo created and then fetched via `GET /processos/{id}` keeps status "Cadastrado".
  - CNJ and Observação validation errors → 422.
  - Without a vínculo → 403.
  - `GET /reclamados` items include `nome`.
  - **The six baseline failures must turn green.** Their fixtures that post random UUIDs are updated to seed a real Cliente and Reclamado in the persona's Escritório. That is the only change to those tests, and it's required by the new 422 rule. Assertions are unchanged.
- **Seam 2: the `ProcessoList` component**, with Vitest + Testing Library and mocked `apiFetch`/fetch, as the existing list and report tests do. Tests go through the page, not the form component in isolation:
  - the button opens the modal and the pickers load their options;
  - typing filters options, labels show masked documents, and only active Clientes are requested;
  - required, CNJ and Observação errors block the request;
  - a valid submit sends the expected body (ids, enums, optional fields omitted when empty, no `status`);
  - valor da causa is hidden and not sent for an assistente, and shown and sent for an advogado;
  - success closes the modal, refetches the list and shows the toast;
  - an API error shows its detail in the modal and keeps the values;
  - the busy state disables submit and closing;
  - Cancelar sends no request;
  - `/processos?novo=1` opens the modal.
- **Existing tests:**
  - `CriarProcesso.test.tsx` cases that still apply (role-based valor da causa, CNJ checks, error alert) move into the `ProcessoList` modal tests. The file is removed with the standalone page.
  - The `ProcessoList` filter tests stay unchanged.
- Good tests assert only externally visible behavior: HTTP status and body, rendered text, the request sent. They don't assert component state, hook calls or internal helpers.
- **Prior art:**
  - `apps/api/tests/test_post_processos_valor_causa.py`, `test_rbac_matrix_revalidation.py`, `test_tenant_isolation.py`, `_auth_stub.py`;
  - `apps/web/src/components/ProcessoList.test.tsx`, `CadastroReclamado.test.tsx` (RHF form), `ClienteList.test.tsx` (the Contrato dialog in a modal).

## Out of Scope

- Editing or deleting a Processo from the list (the detail page and `PUT /processos/{id}` already exist).
- Creating a Cliente or Reclamado inside the same modal (nested creation). Links lead to the existing pages instead.
- Server-side search or pagination for the pickers. Options are loaded once and filtered client-side; this is fine at office scale and is a follow-up if lists grow.
- Checking número do processo uniqueness.
- Movimentações at creation time, or choosing a status other than "Cadastrado".
- Showing Cliente and Reclamado names in the Processos table columns.
- Restricting creation to the Cliente's status in the API.

## Further Notes

- The six backend tests failing on `develop` (`test_post_processos_valor_causa`, `test_rbac_matrix_revalidation` × 4, `test_require_role`) all hit the same `Decimal(str(None))` crash. This spec makes them pass.
- `can_alter_valor_causa` checks the global `User.role`, as the list route's `valor_causa` hiding does. Moving it to the vínculo papel (ADR-0008) is a separate concern, not changed here.
- Domain vocabulary follows `judis-advocacia/GLOSSARY.md`: Processo, Cliente, Reclamado, Área, Rito, Escritório and Vínculo. The spec also follows ADR-0001 (only Advogado and Admin set valor da causa; Reclamado is pf or pj), ADR-0008 (tenant isolation, now enforced on the Processo's references) and ADR-0009 (documents encrypted at rest and masked in the UI).
