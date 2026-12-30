# Modelo Geral do Domínio — JudisAdvocacia — Gerenciador de Processos Jurídicos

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
| <b>Administrador</b> | `admin` | Desktop; frequência baixa | Auditar logs de acesso; configurar roles; acessar os dados dos Escritórios que administra (é o Responsável ou tem Vínculo; ADR-0008). |

> Observação: `Advogado` acumula capacidades de `Assistente`; a separação exata de permissões por endpoint fica no middleware FastAPI, não no modelo de domínio. A restrição de domínio para `Assistente` é: não pode alterar nem cadastrar o atributo `valorCausa` do agregado `Processo`. Esta regra é refletida como uma restrição de aplicação, mas está registrada no domínio como uma limitação funcional da persona.

### 2.1.1 Diagrama de contexto — personas, módulos e sistemas externos

```mermaid
flowchart TB
    subgraph personas[" "]
        direction TB
        advogado(["👔 <b>Advogado</b><br/><small>Cria, edita, consulta completo; CPF claro</small>"])
        assistente(["🧑‍💻 <b>Assistente</b><br/><small>Consulta; CPF mascarado; observações</small>"])
        admin(["🛡️ <b>Admin</b><br/><small>Audita logs; gerencia roles; vê os Escritórios que administra</small>"])
    end

    subgraph sistema["JudisAdvocacia"]
        direction TB
        processo["📇 Módulo Processo<br/><small>Cadastro, filtro, atualização</small>"]
        cliente["📋 Módulo Cliente<br/><small>Cadastro, LGPD, pseudonimização</small>"]
        audit["📊 Módulo Auditoria<br/><small>Logs LGPD, acesso sensível</small>"]
        escritorio["🏢 Escritório<br/><small>Fronteira de tenant (ADR-0008)</small>"]
        vinculo["🔗 VinculoEscritorio<br/><small>userId + escritorioId + role</small>"]
    end

    subgraph externos["Sistemas / Tecnologias"]
        direction TB
        db[("🐘 PostgreSQL<br/><small>Dados com AES-256 app-level</small>")]
        auth[("🔐 JWT / Keycloak<br/><small>Autenticação e roles</small>")]
    end

    advogado -->|cria, atualiza, consulta completo| processo
    advogado -->|cria, atualiza, consulta completo| cliente
    advogado -->|audita| audit
    assistente -->|consulta, observação| processo
    assistente -->|consulta pseudonimizada| cliente
    admin -->|audita, gerencia| audit
    admin -->|cria, gerencia| escritorio
    assistente -. acumula as capacidades de .-> advogado

    advogado -->|associado via vínculo| escritorio
    advogado -->|associado via vínculo| vinculo
    assistente -->|associado via vínculo| escritorio
    assistente -->|associado via vínculo| vinculo
    admin -->|proprietário| escritorio

    sistema -->|autentica e obtém papéis| auth
    sistema -->|persiste e criptografa| db

    classDef persona fill:#1f2937,stroke:#f59e0b,stroke-width:2px,color:#f9fafb
    classDef modulo fill:#111827,stroke:#9ca3af,stroke-width:1px,color:#f9fafb
    classDef externo fill:#0f172a,stroke:#38bdf8,stroke-width:1px,color:#e0f2fe,stroke-dasharray:4
    class advogado,assistente,admin persona
    class processo,cliente,audit,escritorio,vinculo modulo
    class db,auth externo
    style personas fill:transparent,stroke:transparent
    style sistema fill:#0b0f19,stroke:#f59e0b,stroke-width:1px,color:#f9fafb
    style externos fill:#0b0f19,stroke:#38bdf8,stroke-width:1px,color:#e0f2fe
```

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
| Processos | `Publicacao` | Entidade interna | `Processo` | `JudisAdvocacia` | Publicações do DJEN sobre o processo. |
| Clientes | `CadastroCliente` | Entidade cadastral (raiz) | `CadastroCliente` | `JudisAdvocacia` | Dados pessoais do cliente/reclamado. |
| Clientes | `Reclamado` | Entidade cadastral | — | `JudisAdvocacia` | Parte adversa, referenciada por `ReclamadoId`. |
| SistemaCore | `User` | Entidade | — | `JudisAdvocacia` | Usuário do sistema (admin, advogado, assistente). |

## 5. Agregados

| Namespace | Agregado | Raiz | Entidades internas | Responsabilidade |
|---|---|---|---|---|
| Processos | Processo | `Processo` | `MovimentoProcessual` | Controle do ciclo de vida do processo. |
| Clientes | CadastroCliente | `CadastroCliente` | — | Consistência dos dados sensíveis. |
| Reclamados | Reclamado | `Reclamado` | — | Parte adversa do processo (PF/PJ). |
| SistemaCore | User | `User` | — | Autenticação e autorização. |

