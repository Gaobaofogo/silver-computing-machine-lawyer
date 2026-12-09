# Spec: Frontend restructure (tokens, primitives, fields, lists, detail pages, folders)

> **Status:** `ready-for-agent`
> **Origin:** architecture review of the frontend components plus a grilling session (2026-12-08). Decisions recorded in ADR-0010 (amendment), ADR-0011 (amendment) and ADR-0012.
> **Not a redesign.** The current look (ADR-0011 navy palette) is kept. The visual redesign comes later, on top of this structure.

## Problem Statement

The web app looks inconsistent and is hard to change:

- **Two "primary" colours on the same screen.** The shared UI building blocks render iOS blue and the screens render navy. Four token systems compete: an Apple token injector overrides the ADR-0011 palette, but only for the shared building blocks. One corner-radius variable they use is defined nowhere.
- **Form validation doesn't work.** The nine masked fields (CPF, CNPJ, CEP, Telefone, Email, RG, PIS/PASEP, CTPS, Série) are near-identical copies. None of them registers its validator with the form, so an invalid CPF or CNPJ is accepted. The same input styling is pasted 64 times across 20 files.
- **Every list page is different.** The Cliente, Reclamado and Processo lists are near-clones that have drifted apart: different label sizes, hover styles, buttons and loading behaviour. The admin lists use a second table style. Loading shows a bare "Carregando…", empty states are table rows, and there are four copies of the status badge with three palettes. No list paginates, and the Dashboard downloads four complete lists just to count them.
- **Feedback is inconsistent and sometimes unsafe.** There are five different ways of telling the user something: a toast that behaves like a modal, a Modal that forces a second button row, `alert()`, `window.confirm`, and inline paragraphs. "Excluir" on a Processo deletes without asking. "Remover" on a Vínculo doesn't remove anything.
- **The Processo detail page is tangled.** It receives ten props from the router, keeps 13 pieces of local state, fetches data two different ways, and edits with inline toggled forms. The Tabs building block exists but is broken and unused. The Cliente and Reclamado detail pages duplicate each other's layout.
- **Some screens can't be reached.** The Relatórios page and the Movimentações list have no route, and Escritórios isn't in the sidebar.
- **Files are hard to find.** `components/` is a flat folder of 68 files, and tests live in four places. Some tests never run, and seven Storybook stories exist for a Storybook that isn't installed.
- **Smaller bugs:**
  - the sidebar calls a hook after an early return
  - the Escritório form navigates to a route that doesn't exist and never loads existing values in edit mode
  - invalid Tailwind classes
  - a mistyped `Input` change handler
  - no type-check script

## Solution

Restructure the frontend in eight ordered steps, without changing what users can do (apart from the bug fixes and the newly reachable screens):

1. **Bug batch.** Fix the known bugs, each with a regression test, and add a type-check script.
2. **One theme source.** CSS variables become the only source for colours, radii and spacing, and the Tailwind theme refers to them. Primitives and screens use the same Tailwind names, so both render the ADR-0011 navy.
3. **Radix behind `ui/`, plus one feedback model.** Modal, Tabs, Toast and Combobox are rebuilt on Radix, and screens never import Radix directly. Feedback works as follows:
   - Corner toasts via `useToast()`.
   - A promise-based `useConfirm()` dialog.
   - No `alert()` or `window.confirm`.
   - Modal lets the caller supply the buttons.
   - Every destructive action asks for confirmation.
4. **One field module.** `Field`, `SelectField` and `TextareaField` share one wrapper for label, error, ARIA and rules. A mask is data. Every field validates.
5. **One list model.** `useEntityList` handles filters, page and query, all kept in the URL. `DataTable` handles the table plus its skeleton, empty and error states, and pagination. `Badge` provides generic tones. Server pagination for the domain lists and the access log.
6. **Detail pages that own their data.** The Processo detail page takes only an id, has tabs, and edits in a Modal. Cliente and Reclamado share a description-list layout.
7. **Reachable screens.** Add routes and sidebar links for Relatórios, Movimentações and Escritórios.
8. **Domain folders.** `ui/`, `fields/`, `layout/`, `features/<domain>/`, with every test next to its code.

## User Stories

### Visual consistency
1. As an advogado, I want every primary button to be the same colour, so that the app looks like one product.
2. As an advogado, I want rounded corners, borders and spacing to be consistent between screens, so that the interface feels deliberate rather than patched.
3. As a developer, I want colours and radii defined in exactly one place, so that the redesign can change the palette by editing one file.
4. As a developer, I want shared building blocks and screens to use the same Tailwind names, so that a hand-built element and a shared one can't drift apart.
5. As a developer, I want dead token files removed, so that nobody edits a file that has no effect.
6. As a developer, I want invalid Tailwind class names fixed, so that the classes I read are the ones that apply.

