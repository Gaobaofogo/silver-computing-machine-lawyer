# Spec: Sidebar — identidade do Escritório, link ativo e papel do Vínculo

> **Status:** `ready-for-agent`
> **Area:** frontend only. The `Sidebar` layout, the `OfficeContext` `Office` type, and the Escritório logo block of the admin form. No backend change: `GET /escritorios/{id}` already returns `logo_url` and `updated_at`, and `GET /escritorios/{id}/logo` already serves the image to members of the Escritório (spec `escritorio-logo-e-textos-de-relatorio`, ADR-0013).

## Problem Statement

The sidebar does not show which **Escritório** the user is working in beyond a plain `<select>`. The office has a logo (uploaded in the Escritório form and printed on reports), but the app itself never shows it, so the user has no visual cue of the active tenant.

The nav links look the same whether or not the user is on that page. Nothing tells the user where they are; the only feedback is the hover state, which disappears when the mouse leaves.

The user's role in the Escritório is shown twice: a heading "Role no escritorio" and, under it, a badge "Role: advogado". The repetition wastes space, mixes English ("Role") into a Portuguese UI, shows the raw enum value in lower case (`advogado`, `sem vinculo`) and never says when the user is a global admin.

## Solution

The top of the sidebar becomes an **office card**:

- "Judis" stays as the app name at the top.
- Below it, a **square** shows the active Escritório's logo. When the Escritório has no logo (or the image fails to load), the square shows a default **scales of justice** icon instead.
- Next to/under the square, the Escritório selector (unchanged behaviour), and a small **badge with the user's papel** in the active Escritório, in Portuguese and capitalised: "Advogado" or "Assistente". A global admin also gets an "Admin" badge. A user without a Vínculo sees "Sem vínculo".
- The heading "Role no escritorio" and the "Role: …" text go away.

Every nav link gets an **icon** next to its label. The link of the page the user is on looks exactly like a hovered link (same background tint and text colour), stays that way without the mouse, and is announced to screen readers as the current page. Sub-pages count: on `/processos/123` the "Processos" link is active.

## User Stories

1. As a user linked to an Escritório, I want to see my Escritório's logo in the sidebar, so that I always know which office's data I am working with.
2. As a user of an Escritório without a logo, I want to see a scales of justice icon in the logo square, so that the sidebar keeps the same layout and still looks finished.
3. As a user, I want the scales icon to appear when the logo image fails to load (storage down, 404), so that I never see a broken-image placeholder.
4. As a user linked to several Escritórios, I want the logo square to change when I switch office in the selector, so that the logo always matches the active tenant.
5. As an admin, I want a logo I just uploaded or removed for my active Escritório to show in the sidebar without reloading the page, so that I can confirm the change at once.
6. As a user, I want the browser to load the new logo after it changes (not a cached old one), so that the sidebar never shows a stale image.
7. As a user, I want the logo to fit inside the square without being stretched or cropped, so that wide and tall logos both look right.
8. As a screen-reader user, I want the logo to have alt text naming the Escritório, so that I know what the image is.
9. As a screen-reader user, I want the default scales icon to be described as the Escritório without logo (or hidden as decoration next to the name), so that it is not read as noise.
10. As an advogado, I want to see a single "Advogado" badge in the office card, so that my papel is clear without being repeated.
11. As an assistente, I want to see "Assistente", so that I know which actions I may lack.
12. As a global admin, I want to see an "Admin" badge besides my Vínculo papel, so that I know I also have global permissions.
13. As a global admin without a Vínculo in the active Escritório, I want to see "Sem vínculo" (plus "Admin"), so that I understand why business pages refuse me (ADR-0008).
14. As a user, I want the papel shown in Portuguese with proper capitalisation and accents, so that the UI language is consistent.
15. As a user, I want the papel badge to follow the active Escritório when I switch, so that it reflects my Vínculo in that office.
16. As a user, I want each nav link to have an icon, so that I can scan the menu faster.
17. As a user, I want the link of the current page to look like a hovered link, so that I know where I am in the app.
18. As a user, I want the active look to stay when the mouse is elsewhere, so that the indication is permanent.
19. As a user on a detail page (e.g. a Processo), I want its section link (Processos) to stay active, so that I keep my bearings in nested pages.
20. As a user on Dashboard, I want only Dashboard active and no other link, so that exactly one link is highlighted at a time.
21. As an admin on an admin page (Escritórios, Auditoria, Usuários, Vínculos), I want that admin link active, so that admin pages behave like the others.
22. As a screen-reader user, I want the active link announced as the current page, so that I get the same information as sighted users.
23. As a keyboard user, I want the focus ring on links to remain visible and distinct from the active state, so that I can tell focus from location.
24. As a user, I want the icons not to change the links' accessible names, so that the links are still called "Processos", "Clientes", etc.
25. As a user, I want the sidebar to keep working while offices load, so that the loading state still shows "Judis" and the loading message.

## Implementation Decisions

