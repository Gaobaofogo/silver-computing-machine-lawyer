# Spec: Row actions on Partes in a "Gerar Documento" menu, and documents on the Cliente and Reclamado pages

> **Status:** `ready-for-agent`
> **Area:** frontend only. The Partes page tabs Clientes (`/clientes`) and Reclamados (`/reclamados`), the Cliente and Reclamado detail pages, and a new shared menu building block in `ui/`. No backend or report changes: the same endpoints and PDFs are used.
> **Builds on:** `docs/specs/unificar-paginas.md` (Partes page with tabs), `docs/specs/declaracao-hipossuficiencia.md`, `docs/specs/procuracao-por-cliente.md`, `docs/specs/contrato-por-cliente.md`, `docs/specs/processos-por-cliente.md`, `docs/specs/processos-por-reclamado.md`. ADR-0011 (UI building blocks in `ui/`, theme tokens, WCAG 2.2 AA, `useToast`), ADR-0012 (lists).

## Problem Statement

On the Partes page, every row of the Clientes tab shows five buttons: **Ver**, **Declaração de Hipossuficiência**, **Procuração por Cliente**, **Contrato por Cliente** and **Processos por Cliente**. They have long labels, wrap onto two or three lines, and make each row much taller and wider than the data it shows (Nome Completo, CPF, Estado Civil, Status). Scanning the list for a Cliente means reading past a wall of identical buttons on every line. The Reclamados tab has the same problem on a smaller scale (**Ver** and **Processos por Reclamado**).

**Ver** does nothing the row doesn't already do: clicking the row or pressing Enter on it opens the detail page.

The documents can only be generated from the list. A lawyer who has opened a Cliente's page to check the address before drafting a Procuração has to go back to the list, find the Cliente again, and click the button there. The Cliente and Reclamado pages have no actions at all.

## Solution

Every Clientes and Reclamados row ends in one **"Gerar Documento ▾" menu button with a document icon**, in a column titled **"Ações"**. It is always visible, not only on hover, and its text says what it does, so it stays discoverable and works on touch screens and with the keyboard. Clicking it opens a menu headed **"Gerar documento"** that lists that Parte's documents:

- Cliente: **Declaração de Hipossuficiência**, **Procuração**, **Contrato…**, **Processos…**. Each "…" marks an item that opens a dialog to pick something before the PDF is generated (a Processo for Contrato, a Reclamado for Processos).
- Reclamado: **Processos**.

The **Ver** button is removed from both lists, because the whole row is the link to the detail page. The actions column has the visible heading **"Ações"**.

When the user picks a document, the menu closes and the PDF is generated exactly as today. While it runs, that row's "Gerar Documento" shows a busy spinner in place of its icon, and no other document can be started from any row until it finishes, also as today. If generating fails, the error shows as a toast. The red error line above the table goes away. Dialog documents (Contrato…, Processos…) keep their current behavior inside the dialog.

The **Cliente** and **Reclamado detail pages** get the same **"Gerar Documento ▾"** menu button, with the document icon, at the top, with the same items, same dialogs, same busy state and same error toasts as that Parte's row menu. Users can then generate a document from wherever they are.

## User Stories

