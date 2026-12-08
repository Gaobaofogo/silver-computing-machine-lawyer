# Spec: mascara-campos-frontend

## Problem Statement

O frontend do JudisAdvocacia expõe campos sensíveis em múltiplos formulários: **CPF** (Cliente, Reclamado), **CNPJ** (Reclamado, Escritório), **PIS/PASEP**, **Telefone**, **Email**, **RG** e **CEP**. Hoje não existe componente reutilizável de máscara — cada formulário usa `maxLength` + `placeholder` + `type="tel"` sem formatação em tempo real nem validação de check digit. O backend (FastAPI/Pydantic) exige valores formatados (`CPF: 000.000.000-00`, `CNPJ: 00.000.000/0000-00`) e valida apenas via regex; CPF/CNPJ criptografados (AES-256, ADR-0009) e LGPD pseudonimização no retorno (`***.***.***-XX`).

O usuário quer: **padronização**, **DRY**, **UX consistente** (máscara ao digitar), **validação de negócio única** (check digit CPF/CNPJ), armazenamento no formato do backend, e documentação em ADR + Storybook.

## Solution

Criar 7 componentes de campo com máscara em `apps/web/src/components/fields/`:
- `CpfField.tsx` — máscara `000.000.000-XX`, check digit (módulo 11), validação regex `^\d{3}\.\d{3}\.\d{3}-\d{2}$`
- `CnpjField.tsx` — máscara `00.000.000/0000-XX`, check digit (módulo 11), validação regex `^\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}$`
- `TelefoneField.tsx` — auto-detect: 10 dígitos → `(XX) XXXX-XXXX`, 11 → `(XX) XXXXX-XXXX`; min 8 dígitos (sem DDD); **máx 11 dígitos**
- `EmailField.tsx` — `type="email"` + regex padrão
- `RgField.tsx` — alfanumérico livre, sem padrão fixo por estado; **máx 9 dígitos**; máscara visual `XX.XXX.XXX-X` quando preenchido
- `PisPasepField.tsx` — máscara `000.00000.00-X`; **11 dígitos**
- `CepField.tsx` — máscara `00000-000` (8 dígitos)

Campos adicionais sem componente próprio (usados em `CadastroCliente`):
- `CptField.tsx` — máscara `12.345.678-9`; **12 dígitos**
- `SerieField.tsx` — sem máscara; **máx 8 dígitos** (apenas números)

Motor customizado (sem lib externa) em:
- `apps/web/src/lib/masks.ts` — formatação pura
- `apps/web/src/lib/validators.ts` — check digit CPF/CNPJ (módulo 11), regex por campo, limite de dígitos por campo

Integração **RHF `Controller`** (inputs controlados) para todos. Armazenar valor **formatado** (combina com backend). Instalar Storybook (`@storybook/react-vite` + addons) com stories para cada campo. Documentar em ADR-0010 (já criado) + GLOSSARY.md (já atualizado).

## User Stories

1. **Como advogado**, quero `CpfField` que mostre `000.000.000-XX` enquanto digito, formate para `000.000.000-00` ao submeter e valide check digit (módulo 11) — só CPFs válidos são aceitos.
2. **Como advogado/assistente**, quero `Controller` (input controlado) para que o valor esteja sempre formatado em tempo real.
3. **Como usuário**, quero `TelefoneField` detectando 10 dígitos → `(XX) XXXX-XXXX` ou 11 → `(XX) XXXXX-XXXX`; limitar a **11 dígitos** (apenas números).
4. **Como usuário**, quero `RgField` aceitando alfanumérico sem forçar padrão de estado; **máx 9 dígitos** com máscara visual `XX.XXX.XXX-X`.
5. **Como usuário**, quero `EmailField` com `type="email"` nativo.
6. **Como usuário**, quero `CepField` exigindo exatamente 8 dígitos (`00000-000`).
7. **Como usuário**, quero `PisPasepField` aplicando máscara `000.00000.00-X` com **11 dígitos**.
8. **Como usuário**, quero `CptField` aplicando máscara `12.345.678-9` com **12 dígitos**.
9. **Como usuário**, quero `SerieField` aceitando apenas números com **máx 8 dígitos** (sem máscara).
10. **Como administrador**, quero campos visíveis globalmente; assistente vê apenas mascarado (`***.***.***-XX` via backend).

## Implementation Decisions

### Backend (referência — já coberto por `cadastro-campos`)
- `Processo.numero_processo`: opcional, validação CNJ condicional
- `Cliente`: campos opcionais `profissao`, `ctps`, `serie`, `pis_pasep`, `rg`, `orgao`
- `Reclamado`: campo opcional `nome`; CPF e CNPJ não mutuamente exclusivos

### Frontend
- Estrutura: `components/fields/`, `lib/masks.ts`, `lib/validators.ts`, `types/masked-field.ts`
- RHF `Controller` (input controlado) para todos os campos
- Motor de máscara custom (TS puro, sem Zod, sem lib externa)
- Check digit (módulo 11) implementado em `validators.ts` para CPF/CNPJ
- **Limite de dígitos reais** (sem contar máscara): Telefone=11, CTPS=12, PIS/PASEP=11, RG=9, Série=8, CEP=8, CPF=11, CNPJ=14
- Valores armazenados **formatados** (contrato backend)
- Storybook instalado + stories `.stories.tsx` por campo
- ADR-0010 + GLOSSARY.md já documentados

## Acceptance Criteria

- [ ] `CpfField` renderiza input com máscara `000.000.000-XX` e valida check digit
- [ ] `CnpjField` renderiza input com máscara `00.000.000/0000-XX` e valida check digit
- [ ] `TelefoneField` auto-detecta 10 vs 11 dígitos e aplica máscara correta; **bloqueia > 11 dígitos**
- [ ] `RgField` aceita alfanumérico livre sem enforçar padrão; **máx 9 dígitos**; máscara visual `XX.XXX.XXX-X`
- [ ] `EmailField` usa `type="email"` e valida regex padrão
- [ ] `CepField` exige 8 dígitos no formato `00000-000`
- [ ] `PisPasepField` aplica máscara `000.00000.00-X` com **11 dígitos**
- [ ] `CptField` aplica máscara `12.345.678-9` com **12 dígitos**
- [ ] `SerieField` aceita apenas números com **máx 8 dígitos** (sem máscara)
- [ ] Todos usam RHF `Controller`; valor controlado em tempo real
- [ ] Valores submetidos no formato exato do backend
- [ ] Storybook roda (`npm run storybook`) e mostra todos os 9 campos
- [ ] Testes unitários (máscara + check digit + limite de dígitos) + integração RHF passam

## Blocked by

- Spec `cadastro-campos` tickets: 05 (cliente-schema-backend), 06 (cadastro-cliente-form-frontend), 09 (criar-cliente-form-frontend), 10 (tipos-api.ts).

## Out of Scope

- Design system global / tokens de UI (futuro)
- i18n de máscaras (não necessário, só Brasil)
- Testes mobile (deferred)
- Implementação dos componentes — apenas specs e tickets agora.

## Status

ready-for-agent