# Spec: Escritórios do admin — "Editar" com cara de botão e logo já no cadastro

> **Status:** `ready-for-agent`
> **Area:** frontend only. The admin's Escritórios list (`/admin/escritorios`) and the Escritório form in create mode (`/admin/escritorios/new`). No schema, API contract or backend change. Builds on `escritorio-frontend` (the admin Escritório screens) and `escritorio-logo-e-textos-de-relatorio` (the Escritório logo, its endpoints and the "Logo" block of the form).

## Problem Statement

On the admin's **Escritórios** page, each row's "Editar" action is an underlined text link, while the "Excluir" action next to it is a button. The two actions of the same row look different, and "Editar" reads like a stray hyperlink rather than an action.

When an admin registers a new Escritório (`/admin/escritorios/new`), the "Logo" block only says that the logo can be sent after saving. To give a new Escritório its letterhead, the admin must save it, return to the list, open it again with "Editar" and only then upload the logo. Registering an office with its logo takes two trips through the form, and an admin who forgets the second trip leaves the office's reports without a logo.

## Solution

"Editar" in the Escritórios list keeps taking the admin to the Escritório's edit page, but it looks like a button that matches "Excluir" next to it.

In the create form, the "Logo" block lets the admin pick a PNG or JPEG file before saving. The block shows a preview of the picked image and lets the admin swap or drop it before saving. On "Salvar", the Escritório is created first and then the picked logo is uploaded to it. If both succeed, the admin lands on the Escritórios list with a success notice, exactly as today. If the Escritório is created but the logo upload fails (over 2 MB, not a real PNG/JPEG, storage down), the Escritório is kept, an error notice shows the server's message, and the admin is taken to that Escritório's edit page to try the logo again. Not picking a logo keeps today's behaviour: the Escritório is created without one.

The edit form's "Logo" block does not change: there, upload and removal still happen at once, outside "Salvar".

## User Stories

1. As an admin, I want "Editar" in the Escritórios list to look like a button, so that I recognise it as an action at a glance.
2. As an admin, I want "Editar" and "Excluir" in the same row to share the same button look, so that the row's actions read as one group.
3. As an admin, I want "Editar" to still open the Escritório's edit page, so that the new look changes nothing about where it takes me.
4. As an admin, I want "Editar" to stay a link, so that I can open an Escritório's edit page in a new tab and screen readers announce it as navigation.
5. As a keyboard user, I want "Editar" to show the same focus ring as the other buttons, so that I can see where the focus is.
6. As an admin, I want "Excluir" to keep its error colour, so that the destructive action stays distinct from "Editar".
7. As an admin registering an Escritório, I want to pick its logo in the same form, so that I register the office and its letterhead in one go.
8. As an admin, I want the create form to accept only PNG and JPEG files in the file picker, so that I am steered towards the formats the reports support.
9. As an admin, I want to see a preview of the picked logo before saving, so that I can check it is the right image.
10. As an admin, I want to replace the picked logo with another file before saving, so that a wrong pick is easy to fix.
11. As an admin, I want to drop the picked logo before saving, so that I can register the Escritório without a logo after all.
12. As an admin, I want dropping a picked logo to need no confirmation, so that undoing an unsaved pick is quick (nothing on the server is removed).
13. As an admin, I want the "Logo" block to keep the hint "PNG ou JPEG, até 2 MB", so that I know the limits before I pick.
14. As an admin, I want picking a logo to send nothing to the server, so that nothing is stored for an Escritório that does not exist yet.
15. As an admin, I want picking a logo to keep everything I have already typed in the form, so that the file picker never wipes my input.
16. As an admin, I want "Salvar" to create the Escritório and then upload the picked logo, so that one click does both.
17. As an admin, I want a single success notice when the Escritório and its logo are both saved, so that I know the whole registration worked.
18. As an admin, I want to land on the Escritórios list after a successful registration with logo, as I do without one, so that the flow is the same either way.
19. As an admin, I want the new Escritório's logo to show at once wherever the app shows it (the edit form, the sidebar when it is my current Escritório), so that I never see a stale "no logo" state.
20. As an admin, I want an invalid form (e.g. bad CNPJ, no Responsável) to stop "Salvar" before anything is sent, logo included, so that a validation error never leaves a half-created Escritório.
21. As an admin, I want a failure to create the Escritório to leave me on the form with my input and the picked logo intact, so that I can fix the problem and save again.
22. As an admin, I want a failure to create the Escritório to skip the logo upload, so that no upload is attempted for an Escritório that was not created.
23. As an admin, I want the Escritório kept when only its logo upload fails, so that the office data I entered is not lost.
24. As an admin, I want the logo upload's error to show the server's message (e.g. "logo excede 2 MB", "logo deve ser PNG ou JPEG", "armazenamento indisponivel"), so that I know why the logo was not saved.
25. As an admin, I want to be taken to the new Escritório's edit page when its logo upload fails, so that I can retry the logo there without searching for the office.
26. As an admin, I want the notice after a failed logo upload to make clear that the Escritório itself was created, so that I do not register it a second time.
27. As an admin, I want "Salvar" disabled while the Escritório and its logo are being saved, so that a double click cannot create two Escritórios.
28. As an admin, I want the edit form's "Logo" block to work exactly as before (immediate upload and removal with confirmation), so that this change does not alter editing.
29. As an admin, I want registering an Escritório without picking a logo to work exactly as before, so that the logo stays optional.
30. As a user of another Escritório, I want a new Escritório's logo to be stored only for that Escritório, so that tenant isolation (ADR-0008) holds for logos created at registration too.

## Implementation Decisions

