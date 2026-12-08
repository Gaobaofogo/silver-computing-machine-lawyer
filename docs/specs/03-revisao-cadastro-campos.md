## Problem Statement

The user requests three business rule changes to the Judis-Advocacia domain:

1. **Processo**: "Número do processo (CNJ)" should not be mandatory for registering a new process. Currently, the CNJ field is required with strict format validation (NNNNNNN-DD.AAAA.J.TR.OOOO), and the frontend (`CriarProcesso.tsx`) enforces `required` and regex validation.

2. **Cliente**: Add optional non-mandatory fields: Profissão, CTPS, Série, PIS/PASEP, RG, Órgão and Observações. The legacy lift-and-shift spec (`docs/specs/judis-advocacia.md:34`) already listed these fields (`rg`, `ctps`, `pispasep`) in the `clientes` table, but they were removed during the MVP simplification. The GLOSSARY.md was recently updated to reflect these as optional fields for `CadastroCliente`.

3. **Reclamado**: Add fields: Nome, PIS/PASEP and Observações. Also adjust the decision so that Reclamado has both CPF and CNPJ available for preenchimento (currently, the schema enforces mutual exclusivity: `tipo="pf"` requires CPF only, `tipo="pj"` requires CNPJ only, and both CPF and CNPJ cannot coexist in the payload).

These changes affect the backend (models, schemas, API routes) and frontend (forms, types), requiring updates across the codebase to maintain consistency with the domain model and LGPD data protection rules.

## Solution

Make the specified fields optional or add them as new fields while preserving backward compatibility and LGPD compliance. The changes are:

- **Processo**: `numero_processo` becomes optional (valid CNJ pattern when provided, but no validation error when omitted).
- **Cliente**: New optional fields: `profissao`, `ctps`, `serie`, `pis_pasep`, `rg`, `orgao`, plus existing `observacao`.
- **Reclamado**: New field `nome`; adjust validation so CPF and CNPJ are both available (not mutually exclusive based on `tipo`).

## User Stories

1. **As an advogado**, I want to register a new process without needing to provide the CNJ number upfront, so that I can create a process draft and fill in the CNJ later.

2. **As an advogado or assistente**, I want to see and fill optional fields (Profissão, CTPS, Série, PIS/PASEP, RG, Órgão) when registering a new Cliente, so that I can capture additional personal data that is not always available at cadastro time.

3. **As an administrador**, I want to register a Reclamado with both CPF and CNPJ fields available for preenchimento (not mutually exclusive), so that I can record the party's documentation regardless of whether it's a person or company.

4. **As a user**, I want the Cadastro Cliente form to include fields for Profissão, CTPS, Série, PIS/PASEP, RG, and Órgão as optional inputs, so that I can provide complete personal information when available.

5. **As a user**, I want the Cadastro Reclamado form to include a Nome field and PIS/PASEP as optional fields, and to be able to fill both CPF and CNPJ if needed, so that I can accurately identify the party.

6. **As a system**, I want all new optional fields to be stored in the database without breaking existing records, so that the migration from legacy Access DB is smooth and data integrity is maintained.

## Implementation Decisions

### Backend (Python/FastAPI)

1. **Processo model** (`apps/api/src/models/processo.py`):
   - Change `numero_processo: str` to `numero_processo: Optional[str] = Field(default=None, index=True)`.
   - Remove or relax the `min_length=2, max_length=30` constraints since the field is now optional.
   - Keep the CNJ pattern validation as a conditional validator (applies only when value is provided).

2. **ProcessoSchema** (`apps/api/src/schemas/processo.py`):
   - Change `numero_processo: str = Field(min_length=25, max_length=25, pattern=...)` to `numero_processo: Optional[str] = Field(default=None, min_length=25, max_length=25, pattern=(r"^\d{7}-\d{2}\.\d{4}\.\d{1}\.\d{2}\.\d{4}$"))`.
   - Add a conditional field validator: validate CNJ pattern only when `numero_processo` is not None/empty. If omitted, allow default None.

