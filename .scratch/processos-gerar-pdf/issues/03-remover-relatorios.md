# 03: Remover a tela Relatórios

**Spec:** `docs/specs/processos-gerar-pdf.md`. Read **Solution** (last paragraph), **Implementation Decisions** ("Relatórios removed", "Docs") and **Testing Decisions** (routing/sidebar).

**Blocked by:** 02 ("Gerar PDF" na página Processos)

**Status:** ✅ DONE

## What to build

Relatórios disappears now that Processos does everything it did. The sidebar no longer has "Relatórios". Opening `/relatorios` (old bookmark or shared link) redirects to `/processos` with the same query string, so the same filters and result show up. The relatorios feature (page and its tests) is deleted. The older specs say they were superseded.

## Acceptance criteria

- [x] The sidebar has no "Relatórios" link (`Sidebar.test.tsx`).
- [x] `/relatorios?id_cliente=…&area=…` lands on `/processos?id_cliente=…&area=…` via a replace redirect (route test).
- [x] The relatorios feature folder and its tests are gone; nothing imports from it.
- [x] `relatorios-processos-por-parte.md` (frontend part) and the filter-bar part of `processos-filtro-por-nome.md` point to `processos-gerar-pdf.md` as superseding them.
- [x] `CLAUDE.md` / `docs/ui/` no longer describe a Relatórios screen, if they did.
- [x] Frontend tests, typecheck and `dev-proxy.test.ts` pass; backend tests are untouched.