### Forms and validation
7. As an assistente registering a Cliente, I want an invalid CPF to be rejected with a clear message, so that bad documents never reach the database.
8. As an assistente, I want an invalid CNPJ on a Reclamado to be rejected with a clear message, so that I fix it before saving.
9. As an assistente, I want CEP, Telefone, PIS/PASEP, RG, CTPS and Série to be formatted as I type and validated, so that data entry is quick and correct.
10. As an assistente, I want required fields marked with an asterisk and reported when empty, so that I know what is missing.
11. As an assistente, I want each error shown under its field and announced to screen readers, so that I can find and fix it.
12. As an assistente using a screen reader, I want each field's accessible name to match its visible label (not "… do cliente" on a Reclamado form), so that I know which field I'm in.
13. As an assistente, I want the Cadastro de Reclamado form to show address errors, so that address validation isn't invisible.
14. As an admin editing an Escritório, I want the form pre-filled with its current values, so that I edit instead of retyping.
15. As an admin, I want saving an Escritório to return me to the Escritórios list, so that I don't land on a page that doesn't exist.
16. As a developer, I want one field interface for text, masked, date, select and textarea inputs, so that every form looks and behaves the same.
17. As a developer, I want a new mask to be just a data definition (format, validate, placeholder, input mode), so that adding a document type doesn't mean copying a component.
18. As a developer, I want fields to find their own error and rules through the form context, so that call sites don't pass `control` and `error` by hand.

### Lists
19. As an advogado, I want the Clientes, Reclamados, Processos and Movimentações lists to look and behave the same, so that I learn one pattern.
20. As an advogado, I want a skeleton while a list loads, so that the page doesn't jump.
21. As an advogado, I want a clear empty state, with an action where one makes sense, when no rows match, so that I know the list loaded and what to do next.
22. As an advogado, I want a readable error state when a list fails to load, so that I know to retry or report it.
23. As an advogado, I want my filters and search in the URL, so that I can share a filtered list or come back to it with the back button.
24. As an advogado, I want lists paginated 20 rows at a time, with the page number in the URL, so that large Escritórios stay fast.
25. As an advogado, I want changing a filter to take me back to page 1, so that I never land on an empty page.
26. As an advogado, I want to see the total number of matching rows, so that I know how big the result is.
27. As an advogado, I want rows in a stable order (Processos and Movimentações newest first, Clientes and Reclamados alphabetical), so that pages don't repeat or skip rows.
28. As an advogado, I want PDF/CSV exports to include every row matching my filters, not just the visible page, so that reports are complete.
29. As an advogado, I want statuses shown as coloured badges with consistent meanings across the app, so that I can scan status at a glance.
30. As an advogado, I want to click a row to open its detail page, so that navigation is predictable.
31. As an admin, I want the Escritórios, Usuários, Vínculos and Auditoria lists to use the same table as the rest of the app, so that the admin area doesn't feel like a separate product.
32. As an admin, I want the access log (Auditoria) paginated on the server, so that it stays usable as it grows without limit.
33. As an advogado opening the Dashboard, I want the summary counts to load fast, so that the home page doesn't download every list.

### Feedback and safety
34. As an advogado, I want success and error messages as small notices in a corner that don't block me, so that I can keep working.
35. As an advogado, I want to be asked for confirmation before deleting a Processo, so that I don't destroy data by accident.
36. As an admin, I want to be asked for confirmation before removing a Vínculo, and for the removal to actually happen, so that the button does what it says.
37. As an admin, I want every destructive action to use the same confirmation dialog, so that I recognise it.
38. As a keyboard user, I want dialogs to trap focus, close on Escape and return focus when they close, so that I can work without a mouse.
39. As an advogado, I want each dialog to show one row of action buttons, so that it isn't confusing which "Cancelar" to press.
40. As a developer, I want `useToast()` and `useConfirm()` as the only feedback interfaces, so that no screen falls back to `alert()` or `window.confirm`.

### Detail pages
41. As an advogado, I want the Processo detail page organised in tabs (Dados gerais, Movimentações), so that I find information quickly.
42. As a screen reader user, I want the tabs announced correctly and only the active panel shown, so that the page structure makes sense.
43. As an advogado, I want to edit a Processo in a Modal with validation, so that editing works like creating.
44. As an advogado, I want the Processo detail page to load directly from its URL, so that I can bookmark and share it.
45. As an advogado, I want the Cliente and Reclamado detail pages to share the same layout, so that reading them feels familiar.
46. As an advogado, I want the "Gerenciar usuários" link to navigate inside the app without a full reload, so that navigation is fast.
47. As an advogado, I want "Excluir" offered only to the roles allowed by the access matrix (ADR-0007), so that the page doesn't offer actions the API will refuse.

