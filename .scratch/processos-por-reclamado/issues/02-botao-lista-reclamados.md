# 02: Botão "Processos por Reclamado" na lista de Reclamados

**Spec:** `docs/specs/processos-por-reclamado.md`. Read **Solution**, **Implementation Decisions → Frontend** and **Testing Decisions → Frontend tests**.

**Blocked by:** none (the frontend is tested with mocked fetch; the route path and filename are fixed by the spec)

**Status:** ready-for-agent

## What to build

- In `ReclamadoList`, a second action next to "Ver": "Processos por Reclamado", accessible name "Gerar Processos por Reclamado para {nome exibido}".
- Click stops propagation and calls `apiDownload('/reports/processos-por-reclamado/{id}', 'processos_por_reclamado_{id}.pdf')`.
- Busy state "Gerando...", all report buttons disabled while busy; error shown above the table via `apiErrorMessage(err, 'Erro ao gerar relatório de processos por reclamado')`, as `ClienteList` does.

## Acceptance criteria

- [ ] Button per row with its accessible name
- [ ] Click requests the right path and does not navigate to the detail page
- [ ] "Gerando..." and disabled buttons while busy
- [ ] Backend `detail` shown on error; 401 redirects to `/login`
- [ ] Tests in `ReclamadoList.test.tsx`, prior art `features/clientes/ClienteList.test.tsx`; `npm test`, typecheck and lint pass
