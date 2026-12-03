## Problem Statement

O usuário precisa de um relatório PDF que gera a formal "Declaração de Hipossuficiência" (Declaration of Insufficient Means). Este documento é utilizado em procedimentos judiciais para comprovação de que o cliente tem recursos financeiros insuficientes para custear custos processuais, honorários advocatícios ou outras despesas relacionadas ao processo. O usuário forneceu:

1. Um modelo PDF anexado (`Cópia de RptDeclaraçãoHipossuficiência.pdf`) mostrando o formato esperado do documento, incluindo o cabeçalho do escritório advocacia (Diniz Macedo Advogados), os dados pessoais do cliente (CPF, endereço, estado civil, profissão, telefone, observações) e um texto de declaração.

2. Uma query SQL do Microsoft Access que especifica os campos de dados exatos a recuperar do sistema: `Cliente.IdCliente`, `Cliente.Nome`, `Cliente.CPF`, `Cliente.Telefone`, `EstadoCivil.Nomenclatura`, `Cliente.Profissão`, `Cliente.Observação`, e um campo de endereço concatenado `Logradouro` que combina endereço, número, bairro, cidade, UF, CEP e complemento.

Atualmente, não existe endpoint ou serviço no sistema para gerar este tipo específico de relatório. O serviço existente de relatórios apenas suporta resumos de processos via `generate_process_summary`. É necessário um novo endpoint e implementação para gerar declarações de hipossuficiência.

## Solution

Criar um novo endpoint FastAPI `GET /api/reports/hipossufencia/{id_cliente}` que gera uma PDF declaration of hipossuficiência para um cliente específico. O endpoint:

- Aceita um parâmetro `id_cliente` no path para identificar o cliente alvo
- Aceita parâmetro opcional `escritorio_id` (via dependency injection para isolamento de tenant)
- Consulta o banco de dados pelo registro do cliente usando a infraestrutura existente `list_clientes` ou uma query SQL direta
- Gera PDF usando ReportLab, seguindo o layout do modelo PDF fornecido
- Inclui o cabeçalho do escritório (Setor Jurídico - Diniz Macedo Advogados) com endereço e informações de contato
- Popula os campos da declaração do cliente:
  - Nome completo (Cliente.Nome / Cliente.nome_completo)
  - CPF (Cliente.CPF)
  - Estado civil (EstadoCivil.Nomenclatura)
  - Profissão (Cliente.Profissão)
  - Telefone (Cliente.Telefone)
  - Observações (Cliente.Observação)
  - Logradouro (endereço concatenado: endereço & ", " & número & " - " & bairro & " - " & cidade & " - " & UF & " - " & CEP & " - " & complemento)
  - Data da declaração (data atual)
  - Declaração formal de insuficiência financeira para custas processuais
- Respeita isolamento de tenant (cada escritório só pode ver declarações dos seus próprios clientes)
- Retorna resposta PDF com headers apropriados (`Content-Type: application/pdf`, `Content-Disposition: attachment; filename=declaração_hipossufencia_<id_cliente>.pdf`)

## User Stories

1. As a client, I want to generate my own declaration of hipossuficiência so that I can submit it to the court to request exemption from court costs due to insufficient financial means.

2. As a client, I want the declaration to include my full name, CPF number, and current address so that the court can identify me and verify my location.

3. As a client, I want the declaration to state my profession so the court can understand my income source and assess my financial situation.

4. As a client, I want the declaration to include my state civil status (solteiro, casado, divorciado, etc.) so the court can consider family circumstances in the assessment.

5. As a client, I want the declaration to show my phone number so the court can contact me if needed.

6. As a client, I want the declaration to include any relevant observations from my file so the court has complete context about my situation.

7. As a client, I want the declaration to have my complete address in the standardized format (logradouro, número, bairro, cidade, UF, CEP, complemento) so the court has my official residential information.

8. As a client, I want the declaration to display the current date so the document is time-stamped and valid.

9. As a client, I want the declaration to include a formal statement asserting my insufficient financial means for court costs, written in legal terms appropriate for judicial proceedings.

10. As a client, I want the declaration to be formatted professionally with the law firm's header (Diniz Macedo Advogados), including the firm's address, phone, and other contact information, giving the document official appearance.

11. As a lawyer, I want to generate hipossufficiency declarations for my clients so I can provide them with the proper documentation for court submissions.

12. As a lawyer, I want to be able to select which client's declaration to generate by specifying the client ID, so I can generate declarations for multiple clients efficiently.

13. As a lawyer, I want the generated PDF to include all required legal fields so the document meets court requirements and doesn't get rejected for missing information.

14. As a lawyer, I want the declaration to respect tenant isolation, meaning I can only generate declarations for clients belonging to my escritório, preventing unauthorized access to other offices' client data.

15. As a system administrator, I want the report endpoint to follow the same patterns as existing reports (process summary, client report) so that it integrates seamlessly with the existing system architecture and codebase.

16. As a system administrator, I want the PDF generation to use ReportLab with proper Unicode font support (DejaVuSans) so that Portuguese characters (acentos, ç, ã, etc.) display correctly in the generated document.