### 5.1 Diagrama de visão geral — namespaces, agregados, value objects e enumerações

```mermaid
classDiagram
    direction LR

    namespace Processos {
        class Processo
        class MovimentoProcessual
    }

    namespace Clientes {
        class CadastroCliente
    }

    namespace Reclamados {
        class Reclamado {
            +reclamadoId: UUID
            +escritorioId: UUID
            +tipo: String <2..2>
            +cpf: String [0..1]
            +cnpj: String [0..1]
            +razao: String [0..1]
            +nome: String [0..1]
            +endereco: Endereco
            +telefone: String [0..1]
            +email: String [0..1]
            +estadoCivilId: UUID [0..1]
            +observacao: String [0..1]
            +createdAt: DateTime
            +updatedAt: DateTime
        }
    }

    namespace SistemaCore {
        class User
        class Escritorio
        class VinculoEscritorio
    }

    namespace ValueObjects {
        class Cpf
        class Cnpj
        class NumeroProcesso
        class ValorCausa
        class Observacao
        class Endereco
        class Oab
    }

    namespace Enumerações {
        class Area
        class Rito
        class EstadoCivil
        class UF
        class StatusProcesso
        class StatusCliente
    }

    %% Composições internas aos agregados
    Processo "1" *-- "0..*" MovimentoProcessual

    %% Associações entre namespaces (referência por ID)
    Processo "0..*" --> "1" Escritorio : idEscritorio
    Processo "0..*" --> "1" CadastroCliente : idCliente
    Processo "0..*" --> "1" Reclamado : idReclamado

    CadastroCliente "0..*" --> "1" Escritorio : escritorioId

    User "0..*" --> "0..*" Escritorio : vinculoEscritorio

    %% Value Objects e enumerações anexas
    Processo ..> StatusProcesso
    Processo ..> Area
    Processo ..> Rito
    Processo ..> NumeroProcesso
    Processo ..> ValorCausa
    Processo ..> Observacao

    CadastroCliente ..> StatusCliente
    CadastroCliente ..> EstadoCivil
    CadastroCliente --> Cpf
    CadastroCliente --> Endereco
    CadastroCliente ..> Observacao

    User ..> Oab

    classDef aggregateRoot fill:#1f2937,stroke:#f59e0b,stroke-width:2px,color:#f9fafb
    classDef entity fill:#111827,stroke:#9ca3af,stroke-width:1px,color:#f9fafb
    classDef valueObject fill:#3b82f6,stroke:#1e40af,stroke-width:1px,color:#f9fafb
    classDef enumeration fill:#10b981,stroke:#059669,stroke-width:1px,color:#f9fafb

    class Processo aggregateRoot
    class CadastroCliente aggregateRoot
    class Reclamado aggregateRoot
    class User aggregateRoot
    class MovimentoProcessual entity
    class VinculoEscritorio entity
    class Escritorio entity
    class Cpf valueObject
    class Cnpj valueObject
    class NumeroProcesso valueObject
    class ValorCausa valueObject
    class Observacao valueObject
    class Endereco valueObject
    class Oab valueObject
    class Area enumeration
    class Rito enumeration
    class EstadoCivil enumeration
    class UF enumeration
    class StatusProcesso enumeration
    class StatusCliente enumeration
```

### 5.2.1 Descrição do Reclamado
- **Reclamado**: parte adversa em um processo judicial. Pode ser pessoa física (PF) ou pessoa jurídica (PJ).
- **Atributos**: reclamadoId (PK), escritorioId (FK ao Escritório), tipo (PF/PJ), cpf (para PF), cnpj (para PJ), razao (razão social para PJ), nome, endereco (JSON), telefone, email, estadoCivilId, observacao, createdAt, updatedAt.
- **Cardinalidade**: 1 por Escritório (pertence exatamente a um Escritório).

## 6. Relações e Cardinalidade

- **Processo** pertence a exatamente um **Escritório** (via `escritorioId` no `VinculoEscritorio`).
- **CadastroCliente** pertence a exatamente um **Escritório**.
- **Reclamado** pertence a exatamente um **Escritório**.
- **MovimentoProcessual** pertence a exatamente um **Processo**.
- **Publicação** pertence a exatamente um **Processo** e gera no máximo um **MovimentoProcessual**.
- **Oab** pertence a exatamente um **User**; um User pode ter várias (a principal e as suplementares, de outras seccionais).
- **Area**, **Rito**, **EstadoCivil**, **UF**: catálogos **globais** (compartilhados entre escritórios).
- **Associatividade**: `User` ↔ `Escritório` via `VinculoEscritorio` (N:N com papel `advogado` ou `assistente`).