### Navigation
48. As an advogado, I want to reach the Movimentações list from the sidebar, so that I can browse them.
49. As an advogado, I want to reach the Relatórios page from the sidebar, so that I can generate reports.
50. As an admin, I want Escritórios in the sidebar, so that I don't need to know its URL.
51. As any user, I want the sidebar to keep working when switching Escritório or logging out, so that it never crashes.

### Developer experience
52. As a developer, I want `ui/`, `fields/`, `layout/` and `features/<domain>/` folders named after the GLOSSARY's domains, so that I find everything about a domain in one place.
53. As a developer, I want each test next to the file it tests, so that I see what is covered.
54. As a developer, I want every test file to match the test runner's pattern, so that no test silently doesn't run.
55. As a developer, I want a type-check script, so that type errors are caught before review.
56. As a developer, I want duplicate tests merged, so that one behaviour isn't asserted in three places.
57. As a developer, I want the unused stories removed, so that the repository doesn't imply a Storybook that doesn't exist.

## Implementation Decisions

### Order and delivery
- The steps run in this order: bugs → theme source → Radix and feedback → fields → lists and pagination → detail pages → reachable screens → folder move. Each step leaves the app working and the behavioural tests green.
- The folder move comes last, so it doesn't conflict with every other change.

### Step 1: bug batch
- The sidebar calls all of its hooks before any early return.
- The Escritório form:
  - loads existing values when editing;
  - navigates to the admin Escritórios route after saving;
  - drops the CEP field that isn't part of its data;
  - uses react-hook-form correctly (no empty `Controller` wrappers, no misused `FormProvider`).
- Vínculo removal calls the backend delete. If no delete endpoint exists, one is added that respects tenant isolation (ADR-0008) and the RBAC matrix (ADR-0007).
- Invalid Tailwind classes are corrected.
- The shared `Input`'s change handler is typed for `HTMLInputElement`.
- The web package gets a `typecheck` script (`tsc --noEmit`). Existing type errors found by it are fixed in this step.
- The masked-field validation bug and the Processo deletion confirmation are **not** in this step: they are fixed by steps 4 and 3.

### Step 2: theme source (ADR-0011 amendment)
- The CSS variables in the global stylesheet are the only source for colours, radii and spacing, with the ADR-0011 values (navy primary).
- The Tailwind theme maps its colour and radius names to those variables. Nothing else hardcodes hex values.
- The Apple token injector and the standalone design-token module are deleted, with the test that only covered the latter.
- Shared building blocks use Tailwind theme names instead of arbitrary `var(...)` classes.
- Hardcoded palette colours in screens (`zinc`, `rose`, `emerald`, `blue-900`, …) are replaced with theme names.

### Step 3: Radix and feedback (ADR-0011 amendment)
- Radix packages (dialog, alert-dialog, tabs, toast, popover) are used only inside the shared `ui` module. Screens import only from `ui`.
- **Modal**:
  - Interface: open state, a close callback, a title, content, and an optional caller-supplied footer.
  - It provides no buttons of its own.
  - It traps focus, closes on Escape unless closing is disabled, and gives each instance its own title id.
- **Toast**:
  - A provider mounted once at the app root.
  - `useToast()` returns `success(message)` and `error(message)`.
  - Notices are non-blocking, appear in a screen corner, and dismiss themselves after a few seconds.
- **Confirm**:
  - `useConfirm()` returns a function that takes a title, a message and a confirm label (with an optional destructive flag) and resolves to true or false.
  - It is built on the alert dialog.
- **Tabs** renders only the active panel, with correct ARIA roles and keyboard navigation.
- **Combobox** uses popover for positioning and dismissal.
- **Button**: callers can extend its classes; `disabled` comes only from the prop.
- **EmptyState** uses `Button` for its action and renders no emoji.
- **Rules**:
  - `alert()` and `window.confirm` are removed from every screen.
  - Every destructive action (Excluir Processo, Remover Vínculo, deleting an Escritório…) goes through `useConfirm`.
  - Mutation success and error messages go through `useToast`.