- **Office card replaces two blocks.** The "Escritorio" selector block and the "Role no escritorio" block merge into one office card under "Judis": logo square, selector, papel badges. The `<select>` keeps its current behaviour (`setCurrentOffice`) and gains an accessible label ("Selecionar escritório"), since the visible heading goes away.
- **Logo source.** The `Office` type in the office context gains `logo_url?: string | null` (already sent by the API). The square renders `<img>` with `logo_url` plus a `?v=<updated_at>` cache-buster, the same rule the Escritório form's logo block already uses; consider extracting that URL rule into one shared helper so both places agree. The image uses `object-contain` inside a fixed square (around 48–64 px) with the card/border tokens.
- **Fallback.** No `logo_url` → scales of justice icon. `<img>` `onError` → switch to the icon for that URL (reset when the URL changes, so switching office or uploading a new logo tries again).
- **Fresh logo after upload/removal.** The office context is not React Query, so invalidating `['escritorio', id]` does not reach the sidebar. After a successful upload or removal in the Escritório logo block, call the office context's `refresh()` so the sidebar picks up the new `logo_url`/`updated_at`.
- **Papel labels.** A small mapping in the layout: `advogado` → "Advogado", `assistente` → "Assistente", no Vínculo → "Sem vínculo"; `user.role === 'admin'` adds an "Admin" badge. Use the existing `ui/Badge`. Texts in Portuguese; the word "Role" disappears from the UI.
- **Active link.** Nav links switch from `Link` to React Router's `NavLink`, which sets `aria-current="page"` and gives an `isActive` flag. Default (prefix) matching so nested routes keep the parent active. Active classes are exactly the hover classes (`bg-primary/5 text-primary`), defined once and reused for both, so they cannot drift apart.
- **Icons.** Each entry of the nav link table gains an icon. Icons are inline SVG React components in a small module in `layout/` (or `ui/` if generic), `aria-hidden`, `currentColor` stroke, so they take the hover/active colour automatically. No icon library is added (the project has none; `ui/Modal` already draws its close icon inline). The scales of justice icon lives in the same module. Suggested icons: Dashboard grid, Processos folder/gavel, Movimentações activity/arrows, Clientes user, Reclamados building, Escritórios briefcase, Auditoria shield/clipboard, Usuários users, Vínculos link.
- **Tokens only.** All colours through Tailwind token names (`bg-primary/5`, `text-primary`, `border-border`, `bg-card`, `text-muted`), never hex or raw palette classes (ADR-0011 amendment).
- While fixing the labels, the admin entries "Usuarios" and "Vinculos" get their accents ("Usuários", "Vínculos"); existing tests that look links up by name must be updated accordingly.

## Testing Decisions

- **One seam: the Sidebar component test.** Render `Sidebar` inside a `MemoryRouter` with `initialEntries` set to the URL under test, wrapped in the real `OfficeProvider`, with `useAuth` mocked and `apiFetch` faked (prior art: the existing Sidebar test). Assert only what the user sees or what assistive tech reads.
- Logo: Escritório with `logo_url` → an `img` whose accessible name names the Escritório and whose `src` points to the logo path with the version suffix. Without `logo_url` → no `img`, the scales icon is present (findable by its accessible label/test-visible text). Firing `error` on the `img` → the scales icon replaces it.
- Switching office in the selector → logo changes to the other Escritório's.
- Papel: advogado Vínculo → text "Advogado", and no text "Role"; assistente → "Assistente"; admin user → also "Admin"; no Vínculo → "Sem vínculo".
- Active link: at `/clientes` the "Clientes" link has `aria-current="page"` and the others do not; at `/processos/123` the "Processos" link is active; at `/dashboard` only Dashboard is.
- Active styling equals hover styling: assert the active link carries the same token classes as the hover state (one assertion on class names is acceptable here because the classes *are* the requirement), not the full class string.
- Icons: links keep their accessible names ("Processos", "Clientes"…) with the icon present.
- Escritório logo block test (prior art: the admin Escritório form test): after a successful upload/removal, the office context refresh is triggered (observed as a new `GET /escritorios/{id}` call on the faked API).
- No backend tests: the API is unchanged.

## Out of Scope

- Any backend or schema change; logo upload rules (types, size) stay as they are.
- Mobile bottom navigation and collapsing the sidebar.
- Dark mode.
- Showing the logo anywhere else (login page, WelcomePage, page headers).
- Replacing the `<select>` with a richer office switcher (popover with logos).
- A user/profile footer in the sidebar (name, logout).

## Further Notes

- The user asked for suggestions on the papel display; three options were weighed (office card badge, user footer, inline sentence) and the **office card** was chosen: it ties the papel to the Escritório it belongs to, which is how the domain defines it (the papel lives on the Vínculo, the admin role is global).
- Unused `layout/OfficeSelector` exists alongside the sidebar's inline `<select>`; the implementer may reuse it inside the office card if it fits, but this spec does not require consolidating them.
