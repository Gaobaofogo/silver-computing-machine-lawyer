# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

`AGENTS.md` is the primary project guide (domain vocabulary, gitflow, issue tracker, triage labels, skills, TDD rules). Read it first; this file only adds what is needed to build, test and navigate the code.

## Commands

Backend imports are rooted at the repo root (`apps.api.src.*`), so **always set `PYTHONPATH=.`** and run from the repo root:

```bash
PYTHONPATH=. .venv/bin/pytest apps/api/tests -q                           # all backend tests
PYTHONPATH=. .venv/bin/pytest apps/api/tests/test_api_cliente.py -q       # one file
PYTHONPATH=. .venv/bin/pytest apps/api/tests/test_api_cliente.py::test_x  # one test
PYTHONPATH=. .venv/bin/uvicorn apps.api.src.main:app --reload             # API on :8000 (needs DATABASE_URL, APP_CRYPTO_KEY, DEV_MODE or SECRET_KEY)
PYTHONPATH=. .venv/bin/python scripts/manage.py create-admin              # first admin (env ADMIN_LOGIN / ADMIN_PASSWORD) + "Escritório Principal"
PYTHONPATH=. .venv/bin/python scripts/manage.py link-user --login X --escritorio ID --papel advogado  # links a User left without a Vínculo
PYTHONPATH=. .venv/bin/python scripts/manage.py search-djen --oab 12345-A --uf CE   # one real DJEN search, last 30 days: prints counts and timings, saves nothing
PYTHONPATH=. .venv/bin/python -m apps.api.src.worker                      # DJEN worker (needs DATABASE_URL; idle unless DJEN_BUSCA_LIGADA=true)
```

Frontend: `cd apps/web` and use the `package.json` scripts (`npm run dev` proxies API routes to `API_PROXY_TARGET`, default `localhost:8000`).

Full stack: `docker compose up` (Postgres exposed on host **5433**, API 8000, web 5173). Migrations live in `apps/api/alembic/`.

## Architecture