### Step 4: field module (ADR-0010 amendment)
- **Entry points:** `Field` (text, email, date, number, masked text), `SelectField` (with an options list) and `TextareaField`. All three share one internal wrapper that renders:
  - the label, with an asterisk when required;
  - the control, with `id`, `aria-invalid` and `aria-describedby`;
  - the error message, with `role="alert"`.
- **Form context:** fields get their form through react-hook-form's form context. Each form wraps its contents in the form provider.
- **Field interface:** name, label, optional mask, required flag, optional extra rules, and standard input attributes. There are no `control` or `error` props.
- **Mask definition:** a mask is data with four parts: `format(raw) → display`, `validate(value) → true | message`, a placeholder, and an input mode. Masks are defined once, built from the existing mask and validator functions, for CPF, CNPJ, CEP, Telefone, Email, RG, PIS/PASEP, CTPS and Série.
- **Validation:** each field registers `required`, plus the mask's `validate`, plus any extra rules, as react-hook-form rules. Validations that span several fields stay in each form's submit handler. No schema library is added.
- **Values:** stored values stay formatted, matching the backend contract (ADR-0010). Blur and ref are wired, so focus-on-error works.
- **Accessible names** come from the visible label; there are no entity-specific hardcoded labels.
- **Migration and clean-up:**
  - The nine per-type field components, the unused shared field-props type and the pasted input class strings are removed.
  - Cadastro Cliente, Cadastro Reclamado, the Escritório form, Novo Processo, Contrato por Cliente and the login form move to the field module.
  - The shared `Input` and the form-class constants are absorbed into the field module, or kept only for non-form inputs such as search.

### Step 5: lists and pagination (ADR-0012)
- **Backend contract:**
  - `GET` for clientes, reclamados, processos and movimentos, and the admin access log, accept `limit` and `offset`.
  - Each adds `total` (the count after filters, before limit/offset) to its existing response envelope. The change is additive, so the existing keys are unchanged.
  - Order is fixed and stable: Processos, Movimentações and the access log newest first by creation date, with the id as tie-breaker; Clientes and Reclamados alphabetical by name, with the id as tie-breaker.
  - Omitting `limit` returns every matching row (used by exports). `limit=0` returns only `total` (used by the Dashboard).
  - Tenant filtering and LGPD masking for assistentes are unchanged.
- **`useEntityList(endpoint, filter definitions)`**:
  - Reads and writes filters, search and `page` in the URL query string. Changing a filter resets `page`.
  - Builds the request with `limit=20` and `offset=(page−1)×20`, and runs it through TanStack Query.
  - Returns rows, total, page, page count, loading and error state, the current filters, and setters.
  - It also offers a client-side mode for the small admin lists: it fetches everything and filters and pages in memory, through the same returned interface.
- **`DataTable`**:
  - Takes column definitions (header and cell renderer), rows, a row key, an optional row-click handler, loading and error state, and empty-state content.
  - Renders a skeleton while loading, an `EmptyState` when there are no rows, an error state on failure, and pagination controls with the total.
  - It has one visual style for the whole app.
