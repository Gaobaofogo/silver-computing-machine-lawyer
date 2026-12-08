# Spec: Frontend de Escritório — seletor, CRUD, vínculos e indicador de tenant

> Sincronizado a partir do output do skill `to-spec` para a conversa de escopo do frontend de Escritório.

## Problem Statement

The frontend of the JudisAdvocacia application lacks any visible representation of the **Escritório** (office/tenant) context. Users cannot:
- Select which office they are working in (multiple offices may be linked to a single user)
- See which office and role they are currently acting in
- Create, edit, or list offices (required for admin users)
- Manage user-to-office links (Vínculos) including role assignment and OAB validation
- Access office-specific data or administrative screens

The domain model already defines Escritório as the tenant boundary (ADR-0008), but the UI shows no way to navigate, manage, or visualize this isolation.

## Solution

Implement a complete frontend experience for office management that:
1. Shows a visible office selector when the user has multiple linked offices
2. Displays the current office name and user role immediately after login
3. Provides an admin panel for creating, editing, and listing offices
4. Provides an admin panel for managing user-to-office links (Vínculos) with OAB validation for advogados
5. Hides all office-related navigation when the user has no office link

This will make the tenant isolation visible and usable in the UI while respecting the existing domain model.

## User Stories

1. As an **admin**, I want a dedicated **"Administração → Escritórios"** page so that I can create, edit, and list all offices in the system.
2. As an **admin**, I want a **"Vínculos de Usuário"** screen that shows all users linked to a specific office and allows me to add or remove those links, so that I can manage office memberships.
3. As an **admin**, I want to see the **OAB fields** (`numero` and `ufSeccional`) only when creating/editing a vínculo with the role `advogado`, so that I can validate the legal registration of lawyers.
4. As a **user**, I want a visible **office indicator** (e.g., "Escritório X — Advogado") in the header after login, so that I immediately know which office I'm working in.
5. As a **user with multiple offices**, I want a **dropdown/pill selector** in the navigation bar to switch between offices, so that I can work in different offices without leaving the app.
6. As a **user with no office link**, I want to be redirected to a **welcome page** explaining that I need to be linked to an office before I can access any data, so that the system enforces the tenant boundary.
7. As an **admin**, I want the **"Novo processo"** and other main navigation items to be **hidden** when the user has no office link, so that the UI reflects the current tenant context.
8. As an **admin**, I want the **"Novo cliente"** and **"Novo reclamado"** links to be visible only when the user is linked to an office, so that data entry respects tenant isolation.
9. As an **admin**, I want to be able to **create a default "Escritório Principal"** automatically when the first admin user is created, so that the system has a starting point for office data.

## Implementation Decisions

- **Office Selector**: Implement a dropdown/pill component in the top navigation bar (NavBar) that lists all offices linked to the current user. The selector should be hidden when the user has exactly one office link.
- **Office Indicator**: Show the current office name and user role (e.g., "Escritório X — Advogado") in the header, derived from the first vínculo (created_at earliest) of the logged-in user.
- **Escritório CRUD**: Create admin-only pages at `/admin/escritorios` with a list view (paginated, filterable) and a form that uses the existing `EscritorioSchema` for validation.
- **Vínculo Management**: Add a new admin page `/admin/vinculos` that lists users linked to the current office, with buttons to add/remove links. The add form should show OAB fields only for `advogado` role.
- **OAB Validation**: Reuse the existing `create_vinculo_checked` service logic; map `ValueError` to HTTP 422 in the API layer.
- **Navigation Visibility**: Hide all main navigation items (`Processos`, `Clientes`, `Reclamados`, etc.) when `user["escritorio_id"]` is null; show a "Link to an office first" message instead.
- **Welcome Page**: Create a `/welcome` route that displays a message explaining office linking requirements and provides a link for admins to manage users.
- **Data Persistence**: All office and vínculo data will be stored in the existing PostgreSQL database; no new tables are needed beyond what ADR-0008 already defines.
- **Testing**: Unit tests for the new components will focus on UI behavior (visibility, routing, form validation) rather than backend logic.

## Testing Decisions

- **UI Component Tests**: Use React Testing Library to verify that office-related elements (selector, indicator, CRUD forms) appear/disappear based on user vínculo state.
- **Integration Tests**: Write end-to-end tests that simulate admin creating an office, linking a user, and verifying that the office selector updates accordingly.
- **Edge Cases**: Test scenarios where a user has multiple offices, a user has no office, and an admin without vínculo tries to access office management features.
- **Regression Coverage**: Ensure existing office-related tests (e.g., API endpoints for escritorios and vínculos) continue to pass after UI changes.

## Out of Scope

- Implementation of external reporting features that aggregate data across multiple offices (e.g., consolidated reports). These may be considered in a future phase.
- Full multilingual support for office UI strings; localization will be handled separately.
- Integration with external identity providers beyond the current cookie-based authentication.

## Further Notes

- This spec assumes the backend APIs for `/escritorios` and `/vinculos/escritorio/{id}` are already implemented as per ADR-0008. If they are not, this spec should be updated to reflect the actual state.
- The office selector should respect the existing `require_vinculo` dependency to ensure only authorized users can view or modify office data.
- The UI should follow the established design tokens (Tailwind CSS) and accessibility guidelines from `baseline-ui`.
- All new UI components must be responsive and meet WCAG 2.1 AA standards.
