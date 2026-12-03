## Problem Statement

O usuário precisa de um relatório PDF que gera a formal "Declaração de Hipossuficiência" (Declaration of Insufficient Means). Este documento é utilizado em procedimentos judiciais para comprovação de que o cliente tem recursos financeiros insuficientes para custear custos processuais, honorários advocatícios ou outras despesas relacionadas ao processo.

O usuário forneceu:
1. Um modelo PDF anexado (`RptDeclaraçãoHipossuficiência.pdf`) mostrando o formato esperado do documento, incluindo o cabeçalho do escritório advocacia (Setor Jurídico - Diniz Macedo Advogados), os dados pessoais do cliente (CPF, endereço, estado civil, profissão, telefone, observações) e um texto de declaração.
2. Uma query SQL do Microsoft Access que especifica os campos de dados exatos a recuperar do sistema.

Atualmente, não existe endpoint no backend para gerar este tipo específico de relatório, e nem existe botão na página de clientes para acionar a geração. O serviço existente de relatórios apenas suporta resumos de processos via `GET /api/reports/generate`.

O SQL de acesso usado para buscar os dados do cliente é:

```sql
SELECT Cliente.IdCliente, Cliente.Nome, Cliente.CPF, Cliente.Telefone, EstadoCivil.Nomenclatura, Cliente.Profissão, Cliente.Observação, [Cliente.Endereço] & ", " & [Cliente.Número] & " - " & [Cliente.Bairro] & " - " & [Cliente.Cidade] & " - " & [Cliente.UF] & " - " & [Cliente.Cep] & " - " & [Cliente.Complemento] AS Logradouro
FROM EstadoCivil INNER JOIN Cliente ON EstadoCivil.IdArea = Cliente.IdEstadoCivil
WHERE (((Cliente.IdCliente)=[Informe o Código do Cliente]));
```

O relatório deve ficar no mesmo molde e template do relatório gerado no Access (basear-se no PDF anexado).

## Solution

Criar um novo endpoint FastAPI que gera um PDF de Declaração de Hipossuficiência para um cliente específico, e adicionar um botão na página "/clientes" do frontend que acione esse endpoint.

O endpoint:
- `GET /api/reports/hipossufencia/{id_cliente}` — gera a declaração de hipossuficiência para o cliente identificado por `id_cliente`
- Consulta o cliente no banco de dados (isolamento por tenant/escritório)
- Gera PDF usando ReportLab seguindo o layout do modelo fornecido
- Retorna `Response(content=pdf_bytes, media_type="application/pdf", headers={"Content-Disposition": ...})`

O frontend:
- Adiciona um botão na página de listagem de clientes (`/clientes`)
- O botão, ao ser clicado, chama o endpoint do backend e inicia o download do PDF
- O botão aparece para cada cliente (na linha) ou como ação global com seleção de cliente — definido nas user stories

## User Stories

1. As a lawyer, I want a button on the "/clientes" page to generate the Declaração de Hipossuficiência PDF for a client, so that I can quickly provide the document for court submissions.
2. As a lawyer, I want the button to be available for each client in the client list, so that I can generate declarations for specific clients individually.
3. As a lawyer, I want clicking the button to trigger the backend endpoint and download the PDF automatically, so that the workflow is seamless without leaving the page.
4. As a client, I want my declaration to include my full name so the court can identify me.
5. As a client, I want the declaration to include my CPF number so the court can verify my identity.
6. As a client, I want the declaration to include my current address (logradouro, número, bairro, cidade, UF, CEP, complemento) so the court has my official residential information.
7. As a client, I want the declaration to state my profession so the court can understand my income source and assess my financial situation.
8. As a client, I want the declaration to include my state civil status so the court can consider family circumstances.
9. As a client, I want the declaration to include my phone number so the court can contact me if needed.
10. As a client, I want the declaration to include any relevant observations from my file so the court has complete context.
11. As a client, I want the declaration to display the current date so the document is time-stamped and valid.
12. As a client, I want the declaration to include a formal statement asserting insufficient financial means for court costs, written in legal terms appropriate for judicial proceedings.
13. As a lawyer, I want the generated PDF to include the law firm's header (Setor Jurídico - Diniz Macedo Advogados) with address and contact information, giving the document official appearance.
14. As a lawyer, I want the PDF to match the template of the Access-generated report, so the document is consistent with existing office practices.
15. As a system administrator, I want the report endpoint to follow the same patterns as existing reports (`/api/reports/generate`) so that it integrates seamlessly with the existing system architecture.
16. As a system administrator, I want the PDF generation to use ReportLab with DejaVuSans fonts so that Portuguese characters (acentos, ç, ã, etc.) display correctly.
17. As a user concerned with data privacy, I want the declaration to only include information relevant to the legal request and not expose sensitive fields not required by the court.
18. As a user, I want the generated PDF to have a descriptive filename that includes the client ID.
19. As a user, I want the PDF generation endpoint to validate that the specified client exists and belongs to the requesting escritório, returning a clear error message if not.
20. As a user, I want the frontend button to handle loading states and errors gracefully, showing feedback if the generation fails.

## Implementation Decisions

