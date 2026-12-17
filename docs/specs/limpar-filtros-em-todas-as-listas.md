# Spec: "Limpar filtros" on every list with filters

> **Status:** `ready-for-agent`
> **Area:** frontend only. The list pages Clientes (`/clientes`), Reclamados (`/reclamados`), Processos (`/processos`), Escritórios (`/admin/escritorios`), Auditoria LGPD (`/admin/auditoria`), Usuários (`/admin/usuarios`) and Vínculos (`/admin/vinculos`), plus the shared `ListToolbar` building block that Movimentações already uses.
> **Builds on:** `docs/specs/filtros-instantaneos-nas-listas.md` (instant filters, `editFilters`/`clearFilters`, "Limpar filtros" on Movimentações) and `docs/specs/usuarios-vinculo-ao-criar-e-filtro-instantaneo.md`. ADR-0012 (list state in the URL, server pagination), ADR-0011 (UI building blocks in `ui/`, theme tokens).

## Problem Statement

On Movimentações, one click on **"Limpar filtros"** empties every filter field, drops the active-filter chips and shows the whole list again. The other lists don't have this button. To undo a filtered view on Clientes, for example, a lawyer has to empty Nome Completo and CPF by hand and set Estado Civil, Status and Área back to "Todos/Todas", one field at a time. On Processos it takes clearing two pickers, two selects and two dates. It is slow, and it is easy to miss one field and keep looking at a list that is still filtered without realising it.

The lists also behave differently: users who learned "Limpar filtros" on Movimentações look for it on Clientes and find nothing.

## Solution

Every list page with filters gets a **"Limpar filtros"** button that looks and works like the one on Movimentações:

- Same label, same look (the outlined secondary button already on Movimentações), always visible and always enabled, at the end of the page's filter area.
- One click empties **every** filter field of the page, including filters that have no field but came from a link, shows the unfiltered list from page 1, and removes the filters from the page URL.
- Anything still being typed (a value waiting for the 300 ms pause) is dropped and doesn't come back after the pause.
- The click **replaces** the current history entry, so Back leaves the list instead of bringing the filters back.
- Other parts of the URL that aren't filters stay as they are (e.g. `?novo=1`, the open "Novo Processo" modal on Processos).

Pages that get the button: **Clientes, Reclamados, Processos, Escritórios, Auditoria LGPD, Usuários, Vínculos**. Movimentações keeps its button as it is.

## User Stories

