# 03: Paginação, LGPD e documentação

**Spec:** `docs/specs/processos-por-reclamado.md`. Read **Pagination**, **Geometry → Continuation page**, **LGPD and docs** and the pagination/LGPD bullets of **Testing Decisions**.

**Blocked by:** 01

**Status:** ready-for-agent

## What to build

- Continuation pages: title, no letterhead; blocks never split; correct "Página X de Y" on many Processos and on long (≈2000 chars) Observações.
- LGPD access-log row per request to the route.
- `docs/reports-best-practices.md` entry and the **Processos por Reclamado** term in `judis-advocacia/GLOSSARY.md`.

## Acceptance criteria

- [ ] 8 Processos → several pages, numbering correct, each número exactly once, continuation pages have the title but not the letterhead name line
- [ ] Long Observações don't overlap the footer
- [ ] One `logs_acesso` row per request (prior art `test_lgpd_audit_reports.py`)
- [ ] Docs and glossary updated
- [ ] Full backend suite passes
