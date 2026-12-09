# ADR-0010: Componentes de Campo com Máscara

## Status
Accepted

## Context
- O frontend possui 5 formulários com campos de CPF, CNPJ, PIS/PASEP, Telefone, Email, RG e CEP.
- Cada campo tem lógica de máscara e validação duplicada em múltiplos locais.
- O backend já define formatos obrigatórios via regex (CPF: `^\d{3}\.\d{3}\.\d{3}-\d{2}$`, CNPJ: `^\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}$`) e espera valores formatados.
- Não existe componente reutilizável para máscaras no frontend atualmente.
- A equipe quer padronização, DRY, UX melhorada e validação consistente.

## Decision
- Criar componentes específicos de campo com máscara (`CpfField`, `CnpjField`, `TelefoneField`, `EmailField`, `RgField`, `PisPasepField`, `CepField`).
- Utilizar `react-hook-form` com `Controller` para inputs controlados.
- Implementar validação de check digit (módulo 11) para CPF e CNPJ no frontend.
- Armazenar valores formatados (combina com contrato do backend).
- Não instalar bibliotecas externas de máscara — motor customizado em `lib/masks.ts`.

## Consequences
### Positive
- DRY: lógica de máscara e validação centralizada em um único lugar.
- UX consistente: todos os campos seguem padrões definidos.
- Validação de negócio (check digit) do CPF/CNPJ feita em um único lugar (frontend).
- Fácil manutenção: mudanças em máscara/validação afetam apenas os componentes de campo.
- Storybook documentará exemplos reais para cada campo.

### Negative
- Aumento do volume de arquivos (componentes e utilitários).
- Necessidade de refatorar os 5 formulários existentes (mas só quando os tickets forem implementados).
- Não há garantia de que o backend alinhe com a validação de check digit (mas documentado no ADR).

## Implementation Plan
1. Criar estrutura de pastas: `apps/web/src/components/fields/` e `apps/web/src/lib/`.
2. Implementar `CpfField.tsx`, `CnpjField.tsx`, `TelefoneField.tsx`, `EmailField.tsx`, `RgField.tsx`, `PisPasepField.tsx`, `CepField.tsx`.
3. Implementar `masks.ts` (formatação) e `validators.ts` (check digit, regex).
4. Criar stories no Storybook para cada campo.
5. Documentar no GLOSSARY.md e criar ADR (já feito).
6. Criar tickets no `.scratch/` para implementação futura.

## Related
- ADR-0005: Value Objects NumeroProcesso e ValorCausa
- ADR-0009: Criptografia de Dados Sensíveis (LGPD)
- GLOSSARY.md: CPF, Cnpj, Telefone, etc.
- react-hook-form: uso de Controller para inputs controlados
- react-patterns: padrões de UI acessível
## Emenda (2026-12-08): um único módulo de campo

**Status:** Accepted. Substitui a decisão de "um componente por tipo de campo".

Os 9 componentes (`CpfField`, `CnpjField`, …) eram cópias quase idênticas (label + `Controller` + classe + erro). Nenhum passava `rules` ao `Controller`, então a validação de check digit nunca rodava. A cópia espalhou o mesmo defeito pelos nove.

Decisão:
- Um módulo em `src/fields/` com três pontos de entrada (`Field`, `SelectField`, `TextareaField`) que compartilham o mesmo invólucro interno: label, erro, ARIA e regras.
- **Máscara é dado**: `{ format, validate, placeholder, inputMode }`, montada a partir de `lib/masks.ts` e `lib/validators.ts`. Uso: `<Field name="cpf" label="CPF" mask={masks.cpf} required />`.
- Os campos leem o formulário via `useFormContext()` (os formulários usam `<FormProvider>`). Cada campo encontra o próprio erro pelo `name` e aplica `required` + `mask.validate` + `rules` extras.
- Sem biblioteca de schema (zod/yup). Validações que cruzam campos ficam no submit do formulário.
- Stories removidas: o Storybook não está instalado.