## 6.1 Escritório como fronteira de tenant (multi-tenancy)

- **Escritório** é a **entidade raiz** do novo agrupamento de domínio. Todo dado sensível (`Processo`, `CadastroCliente`, `Reclamado`, `MovimentoProcessual`) pertence a exatamente um Escritório.
- **Admin** é uma **persona global** que administra N escritórios; cada Escritório tem exatamente um **Responsável** e pode ter **vários Admins** que o administram, cada um por Vínculo. Ao criar um Escritório, o Responsável e, se for outro, o Admin que o criou ganham Vínculo nele: `advogado` com **Oab** completa, senão `assistente`.
- **Admin** vê apenas os dados dos escritórios que administra (Q18-a), isto é, aqueles de que é o Responsável ou em que tem **Vínculo**, e apenas os Users com Vínculo em algum deles, mais a si mesmo (ADR-0008 §5, emenda de 2026-12-28). Só pode vincular a um Escritório os Users que vê.
- **Vínculo** (`VinculoEscritorio`) registra `userId`, `escritorioId` e `role` (`advogado` ou `assistente`). O `admin` global **não** aparece no vínculo — é uma permissão de criação/administração, não de atuação. Todo User `advogado` ou `assistente` tem sempre **ao menos um** Vínculo: nasce vinculado ao Escritório ativo do admin que o cria, e o último Vínculo não pode ser removido (o admin desativa o User). Vínculo de Escritório já excluído não conta. Admins globais são criados só no servidor, com `scripts/manage.py create-admin`. Um User que ficou sem Vínculo é recuperado no servidor com `scripts/manage.py link-user --login <login> --escritorio <escritorio_id> --papel <advogado|assistente>`, que segue as regras da API (**Oab** para `advogado`, sem Vínculo repetido).
- **Oab** é um **Value Object** no `User`; exigida ao criar o vínculo `advogado` (Q8-Q9). A **Oab principal** é a impressa nos documentos; as **Oabs suplementares** servem à busca de Publicações. Só o admin as edita. A **Hora da busca** é a exceção: é do próprio advogado (6.2.4).
- **Admin** pode **auto-vincular-se como advogado** em qualquer escritório que administra, mantendo poderes globais de admin e capacidades de advogado.
- **Partes** é o nome da tela que reúne os **Clientes** e os **Reclamados** de um Escritório, cada um na sua aba. É só um nome de tela: não é entidade, e Cliente e Reclamado continuam cadastros separados.
- **Seção** é um par título + corpo em texto formatado, escrito pelo **Escritório**, que um **Documento do Escritório** imprime depois dos seus blocos fixos. Cada Escritório tem **uma lista ordenada de Seções por Documento**. O título é opcional: com título, a Seção sai como "N - TÍTULO" (maiúsculas, numeração automática pela posição, continuando a numeração fixa do Documento); sem título, sai só o corpo e não consome número. Corpo vazio imprime só o título; Seção sem título e sem corpo não existe. _Evitar_: cláusula, bloco de texto, texto do Escritório.
- **Texto formatado** é o conteúdo de um corpo de Seção (e do **Contratado**): parágrafos com alinhamento, negrito, itálico, sublinhado, tachado, realce, tamanhos e cores de um conjunto fixo, listas, tabelas simples e quebra de página. Não tem campos variáveis: sai impresso como escrito.
- **Documento do Escritório** é um dos três relatórios cujo conteúdo livre vem das Seções do Escritório: **Declaração de Hipossuficiência**, **Procuração por Cliente** e **Contrato por Cliente**.
- **Declaração de Hipossuficiência** é o documento (PDF) em que o **CadastroCliente** declara não poder arcar com as custas; depois da ficha do Cliente vêm as Seções do Escritório, sem numeração.
- **Procuração por Cliente** é o documento (PDF) em que o **CadastroCliente** é o **outorgante** ("1 - OUTORGANTE", fixo) e o **outorgado** e os poderes são escritos pelo **Escritório** nas suas Seções, numeradas a partir de 2 (a primeira costuma ser "OUTORGADO"). Não há parágrafo de acordo nem poderes fixos. A emissão continua ligada ao **advogado vinculado** que a emite: só um usuário com vínculo `advogado` e **Oab** cadastrada pode emiti-la; `assistente` não emite, e o admin só emite após auto-vincular-se como advogado.
- **Contrato por Cliente** é o contrato de honorários (PDF) de **um Processo**, emitido por um **advogado vinculado**. Os blocos fixos são "1 - DAS PARTES" (Contratante e **Contratado**) e "2 - O OBJETO DO CONTRATO" (dados do Processo); depois vêm as Seções do Escritório, numeradas a partir de 3. O corpo de "CONTRATADO" é o texto formatado `contratado` do Escritório, não uma Seção: não há parágrafo de acordo fixo, e o Escritório que quiser uma frase de acordo a escreve no próprio `contratado`. A emissão e a assinatura continuam do advogado emissor (nome e **Oab** na legenda). Mesmas regras de emissão da Procuração: só vínculo `advogado` com **Oab** cadastrada.
- **Contratante** é o **CadastroCliente** do Processo no Contrato por Cliente.
- **Processos por Reclamado** é o relatório (PDF) que lista todos os **Processos** do Escritório contra **um Reclamado**, cada um com seu **CadastroCliente** (autor) e CPF. Qualquer **Vínculo** (`advogado` ou `assistente`) pode emiti-lo; para `assistente` o valor da causa sai em branco.
- **Processos por Cliente** é o relatório **Processos por Reclamado** (PDF, título "Processo por Cliente") restrito aos **Processos** de **um Reclamado** cujo autor é **um CadastroCliente**. Qualquer **Vínculo** pode emiti-lo; para `assistente` o valor da causa sai em branco.