17. As a user concerned with data privacy, I want the declaration to only include information relevant to the legal request and not expose sensitive fields not required by the court (such as encrypted fields, email, RG, CTPS, PIS/PASEP) unless specifically needed.

18. As a user, I want the generated PDF to have a descriptive filename that includes the client ID so I can easily identify and organize the documents.

19. As a user, I want the PDF to be generated quickly (within seconds) so that I don't experience significant delays when requesting the document.

20. As a user, I want the PDF generation endpoint to validate that the specified client exists and belongs to the requesting escritório, returning a clear error message if the client is not found or access is unauthorized.

## Implementation Decisions

- **New endpoint**: `GET /api/reports/hipossufencia/{id_cliente}` — follows the pattern of existing `/api/reports/generate` endpoint but with a client-specific focus and path parameter for client identification.

- **Data source**: Uses the existing `list_clientes` function from `apps.api.src.infra.database` with filtering by `escritorio_id` (via `require_vinculo` dependency) and optional `id_cliente` (CPF). The query selects: `cliente_id`, `nome_completo`, `cpf`, `telefone`, `estado_civil`, `profissao`, `observacao`, and the endereco JSON fields (`logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf`, `cep`). The `EstadoCivil` value is obtained from the enum directly on the Cliente model (not a separate table join, unlike the Access query which joins `EstadoCivil.IdArea = Cliente.IdEstadoCivil`).

- **Address concatenation**: The `Logradouro` field is computed as: `[endereço] & ", " & [numero] & " - " & [bairro] & " - " & [cidade] & " - " & [UF] & " - " & [cep] & " - " & [complemento]`, matching the Access SQL query exactly. In the current PostgreSQL/SQLModel schema, these are separate fields within the `Endereco` JSON object (`logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf`, `cep`), so the report service computes the concatenation from these individual fields.

- **State civil mapping**: The `EstadoCivil` enum values (Solteiro, Casado, Divorciado, Viúvo, Separado Judicialmente) map directly to the nomenclature string values stored in the database. The report reads `cliente.estado_civil.value` to get the nomenclature string.

- **PDF generation**: Extends the existing `ReportService` class (already in `apps.api/src/services/report.py`) with a new method `generate_hipossufencia_declaration(client_data)` that creates the PDF using ReportLab. The PDF layout matches the template: law firm header at top, client declaration body, and formatted fields. The `_ensure_fonts()` function registers DejaVuSans fonts for proper Portuguese character rendering.

- **Tenant isolation**: The endpoint requires `require_vinculo()` dependency (same as `/api/reports/generate`), ensuring only authenticated users with escritório vínculo can access it. The `escritorio_id` from the authenticated user filters which clients are queryable, respecting the N:N user-escritório association model.

- **Error handling**: If the client is not found or doesn't belong to the requesting escritório, return `HTTP 404` with detail "Cliente não encontrado ou não pertence ao seu escritório." If the client ID format is invalid, return `HTTP 422` validation error.

- **Font handling**: Ensure DejaVuSans fonts are registered via `_ensure_fonts()` before PDF generation, matching the existing pattern in `report.py`. This supports proper Portuguese character rendering (acentos, ç, ã, etc.) especially important for words like "Declaração", "hipossuficiência", and names/addresses with acentos.

- **Response format**: Returns `Response(content=pdf_bytes, media_type="application/pdf", headers={"Content-Disposition": "attachment; filename=declaração_hipossufencia_<id_cliente>.pdf"})`.

- **No breaking changes**: The implementation adds a new endpoint without modifying existing report endpoints or database schema. The new method follows the same service pattern as `generate_process_summary`.

- **Dependency on existing services**: The endpoint will import and use `ReportService` from the same module, `list_clientes` from infra, and the `EstadoCivil` enum from models.cliente. Uses existing `require_vinculo` dependency for authentication and tenant isolation.

## Testing Decisions

- **Endpoint tests**: Write pytest tests that call `GET /api/reports/hipossufencia/{id_cliente}` with a valid client ID and verify:
  - Response status code is 200
  - Content-Type is `application/pdf`
  - Content-Disposition header contains the correct filename
  - PDF bytes are non-empty and valid PDF format

- **Field content tests**: Verify the generated PDF contains all required fields:
  - Law firm header text (Diniz Macedo Advogados)
  - Client name matches the requested client
  - CPF number is correct and formatted (XXX.XXX.XXX-XX)
  - State civil value matches the client's record
  - Profession is correct (or null if not set)
  - Phone number is correct (or empty if not set)
  - Observations text is present (or empty if not set)
  - Logradouro field has the correct concatenated format
  - Declaration date is current or near-current date
  - Formal declaration statement text is present

- **Tenant isolation tests**: Verify that a client from escritório A cannot generate a declaration when authenticated as a user from escritório B (expect 404 or 403).

- **Error handling tests**: Verify that requesting a non-existent client ID returns 404, and requesting with invalid UUID format returns 422.

