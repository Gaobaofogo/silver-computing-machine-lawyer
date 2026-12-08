## Problem Statement

The /welcome page appears blank on first opening and only shows content after a refresh. When a user first accesses the application, the WelcomePage component renders with an empty or incomplete UI until the page is manually refreshed. This creates a poor user experience and suggests the initial render does not properly display the page content.

## Solution

Ensure the WelcomePage component displays correctly on the first access without requiring a refresh. The issue is likely related to the authentication state loading behavior - the useAuth hook fetches user data via the /me endpoint in a useEffect, and on first render with React's StrictMode double-invocation, the content may not appear until the refresh triggers a re-render with the resolved state.

## User Stories

1. As a new user accessing the system for the first time, I want the WelcomePage to display immediately upon navigation to /welcome, so that I can understand the purpose of the page and next steps.
2. As a user, I expect the WelcomePage to render its full content (heading, explanatory text, and admin links if applicable) on initial page load, without needing to refresh the browser.
3. As an administrator, I want the WelcomePage to show admin-specific management links on first access, so I can proceed to manage users and escritórios.
4. As a frontend developer, I want the WelcomePage to handle the authentication state loading gracefully, showing appropriate content once the user state is resolved.
5. As a user, I want consistent UI behavior between first access and refreshed access to the /welcome route.

## Implementation Decisions

- Modify the WelcomePage component to handle the authentication state loading explicitly during the initial render, rather than relying solely on the useEffect in useAuth to populate state.
- Ensure that the component displays meaningful content even when the user state is still being resolved from the /me endpoint.
- Consider using a more explicit loading state management that doesn't block the initial render of the page content.
- The isAdmin check based on user.role should work correctly once the user state is available; ensure the component doesn't prematurely render without this data if needed.
- May need to adjust the NoVinculoRedirect component to not block the WelcomePage render when offices are empty.

## Testing Decisions

- Write tests that verify WelcomePage renders its content on initial mount without requiring a refresh.
- Test that the admin-specific links appear when the user has admin role.
- Test that the page behaves consistently on first access vs. after refresh (same rendered output given same auth state).
- Ensure no `assert True` vempty assertions; tests should verify actual rendered content.
- Consider testing with mocked useAuth returns to simulate different loading states.

## Out of Scope

- Changes to the backend authentication flow or /me endpoint.
- Modifications to the routing structure or URL patterns.
- Changes to the overall application navigation flow beyond the WelcomePage component.
- Implementation of new features beyond fixing the initial render issue.

## Further Notes

- The WelcomePage is shown when a user is authenticated but has no vínculo with any escritório (handled by NoVinculoRedirect).
- The issue may be related to React StrictMode double-mounting behavior in development, but should work correctly in production.
- Ensure any changes maintain backward compatibility with existing auth state management.
- Consider how this interacts with the OfficeContext loading state, as both auth and office data are fetched asynchronously.