#### 6.1.1 Descrição dos atributos — `Escritorio`

As **Seções** e o `contratado` são **texto formatado** sem cifra (texto padrão do escritório não é dado pessoal — ADR-0009), editados só pelo admin no formulário do Escritório, uma aba por **Documento do Escritório**. Escritórios novos começam sem Seções e com `contratado` vazio; os que já existiam tiveram os antigos textos livres (`declaracaoHipossuficiencia`, `outorgado`, `atividade`, `dasDespesas`, `atosProcessuais`, `honorarios`, `duracaoERescisao`, `foro`) convertidos em Seções com os títulos que os relatórios imprimiam.

| Atributo | Tipo | Mult. | Range | Descrição / onde é usado |
|---|---|---|---|---|
| `escritorioId` | UUID | 1 | — | Identificador da raiz do agregado (tenant, ADR-0008). |
| `razaoSocial` | String | 1 | 2..100 | Razão social. Timbre dos relatórios. |
| `nomeFantasia` | String | 1 | 2..100 | Nome fantasia. Timbre dos relatórios. |
| `cnpj` | Cnpj | 1 | — | CNPJ do escritório, cifrado em repouso (ADR-0009). |
| `endereco` | String | 1 | 3..200 | Endereço. Timbre dos relatórios. |
| `telefone` | String | 0..1 | 8..20 | Telefone. Timbre dos relatórios. |
| `email` | String | 0..1 | 5..120 | E-mail. Timbre dos relatórios. |
| `responsavelId` | UUID | 1 | — | Responsável pelo Escritório: um só, não necessariamente o Admin que o criou nem o único que o administra (seção 6.1). |
| `logo` | Imagem | 0..1 | PNG ou JPEG, ≤ 2 MB | **Logo** do Escritório: timbre de todos os relatórios. Guardado no armazenamento de objetos (ADR-0013) sob a chave `escritorios/<escritorioId>/logo` (o banco guarda só a chave); a API o serve só a membros do Escritório e ao admin. Enviado, substituído e removido pelo admin no formulário do Escritório. |
| `contratado` | Texto formatado | 0..1 | — | **Contrato por Cliente**: corpo de "CONTRATADO" (qualificação do Contratado). |
| `secoes` | Seção | 0..50 por Documento | título ≤ 200 | Lista ordenada de **Seções** de cada **Documento do Escritório** (Declaração de Hipossuficiência, Procuração por Cliente, Contrato por Cliente). |
| `createdAt`, `updatedAt` | DateTime | 1 | — | Auditoria de criação/alteração. |

### 6.2 Modelo detalhado — namespace `Processos`

