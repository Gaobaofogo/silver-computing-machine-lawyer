# 01: Endpoint e PDF do Relatório do Processo; remover `/api/reports/generate`

**Spec:** `docs/specs/relatorio-processo.md`. Read **Solution**, **API contract**, **Data access**, **Data mapping**, **Module design**, **Fixed texts**, **Geometry**, **Documentation** and **Testing Decisions → Backend seam**. Visual reference: `docs/specs/RptProcessoPorCliente.pdf`.

**Blocked by:** none

**Status:** ready-for-agent

## What to build

- `GET /reports/processo/{id_processo}` with the contract and every error in the spec.
- Single-Processo data building on top of the existing Processos-por-Reclamado builder (missing Reclamado/Cliente → blank fields).
- New one-page layout module `generate_relatorio_processo(...)` with the spec's fixed texts and geometry, using the shared Access-report module.
- Remove `GET /api/reports/generate`, `ReportService` and its helpers (keep `ensure_fonts()`), delete `test_api_relatorios.py`; update `CLAUDE.md` reports line and `docs/reports-best-practices.md`.

## Acceptance criteria

- [ ] Every backend case in the spec's Testing Decisions, at the HTTP seam, in a new `apps/api/tests/test_api_relatorio_processo.py` (pypdf), prior art `test_api_processos_por_reclamado.py`
- [ ] `GET /api/reports/generate` returns 404
- [ ] Other report suites pass unchanged; full backend suite passes
