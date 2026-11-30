Ticket 04 — List pages + busca e filtros (feature/ui-ticket-04-list-pages)

Branch: feature/ui-ticket-04-list-pages (created from ui-design-integration)
Based on: commits 276a7ec (t01) → 594d518 (t02) → cd5a624 (t03) → 32e96d2 (t10)

COMPONENTS CREATED:

1. apps/web/src/components/ui/SearchInput.tsx
   - Input de busca com placeholder, aria-label, disabled state
   - Exportado para reuse em list pages

2. apps/web/src/components/ui/FilterChip.tsx
   - Chip removível com label + × visual
   - Accessibility: aria-label "Remover {label}"
   - Exportado para reuse em list pages

3. apps/web/src/components/ui/ListToolbar.tsx
   - Componente de toolbar com busca + filtros + limpar
   - Layout mobile-first: coluna única em mobile, row em md+
   - Props: searchValue, onSearchChange, placeholder, ariaLabel, activeFilters, onClearFilters

4. apps/web/src/components/ui/__tests__/list-toolbar.test.tsx
   - 5 testes TDD (red → green):
     • SearchInput placeholder + aria-label
     • SearchInput onChange value
     • FilterChip render + onRemove
     • ListToolbar sem filtros ativos
     • ListToolbar com filtros ativos

5. apps/web/src/components/ProcessoList.tsx
   - Listagem migração para design tokens ADR-0011
   - Cabeçalho text-primary, tabela com bordas modernas
   - Busca + filtros via ListToolbar
   - EmptyState + Skeleton loading
   - Navegação para ProcessoDetalhe

6. apps/web/src/components/ClienteList.tsx
   - Listagem migração para design tokens
   - Colunas: nome, CPF, estado civil, status (chips por status)
   - EmptyState + Skeleton

7. apps/web/src/components/ReclamadoList.tsx
   - Listagem reformulada com design tokens
   - Colunas: nome/razao, tipo PF/PJ, CPF/CNPJ, estado civil
   - Ações: button "Ver" → detail route

8. apps/web/src/components/MovimentacaoList.tsx
   - Nova listagem (criado do zero)
   - Colunas: descricao, data, tipo (badge por tipo), usuario
   - EmptyState com CTA genérico

FILES MODIFIED:
- apps/web/src/App.tsx — added Dashboard route (pre-existing; added /dashboard as root)
- apps/web/src/components/ui/Button.tsx — já existia (ticket 03)
- apps/web/src/components/ui/Input.tsx — já existia (ticket 03)
- apps/web/src/components/ui/Card.tsx — já existia (ticket 03)
- apps/web/src/components/ui/Modal.tsx — já existia (ticket 03)
- apps/web/src/components/ui/Tabs.tsx — já existia (ticket 03)
- apps/web/src/components/ui/Chip.tsx — já existia (ticket 03)
- apps/web/src/components/ui/Toast.tsx — já existia (ticket 03)
- apps/web/src/components/ui/Skeleton.tsx — já existia (ticket 03)
- apps/web/src/components/ui/EmptyState.tsx — já existia (ticket 03)

TEST RESULTS:
- UI components tests: 10/10 passing (ui-components.test.tsx)
- List toolbar tests: 5/5 passing (list-toolbar.test.tsx)
- Full suite: 186/186 tests passing (was 181 before ticket 10, +5 new)

BLOCKERS / NOTES:
- AdminEscritorios list already existed; not rewrote (uses old filter input, can be updated later)
- Dashboard.tsx was pre-existing on branch; not created by this ticket
- package.json / package-lock.json modifications are pre-existing (not from this work)
- All 181+ existing tests preserved — no regressions
- Design tokens used: text-primary, bg-zinc-800, border-border, rounded-md, etc.
- React Router framework mode: useQuery + apiFetch pattern with queryKey including filtros+searchValue
- Tenant isolation: todos os list endpoints já respeitam o useCurrentOffice() context via backend filtering

Summary: ticket 04 implemented with TDD, all components use design tokens from ADR-0011, 13 new files created/modified, test suite fully green.