1. As an advogado, I want each Clientes row to show only the Cliente's data and one "Gerar Documento" button, so that I can scan the list without reading past a row of document buttons.
2. As an advogado, I want each Reclamados row to show only the Reclamado's data and one "Gerar Documento" button, so that both Partes tabs look and work the same.
3. As an advogado, I want the "Gerar Documento" button, with its document icon, to be visible on every row at all times, so that I know what it does without having to hover or guess.
4. As an assistente using a tablet, I want the "Gerar Documento" button visible and big enough to tap, so that I can generate documents without a mouse.
5. As an advogado, I want clicking "Gerar Documento" to open a menu headed "Gerar documento", so that I know every item in it produces a PDF.
6. As an advogado, I want the Clientes menu to list Declaração de Hipossuficiência, Procuração, Contrato… and Processos…, so that every document I could generate from the row before is still available.
7. As an advogado, I want items that open a dialog first to end in "…", so that I know a choice comes before the PDF.
8. As an advogado, I want the Reclamados menu to list Processos, so that the Processos por Reclamado report is still one menu away.
9. As an advogado, I want clicking "Gerar Documento" not to open the Cliente's page, so that opening the menu never takes me away from the list.
10. As an advogado, I want clicking anywhere else on the row to keep opening the detail page, so that the row still works as a link.
11. As an advogado, I want the Ver button gone, so that the row doesn't have two controls doing the same thing.
12. As an advogado, I want choosing Declaração de Hipossuficiência to download the PDF with the file name sent by the server, so that the result is the same as before.
13. As an advogado, I want choosing Procuração to download the Procuração por Cliente PDF, so that the result is the same as before.
14. As an advogado, I want choosing Contrato… to open the Contrato por Cliente dialog for that Cliente, so that I can pick the Processo as before.
15. As an advogado, I want choosing Processos… to open the Processos por Cliente dialog for that Cliente, so that I can pick the Reclamado as before.
16. As an advogado, I want choosing Processos in a Reclamado's menu to download the Processos por Reclamado PDF, so that the result is the same as before.
17. As an advogado, I want the menu to close as soon as I choose an item, so that I can see the row and the dialog.
18. As an advogado, I want the row's "Gerar Documento" to show a busy spinner while its document is generated, so that I know the click worked.
19. As an advogado, I want the other rows to stay calm while one document is generated, so that it's clear which Parte the document is for.
20. As an advogado, I want the document items to be disabled in every menu while a document is being generated, so that I don't start two PDFs at once (one at a time, as today).
21. As an advogado, I want the row's "Gerar Documento" to show busy while a dialog document (Contrato…, Processos…) is being generated, so that the list reflects what the dialog is doing.
22. As an advogado, I want an error from a direct download to appear as a toast with the backend's message, so that I see it wherever I am on the page.
23. As an advogado, I want errors inside the Contrato and Processos dialogs to stay in the dialog as today, so that I can retry without reopening it.
24. As an advogado whose session expired, I want a 401 while generating to take me to the login, as today.
25. As a keyboard user, I want to Tab to a row's "Gerar Documento" and open it with Enter, Space or the Down arrow, so that I can reach every document without a mouse.
26. As a keyboard user, I want to move between items with the arrow keys, choose with Enter, and close with Escape, with focus going back to the "Gerar Documento" button, so that the menu follows the standard menu-button behavior.
27. As a keyboard user, I want Enter on "Gerar Documento" to open the menu, not the detail page, so that the row's own Enter shortcut doesn't steal the keypress.
28. As a screen reader user, I want each row's "Gerar Documento" to announce which Parte it belongs to (for example "Gerar Documento para Maria da Silva"), so that I don't hear twenty identical buttons.
29. As a screen reader user, I want the trigger to announce that it opens a menu and whether it is busy, so that I know what will happen and when it's done.
30. As a screen reader user, I want disabled items announced as unavailable, so that I understand why nothing happens.
31. As an advogado on a Cliente's detail page, I want a "Gerar Documento ▾" button at the top, so that I can produce a document without going back to the list.
32. As an advogado, I want the Cliente page menu to have the same four items as the row menu, so that I don't have to learn two sets of names.
33. As an advogado, I want choosing Contrato… or Processos… on the Cliente page to open the same dialog as in the list, so that the flow is identical.
34. As an advogado, I want "Gerar Documento" on the Cliente page to show busy while a document is generated and errors to appear as toasts, so that feedback matches the list.
35. As an advogado on a Reclamado's detail page, I want a "Gerar Documento ▾" button with Processos, so that the Reclamado page offers its document too.
36. As an advogado, I want the menu to open where it fits on screen (above the trigger near the bottom of the page, aligned to the right edge), so that items are never cut off.
37. As an advogado, I want the menu's colors, spacing and focus ring to match the rest of the app, so that it doesn't look bolted on.
38. As an assistente, I want the same documents I can generate today, no more and no fewer, so that permissions don't change with the redesign.
39. As an advogado, I want generated documents to keep their current file names and contents, so that nothing downstream changes.
40. As a developer, I want one shared menu building block in `ui/`, so that the row menu and the detail page menu (and any later list) look and behave the same.

