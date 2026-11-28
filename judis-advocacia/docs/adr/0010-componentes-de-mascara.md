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