**Backend (`apps/api/src`)** — FastAPI + SQLModel.
- `main.py` holds almost all routes directly on `app` (no `APIRouter`s). Data access is centralized in `infra/database.py` (`create_*/get_*/list_*/update_*/delete_*` plus `*_to_dict` serializers), with the Publicações queries in `infra/publicacoes.py`; routes call those functions rather than querying inline.
- `init_db()` runs `create_all` at import time of `main.py`; Alembic migrations exist alongside for schema changes on Postgres.
- **Tenant isolation (ADR-0008):** `auth/dependencies.py::current_user` reads the JWT from the `access_token` HttpOnly cookie and takes the active Escritório from `resolve_escritorio_ativo` (also used by the audit middleware and `GET /me`): the `escritorio_id` query parameter if the user has a `VinculoEscritorio` there; no active Escritório if the parameter is malformed, unknown or without a vínculo (never a fallback); the oldest vínculo if the parameter is absent. Business routes use `Depends(require_vinculo(...))`, which returns 403 when there is no active Escritório — including a global admin, who must self-link as `advogado`. `require_role` is only for global admin operations. Rows are filtered/checked against `user["escritorio_id"]` (see `_tenant_matches` in `main.py`).
- **LGPD:** CPF/CNPJ and other sensitive fields are encrypted at the application level with AES-256 (`services/crypto.py`, key from `APP_CRYPTO_KEY`, 32 bytes base64; ADR-0009). Responses mask them via `utils/lgpd_mask.py`. `middleware/lgpd_audit.py` writes an access log row (`logs_acesso`) for every request to `/clientes`, `/reclamados`, `/processos`, `/movimentos`, `/publicacoes`, `/reports`, `/painel` — metadata only, never document content.
- Reports (PDF via ReportLab) replicate the Access reports: shared layout in `services/access_report.py` (letterhead, Carlito fonts with the `services/report.py::ensure_fonts()` fallback, footer, `render_pdf`), one layout module per report; endpoints `/reports/hipossufencia/{id_cliente}`, `/reports/procuracao/{id_cliente}`, `/reports/contrato/{id_cliente}`, `/reports/processos-por-reclamado/{id_reclamado}`, `/reports/processos-por-cliente/{id_cliente}`, `/reports/processos` (Processos filtrados por Cliente/Reclamado/Área/Rito/período; decisões em `services/relatorio_processos_filtrados.py`), `/reports/processo/{id_processo}`. See `docs/reports-best-practices.md`.
- **DJEN worker (ADR-0016):** `worker.py` is a separate process (Compose service `worker`, same image as the API) and the only component that calls the DJEN; the API only adds rows to `buscas_djen`. Only one works at a time: a second copy waits for a Postgres advisory lock (skipped on SQLite). After 05:00 (America/Sao_Paulo) it creates one search per OAB that has none today and runs the queue, saving `publicacoes` only for registered Processos. A request gets 3 attempts (1-minute wait after a 429); then the search is `falhou` and runs again every 30 minutes until it works or a newer one for the same OAB exists. Searches left `em_andamento` go back to `pendente` at startup. `services/djen.py` is the HTTP client (pace, paging, reading the answer), `services/publicacao.py` decides which OABs are searched, matches and saves, `services/texto_publicacao.py` makes the clean text, `domain/oab.py` is the OAB normal form. Settings: `DJEN_BUSCA_LIGADA` (only `true` turns the search on; off in the repository's Compose file, **must be turned on in production**) and `DJEN_URL` (default: the public DJEN API). Logs carry only counts, durations and error types: never text, names, OABs or case numbers, and nothing about unregistered cases.
- Auth startup is fail-fast: without `SECRET_KEY` the app only boots with `DEV_MODE=true`.

**Backend tests** — `apps/api/tests/conftest.py` swaps `database.engine` for an in-memory SQLite (`StaticPool`) per test and overrides `get_db`; it sets `DEV_MODE` and a test `APP_CRYPTO_KEY`. Override `current_user` via `app.dependency_overrides` (see `_auth_stub.py`) to simulate roles/tenants.

Worker tests use the imitation DJEN in `apps/api/tests/_djen.py` through the `relogio`, `djen` and `worker` fixtures (fake HTTP transport, clock and waiting). No test may reach the real DJEN, and sample answers are always invented.

**Frontend (`apps/web/src`)** — React 18 + TypeScript + React Router 6 + TanStack Query + React Hook Form + Tailwind.
- `lib/api.ts::apiFetch` is the single fetch wrapper: `credentials: 'include'`, typed `ApiError`, and on 401 clears storage and redirects to `/login`. It (and `apiDownload`) adds the active Escritório as `escritorio_id` to every request except `/auth/login`, `/me` and `/vinculos/me`, so screens never send it. The Vite proxy table lives in `apps/web/dev-proxy.ts`: it rewrites `/api/*` to the backend without the prefix and forwards the other domain paths as-is, except browser page loads (`Accept: text/html`), which get `index.html` so SPA routes like `/processos/123` survive a reload. Add every new backend path there; `dev-proxy.test.ts` fails when an `apiFetch` path or list endpoint isn't forwarded.
- Folder layout (ADR-0011 amendment): `ui/` shared building blocks with no domain knowledge (Button, Modal, DataTable, Badge, Toast/`useToast`, `useConfirm`…); `fields/` the form field module and masks; `layout/` Sidebar (with the Escritório selector), `ActiveOfficeScreen`, `TabbedPage`, route guards (`RequireRole`, `NoVinculoRedirect`) and the no-vínculo WelcomePage; `features/<domain>/` (`clientes`, `reclamados`, `processos`, `movimentos`, `publicacoes`, `admin`, `auth`, `dashboard`) with that domain's screens, forms, status mappings and tests. Cross-cutting code stays in `lib/`, `hooks/` (`useEntityList`), `contexts/` and `types/`. Routes live in `App.tsx`.
- **Merged pages:** Processos (`/processos`, `/movimentacoes`) and Partes (`/clientes`, `/reclamados`) are tabs, one route per tab. Their parent route is `layout/TabbedPage`, which renders the `h1`, the tabs and the page padding, so those list components have no heading of their own. It keeps each tab's query string in memory (never in browser storage: LGPD) until the user leaves the page or changes Escritório. The route table in `App.tsx` says which lists go together; the two features must not import each other.
- Tests sit next to the file they test (`X.test.tsx`); the vitest setup file is `src/setupTests.ts`. There are no `tests/` or `__tests__/` folders.
- `features/auth/useAuth.tsx` (auth state) and `contexts/OfficeContext.tsx` (current Escritório) wrap the app in `App.tsx`. The context alone decides the active Escritório: `?escritorio_id=` in the page address, else the one already active in this browser tab, else the oldest Vínculo; it adds the parameter to addresses that lack it (except `/login` and `/welcome`), so `navigate('/processos/123')` needs no change. Every `<Link>` to a signed-in page takes its `to` from `useOfficeLink()`, so that "open in new tab" keeps the Escritório. An address with an Escritório the user has no Vínculo in shows a toast and goes to the oldest Vínculo's Dashboard; switching on a detail page opens its list. When it changes, the query cache is cleared and `layout/ActiveOfficeScreen` mounts the routed screen again; `layout/RequireRole` and `layout/NoVinculoRedirect` gate routes.
- Shared UI primitives in `ui/`, theme tokens defined only as CSS variables in `index.css` `:root` and mapped to Tailwind names in `tailwind.config.js` (ADR-0011 amendment, `docs/ui/`); use the Tailwind names (`bg-primary`, `text-muted`…), never hex, raw palette classes or `[var(--…)]`. Form inputs come from `fields/` (`Field`, `SelectField`, `TextareaField`, `RadioGroupField` with a `mask` such as `masks.cpf`; ADR-0010 amendment), inside `<FormProvider>` with `noValidate`; formatters/validators live in `lib/masks.ts` and `lib/validators.ts`.

## Conventions

- Domain source of truth is `judis-advocacia/GLOSSARY.md` (the only valid glossary; there is none at the root) and ADRs in `judis-advocacia/docs/adr/`. `docs/backend-patterns.md` and `docs/frontend-patterns.md` deliberately contain **no** entity/field definitions — don't add them there.
- Language: technical identifiers in English; domain names (fields, tables, enums, endpoints) and user-facing/API error messages in Portuguese.
- Specs live in `docs/specs/<slug>.md`; local tickets in `.scratch/<feature-slug>/issues/`.
- `/implement-spec` and `/implement` (tickets) must first create a new branch + git worktree under `.worktrees/` following gitflow (`feature/<feature-slug>` from `develop`, `ticket/<prefix>-<NN>-<slug>` from the feature branch) and implement only there; see `AGENTS.md` → "Implementação em worktree".
- Skills are project-scoped in `.claude/skills/` (frontend/backend skills as real folders; `mattpocock/skills` as relative symlinks into the `skills_repo/` submodule). Add new skills there, not in `~/.claude/skills`.
