## Problem Statement

The frontend currently allows associating a role to a user only through the AdminUsers management flow (creating a user with a role), but there is no way to associate an existing user to a specific escritório (office/tenant). The backend already has the VinculoEscritorio model and the N:N relationship (userId + escritorioId with role), but the user interface lacks the capability to create these associations between a user and an escritório.

This creates a gap where administrators cannot assign existing users to offices, forcing users to be created with an implicit escritório relationship or preventing the multi-tenant workflow from functioning properly.

## Solution

Add a user interface capability within the AdminUsers or AdminVinculos flow that allows administrators to associate an existing user with a escritório. When associating, the user should also be able to specify the role in that escritório (advogado or assistente).

## User Stories

1. As an administrator, I want to associate an existing user to a escritório, so that the user can access data belonging to that escritório.
2. As an administrator, I want to assign a specific role (advogado or assistente) to a user when linking them to a escritório, so that appropriate permissions are enforced.
3. As an administrator, I want to see users currently associated with a escritório, so that I can manage existing associations.
4. As a lawyer (advogado), I want to know that my OAB registration is validated when being associated to a escritório as advogado, so that professional requirements are met.
5. As a user, I want to be able to see which escritórios I am associated with, so that I understand my access scope.
6. As an administrator, I want to remove a user from a escritório when needed, so that access can be revoked.
7. As a user with multiple escritórios, I want to manage my own associations or see the ones available to me, so that I can select an escritório.

## Implementation Decisions

- Leverage the existing backend infrastructure: VinculoEscritorio model, /vinculos endpoints (POST /vinculos, DELETE /vinculos/{id}), GET /vinculos/me, and GET /vinculos/escritorio/{id}.
- Enhance the AdminUsers interface to include an escritório selector, or enhance the AdminVinculos interface to allow selecting existing users by login/identifier.
- The backend's POST /vinculos endpoint requires user_id (UUID) and escritorio_id (UUID) and role; ensure the frontend can submit valid UUIDs.
- When associating a user as advogado, the backend enforces OAB requirements; the frontend should surface these errors appropriately.
- Preserve the admin global role which is not persisted in the VinculoEscritorio table.

## Testing Decisions

- Write backend tests for the vínculo creation flow including OAB validation and duplicate prevention (prior art: test_vinculo_oab.py, test_rbac_matrix_revalidation.py).
- Write frontend tests for the AdminVinculos form flow to associate users to escritórios.
- Write tests for error handling of duplicate vínculo creation (409).
- Ensure tests validate external behavior (API status codes, UI flows), not implementation details.

## Out of Scope

- Changes to the authentication JWT token model or /me endpoint.
- Backend schema migrations (if any).
- Self-service user registration flows.
- Audit trail changes beyond existing middleware.

## Further Notes

- The existing GET /users response currently does not include user_id (UUID), which may need to be addressed for the UI to properly submit associations.
- The current AdminVinculos page lists vínculos for the current escritório via GET /vinculos/escritorio/{id}, which requires navigation context; consider improving to a global user list view.
- The domain vocabulary uses "Vínculo" (VinculoEscritorio) for the user-escritório association with role; this should remain consistent.