# 01: Modal "Registrar movimento" — Status atual + Tipo guiado pela máquina de estados

**Spec:** `docs/specs/registrar-movimento-tipo-por-status.md` (whole spec: Solution, Implementation Decisions, Testing Decisions).

**Blocked by:** none

**Status:** ✅ DONE

## What to build

- Tipo catalog per StatusProcesso (frontend constant next to the status mapping) + helper filtering by role.
- Modal receives current status + role info; shows read-only "Status atual"; Tipo becomes a required SelectField; hint with the resulting status; POST sends `status_anterior`/`status_novo`; no-options message + Salvar disabled; also invalidates the detail page's Processo query.

## Acceptance criteria

- [x] All cases listed in the spec's Testing Decisions covered in the `ProcessoDetalhe` page test
- [x] Existing modal tests updated (choose Tipo from select, expect status fields), not deleted
- [x] Full web test suite, typecheck and lint pass
