# Specs & Tickets — Conventions

This document defines the standard folder layout, file naming, and publishing flow for **specs** (`docs/specs/`) and **tickets** (`to-spec` / `to-tickets`). It exists so that agents and humans can find the conventions without hunting across repositories.

## Where things live

| Artifact | Path pattern | Example |
|----------|-------------|---------|
| Domain glossary | `judis-advocacia/GLOSSARY.md` (único glossário válido) | `judis-advocacia/GLOSSARY.md` |
| ADRs | `docs/adr/` (root of `judis-advocacia/`) | `docs/adr/0001-cliente-cpf-uf-estado-civil.md` |
| Data model UML template | `templates/uml-template.md` → copied to `modelos/<sistema>-uml.md` | `models/processes-uml.md` |
| **Specs** | `docs/specs/<feature-slug>.md` | `docs/specs/escritorio-frontend.md`, `docs/specs/judis-advocacia.md` |
| **Ticket drafts** (in progress) | `.scratch/<feature-slug>/issues/<NN>-<slug>.md` | `.scratch/escritorio-frontend/issues/01-office-indicator.md` |
| **Published tickets** | GitHub Issues (or real tracker) — one issue per ticket, numbered from 01 in dependency order (blockers first) | `gh issue create --title "01: Office Indicator"` |

## Publishing a spec via `to-spec`

1. Run the current conversation through the **`to-spec`** skill (no interview needed — synthesize what's already discussed).
2. The output lands at `docs/specs/<slug>.md`.
3. Label the spec **`ready-for-agent`** and publish to the issue tracker (`gh issue create ...`).
4. No additional triage label required for specs created by `to-spec`.

## Creating tickets via `to-tickets`

1. Take the spec (or feature) and break it into **vertical slices** — each slice must cut a narrow but complete path through schema, API, UI, and tests.
2. For each slice, write one ticket file under `.scratch/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01` in dependency order (blockers first).
3. Each ticket uses the `<issue-template>` shape: Parent, What to build, Acceptance criteria, Blocked by.
4. Set status **`ready-for-agent`**.
5. Publish to the tracker (GitHub Issues native edges or local files). Apply triage labels:
   - `ready-for-agent` when the ticket is ready for automatic implementation.
   - `needs-triage` while design is still open.
   - `needs-info` if more info is required.
   - `ready-for-human` once reviewed.
   - `wontfix` if out of scope / not worth continuing.
6. Local files are written locally under `.scratch/<feature-slug>/issues/`; real issues get the same numbering.

## Naming conventions

- Slug = lowercase, hyphen-separated, no spaces, derived from the feature name (e.g., `office-frontend`, `cliente-cadastro`).
- Ticket number prefix matches the leading zero-padded index within its feature slug directory.
- Files inside an issue dir start with the number and dash, e.g., `03-welcome-page.md`.

## Integration with gitflow

- Features start from `develop`: `feature/<name>` branch.
- After merge to `develop`, create `release/<version>` branch from `develop`.
- Tags/releases on `main` get tagged after MVP merge.
- `/implement-spec` and `/implement` always work in a **new branch inside a new git worktree** (`.worktrees/<name>`), never in the main checkout: `feature/<feature-slug>` from `develop` as the integration branch, one `ticket/<prefix>-<NN>-<slug>` per ticket from that feature branch. Full table and commands: `AGENTS.md` → "Implementação em worktree".

## Triage labels (canonical)

`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`.