## Implementation Decisions

- **New UI building block `ActionMenu` in `ui/`.** It has no domain knowledge (ADR-0011) and is built on Radix Dropdown Menu, added as a new dependency to match the Radix Dialog/Popover/Tabs/Toast already in use. It follows the WAI-ARIA menu-button pattern: `aria-haspopup="menu"`, `aria-expanded`, arrow-key navigation, Escape closes and focus returns to the trigger. Interface, roughly:
  - `label`: the trigger's visible text, followed by a "▾" caret.
  - `ariaLabel` (optional): the trigger's accessible name when it must say more than the visible text (rows: "Gerar Documento para {nome}"); it must contain `label` (WCAG 2.5.3, label in name).
  - `icon` (optional): a decorative icon before the text; the spinner takes its place while `busy`.
  - The trigger looks like `Button variant="outline"`.
  - `heading` (optional): a non-focusable group label at the top of the menu.
  - `items`: `{ key, label, onSelect, disabled? }[]`.
  - `busy`: shows a spinner on the trigger and sets `aria-busy`. The trigger stays focusable.
  - Uses theme tokens only (Tailwind names), visible focus ring, and a touch target of at least 24×24 CSS px (WCAG 2.2 AA, target size). The menu content is portalled, aligned to the trigger's end, and flips when it doesn't fit.
  - Clicks and Enter/Space on the trigger and the menu don't bubble to the row: opening the menu never triggers `DataTable`'s `onRowClick`.
- **One documents module per Parte, inside its feature folder** (`clientes`, `reclamados`). It owns that Parte's document list (labels, endpoints, fallback file names, error messages, which items open a dialog), the one-at-a-time download state (the existing `useReportDownload`), the Contrato/Processos dialogs and their "gerando" state, and the error toasts. The list row and the detail page both render it, so list and page behave the same and the document definitions live in one place. Features stay independent: clientes and reclamados don't import each other.
- **Clientes list:** the actions column becomes one cell with the `ActionMenu` (label "Gerar Documento", accessible name "Gerar Documento para {nome_completo}", document icon, heading "Gerar documento"), and its header is the visible text "Ações". Items in this order: "Declaração de Hipossuficiência", "Procuração", "Contrato…", "Processos…". The Ver button and the inline error paragraph are removed.
- **Reclamados list:** the same column (visible header "Ações") and the same trigger, with accessible name "Gerar Documento para {nome exibido}" (razão social for PJ, nome for PF), and one item, "Processos". The Ver button and the inline error paragraph are removed. The menu is used even for one item, on purpose, so the two Partes tabs stay consistent.
- **Document icon:** a decorative inline SVG (a page with a folded corner and text lines) in the app's icon set, `currentColor`, `aria-hidden`, no icon library. The Parte relatórios modules hand the label and icon to `ActionMenu` together with the items, so all four screens show the same trigger.
- **Detail pages:** Cliente and Reclamado get the same `ActionMenu` trigger (label "Gerar Documento" with the document icon; no extra accessible name, since the page is about one Parte), same items and heading, placed in an actions area at the top of the page, like the Processo detail's "Ações" section. It is rendered only once the Parte has loaded, and the dialog receives the Parte's id and name from the loaded data.
- **Busy and disabled rules (unchanged in substance):** only one document at a time per screen. While any document is being generated (a direct download, or a dialog in its "gerando" state), every document item on that screen is disabled. The `ActionMenu` of the Parte whose document is running shows `busy`. The dialog's own "Gerando..." and its locked Cancelar/X/backdrop stay as they are.
- **Errors:** direct downloads report failures through `useToast` (`error` tone) with the backend's `detail`, or the existing fallback message. Dialog failures stay inside the dialog. A 401 still goes through `apiDownload`/`apiFetch` to the login page.
- **Permissions:** the menus are shown to everyone who sees the lists and pages today. No role check is added or removed.
- **No backend, endpoint, report layout or file-name changes.** The dev proxy table needs no change (no new paths).