1. As a lawyer, I want a "Limpar filtros" button on Clientes, so that I can go back to the full list of Clientes in one click.
2. As a lawyer, I want "Limpar filtros" on Clientes to empty Nome Completo and CPF and set Estado Civil, Status and Área back to "Todos/Todas", so that the fields match the unfiltered table.
3. As a lawyer, I want a "Limpar filtros" button on Reclamados that empties Tipo, Nome, Razão Social, CPF and CNPJ, so that I see every Reclamado again.
4. As a lawyer, I want a "Limpar filtros" button on Processos that clears the Cliente and Reclamado pickers, Área, Rito, De and Até, so that I see every Processo of the Escritório again.
5. As a lawyer, I want "Limpar filtros" on Processos to also empty the text I typed in a Cliente or Reclamado picker without choosing an option, so that no leftover text remains in the filter row.
6. As a lawyer, I want "Limpar filtros" on Processos to remove the "De/Até" range error message, so that the form doesn't keep showing an error for dates that are gone.
7. As a lawyer, I want "Gerar PDF" on Processos to work again after "Limpar filtros" (when there are Processos), so that I can print the full list after clearing an invalid range.
8. As a lawyer, I want "Limpar filtros" on Processos to keep the "Novo Processo" modal open if it was open, so that clearing filters never throws away a form I'm filling.
9. As an admin, I want a "Limpar filtros" button on Escritórios, so that I can empty "Filtrar escritórios" in one click.
10. As an admin, I want a "Limpar filtros" button on Auditoria LGPD, so that I can empty the operação/path search in one click.
11. As an admin, I want a "Limpar filtros" button on Usuários, so that I can empty "Filtrar usuários" in one click.
12. As an admin, I want a "Limpar filtros" button on Vínculos that sets "Filtrar por papel" back to "Todos", so that I see every Vínculo of the current Escritório.
13. As an admin, I want "Limpar filtros" on Vínculos not to touch the "Vincular" form above it, so that a login or papel I'm filling in isn't lost.
14. As a user, I want the button to look and read exactly like the one on Movimentações, so that I recognise it on every page.
15. As a user, I want the button in the same place on every page (at the end of the filter row), so that I find it without searching.
16. As a user, I want the button always visible, even with no filter on, so that the filter row doesn't jump when I start or stop filtering.
17. As a user, I want clicking the button with no filter on to do nothing visible, so that a stray click is harmless.
18. As a user, I want "Limpar filtros" to also clear a filter that came from a link and has no field on the page, so that the table really shows everything after the click.
19. As a user, I want "Limpar filtros" to take me back to page 1, so that I don't land on an empty later page.
20. As a user, I want "Limpar filtros" to remove the filters from the page URL, so that reloading or sharing the link shows the unfiltered list.
21. As a user, I want "Limpar filtros" to replace the history entry, so that Back takes me to the previous page instead of putting the filters back.
22. As a user, I want "Limpar filtros" to drop text I was still typing, so that the old value doesn't come back after the typing pause.
23. As a user, I want the fields and the table to show the same thing right after "Limpar filtros", so that I never misread a still-filtered table as complete.
24. As an office, I want "Limpar filtros" on server-filtered lists to send a single unfiltered request, so that the server and the LGPD access log aren't flooded with one request per cleared field.
25. As a keyboard user, I want "Limpar filtros" to be a real button I can reach with Tab and press with Enter or Space, so that I don't need a mouse.
26. As a keyboard user, I want pressing Enter in a filter text field not to trigger "Limpar filtros", so that Enter keeps applying what I typed instead of wiping it.
27. As a screen-reader user, I want the button announced as "Limpar filtros", so that I know what it does.
28. As a user of any list, I want every list with filters to offer the same way out of a filtered view, so that I don't have to remember which pages have it.

## Implementation Decisions

**Shared building block**

- Extract the button that `ListToolbar` draws today into a small `ui/` building block (e.g. `ClearFiltersButton`) with a single `onClick` prop. It knows nothing about lists or URLs: label "Limpar filtros", `type="button"`, built on the base `Button` (so it keeps the visible focus ring) with a low-emphasis `subtle` variant that matches the look Movimentações had (theme tokens only, per ADR-0011).
- Button colours come only from its variant: a colour class passed in `className` loses to the variant's in Tailwind's output order. Tones the app needs get their own variant: `subtle` ("Limpar filtros") and `danger` (Excluir/Remover outside a confirmation dialog, which were showing in the default text colour because of this).
- `ListToolbar` uses that block. Today it repeats the same button in both branches of its "has active filters" check; after the change it draws the chips (when any) and then the button once. What it shows is unchanged.
- `type="button"` matters: the button sits inside the "Filtros" `<form>` on most pages, and it must never act as that form's submit, so Enter in a text field keeps flushing pending edits (`filterFormProps`) and doesn't clear anything.

**Behaviour (all pages)**

- The click calls the page's `useEntityList().clearFilters()`, as Movimentações does. It: removes every name in the page's filter list from the URL (fields with no input, such as `processo_id` on Movimentações, included), drops `page`, cancels pending debounced edits, brings `filterInputs` back in step with the URL and always replaces the history entry. Every caller wanted replace, so `clearFilters` takes no options.
- URL parameters that aren't in the page's filter list are untouched (`novo=1` on Processos).
- The button is always visible and enabled, as on Movimentações. It isn't hidden or disabled when no filter is on.
- Placement: last item of the page's filter row, aligned with the bottom of the fields like the rest of the row. On pages with a "Filtros" form it goes inside that form; on Usuários and Vínculos (no filter form) it sits next to the filter field.

**Pages**

