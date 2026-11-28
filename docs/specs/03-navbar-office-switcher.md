## Problem Statement

The navbar does not provide a way for logged-in users to switch between escritórios (offices/tenants). Although the backend supports tenant switching via the POST /escritorios/{id}/ativar endpoint and an active cookie mechanism, and an OfficeContext exists in the frontend, the user-facing navbar lacks a proper dropdown selector that displays the current escritório and allows the user to choose another from their list of associated escritórios.

Additionally, when the escritório is switched, all client filters, process searches, and related information should be filtered based on the newly selected escritório.

## Solution

Implement a dropdown in the navbar that displays the current escritório and provides options for switching to another associated escritório. On selection, the frontend should activate the new escritório (via the activation endpoint) and update the active tenant context, which should cause subsequent client/process queries and filters to be scoped to the newly selected escritório.

## User Stories

1. As a user associated with multiple escritórios, I want to see a dropdown in the navbar showing the current escritório, so that I can identify which escritório I am acting in.
2. As a lawyer working across multiple escritórios, I want to switch to another escritório from the navbar dropdown, so that I can view and manage clients/processes of that escritório.
3. As an administrator with multiple escritórios, I want to switch between escritórios efficiently, so that I can manage data across different offices.
4. As a user, I want to see only escritórios I am actually associated with in the dropdown, so that I cannot switch to offices I do not belong to.
5. As a user, when I switch escritórios, I expect the client/process lists and filters to refresh to show only data from the newly selected escritório.
6. As a user, I expect the role within the selected escritório to be reflected after switching, so that permissions display correctly.
7. As a frontend user, I want a clear visual indication of which escritório is currently selected, so that I have context about the tenant data being displayed.

## Implementation Decisions

- Use a dropdown component (select element with accessible label) in the navbar populated from the offices list from the OfficeContext.
- The dropdown should only render when the user has more than one associated escritório.
- Selecting an escritório should call the existing setCurrentOffice flow which posts to /escritorios/{id}/ativar and updates the active tenant context.
- After switching, data-fetching queries for clients, processes, etc. should automatically re-run scoped to the new escritório, either via query key invalidation or via server-side tenant resolution from the active escritório cookie/token.
- The displayed office name should come from the currentOffice in OfficeContext, with fallback to the user.escritorio when context is not loaded.

## Testing Decisions

- Write frontend tests for the navbar dropdown: renders current escritório, shows options for all user offices, does not show dropdown with single office.
- Write tests verifying that changing the selection triggers the office activation/setCurrentOffice flow.
- Write tests verifying that filters and search queries are re-scoped after office switch (react-query key updates or context change triggers refetch).
- Follow existing prior art in OfficeSelector.test.tsx and NavBar.test.tsx.

## Out of Scope

- Backend changes to the tenant resolution logic (already largely implemented via /ativar endpoint).
- Adding new escritórios management UI (covered by admin flows).
- Audit logging changes for office switches (existing middleware may already cover).

## Further Notes

- The OfficeContext currently resolves current office from the `active_escritorio_id` cookie or falls back to the oldest vínculo.
- The admin global role has escritório_id null and may need special handling for the switch flow (they can act only via auto-vínculo as advogado per ADR-0008 D6).
- Data filtering should be verified end-to-end: server-side tenant filtering (via current_user escritório resolution) plus frontend query cache invalidation on office change.