## Testing Decisions

- Good tests drive the screen the way a user does: by role and accessible name ("Gerar Documento para Maria", the menu, `menuitem` "Procuração"). They check what the user sees and what is requested and downloaded (URLs called, file names), not Radix internals, class names or component state.
- **Seam 1: the screens, with mocked fetch (existing seam).**
  - `ClienteList`: rewrite the current document tests (Hipossuficiência, Procuração, Contrato por Cliente, Processos por Cliente) to open the row's "Gerar Documento" and choose the item, and keep what they assert: endpoint per Cliente, server file name and fallback, busy state only on that row, items disabled everywhere while generating, dialog flows, 401 to login. Add: no Ver button in rows; opening the menu doesn't navigate; the row click still navigates; a direct-download error shows as a toast and no longer as a paragraph above the table; the actions column header shows "Ações".
  - `ReclamadoList`: the same for "Processos" (endpoint, file name, busy, error toast, no Ver, no navigation on open).
  - `ClienteDetalhe` and `ReclamadoDetalhe`: a smaller set. "Gerar Documento" appears once the Parte has loaded and lists the same items; one direct download hits the right endpoint; Contrato… opens the dialog for that Cliente; an error shows a toast.
  - Prior art: the existing `ClienteList.test.tsx` (download and dialog tests, `fetch` mock, Content-Disposition), `ReclamadoList.test.tsx`, `ClienteDetalhe.test.tsx`, `ReclamadoDetalhe.test.tsx`.
- **Seam 2: `ui/ActionMenu` primitive test**, like the other `ui/` tests (`Button.test.tsx`, `Modal.test.tsx`, `DataTable.test.tsx`). It covers the trigger's accessible name for both trigger kinds, `aria-haspopup`/`aria-expanded`, the heading as a non-item label, keyboard (open with Enter/Space/ArrowDown, move with arrows, Escape closes and returns focus), `onSelect` called and the menu closed, disabled items not selectable, `busy` → `aria-busy` with the trigger still focusable, and a click on the trigger inside a clickable row not reaching the row.
- No backend tests change.

## Out of Scope

- The Processos list ("Exportar PDF") and the admin lists (Escritórios, Usuários, Vínculos): they keep their current inline actions. They can adopt `ActionMenu` later.
- Edit or delete actions for Clientes and Reclamados (none exist today).
- Bulk actions or row selection (checkboxes, generating documents for several Partes at once).
- Hover-only reveal of the row button, and an icon-only ("⋮") trigger: the labelled button was chosen instead.
- Changes to the reports themselves, their endpoints, file names or dialogs' content.
- A context menu (right-click) on rows.

## Further Notes

- Research basis: design systems agree on moving row actions into a per-row overflow menu once there are more than two, keeping its icon visible by default (hover-only reveal hurts discoverability and doesn't work on touch), not hiding the main action in the menu (here the main action is opening the Parte, which stays on the row), and following the WAI-ARIA menu-button pattern. Sources: Carbon Design System, Data table and Overflow menu usage (carbondesignsystem.com/components/data-table/usage, carbondesignsystem.com/components/overflow-menu/usage); PatternFly, Overflow menu design guidelines (patternfly.org/components/overflow-menu/design-guidelines); SAP Fiori, action column usage; saasui.design, data table and context-menu UX patterns.
- First version used an icon-only "⋮" trigger with a screen-reader-only column header; after trying it in the browser the user asked for the labelled "Gerar Documento" button with a document icon and a visible "Ações" header.
- The Reclamados menu has a single item, which goes against the "no overflow for one or two actions" rule of thumb. The user chose this deliberately so both Partes tabs match.
