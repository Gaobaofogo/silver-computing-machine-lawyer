# Field Specs — máscaras e limites de tamanho

## Visão geral

Todos os campos numéricos (CPF, CNPJ, Telefone, CTPS, PIS/PASEP, RG, Série, CEP, Email) seguem contrato de backend com valor **formatado**. Máscaras são aplicadas em tempo real (input controlado) e validadas por `lib/validators.ts`.

## Campos

| Campo | Máscara (visual) | Máscara (backend) | Máx dígitos (apenas números) | Exemplo | Observações |
|-------|-------------------|-------------------|------------------------------|---------|-------------|
| **Telefone** | `(XX) XXXX-XXXX` (10 dígitos) <br> `(XX) XXXXX-XXXX` (11 dígitos) | Mesma da visual | **11** | `(12) 3456-7890` <br> `(12) 34567-8901` | Aceita 8‑11 dígitos; **máx 11**. Min 8 (sem DDD). |
| **CTPS** | `12.345.678-9` | `12.345.678-9` | **12** | `12.345.678-9` | Máx 12 dígitos. |
| **PIS/PASEP** | `000.00000.00-X` | `000.00000.00-X` | **11** | `000.00000.00-1` | Máx 11 dígitos. |
| **RG** | `XX.XXX.XXX-X` (visual) | Alfanumérico livre | **9** | `12.345.678-9` | Máx 9 dígitos; aceita alfanumérico quando não-numérico. |
| **Série** | (sem máscara) | Números | **8** | `12345678` | Opcional; max 8 dígitos, sem máscara. |
| **CEP** | `00000-000` | `00000-000` | **8** | `12345-678` | Exatamente 8 dígitos. |
| **CPF** | `000.000.000-XX` | `000.000.000-00` | **11** | `123.456.789-09` | Check digit módulo 11. |
| **CNPJ** | `00.000.000/0000-XX` | `00.000.000/0000-00` | **14** | `00.000.000/0000-00` | Check digit módulo 11. |
| **Email** | (sem máscara) | Email normal | — | `user@domain.com` | `type="email"` + regex. |

## Máscaras e limites (resumo)

- **Telefone**: 10 → `(XX) XXXX-XXXX`; 11 → `(XX) XXXXX-XXXX`; min 8 dígitos (sem DDD); máx 11 dígitos.
- **CTPS**: `12.345.678-9`; máx 12 dígitos.
- **PIS/PASEP**: `000.00000.00-X`; máx 11 dígitos.
- **RG**: visual `XX.XXX.XXX-X`; máx 9 dígitos; aceita alfanumérico.
- **Série**: sem máscara; máx 8 dígitos.

## Máxima capacidade de caracteres nos inputs (maxLength sugerido)

| Campo | maxLength sugerido |
|-------|--------------------|
| Telefone | `14` |
| CTPS | `14` |
| PIS/PASEP | `14` |
| RG | `12` |
| Série | `8` |

> **Nota**: Os componentes usam `maxLength` dinâmico via máscara; o limite real de dígitos (não de caracteres) é validado nos validators.

## Implementação

- Componentes: `CpfField`, `CnpjField`, `TelefoneField`, `EmailField`, `RgField`, `PisPasepField`, `CepField`, `CptField` (CTPS), `SerieField` (Série).
- Engine: `apps/web/src/lib/masks.ts`.
- Validators: `apps/web/src/lib/validators.ts`.

## Acceptance criteria (field-level)

- [ ] Telefone limita a **11 dígitos** (não contar máscara); validação de check digit não aplicável (número de telefone não tem check digit).
- [ ] CTPS limita **12 dígitos**; máscara aplicada.
- [ ] PIS/PASEP limita **11 dígitos**; máscara aplicada.
- [ ] RG limita **9 dígitos**; máscara visual aplicada; aceita alfanumérico.
- [ ] Série limita **8 dígitos**; sem máscara.
- [ ] CEP limita **8 dígitos**; máscara `00000-000`.
- [ ] Todos os campos submetem valor **formatado** (com máscara) e passam na validação backend.