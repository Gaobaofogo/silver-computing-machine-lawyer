# Modelo geral do domínio — JudisAdvocacia — Gestão Processual Judicial

## 1. Objetivo

O sistema controla o ciclo de vida de **processos judiciais** para um **escritório de advocacia**, desde a abertura do processo até o acompanhamento de movimentações, com gestão de **clientes** (autores) e **reclamados** (partes adversas), classificação por **área jurídica** e **rito processual**, e controle de **dados sensíveis** conforme a LGPD (Lei nº 13.709/2018).

Os principais conceitos cobertos pelo modelo são: cadastro de processos, vinculação a partes (Cliente/Reclamado), classificação jurídica (Área/Rito), estado civil da pessoa física, controle de acesso por role (advogado, assistente, admin) e registro de auditoria de acesso a dados sensíveis.

> Observação: os limites de agregado apresentados são uma proposta orientada à simplicidade. Se o volume de processos superar 100.000 registros com alta concorrência de escrita, o `CadastroCliente` poderia ser promovido a raiz independente, separando a consistência transacional de cadastro da consistência de processo.

> Observação: `Cliente` (autor) é sempre pessoa física (`Cpf` obrigatório, `EstadoCivil` obrigatório, sem `CNPJ`). `Reclamado` pode ser pessoa física (`Cpf`) ou pessoa jurídica (`CNPJ`) — esta distinção é registrada no domínio como uma observação de contexto.

> Observação: o vínculo 1..1 entre `Cliente` e `Cpf` é modelado como atributo direto embutido no agregado `CadastroCliente`; não há entidade intermediária porque o CPF é parte inseparável do cadastro da parte.

## 2.1 Personas

O `JudisAdvocacia` é operado por profissionais autorizados autenticados via JWT (Keycloak simplificado no MVP):

| Persona | Papel (JWT / Role) | Contexto de uso | Responsabilidade no sistema |
|---|---|---|---|
| <b>Advogado</b> | `advogado` | Desktop / notebook; frequência alta (múltiplos processos por dia) | Criar, editar, consultar processos; acessar CPF completo; decidir sobre movimentações. |
| <b>Assistente</b> | `assistente` | Desktop / tablet; frequência média | Consultar processos; visualizar CPF pseudonimizado; registrar observações; **não pode alterar nem cadastrar `valorCausa`**. |
| <b>Administrador</b> | `admin` | Desktop; frequência baixa | Auditar logs de acesso; configurar roles; acessar todos os dados. |

> Observação: `Advogado` acumula capacidades de `Assistente`; a separação exata de permissões por endpoint fica no middleware FastAPI, não no modelo de domínio. A restrição de domínio para `Assistente` é: não pode alterar nem cadastrar o atributo `valorCausa` do agregado `Processo`. Esta regra é refletida como uma restrição de aplicação, mas está registrada no domínio como uma limitação funcional da persona.

## 3. Value Objects e Enumerações

| Namespace | Classe | Tipo | Usada por |
|---|---|---|---|
| ValueObjects | `Cpf` | Value Object (criptografado) | `CadastroCliente` |
| ValueObjects | `NumeroProcesso` | Value Object | `Processo` |
| ValueObjects | `Observacao` | Value Object | `Processo`, `CadastroCliente` |
| ValueObjects | `ValorCausa` | Value Object (**money** — PostgreSQL `money`) | `Processo` |
| ValueObjects | `Endereco` | Value Object | `CadastroCliente` |
| ValueObjects | `Oab` | Value Object | `User` |
| Enumerações | `StatusProcesso` | Enumeração | `Processo` |
| Enumerações | `StatusCliente` | Enumeração | `CadastroCliente` |
| Enumerações | `EstadoCivil` | Enumeração | `CadastroCliente` |
| Enumerações | `Area` | Enumeração | `Processo` |
| Enumerações | `Rito` | Enumeração | `Processo` |
| Enumerações | `EstadoCivil` | Enumeração | `CadastroCliente` |
| Enumerações | `UF` | Enumeração | `Endereco` |

## 4. Entidades

| Namespace | Entidade | Tipo | Agregado | Mantida em | Responsabilidade |
|---|---|---|---|---|---|
| Processos | `Processo` | Entidade interna (raiz) | `Processo` | `JudisAdvocacia` | Controle do processo judicial. |
| Processos | `MovimentoProcessual` | Entidade interna | `Processo` | `JudisAdvocacia` | Movimentações dentro do processo. |
| Clientes | `CadastroCliente` | Entidade cadastral (raiz) | `CadastroCliente` | `JudisAdvocacia` | Dados pessoais do cliente/reclamado. |
| Clientes | `Reclamado` | Entidade cadastral | — | `JudisAdvocacia` | Parte adversa, referenciada por `ReclamadoId`. |
| SistemaCore | `User` | Entidade | — | `JudisAdvocacia` | Usuário do sistema (admin, advogado, assistente). |