```mermaid
classDiagram
    direction TB

    namespace Processos {
        class Processo <<AggregateRoot>> {
            +processoId: UUID
            +idCliente: UUID
            +idEscritorio: UUID
            +idReclamado: UUID
            +numeroProcesso: String <2..30> [0..1]
            +dataAutuacao: Date [0..1]
            +valorCausa: Decimal <0..99999999.99>
            +idArea: Area
            +idRito: Rito
            +status: StatusProcesso
            +observacao: String <2..2000> [0..1]
            +createdAt: DateTime
            +updatedAt: DateTime
        }

        class MovimentoProcessual {
            +movimentoId: UUID
            +processoId: UUID
            +dataMovimento: Date
            +tipo: String
            +descricao: String <2..2000> [0..1]
            +statusAnterior: StatusProcesso [0..1]
            +statusNovo: StatusProcesso [0..1]
            +publicacaoId: UUID [0..1]
            +createdAt: DateTime
            +updatedAt: DateTime
        }
    }

    namespace Enumerações {
        class Area <<enumeration>> {
            TRABALHISTA
            CIVEL
            PREVIDENCIARIO
            TRIBUTARIO
            PENAL
        }

        class Rito <<enumeration>> {
            ORDINARIO
            SUMARIO
            ESPECIAL
        }

        class StatusProcesso <<enumeration>> {
            CADASTRADO
            EM_ANDAMENTO
            CONCLUIDO
            ARQUIVADO
        }
    }

    namespace Clientes {
        class CadastroCliente {
            <<AggregateRoot>>
            +clienteId: UUID
            +escritorioId: UUID
        }
    }

    namespace SistemaCore {
        class User <<Entity>>
        class Escritorio <<Entity>>
        class VinculoEscritorio <<Entity>>
    }

    %% Composição interna ao agregado
    Processo "1" *-- "0..*" MovimentoProcessual

    %% Associações externas (referência por ID)
    Processo "0..*" --> "1" CadastroCliente : idCliente
    Processo "0..*" --> "1" Reclamado : idReclamado
    Processo "0..*" --> "1" Escritorio : idEscritorio
    Processo "0..*" --> "1" Area : idArea
    Processo "0..*" --> "1" Rito : idRito
    Processo "0..*" --> "1" StatusProcesso : status

    MovimentoProcessual ..> StatusProcesso

    note for Processo "Número do processo (CNJ) é opcional — pode<br/>ser cadastrado depois. valorCausa restrito a advogado/admin<br/>(assistente só consulta). Detalhes em 4.1.2."
```

#### 6.2.1 Descrição dos atributos — `Processo`

| Atributo | Tipo | Mult. | Range | Descrição |
|---|---|---|---|---|
| `processoId` | UUID | 1 | — | Identificador da raiz do agregado. |
| `idCliente` | UUID | 1 | — | Referência ao autor (`CadastroCliente`). Obrigatório. |
| `idEscritorio` | UUID | 1 | — | Escritório (tenant) que contém o processo (ADR-0008). Obrigatório. |
| `idReclamado` | UUID | 1 | — | Referência à parte adversa (`Reclamado`). Obrigatório. |
| `numeroProcesso` | String | 0..1 | 2..30 | Número CNJ. **Opcional** — pode ser preenchido após cadastramento. |
| `dataAutuacao` | Date | 0..1 | — | Data de autuação. Opcional. |
| `valorCausa` | Decimal | 1 | 0..99999999.99 | Valor da causa. **Restrito a `advogado`/`admin`** — assistente não altera. |
| `idArea` | Area | 1 | — | Enumeração `Area` (Trabalhista, Cível, Previdenciário, Tributário, Penal). Obrigatório. |
| `idRito` | Rito | 1 | — | Enumeração `Rito` (Ordinário, Sumário, Especial). Obrigatório. |
| `status` | StatusProcesso | 1 | — | Estado do processo. Default `CADASTRADO`. Ver máquina de estados (6.2.2). |
| `observacao` | String | 0..1 | 2..2000 | Observação interna; pode conter dados sensíveis — auditado. |
| `createdAt` | DateTime | 1 | — | Timestamp de criação. |
| `updatedAt` | DateTime | 1 | — | Timestamp de atualização. |

#### 6.2.2 Máquina de estados de `StatusProcesso`

```mermaid
stateDiagram-v2
    direction TB

    [*] --> CADASTRADO : registro criado
    CADASTRADO --> EM_ANDAMENTO : primeira petição / ação judicial
    EM_ANDAMENTO --> EM_ANDAMENTO : movimentações contínuas
    EM_ANDAMENTO --> CONCLUIDO : sentença / acordo / trânsito em julgado
    CONCLUIDO --> ARQUIVADO : arquivamento administrativo
    ARQUIVADO --> [*]

    note right of CONCLUIDO
        Estado terminal para consulta.
        Arquivamento é ação administrativa,
        não transição automática.
    end note
```

**Processo ativo**: Processo cujo `StatusProcesso` é **Cadastrado** ou **Em Andamento**. Processos Concluídos e Arquivados não são ativos. Na lista de Processos e em `GET /processos`/`GET /reports/processos`, o filtro `status=ativos` seleciona exatamente esses.

**Processo parado**: Processo ativo cuja **referência** é de 30 dias ou mais antes de hoje (data de America/Sao_Paulo). A referência é a `data_movimento` mais recente das suas Movimentações ou, quando ele não tem nenhuma, a data do seu cadastro (`created_at`). O Dashboard (bloco **Processos parados**, em "Precisa de atenção") lista os mais parados primeiro. Registrar uma Movimentação tira o Processo dessa condição.