- **Screens** keep their own header, filter toolbar (using `ListToolbar` and the field module's select and search inputs) and export buttons.
- **Exports** fetch every filtered row (no limit), independently of the current page.
- **Badge** is a generic `ui` building block with tones `success`, `warning`, `danger`, `info` and `neutral`. Each domain owns its own mapping from status to tone and label (for example, `StatusProcesso` → tone). The four duplicated badge maps are deleted.
- **List screens:**
  - Clientes, Reclamados, Processos, Movimentações and the four admin lists move to these modules.
  - The Auditoria list uses server pagination; Escritórios, Usuários and Vínculos use the client-side mode.
  - The Reclamado list's broken leftovers (unused badge map, no-op archive handler, wrong field and key names) are removed.
  - The duplicated client-side filtering and error-message helpers in the admin screens are replaced by the hook and the API module's error-message helper.
- **Dashboard** reads its counts with `limit=0` and uses a single repeated summary-card rendering. Unused chart imports are removed.

### Step 6: detail pages
- **Processo detail page**:
  - Its interface is the route's id only. The router-level wrapper that fetched data and passed ten props is removed.
  - It owns its queries (the Processo, and its Movimentações) and its mutations (edit, change status, delete, add Movimentação), all through TanStack Query.
  - Tabs: Dados gerais and Movimentações. Partes and Histórico are added later, when those features exist.
  - Editing opens a Modal with a react-hook-form form built on the field module. There are no inline toggled forms.
  - Delete goes through `useConfirm`.
  - Role checks for edit and delete follow the RBAC matrix (ADR-0007).
  - Internal links use router navigation.
- **DescriptionList** is a `ui` building block (term/value pairs in a responsive grid). The Cliente and Reclamado detail pages use it and share their loading and error handling.

### Step 7: reachable screens
- Routes and sidebar links are added for Relatórios and Movimentações. The Escritórios admin link is added to the sidebar for admins.
- Each screen is wired to the list and feedback modules. Relatórios drops its local `Card` in favour of the shared one.

### Step 8: domain folders (ADR-0011 amendment)
- The source tree becomes:
  - `ui/`: shared building blocks only, no domain knowledge.
  - `fields/`: the field module and masks.
  - `layout/`: sidebar, app shell, route guards.
  - `features/<domain>/` for clientes, reclamados, processos, movimentos, admin, relatorios, auth and dashboard. Each holds its screens, forms, status mappings and tests.
- Tests sit next to their file. The separate test folders are merged in, and tests duplicated between them are kept once.
- The LGPD test file whose name doesn't match the runner's pattern is renamed so it runs.
- Storybook stories and the Storybook config are deleted.
- Screen imports in the app router are updated. Lazy loading is not part of this step.

## Testing Decisions

- **What a good test is:** it renders through a public interface (a screen, a field, a `ui` building block, an HTTP endpoint) and asserts what the user or caller sees: text, roles, labels, URLs, requests sent, responses. It never asserts CSS class names or internal state. Existing tests that assert class names (e.g. the primary-colour class on `Button`) are deleted.
- **Screens (highest test surface, primary safety net):**
  - Use React Testing Library with fetch mocked, as the existing ClienteList, ProcessoList, ProcessoList.novo and ProcessoDetalhe tests do.
  - The existing behavioural screen tests must keep passing after every step. They change only where the user-visible behaviour intentionally changes, for example a confirm dialog before delete, or a toast instead of an inline paragraph.
  - New screen tests cover:
    - URL-driven filters and pagination: reading the initial filters from the URL, resetting to page 1 when a filter changes, showing the total;
    - the empty, loading and error states;
    - confirmation before destructive actions;
    - the Processo detail page loaded from its URL, with tabs and Modal editing;
    - the newly routed screens being reachable from the sidebar.
- **Field module:**
  - One table-driven suite renders `Field` inside a minimal react-hook-form form, with one row per mask: valid input, invalid input with its message, formatting while typing, required behaviour, and accessible name and error association.
  - `SelectField` and `TextareaField` get the label, required and error cases.
  - This replaces the nine per-field test files.
- **`ui` building blocks:**
  - Tested through their props and hooks, as in the existing ui-components and list-toolbar tests.
  - Modal: focus, Escape, caller footer.
  - `useToast`: a message appears and dismisses itself.
  - `useConfirm`: resolves true or false.
  - Tabs: only the active panel is shown, keyboard navigation works.
  - DataTable: the loading, empty, error, rows and pagination states.
  - Badge: tones.
  - DescriptionList.
- **Backend:**
  - Through the FastAPI TestClient, following the existing listing tests (lista processos, listagem clientes/reclamados).
  - `limit`/`offset`, `total` after filters, `limit=0`, no limit returning everything, stable order across pages, tenant isolation, and assistente masking still applied.
  - Vínculo removal, if a backend change is needed.
- **Bug batch:** one regression test per bug, written red first (TDD, per AGENTS.md).
- **Type check:** the `typecheck` script must pass at the end of every step.

## Out of Scope

- The visual redesign itself: new palette values, typography, density, layout shell. It will be shaped later through `/grill-with-docs` and `/prototype`.
- Dark mode.
- The mobile bottom nav and the multi-step Processo wizard (still pending in ADR-0011).
- Partes and Histórico tabs on the Processo detail page.
- Clickable column sorting.
- Migrating to React Router loaders/actions or framework mode.
- A form schema library (zod/yup).
- Storybook or any component catalogue.
- Lazy loading of routes.
- Server pagination for the Escritórios, Usuários and Vínculos admin lists.

## Further Notes

- **Prior work:**
  - The UI tickets 04 (list pages), 07 (dashboard) and 08 (relatórios) and the `ui-design` spec built the current `ui` building blocks and `ListToolbar`. This spec reuses and fixes them rather than starting over.
  - The `prototype/ui-sidebar-layout` branch holds a sidebar prototype. Its diff also deletes unrelated files, so don't merge it; at most, consult it during the redesign.
- **Architecture review:** the review's HTML report was a temporary file and isn't kept. This spec and ADR-0010/0011/0012 are the durable record.
- The bug batch can ship on its own and should go first. It unblocks a green type check that every later step relies on.