- **New endpoint**: `GET /api/reports/hipossufencia/{id_cliente}` — path parameter for client ID; follows the pattern of existing `/api/reports/generate` endpoint.
- **Data source**: Uses existing client lookup infrastructure (`list_clientes` or equivalent) filtered by `escritorio_id` from authenticated user (via `require_vinculo` dependency). Selects fields matching the Access SQL: `id_cliente`, `nome_completo`, `cpf`, `telefone`, `estado_civil`, `profissao`, `observacao`, and address fields from the `Endereco` JSON object (`logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf`, `cep`). The `Logradouro` is computed by concatenating: `logradouro + ", " + numero + " - " + bairro + " - " + cidade + " - " + uf + " - " + cep + " - " + complemento`.
- **EstadoCivil mapping**: Reads `cliente.estado_civil.value` for the nomenclature string (enum values: Solteiro, Casado, Divorciado, Viúvo, Separado Judicialmente).
- **PDF generation**: New method `generate_hipossufencia_declaration` in `ReportService` (extends `apps/api/src/services/report.py`). Uses ReportLab with DejaVuSans fonts via `_ensure_fonts()`. Layout matches the Access template: law firm header at top, client declaration body with all fields.
- **Tenant isolation**: Requires `require_vinculo()` dependency; `escritorio_id` filters which clients are queryable. Users can only generate declarations for clients belonging to their escritório.
- **Error handling**: Client not found or not belonging to requesting escritório → HTTP 404. Invalid ID format → HTTP 422.
- **Response format**: `Response(content=pdf_bytes, media_type="application/pdf", headers={"Content-Disposition": "attachment; filename=declaracao_hipossufencia_<id_cliente>.pdf"})`.
- **Frontend button**: Added to the client list page (`/clientes`). Each client row has a "Declaração de Hipossuficiência" button. On click, calls `GET /api/reports/hipossufencia/{id_cliente}` and triggers browser download of the PDF.
- **No breaking changes**: New endpoint added without modifying existing report endpoints or database schema. New frontend button added to existing page without removing existing functionality.
- **Timezone**: Generation date uses America/Fortaleza timezone for the date stamp.
- **Null handling**: Fields that are null/empty (profession, phone, observations, complement) are displayed as "Não informado" or left blank with appropriate formatting.

## Testing Decisions

- A good test verifies external behavior (status codes, headers, PDF content, download behavior) and not implementation details.
- **Backend tests**:
  - `GET /api/reports/hipossufencia/{id_cliente}` with valid client ID → 200, Content-Type `application/pdf`, Content-Disposition header with correct filename, non-empty valid PDF bytes.
  - PDF contains: law firm header (Diniz Macedo Advogados), client name, CPF, estado civil, profession, phone, observations, logradouro concatenated correctly, declaration date, formal declaration statement.
  - Tenant isolation: client from escritório A cannot generate declaration when authenticated as user from escritório B → 404.
  - Error handling: non-existent client ID → 404; invalid UUID format → 422.
  - Unicode: Portuguese characters (ç, ã, acentos) display correctly in PDF.
- **Frontend tests**:
  - Button "Declaração de Hipossuficiência" appears on each client row in `/clientes` page.
  - Clicking the button calls the correct endpoint with the client's ID.
  - Clicking triggers a PDF download (or mock equivalent).
  - Loading state shown while generating.
  - Error feedback shown if endpoint returns error.
- Prior art: existing report tests for `generate_process_summary` in `apps/api/tests`; existing frontend component tests in `apps/web/src/components` (e.g., `ClienteList.test.tsx`).
- All tests must use real assertions (no `assert True` empty assertions).
- Use pytest fixtures for test clients with known data including endereco JSON, estado_civil enum, etc.

## Out of Scope

- Database schema changes (Cliente model and EstadoCivil enum already exist with all needed fields).
- Integration with Microsoft Access database (PostgreSQL via SQLModel is used; Access SQL is reference only).
- Exact legal wording of the declaration statement (may be defined by legal counsel; spec requires a formal statement about insufficient means).
- CORS configuration or API gateway changes.
- Authentication flow modifications (uses existing `require_vinculo` dependency).
- Support for multiple escritórios in a single request.
- Bulk generation for multiple clients at once (single-client focus).
- PDF printing or physical delivery mechanisms.
- Caching of generated reports (fresh PDF each request).
- Audit trail changes beyond existing middleware.
- Self-service user registration flows.
- Changes to authentication JWT token model or `/me` endpoint.

## Further Notes

- Spec follows project conventions: `docs/specs/<slug>.md` with lowercase hyphen-separated slugs; slug is `relatorio-hipossuficiencia`.
- Builds on existing `ReportService` class in `apps/api/src/services/report.py`; new method follows same pattern as `generate_process_summary`.
- The PDF template from `RptDeclaraçãoHipossuficiência.pdf` shows: header "Setor Jurídico - Diniz Macedo Advogados", address "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN – CEP 59.625-620", phone numbers, client details, and formal declaration text.
- Access SQL joins `EstadoCivil` with `Cliente` via `EstadoCivil.IdArea = Cliente.IdEstadoCivil`; current schema has `estado_civil` as enum directly on `Cliente`.
- Aligns with ADR-0001 (Cliente is always PF with CPF obrigatório and EstadoCivil obrigatório).
- Timezone for generation date: America/Fortaleza.