#### 6.2.3 Descrição dos atributos — `MovimentoProcessual`

| Atributo | Tipo | Mult. | Range | Descrição |
|---|---|---|---|---|
| `movimentoId` | UUID | 1 | — | Identificador da entidade. |
| `processoId` | UUID | 1 | — | Chave estrangeira para `Processo`. |
| `dataMovimento` | Date | 1 | — | Data da movimentação processual. |
| `tipo` | String | 1 | 2..50 | Tipo da movimentação (ex.: petição, despacho, sentença). |
| `descricao` | String | 0..1 | 2..2000 | Descrição detalhada da movimentação. |
| `statusAnterior` | StatusProcesso | 0..1 | — | Status antes da movimentação (para auditoria). |
| `statusNovo` | StatusProcesso | 0..1 | — | Status após a movimentação. |
| `publicacaoId` | UUID | 0..1 | único | Publicação que gerou esta Movimentação do DJEN; vazio quando ela foi digitada. |
| `createdAt` | DateTime | 1 | — | Timestamp de criação. |
| `updatedAt` | DateTime | 1 | — | Timestamp de atualização. |

#### 6.2.4 Publicações do DJEN

**DJEN**: Diário de Justiça Eletrônico Nacional, do CNJ. É a origem das Publicações. Não inclui o STF.

**Publicação**: o que um tribunal disponibilizou no DJEN sobre um **Processo** cadastrado: teor, órgão, tipo, destinatários e advogados. Pertence a exatamente um Processo e, por ele, a um Escritório; o mesmo ato em dois Escritórios são duas Publicações. O que o DJEN traz de processos não cadastrados não é Publicação: não é guardado nem mostrado. Uma Publicação nunca altera o `StatusProcesso`. _Evitar_: comunicação (nome usado pela API do DJEN), intimação (é só um dos tipos), notificação, andamento.

**Tipo da Publicação**: Intimação, Citação, Edital, Pauta de julgamento, Lista de distribuição ou Ata de sessão. Todos entram no sistema.

**Data de disponibilização**: dia em que o DJEN disponibilizou a Publicação. É a única data que o DJEN informa; **não** é a data de publicação para contagem de prazo, que a norma do CNJ coloca no dia útil seguinte. _Evitar_: data da publicação.

**Lida**: Publicação que **um usuário** já abriu. É individual: a leitura de um não vale para os outros.

**Tratada**: Publicação da qual **o Escritório** já cuidou, sem nada a fazer. Vale para todos do Escritório, registra quem marcou e quando, aceita uma nota e pode ser desfeita. Pode ser marcada por qualquer **Vínculo**. _Evitar_: resolvida, concluída, arquivada.

**Pendente**: Publicação que ainda não é Tratada, tenha sido Lida ou não.

**Publicação cancelada**: Publicação que o tribunal cancelou depois de disponibilizar. Continua visível, com o motivo e o teor original, e volta a ser Pendente, e não Lida para todos, se já estava no sistema. A que já chega cancelada entra Tratada e não gera Movimentação.

**Histórico**: Publicações de mais de 30 dias trazidas quando um Processo é cadastrado ou recebe seu número CNJ. Chegam já Tratadas, não contam como não lidas e não geram Movimentação.

Quando o número CNJ de um Processo é trocado, as Publicações do número antigo pertencem a outro caso e são removidas, com suas Movimentações do DJEN. Quando o Processo é excluído, saem com ele todas as suas Publicações e Movimentações, inclusive as digitadas.

**Busca diária**: a busca automática de Publicações pelas OABs de um advogado, uma vez por dia, na **Hora da busca** dele. _Evitar_: sincronização, atualização automática.

**Hora da busca**: hora do dia, de 03:00 a 23:59 (America/Sao_Paulo), em que começa a **Busca diária** de **um advogado**. É da pessoa, e não do Escritório nem da OAB: vale para todas as suas OABs em todos os seus Escritórios. Só ele a altera; quem nunca a escolheu tem 05:00. Alterá-la nunca deixa o dia sem busca: se a de hoje ainda não foi feita e a hora nova já passou, ela é feita no momento da alteração; se já foi feita, a hora nova vale a partir de amanhã. _Evitar_: horário do Escritório, agendamento.

**Busca extra**: busca automática única, feita quando a alteração da **Hora da busca** deixaria mais de 24 horas entre duas buscas. É feita às 05:00 anteriores à primeira busca na hora nova ou, se elas já passaram e a busca de hoje ainda não foi feita, no momento da alteração. Acontece uma só vez, antes de a hora nova começar a valer; depois volta a haver só a **Busca diária**.

**Buscar agora**: busca que um advogado pede na tela, só pelas suas OABs. Não substitui a **Busca diária**.