## 5. Agregados

| Namespace | Agregado | Raiz | Entidades internas | Responsabilidade |
|---|---|---|---|---|
| Processos | Processo | `Processo` | `MovimentoProcessual` | Controle do ciclo de vida do processo. |
| Clientes | CadastroCliente | `CadastroCliente` | — | Consistência dos dados sensíveis. |
| SistemaCore | User | `User` | — | Autenticação e autorização. |

## 6. Relações e Cardinalidade

- **Processo** pertence a exatamente um **Escritório** (via `escritorioId` no `VinculoEscritorio`).
- **CadastroCliente** pertence a exatamente um **Escritório**.
- **Reclamado** pertence a exatamente um **Escritório**.
- **MovimentoProcessual** pertence a exatamente um **Processo**.
- **Oab** pertence a exatamente um **User**.
- **Area**, **Rito**, **EstadoCivil**, **UF**: catálogos **globais** (compartilhados entre escritórios).
- **Associatividade**: `User` ↔ `Escritório` via `VinculoEscritorio` (N:N com papel `advogado` ou `assistente`).

## 6.1 Escritório como fronteira de tenant (multi-tenancy)

- **Escritório** é a **entidade raiz** do novo agrupamento de domínio. Todo dado sensível (`Processo`, `CadastroCliente`, `Reclamado`, `MovimentoProcessual`) pertence a exatamente um Escritório.
- **Admin** é uma **persona global** que administra N escritórios; cada Escritório pertence a exatamente um Admin criador.
- **Admin** vê apenas os dados dos escritórios que administra (Q18-a).
- **Vínculo** (`VinculoEscritorio`) registra `userId`, `escritorioId` e `role` (`advogado` ou `assistente`). O `admin` global **não** aparece no vínculo — é uma permissão de criação/administração, não de atuação.
- **Oab** é um **Value Object** no `User`; exigida ao criar o vínculo `advogado` (Q8-Q9).
- **Admin** pode **auto-vincular-se como advogado** em qualquer escritório que administra, mantendo poderes globais de admin e capacidades de advogado.

## 7. Segurança, LGPD e Auditoria

- **CPF/CNPJ** (e `Oab`) são armazenados **criptografados** (AES-256 via pgcrypto) e **nunca retornados em texto puro** para `assistente`.
- **Auditoria LGPD**: a tabela `logs_acesso` registra operação (leitura, escrita, exclusão), usuário, tabela, registro e timestamp para todos os acessos a dados sensíveis (clientes, reclamados, processos com observação).
- **Middleware LGPD**: registra leitura/escrita a CPF/CNPJ com hora, IP, userId e role.
- **Pseudonimização**: em ambientes de teste, CPF é substituído por valor fictício (ex.: `***.***.***-XX`).
- **Restrição de persona**: apenas `advogado` e `admin` podem criar/alterar `valorCausa`; `assistente` só consulta.

## 8. Raízes recomendadas

- **Escritório** — entidade raiz do agrupamento de domínio.
- **CadastroCliente** — entidade cadastral raiz (pessoa física).
- **Processo** — entidade raiz do ciclo de vida do processo.
- **MovimentoProcessual** — entidade interna (0..* dentro de Processo).

Entidades subordinadas: `MovimentoProcessual`, `Cpf`, `Cnpj`, `Observacao`, `NumeroProcesso`, `ValorCausa`, `Area`, `Rito`, `EstadoCivil`, `UF`.

## 9. Questões em aberto

- **Escritório “Escritório Principal”** — será criado automaticamente no primeiro `create-admin` e associado a todos os registros existentes na migration (Q19).
- **Como o backend sabe o "escritório ativo"?** — escopo na URL (`/escritorios/{escritorioId}/...`) com validação de membership por request (Q16-a).
- **`logs_acesso` ganha `escritorioId`?** — Sim; nulo apenas em operações globais de admin (criar escritório, gerenciar usuários) (Q17).
- **Admin vê quais escritórios?** — Apenas os que criou (Q18-a); não vê escritórios de outros admins.
- **RBAC por escritório** — será implementado via middleware FastAPI com `require_vinculo(escritorio_id, role)` (Q16-a).
- **Como o admin-advogado se autovincula?** — via endpoint `/vinculos` com OAB preenchida; sem OAB, criação falha.

(End of file - total 529 lines)