- **Clientes, Reclamados, Escritórios, Auditoria LGPD:** add the button at the end of the "Filtros" form. Nothing else changes; the fields already read `filterInputs`, so they empty themselves when the URL is cleared.
- **Usuários:** add the button next to "Filtrar usuários" (client-mode list, field reads `filters`).
- **Vínculos:** add the button next to "Filtrar por papel", outside the "Vincular" form so it can't submit or reset it.
- **Processos:** add the button at the end of the "Filtros" form. Two extra rules apply, because this page keeps its fields in a React Hook Form form and its pickers keep their own typed text:
  - The form goes back to empty values and the "De/Até" range error is cleared. The existing URL → form sync does this: an invalid range always keeps its first-entered date in the URL, so clearing always changes the URL. "Gerar PDF" is then disabled only by its usual rules (loading, no rows, download in progress).
  - The Cliente and Reclamado pickers show an empty input afterwards, including text that was typed but never chosen. Today the Combobox only follows an external value change when its text still equals the old label. Pick the simplest way to reset them (e.g. remount the pickers when filters are cleared); the observable rule is what matters.
- **Movimentações:** unchanged; it picks up the shared block through `ListToolbar`.

**No backend changes.** Endpoints, query parameters, pagination and the LGPD audit middleware are unchanged.

## Testing Decisions

Good tests check what the user sees and what goes over the network: field values, table rows, the page URL (no filter parameters, no `page`), the request that reaches the mocked `fetch`/`apiFetch`, and where Back goes. They don't assert on internal state, effect order, component names or CSS classes.

**Seam: the page components** (agreed with the user; existing suites with the usual `MemoryRouter` + `QueryClientProvider` + mocked fetch setup): `ClienteList.test.tsx`, `ReclamadoList.test.tsx`, `ProcessoList.test.tsx`, `AdminEscritorios.test.tsx`, `AdminAuditoria.test.tsx`, `AdminUsuarios.test.tsx`, `AdminVinculos.test.tsx`. For each page:

- A "Limpar filtros" button is found by role and name.
- Opening the page with filters in the URL (and `page=2`), then clicking it: every field is empty or back to "Todos/Todas", the next request (server mode) has no filter parameter and starts at offset 0, or (client mode) the table shows every row, and the URL has neither filters nor `page`.
- Back after the click leaves the list instead of bringing the filters back (the history entry was replaced).
- Server-mode pages with a typed field (Clientes, Reclamados, Auditoria): clicking while a typed value is pending clears the field, and after 300 ms the old value doesn't come back in the URL or in a request. Use fake timers only here, as the Movimentações suite does.
- Processos only: a typed but unchosen picker text is gone after the click; an invalid "De > Até" range shows its error, and after the click the error is gone and both dates are empty; with `?novo=1` in the URL, the modal stays open and `novo=1` stays in the URL.
- Vínculos only: values typed in the "Vincular" form survive the click.
- Pressing Enter in a filter text field doesn't clear the filters (one page is enough, e.g. Clientes).

**Shared block:** covered by the existing `ListToolbar.test.tsx` (button present with and without chips, click calls the handler), the Movimentações suite, and one test of its own: clicking it inside a form never submits that form (jsdom submits on a submit-type button click, so this catches a lost `type="button"`). `Button.test.tsx` checks that `danger` and `subtle` carry no competing neutral colour classes. `useEntityList.test.tsx` checks that `clearFilters()` replaces the history entry.

## Out of Scope

- Showing the button only when a filter is on, or disabling it with no filter (Movimentações doesn't, and this spec copies it).
- Active-filter chips on pages other than Movimentações.
- Moving other pages to `ListToolbar` or changing their filter layouts, labels, ids or placeholders.
- "Limpar filtros" inside pickers or modals that search (e.g. the Cliente/Reclamado pickers of "Novo Processo", `RegistrarMovimentoModal`), and in `EmptyState` actions.
- Any backend change.

## Further Notes

- `EmptyState` already supports an action button (its test uses "Limpar filtros" as the example label). Offering "Limpar filtros" from the empty state of a filtered list could be a follow-up; it isn't part of this spec.
- Usuários and Vínculos still write filters with `setFilters` instead of `editFilters`; that's fine for this spec, since `clearFilters` works the same either way.