**Movimentação do DJEN**: `MovimentoProcessual` criado automaticamente por uma Publicação que não é Histórico, uma para cada Publicação, de qualquer tipo. Conta como Movimentação para a regra de **Processo parado**.

### 6.3 Modelo detalhado — namespace `Clientes`

```mermaid
classDiagram
    direction TB

    namespace Clientes {
        class CadastroCliente <<AggregateRoot>> {
            +clienteId: UUID
            +escritorioId: UUID
            +nomeCompleto: String <2..100>
            +cpf: Cpf
            +telefone: String <8..20> [0..1]
            +email: String <5..120> [0..1]
            +endereco: Endereco
            +estadoCivilId: UUID
            +status: StatusCliente
            +observacao: String <2..2000> [0..1]
            +createdAt: DateTime
            +updatedAt: DateTime
        }
        class Endereco <<ValueObject>> {
            +logradouro: String <3..200>
            +numero: String <1..10>
            +complemento: String <1..100> [0..1]
            +bairro: String <2..100>
            +cidade: String <2..100>
            +uf: UF
            +cep: String <8..9>
        }
        class Cpf <<ValueObject>>
        class Cnpj <<ValueObject>>
    }

    namespace Enumerações {
        class EstadoCivil <<enumeration>> {
            SOLTEIRO
            CASADO
            DIVORCIADO
            VIUVO
            SEPARADO_JUDICIALMENTE
        }

        class StatusCliente <<enumeration>> {
            ATIVO
            INATIVO
            BLOQUEADO
        }

        class UF <<enumeration>> {
            AC
            AL
            AM
            AP
            BA
            CE
            DF
            ES
            GO
            MA
            MG
            MS
            MT
            PA
            PB
            PE
            PI
            PR
            RJ
            RN
            RO
            RR
            RS
            SC
            SP
            SE
            TO
        }
    }

    %% Composição interna ao agregado
    CadastroCliente "1" *-- "1" Endereco

    %% Associações externas (referência por ID)
    CadastroCliente --> Cpf
    CadastroCliente --> Cnpj
    CadastroCliente --> Endereco
    CadastroCliente --> EstadoCivil

    %% Associações com outros agregados
    CadastroCliente --> Escritorio : escritorioId
    CadastroCliente --> User : userId (via vinculo)
    CadastroCliente --> User : associado via vínculo (advogado/assistente)
```

#### 6.3.1 Descrição dos atributos — `CadastroCliente`

| Atributo | Tipo | Mult. | Range | Descrição |
|---|---|---|---|---|
| `clienteId` | UUID | 1 | — | Identificador da raiz do agregado. |
| `escritorioId` | UUID | 1 | — | Referência ao escritório (tenant). Obrigatório. |
| `nomeCompleto` | String | 1 | 2..100 | Nome completo da parte física ou razão social. |
| `cpf` | Cpf | 1 | — | CPF criptografado (AES-256). Obrigatório para pessoa física. |
| `telefone` | String | 0..1 | 8..20 | Telefone de contato. |
| `email` | String | 0..1 | 5..120 | E-mail para notificações. |
| `endereco` | Endereco | 1 | — | Endereço completo. Obrigatório. |
| `estadoCivilId` | UUID | 1 | — | Referência à `EstadoCivil`. Obrigatório para pessoa física. |
| `status` | StatusCliente | 1 | — | Estado do cadastro. |
| `observacao` | String | 0..1 | 2..2000 | Observação interna; pode conter dados sensíveis. |
| `createdAt` | DateTime | 1 | — | Timestamp de criação. |
| `updatedAt` | DateTime | 1 | — | Timestamp de atualização. |

#### 6.3.2 Descrição dos atributos — `Endereco`

| Atributo | Tipo | Mult. | Range | Descrição |
|---|---|---|---|---|
| `logradouro` | String | 1 | 3..200 | Nome da rua/avenida. |
| `numero` | String | 1 | 1..10 | Número do endereço. |
| `complemento` | String | 0..1 | 1..100 | Complemento (apt, apto, etc.). |
| `bairro` | String | 1 | 2..100 | Bairro ou localidade. |
| `cidade` | String | 1 | 2..100 | Cidade do endereço. |
| `uf` | UF | 1 | — | Unidade da federação (UF). Obrigatório. |
| `cep` | String | 1 | 8..9 | Código postal (8 ou 9 dígitos). Obrigatório. |

#### 6.3.3 Descrição dos atributos — `Cpf` e `Cnpj` (Value Objects)