- **Unicode/character encoding tests**: Verify that Portuguese characters display correctly in the PDF (especially ç in "Declaração", ã in "hipossuficiência", acentos in names and addresses).

- **No `assert True` empty assertions**: All tests must verify actual behavior (PDF content, status codes, header values), not just `assert True` with no verification.

- **Existing report tests**: Ensure new tests don't break existing `generate_process_summary` tests; run the full test suite to confirm no regressions.

- **Mocked data tests**: Use pytest fixtures to create test clients with known data (including endereco JSON, estado_civil enum, etc.) and verify the PDF generation produces expected output.

- **Integration with database**: Tests may use an in-memory SQLite test database or the existing test.db to verify the query works end-to-end.

## Out of Scope

- Implementation of the FastAPI endpoint itself (following existing patterns; the spec focuses on the documentation/spec).
- Database schema changes (the Cliente model and EstadoCivil enum already exist with all needed fields).
- Frontend UI component for triggering this report (could be a separate feature).
- Integration with the Microsoft Access database (the system already uses PostgreSQL via SQLModel; the Access SQL was provided only for reference of required fields).
- Implementation of the legal text of the declaration statement itself (specifies only that a formal statement about insufficient means should be included; exact wording may be defined by legal counsel).
- CORS configuration or API gateway changes.
- Authentication flow modifications (uses existing `require_vinculo` dependency).
- Support for multiple escritórios in a single request (each request handles one client from one escritório).
- Bulk generation of declarations for multiple clients at once (single-client focus).
- PDF printing or physical delivery mechanisms (digital PDF generation only).
- Caching of generated reports (each request generates a fresh PDF).
- Changes to the authentication JWT token model or /me endpoint.
- Backend schema migrations (if any).
- Self-service user registration flows.
- Audit trail changes beyond existing middleware.

## Further Notes

- This spec follows the project conventions: specs live in `docs/specs/<slug>.md` with lowercase hyphen-separated slugs; the slug for this spec is `relatorio-hipossufincia`.

- The report builds on the existing `ReportService` class in `apps/api/src/services/report.py`. The new method will follow the same pattern as `generate_process_summary` but with a different data set and PDF layout.

- The PDF template from the attached file (`Cópia de RptDeclaraçãoHipossuficiência.pdf`) shows a 2-page document. Page 1 contains the law firm header, client personal details, and the declaration content. Page 2 is currently mostly empty in the PDF but may be used for additional legal text or signatures in future versions.

- The Access SQL query joins `EstadoCivil` with `Cliente` via `EstadoCivil.IdArea = Cliente.IdEstadoCivil`. In the current PostgreSQL/SQLModel schema, the `Cliente.estado_civil` field is an enum directly on the Cliente model (not a separate table join), so the report will read `cliente.estado_civil.value` to get the string nomenclature.

- The `Logradouro` field in the Access SQL is a computed concatenation: `[Cliente.Endereço] & ", " & [Cliente.Número] & " - " & [Cliente.Bairro] & " - " & [Cliente.Cidade] & " - " & [Cliente.UF] & " - " & [Cliente.Cep] & " - " & [Cliente.Complemento]`. In the current model, these are separate fields within the `Endereco` JSON object (`logradouro`, `numero`, `bairro`, `cidade`, `uf`, `cep`, `complemento`), so the report service will compute the concatenation from these individual fields.

- The law firm header in the PDF template shows: "Setor Jurídico - Diniz Macedo Advogados", followed by "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN – CEP 59.625-620", and phone numbers. The report implementation should use this same header format for consistency.

- The PDF was generated on "Mossoró - RN, 29/11/2026 18:14:20" — the report should include a similar generation date, though it may use the current date dynamically rather than the hardcoded creation date of this specific PDF instance.

- The PDF shows "O tipo de campo Autonumeração ID de Replicação no Microsoft Access" in the observations — this appears to be a technical note about Access replication IDs. The report should not include this technical note unless specifically required; the observations field should contain user-relevant notes only.

- The `Escritor` field in the PDF (appearing as "Carlos Drumond de Andrade") corresponds to the client name, indicating who is making the declaration. The report will use the client's `nome_completo` as both the declarant and the identified person.

- State Civil enum values in the database: "Solteiro", "Casado", "Divorciado", "Viúvo", "Separado Judicialmente". The Access query shows "Nomenclatura" which maps directly to these string values. The report will display the state civil value as-is from the database.

- The report should handle the case where some fields are null/empty (e.g., client has no profession on file, no phone, no observations). In these cases, the PDF should still be generated with the available fields, and empty fields should be indicated as "Não informado" or left blank with appropriate formatting.

- This feature aligns with ADR-0001 (Cliente is always PF with CPF obrigatório and EstadoCivil obrigatório) and the domain model where CPF is the primary identifier for clients (persona física).

- The timezone for the generation date should be America/Fortaleza (the session's configured time zone), ensuring the date stamp reflects the local time of the judicial district where the office operates.

- The report endpoint should follow the same response pattern as `/api/reports/generate`, returning a `Response` object with `content`, `media_type`, and `headers` parameters.