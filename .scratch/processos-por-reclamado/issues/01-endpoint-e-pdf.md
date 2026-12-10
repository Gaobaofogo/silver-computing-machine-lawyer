# 01: Endpoint e PDF Processos por Reclamado (página única)

**Spec:** `docs/specs/processos-por-reclamado.md`. Read **API contract**, **Data access**, **Data mapping**, **Module design**, **Fixed texts**, **Geometry** and **Testing Decisions → Backend tests**. Visual reference: `docs/specs/RptProcessosPorReclamadoIndividual.pdf`.

**Blocked by:** none

**Status:** ready-for-agent

## What to build

- `GET /reports/processos-por-reclamado/{id_reclamado}`, gated by `require_vinculo()`, with every error the spec lists (422, 404 ×3, 500 ×2) and the filename pattern.
- Data-access function in `infra/database.py`: Processos of one Reclamado within the tenant, paired with their Cliente, ordered as the spec says.
- `format_valor_causa`, `format_data_extenso`, `format_data` in `report_format` (Decimal only; no `locale`).
- DTOs `DadosReclamadoRelatorio` / `DadosProcessoReclamado` and their builder in `access_report` (valor blank when `mostrar_valor_causa` is false).
- `draw_footer` gains an optional left text; existing reports unchanged.
- New layout module with `generate_processos_por_reclamado(...)`: letterhead, title, one block per Processo, footer with long date + "Página X de Y". Blocks go through `Flow`; multi-page behavior is hardened in ticket 03.

## Acceptance criteria

- [ ] Contract, letterhead per Escritório, all labels, Rito line, pf/pj Reclamado, autor, values ("28/04/2026", "100.000,00", "1.234.567,89"), Observações, ordering, tenant filtering — per spec
- [ ] Assistente: label kept, amount absent; advogado and admin self-linked as advogado: amount present
- [ ] All error cases from the spec
- [ ] With and without logo; Carlito embedded
- [ ] Tests at the HTTP seam in a new `apps/api/tests/test_api_processos_por_reclamado.py` (pypdf), prior art `test_api_contrato_por_cliente.py`
- [ ] Declaração, Procuração and Contrato suites pass unchanged; full backend suite passes