3. **Processo create route** (`apps/api/src/main.py`, `criar_processo` function):
   - Remove or relax the CNJ_REGEX validation on the frontend body; the backend schema handles validation when value is present.
   - The `create_processo` service function in `database.py` already handles `payload.valor_causa is not None` pattern; add similar conditional for `numero_processo`.

4. **Cliente model** (`apps/api/src/models/cliente.py`):
   - Add optional fields: `profissao: str | None = Field(default=None, max_length=100)`, `ctps: str | None = Field(default=None, max_length=20)`, `serie: str | None = Field(default=None, max_length=10)`, `pis_pasep: str | None = Field(default=None, max_length=20)`, `rg: str | None = Field(default=None, max_length=20)`, `orgao: str | None = Field(default=None, max_length=20)`.
   - Keep existing `observacao` field.

5. **ClienteSchema** (`apps/api/src/schemas/cliente.py`):
   - Add optional Pydantic fields: `profissao: str | None = None`, `ctps: str | None = None`, `serie: str | None = None`, `pis_pasep: str | None = None`, `rg: str | None = None`, `orgao: str | None = None`.
   - Keep existing CPF validation (required) and EstadoCivil validation (required per ADR-0001).
   - Keep existing optional `observacao` validator.

6. **Reclamado model** (`apps/api/src/models/reclamado.py`):
   - Add optional field: `nome: str | None = Field(default=None, min_length=2, max_length=100)`.
   - Keep existing `cpf`, `cnpj`, `razao` fields.

7. **ReclamadoSchema** (`apps/api/src/schemas/reclamado.py`):
   - Remove the cross-field validator that enforces mutual exclusivity of CPF and CNPJ (the `cross_field_pf_pg` model_validator).
   - Change validation logic: 
     - If `tipo == "pf"`: require `cpf` format validation, but allow `cnpj` to also be present (for dual recording).
     - If `tipo == "pj"`: require `cnpj` format validation, but allow `cpf` to also be present.
     - Remove the check `if self.cnpj: raise ValueError("tipo=pf nao pode entregar CNPJ")` and `if self.cpf: raise ValueError("tipo=pj nao pode entregar CPF")`.
   - Keep `razao` validation for `tipo == "pj"`.
   - Add `nome` field validation (min_length=2 if provided).

8. **Reclamado create route** (`apps/api/src/main.py`, `criar_reclamado` function):
   - The backend schema now allows both CPF and CNPJ; the frontend can submit whichever is needed.
   - No route-level changes needed beyond schema acceptance.

### Frontend (React/TypeScript)

9. **CriarProcesso.tsx**:
   - Remove `required` attribute from the `numero_processo` input.
   - Make CNJ_REGEX validation conditional: only show error if the user types something that doesn't match the pattern (but don't prevent submission if field is empty).
   - Update the error message to indicate the field is optional and must follow CNJ format if provided.

10. **CadastroCliente.tsx**:
    - Add new input fields after `email` and before the `Endereço` fieldset:
      - `profissao`: text input, optional, label "Profissão".
      - `ctps`: text input (format: XX.XXX.XXX-0), optional, label "CTPS".
      - `serie`: text input, optional, label "Série".
      - `pis_pasep`: text input, optional, label "PIS/PASEP".
      - `rg`: text input, optional, label "RG".
      - `orgao`: select input with UF values or free text, optional, label "Órgão emissor".
    - Update the form footer note to mention these are optional fields.

11. **CadastroReclamado.tsx**:
    - Add `nome` field as a required-like input but at the form level (move before the `tipo` selector or make it mandatory within the form).
    - Add `pis_pasep` input field (optional, format: XX.XXX.XXX-X or similar).
    - Remove or relax the cross-field validation that prevents both CPF and CNPJ from being present.
    - Update the display logic: show both CPF and CNPJ inputs based on need, not exclusively based on `tipo`.
    - Update the footer note to reflect new fields and the CPF/CNPJ flexibility.