- **Frontend only.** `POST /escritorios` already answers 201 with the created Escritório and its id, and `PUT /escritorios/{id}/logo` already validates and stores a logo (multipart field `arquivo`, PNG/JPEG checked on the real bytes, ≤ 2 MB, errors 404/413/422/503 with Portuguese `detail`). Registration with a logo is these two calls in sequence; the API contract, the schema and ADR-0013 (object storage) are unchanged. `EscritorioSchema` keeps rejecting `logo` in the JSON body.
- **"Editar" button look.** "Editar" in the Escritórios list stays a router link (navigation, not an action, so it can be opened in a new tab and is announced as a link) and takes its classes from the shared `buttonClassName` helper of the `ui/` Button module, the same helper the logo file picker already uses for a non-button element with a button look. It uses the same variant as "Excluir" (`ghost`) so the two read as one group; "Excluir" keeps its error colour. No new variant and no new `ui/` component.
- **Create mode of the "Logo" block.** The `EscritorioLogo` block gains a create-mode behaviour in place of its "o logo pode ser enviado depois de salvar" hint: a file picker (`image/png,image/jpeg`, same button-look label as in edit mode), a local preview of the picked file (object URL, released when the file changes or the block unmounts), and a "Remover logo" action that just clears the pick, with no confirmation and no request. The picked `File` is owned by the form (lifted state), not sent by the block: in create mode the block takes the picked file and a change callback, while in edit mode it keeps its current props and its immediate upload/removal.
- **No client-side size or type check beyond the picker's `accept`.** The server is the authority on size and on the real content (ADR-0013 spec: the bytes must decode as PNG/JPEG); its 413/422 messages reach the admin through the failure path below. This keeps one validation rule in one place.
- **Save sequence in create mode.** On submit (after React Hook Form validation passes):
  1. `POST /escritorios` with the JSON payload, as today. On failure: error toast as today, stay on the form, keep the input and the picked file, no logo request.
  2. If a logo was picked: `PUT /escritorios/{new id}/logo` (multipart, field `arquivo`) with the id from the POST response.
  3. Invalidate `['escritorios']`, `['entity-list', '/escritorios']` and `['escritorio', <new id>]`, and refresh the current-office context (as the edit-mode upload does), so the sidebar and lists see the logo.
  4. Success of both (or no logo picked): toast "Escritório cadastrado." and navigate to `/admin/escritorios`, as today.
  5. Logo upload failure: the Escritório is kept (no rollback, no DELETE). Error toast that says the Escritório was created and gives the API `detail` (via `apiErrorMessage`), then navigate to `/admin/escritorios/{new id}/edit`, where the existing edit-mode block lets the admin retry.
- The "Salvar" button stays disabled for the whole sequence (POST and logo upload).
- Edit mode is untouched: the form's PUT never carries the logo, and the logo block's immediate upload/removal is unchanged.
- No new backend path, so the dev proxy table needs no change.

## Testing Decisions

- Good tests here exercise **external behaviour only**: what the admin sees (roles, accessible names, notices, preview image), which requests reach `fetch` (method, path, body kind) and where the router ends up. They do not assert on component state, on how the file is held, or on class names beyond what the button look requires.
- **Seam 1 — the Escritórios list component test** (the existing list test file, which renders the list with a stubbed `fetch`, a `MemoryRouter`, and the Toast/Confirm providers):
  - "Editar" is a link with accessible name "Editar" whose target is the Escritório's edit route.
  - "Editar" carries the shared button look, i.e. the same class set `buttonClassName` produces for the variant "Excluir" uses (asserted by comparing with the helper's output, not by hard-coding Tailwind names).
- **Seam 2 — the Escritório form component test** (the existing form test file: stubbed `fetch`, `MemoryRouter` with routes, Toast/Confirm providers; prior art: its "criação" and "logo" describe blocks, and the edit-mode upload test that builds a `File` and fires `change` on the hidden input):
  - Create mode shows the file picker (accepting PNG/JPEG) instead of the "depois de salvar" hint; picking a file shows a preview image and no request is made.
  - "Remover logo" in create mode clears the preview without a confirmation dialog and without a request.
  - Picking a file keeps the values already typed in the form.
  - Valid form + picked logo: a POST to `/escritorios` with JSON, then a PUT multipart to `/escritorios/{id from the POST response}/logo` carrying the file; success toast; the router lands on the list.
  - Valid form, no logo: only the POST, behaviour as today (existing tests keep passing).
  - Invalid form + picked logo: no request at all.
  - POST fails: error toast, no logo request, still on the form with the preview kept.
  - POST succeeds, logo PUT fails (e.g. 413 with `detail` "logo excede 2 MB"): error toast mentioning that the Escritório was created and showing the API message, and the router lands on `/admin/escritorios/{new id}/edit`.
  - The existing "na criação explica que o logo é enviado depois de salvar" test is replaced by the picker test above; the edit-mode logo tests stay unchanged.
- The standalone `EscritorioLogo` test (sidebar refresh after upload/removal) stays as is for edit mode; the create flow's sidebar refresh is covered through Seam 2 only if it is observable there, otherwise by the shared refresh call already tested.
- No backend tests: the API is unchanged and its logo endpoints are already covered.

## Out of Scope

- Any change to the edit form's logo behaviour (immediate upload/removal, confirmation on removal).
- Client-side checks of file size or real image type; the server stays the single validator.
- A single multipart "create with logo" endpoint, or rollback of the Escritório when its logo fails.
- Restyling other links with ad-hoc button classes (e.g. "Novo escritório" on the same page) or other lists' actions.
- Image cropping, resizing or drag-and-drop upload.

## Further Notes

- The two seams are the existing component tests of the list and the form; no new seam is introduced.
- The failure path deliberately prefers keeping a created Escritório over undoing it: the office data is the expensive part to retype, and the edit page already offers the retry.