| Valor Object | Tipo | Mult. | Range | Descrição |
|---|---|---|---|---|
| `Cpf` | Value Object | 1 | — | CPF criptografado com AES-256 (ADR-0009). Formato: "enc:v1:<base64(nonce || ciphertext+tag)>". |
| `Cnpj` | Value Object | 1 | — | CNPJ criptografado com AES-256 (ADR-0009). Formato: "enc:v1:<base64(nonce || ciphertext+tag)>". |

#### 6.3.4 Descrição dos atributos — `Oab` (Value Object)

| Atributo | Tipo | Mult. | Range | Descrição |
|---|---|---|---|---|
| `oab_numero` | String | 0..1 | 1..20 | Número da inscrição na OAB. |
| `oab_uf` | String | 0..1 | 1..2 | Unidade federativa (UF) da inscrição. |

#### 6.3.5 Descrição dos atributos — `StatusCliente`

| Atributo | Tipo | Mult. | Range | Descrição |
|---|---|---|---|---|
| `status` | StatusCliente | 1 | — | Estado do cadastro. `ATIVO` por padrão. |

#### 6.3.6 Descrição dos atributos — `EstadoCivil`

| Atributo | Tipo | Mult. | Range | Descrição |
|---|---|---|---|---|
| `estadoCivil` | EstadoCivil | 1 | — | Estado civil da pessoa física. Obrigatório. |


## 7. Segurança, LGPD e Auditoria

- **CPF/CNPJ** são armazenados **criptografados** (AES-256 na aplicação, ADR-0009) e **nunca retornados em texto puro** para `assistente`.
- **Auditoria LGPD**: a tabela `logs_acesso` registra operação (leitura, escrita, exclusão), usuário, tabela, registro e timestamp para todos os acessos a dados sensíveis (clientes, reclamados, processos com observação).
- **Oab** é informação pública e fica em texto claro.
- **Exceção do teor das Publicações**: o teor de uma **Publicação** já é público no DJEN; fica sem cifra e é mostrado como publicado a qualquer Vínculo, mesmo que contenha CPF ou CNPJ (ADR-0017).
- **Middleware LGPD**: registra leitura/escrita a CPF/CNPJ com hora, IP, userId e role.
- **Pseudonimização**: em ambientes de teste, CPF é substituído por valor fictício (ex.: `***.***.***-XX`).
- **Formato de campo frontend**: os componentes de campo com máscara (`CpfField`, `CnpjField`, etc.) armazenam o valor já formatado (ex.: `000.000.000-00` para CPF, `00.000.000/0000-00` para CNPJ). Isso garante consistência com o contrato de API do backend, que espera valores formatados. A validação de check digit (módulo 11) ocorre no frontend antes do submit, espelhando as regras de negócio. Em ambientes de teste, valores fictícios seguem o mesmo formato (ex.: `***.***.***-XX` ou `000.000.000-00`).
- **Restrição de persona**: apenas `advogado` e `admin` podem criar/alterar `valorCausa`; `assistente` só consulta.

## 8. Raízes recomendadas

- **Escritório** — entidade raiz do agrupamento de domínio.
- **CadastroCliente** — entidade cadastral raiz (pessoa física).
- **Reclamado** — entidade cadastral raiz (pessoa física ou jurídica).
- **Processo** — entidade raiz do ciclo de vida do processo.
- **MovimentoProcessual** — entidade interna (0..* dentro de Processo).

Entidades subordinadas: `MovimentoProcessual`, `Cpf`, `Cnpj`, `Observacao`, `NumeroProcesso`, `ValorCausa`, `Area`, `Rito`, `EstadoCivil`, `UF`.

## 9. Questões em aberto

- **Escritório “Escritório Principal”** — será criado automaticamente no primeiro `create-admin` e associado a todos os registros existentes na migration (Q19).
- **Como o backend sabe o "escritório ativo"?** — pelo parâmetro de query `escritorio_id`, conferido com os Vínculos do usuário a cada requisição; sem o parâmetro, vale o Vínculo mais antigo (emenda de 2026-12-17 ao ADR-0008).
- **`logs_acesso` ganha `escritorioId`?** — Sim; guarda o Escritório ativo da requisição. Nulo em operações globais de admin (criar escritório, gerenciar usuários) (Q17), em requisições de quem não tem Vínculo e nas recusadas pelo `escritorio_id` (o id recusado não é registrado; ADR-0008, emenda de 2026-12-17).
- **Admin vê quais escritórios?** — Apenas os que administra: é o Responsável ou tem Vínculo neles (Q18-a; ADR-0008, emenda de 2026-12-28); não vê escritórios de outros admins.
- **RBAC por escritório** — será implementado via middleware FastAPI com `require_vinculo(escritorio_id, role)` (Q16-a).
- **Como o admin-advogado se autovincula?** — via endpoint `/vinculos` com OAB preenchida; sem OAB, criação falha.

(End of file - total 529 lines)