12. **TypeScript types** (`apps/web/src/types/api.ts`):
    - Update `Cliente` interface: add `profissao?: string`, `ctps?: string`, `serie?: string`, `pis_pasep?: string`, `rg?: string`, `orgao?: string`.
    - Update `Reclamado` interface: add `nome?: string`, and make the CPF/CNPJ fields no longer mutually exclusive in the type (remove the `tipo`-based exclusivity from the TypeScript level; this is a backend/schema concern, but the type can reflect that both can optionally exist).
    - Update `Processo` interface: make `numero_processo?: string` (optional).

### Database Migration

13. **PostgreSQL migration** (`alembic/versions/`):
    - Add new columns to `clientes` table: `profissao VARCHAR`, `ctps VARCHAR`, `serie VARCHAR`, `pis_pasep VARCHAR`, `rg VARCHAR`, `orgao VARCHAR` (all nullable, default NULL).
    - Add `nome VARCHAR` column to `reclamados` table (nullable, default NULL).
    - The `numero_processo` column already exists and is nullable (existing schema allows it, just was enforced at application level).

### LGPD Considerations

14. All new data-sensitive fields (CPF, RG, CTPS, PIS/PASEP) remain encrypted at rest (AES-256 via pgcrypto) and masked for `assistente` role per existing LGPD middleware. No changes to encryption logic are needed since these are optional fields that follow the same pattern as existing CPF.

## Testing Decisions

- Write backend tests for the processo creation flow with and without `numero_processo` (prior art: `test_api_processo_rotas.py`, `test_api_processo_persistente.py`).
- Write backend tests for cliente creation with new optional fields (prior art: `test_api_cliente.py`, `test_schema_cliente.py`).
- Write backend tests for reclamado creation with both CPF and CNPJ present, and with only one or the other (prior art: `test_api_reclamado.py`, `test_schema_reclamado.py`, `test_validacao_reclamado.py`).
- Write frontend tests for `CriarProcesso` form submission with empty CNJ field (prior art: `CriarProcesso.test.tsx`).
- Write frontend tests for `CadastroCliente` form with new optional fields filled and empty (prior art: `CadastroCliente.test.tsx`).
- Write frontend tests for `CadastroReclamado` form with both CPF and CNPJ, with only CPF, with only CNPJ, and with `nome` filled (prior art: `CadastroReclamado.test.tsx`).
- Ensure tests validate external behavior (API status codes 201/422, UI rendering, form submission success/error messages), not implementation details.
- Maintain 80% minimum coverage on domain backend modules after changes.

## Out of Scope

- Changing the mandatory nature of CPF for `Cliente` (remains obrigatório per ADR-0001 and GLOSSARY.md).
- Changing the mandatory nature of `EstadoCivil` for `Cliente` (remains obrigatório per ADR-0001).
- Removing the CNJ pattern validation entirely when `numero_processo` is provided (validation still applies when value is given).
- Modifying the `User` model or authentication flow.
- Changing the multi-tenant (`escritorioId`) isolation logic.
- Database schema changes beyond adding new nullable columns (no data migration from existing records required since fields are optional).

## Further Notes

- The existing `GLOSSARY.md` was already updated in this session to reflect the business rules: `numero_processo` optional for `Processo`, optional fields for `CadastroCliente`, and `nome`/`PIS/PASEP`/CPF+CNPJ availability for `Reclamado`. This spec aligns the code implementation with those glossary decisions.
- The legacy Access DB (`JudisJMD.accdb`) already had `rg`, `ctps`, `pispasep` fields in `clientes` and `nome` in `reclamados` (see `docs/specs/judis-advocacia.md:34-35`). These are being restored as optional fields, maintaining compatibility with the legacy data model where applicable.
- The `Assistente` role continues to have restricted access to sensitive data per LGPD: CPF, RG, CTPS, PIS/PASEP are pseudonimized (`***.***.***-XX`) for assistants, and the new optional fields follow the same protection rules.
- Consider creating ADR records if these changes are hard to reverse or carry significant architectural impact, but given that these fields already existed in the legacy system and are being restored as optional, an ADR may not be necessary unless the team decides to document the trade-off of re-adding fields removed during MVP simplification.