# Todo List - Associação Usuário-Escritório (Issue 02) & OAB (Issue 03)

## Completed (✅)
- [x] **Backend**: `UserOut` schema now includes `user_id: UUID`, `oab_numero`, `oab_uf` fields (Issue 01, 03)
- [x] **Backend**: `listar_usuarios` endpoint returns `user_id` and OAB fields (Issue 01)
- [x] **Backend**: `create_vinculo_checked` service validates OAB for advogado role (existing test coverage)
- [x] **Backend**: All 322 backend tests pass (including OAB validation)
- [x] **Frontend**: `useUsers` hook created to fetch users with `user_id` for login→UUID resolution (Issue 01)
- [x] **Frontend**: `AdminVinculos` component updated to:
  - Use `useUsers` hook for login→UUID lookup (Issue 01)
  - Include OAB number and UF fields for advogado role (Issue 03)
  - Validate OAB fields before POST, show friendly error if missing (Issue 03)
  - Send correct payload (user_id UUID, escritorio_id, role) to POST /vinculos (Issue 02)
  - Show dropdown of available escritórios (Issue 02)
  - Conditional rendering: OAB fields only for advogado role (Issue 03)
- [x] **Frontend**: `AdminVinculos` test suite passes (3 tests covering dropdown, payload, OAB role):
  - Dropdown appears and is functional
  - Form submits correct UUID, escritorio_id, role for advogado
  - Form submits correct UUID, escritorio_id, role for assistente (no OAB)
- [x] **Frontend**: All 83 frontend tests pass (including AdminVinculos and related components)

## In Progress (⏳)
- [ ] **Full regression**: Run backend and frontend test suites together (pending)
- [ ] **Performance**: Monitor bundle size impact of added OAB fields (pending)
- [ ] **Documentation**: Update ADR 0008 with final implementation details (pending)

## Next Steps
- Run full regression test suite (backend + frontend) to confirm no regressions.
- Verify that error messages are user-friendly in both frontend and backend.
- Consider adding a test for the 422 error UI in frontend (optional).
- Merge completed changes to `develop` branch.