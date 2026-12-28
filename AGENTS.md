# AGENTS.md — Direito Projeto

> Este arquivo orienta humanos e agentes de IA que trabalham no repositório
> `direito-projeto`. Ele define o domínio, o stack, as skills disponíveis, o
> fluxo de trabalho (gitflow), o rastreador de issues e as convenções de
> desenvolvimento assistido por IA.

---

## Domínio

O domínio do projeto segue o vocabulário definido em `judis-advocacia/GLOSSARY.md`:

- **Cliente**: parte autora do processo. Per ADR-0001: **sempre pessoa física** (`Cpf` obrigatório, `EstadoCivil` obrigatório, `CNPJ` removido do cadastro). `Reclamado` pode ser pessoa física (`Cpf`) ou pessoa jurídica (`CNPJ`).
- **Reclamado**: parte ré do processo (pessoa física ou jurídica).
- **Processo**: registro judicial com número, data de autuação, valor da causa, área, rito.
- **Área**: especialidade do direito do processo (ex.: Trabalhista, Cível, Previdenciário).
- **Rito**: procedimento processual aplicável (ex.: Ordinário, Sumário, Especial).
- **EstadoCivil**: estado civil do cliente (ex.: Solteiro, Casado, Divorciado).
- **Escritório**: entidade raiz do agrupamento de domínio; **fronteira de isolamento (tenant)** para processos, clientes, reclamados e movimentações. Cada Escritório tem exatamente um Admin Responsável e pode ter vários Admins que o administram: um Admin só o administra e enxerga seus dados se for o Responsável ou tiver Vínculo nele. Contém as "informações da empresa" (razão social, nome fantasia, CNPJ, endereço, telefone, e-mail e responsável). Catálogos de apoio (`Área`, `Rito`, `EstadoCivil`, `UF`) são globais e compartilhados entre escritórios. Ver ADR-0008.
- **Vínculo** (`VinculoEscritorio`): associação N:N entre `User` e `Escritório` que carrega o papel do usuário naquele escritório (`advogado` ou `assistente`). A unicidade é `userId + escritorioId`. O papel `admin` é permissão **global** e não aparece no Vínculo. Um mesmo usuário pode ter vínculos em vários escritórios; sem vínculo, o usuário não vê nenhum dado de escritório algum. A atuação como `advogado` exige `Oab` no `User`, verificada no momento da criação do vínculo.
- **Oab**: inscrição profissional de advogado na Ordem dos Advogados do Brasil (`numero` + `ufSeccional`). Dado pessoal do `User`, exigido para atuação como `advogado` (criação de vínculo `advogado` com qualquer Escritório, incluindo o Admin quando assume esse papel).
- **Dados Sensíveis**: informações protegidas pela LGPD (CPF, RG, CTPS, PIS/PASEP).
- **LGPD**: Lei Geral de Proteção de Dados (Lei nº 13.709/2018).

---

## Agent Skills

As skills ficam no repositório, em **`.claude/skills/`** (skills de projeto, carregadas automaticamente pelo Claude Code e versionadas com git). As skills de frontend/backend são pastas reais ali; as skills de `mattpocock/skills` são symlinks relativos para o submódulo `skills_repo/` (rode `git submodule update --init` após clonar). `~/.agents/skills` aponta para as mesmas pastas, para outros agentes. Os agentes do DSH devem consultá-las quando aplicável.

Skills com `disable-model-invocation: true` (a maioria das de `mattpocock/skills`, ex.: `to-spec`, `implement`, `grill-with-docs`, `triage`, `wayfinder`) só rodam quando o usuário as chama (`/to-spec`); o agente não as dispara sozinho.

### Matt Pocock / Skills (engenharia e produtividade)

Essas são as skills base, extraídas do repositório `mattpocock/skills`. Elas definem o fluxo de trabalho geral do agente:

- `ask-matt` — roteador que mapeia cada skill e como elas se relacionam.
- `setup-matt-pocock-skills` — configuração inicial do repositório (issue tracker, labels de triage, documentos de domínio).
- `grill-me` / `grill-with-docs` — entrevista implacável para afinar planos e decisões de domínio (gera `GLOSSARY.md` e ADRs).
- `grilling` — fundamento da entrevista por design tree.
- `domain-modeling` — construção ativa do modelo de domínio (glossário + ADR).
- `code-review` — revisão por padrões (standards) e especificação.
- `codebase-design` — vocabulário compartilhado para módulos profundos.
- `diagnosing-bugs` — loop de diagnóstico para bugs e regressões.
- `implement` / `implement-spec` — implementação baseada em spec ou tickets (usa `tdd` nos seams pré-acordados).
- `to-spec` — sintetiza a conversa atual em um spec publicado no issue tracker.
- `to-tickets` — quebra specs em tickets verticais com blocos.
- `wayfinder` — planejamento de grandes esforços como mapa de decisão tickets.
- `triage` — classificação de issues usando os labels canônicos.
- `tdd` — desenvolvimento guiado por testes.
- `prototype` — protótipo descartável para responder a perguntas de design.
- `research` — investigação contra fontes primárias, salva como Markdown.
- `retro` — retrospectiva de sessão.
- `writing-for-agents` — criação e edição de habilidades, AGENTS.md, CLAUDE.md.

### Frontend (React)

- `react-patterns` — padrões React 18/19 (hooks, Server/Client Components, Suspense, state trees, acessibilidade).
- `react-hook-form` — otimização de desempenho para React Hook Form (35 regras, 7 categorias).
- `react-router-framework-mode` — React Router framework mode (loaders, actions, rotas, navegação).
- `vercel-react-best-practices` — 70 regras de desempenho da Vercel (fetching, bundle, SSR, re-render).
- `baseline-ui` — padrões de UI base (design tokens, composição acessível).

### Backend / Infra

- `python-patterns` — padrões idiomáticos Python (PEP 8, legibilidade, composição).
- `docker-project-foundations` — Dockerização de projeto (Dockerfile, compose.yaml, .dockerignore).

> Ainda não instaladas (o download original falhou e só gravou "404: Not Found"): `fastapi`, `fastapi-python`, `python-type-safety`, `python-testing-patterns`, `docker-best-practices`.

### Domain docs

Single-context (um único `judis-advocacia/GLOSSARY.md` + `judis-advocacia/docs/adr/`; não há glossário na raiz). Veja `docs/agents/domain.md`.

### Specs & Tickets

Para o padrão de criação de specs e tickets via skills `to-spec` e `to-tickets`, veja **`docs/agents/specs-and-tickets.md`**. Specs ficam em `docs/specs/<slug>.md` e tickets locais em `.scratch/<feature-slug>/issues/<NN>-<slug>.md`.

---

## Issue Tracker

Issues e specs deste repositório vivem como **GitHub Issues** no repositório `Gaobaofogo/silver-computing-machine-lawyer`. Use a CLI `gh` para todas as operações.

- Criar issue: `gh issue create --title "..." --body "..."`
- Ver issue: `gh issue view <n>`
- Listar issues abertas: `gh issue list --state open`
- Aplicar/remover labels: `gh issue edit <n> --add-label "..."` / `--remove-label "..."`

O tracker usa os **labels de triagem** definidos abaixo.

### Triage labels (padrão)

Os cinco rótulos canônicos:

1. `needs-triage`
2. `needs-info`
3. `ready-for-agent`
4. `ready-for-human`
5. `wontfix`

Ao criar tickets via `to-tickets`, aplique `ready-for-agent` quando o ticket estiver pronto para implementação automática.

---

## Workflow (Gitflow)

Este repositório segue o padrão **gitflow**:

| Branch | Propósito |
|--------|-----------|
| `main` | Código em produção, estável |
| `develop` | Integração contínua; ponto de partida de features |
| `feature/*` | Desenvolvimento de funcionalidades (a partir de `develop`) |
| `release/*` | Preparação de lançamento (a partir de `develop`) |
| `hotfix/*` | Correção urgente em produção (a partir de `main`) |

Fluxo típico:

1. Crie `feature/nome-da-feature` a partir de `develop`.
2. Implemente a feature.
3. Abra Pull Request para `develop`.
4. Após revisão e aprovação, faça merge para `develop`.
5. Quando estiver pronto para lançar, crie `release/versao` a partir de `develop`.
6. Após testes de lançamento, faça merge para `main` e `develop`.
7. Tague o lançamento em `main`.

### Implementação em worktree (`/implement-spec` e `/implement`)

Ao rodar `/implement-spec` (spec inteira) ou `/implement` (um ou mais tickets), o agente **sempre** cria um branch novo e um git worktree novo antes de escrever código, e implementa só ali. Nunca implemente no checkout principal nem direto em `develop` ou `main`. Esta regra vale por cima do texto das skills (que vêm do submódulo `skills_repo/` e não conhecem o gitflow daqui).

Nomes, seguindo os branches já existentes:

| Situação | Branch | Criado a partir de | Worktree |
|----------|--------|--------------------|----------|
| `/implement-spec <spec>` (branch de integração) | `feature/<feature-slug>` | `develop` | `.worktrees/<feature-slug>` |
| Cada ticket dentro de `/implement-spec` (um subagente por ticket) | `ticket/<prefixo>-<NN>-<slug>` | `feature/<feature-slug>` | `.worktrees/ticket-<prefixo>-<NN>-<slug>` |
| Correções do `code-review` final | `ticket/<prefixo>-review-fixes` | `feature/<feature-slug>` | `.worktrees/ticket-<prefixo>-review-fixes` |
| `/implement <ticket>` de uma feature que já tem `feature/<feature-slug>` | `ticket/<prefixo>-<NN>-<slug>` | `feature/<feature-slug>` | `.worktrees/ticket-<prefixo>-<NN>-<slug>` |
| `/implement` de trabalho avulso (sem feature branch) | `feature/<slug>` | `develop` | `.worktrees/<slug>` |
| Correção urgente em produção | `hotfix/<slug>` | `main` | `.worktrees/hotfix-<slug>` |

- `<feature-slug>` é o slug do spec (`docs/specs/<feature-slug>.md`, `.scratch/<feature-slug>/`). `<prefixo>` são as iniciais do slug (ex.: `registrar-movimento-tipo-por-status` → `rmt`, `processos-filtro-por-nome` → `pfn`); `<NN>-<slug>` vem do arquivo do ticket.
- Crie branch e worktree num só comando, a partir da raiz do repositório: `git worktree add -b feature/<feature-slug> .worktrees/<feature-slug> develop`. Se o branch já existir (retomada), use `git worktree add .worktrees/<feature-slug> feature/<feature-slug>`. Use `git worktree add`, não a ferramenta `EnterWorktree`/worktrees automáticos em `.claude/worktrees/`, para que o nome siga a convenção acima.
- Todo o trabalho (edições, testes, commits) acontece dentro do worktree. O worktree não tem `.venv` nem `node_modules`: rode o backend com o venv do checkout principal (`PYTHONPATH=. ../../.venv/bin/pytest apps/api/tests -q` a partir da raiz do worktree) e rode `npm install` em `apps/web` do worktree antes dos testes de frontend.
- O merge de cada ticket volta para `feature/<feature-slug>` (`Merge ticket/... into feature/...`). O merge de `feature/<feature-slug>` em `develop` só acontece por PR ou quando o usuário pedir; o agente não faz push nem merge em `develop` por conta própria.
- Ao terminar, informe o branch e o caminho do worktree. Remova os worktrees de ticket já mergeados (`git worktree remove .worktrees/ticket-...`); mantenha o worktree da feature até o merge em `develop`.
- Depois que um branch (`feature/...`, `hotfix/...`, correção avulsa) é mergeado em `develop`, remova o worktree e o branch local, a partir da raiz do repositório: `git worktree remove .worktrees/<slug>` e `git branch -d <branch>`. Faça o mesmo com os branches `ticket/...` dessa feature. Use `-d` (não `-D`): ele recusa apagar um branch que não foi mergeado. Em seguida, pergunte ao usuário se quer apagar também os branches remotos correspondentes (listando cada um); só rode `git push origin --delete <branch>` depois que ele confirmar.

---

## Documentos de Domínio

- `judis-advocacia/GLOSSARY.md` — vocabulário do domínio.
- `judis-advocacia/docs/adr/` — ADRs.
- `judis-advocacia/estrutura-pastas.md` — estrutura de pastas (`apps/` + `wayfinder/`).

Não existe `GLOSSARY-MAP.md`; este é um repositório **single-context**. Se futuramente o projeto crescer para múltiplos contextos (ex.: contexto jurídico, contexto administrativo), crie `GLOSSARY-MAP.md` apontando para cada `GLOSSARY.md` específico.

## Subagentes

Subagentes são definidos em `.dsh/agents/` (YAML + `prompts/*.md`), versionados com o repo. Veja `docs/agents/subagents.md` para o contrato completo, gatilhos de uso e o procedimento de recriação a cada sessão (DSH 0.2.1-rc.5 não auto-carrega esses YAMLs; instâncias vivas são efêmeras).

- **Usar** `test-runner` para executar testes/lint/build e devolver diagnóstico conciso; `repo-explorer` para mapear rotas/models/schemas/dependências.
- **Nunca executar tarefas via subagente sem instrução explícita do usuário** — criar os agentes é diferente de atribuir tarefas.
- Ao delegar, o agente principal embute o conteúdo de `prompts/<nome>.md` no prompt da chamada e aplica os limites do YAML (`max_turns`, `tools`, formato de saída).

---

## Modelagem e Documentação

Para modelar um sistema com `templates/uml-template.md` (→ `modelos/<sistema>-uml.md`), use a skill `uml-template` (`.claude/skills/uml-template/SKILL.md`).

---

## Testes

Testes são escritos antes ou junto com a implementação (`tdd`). Categorias:

| Tipo | Ferramenta | Escopo |
|------|------------|--------|
| Unitário | pytest | Funções e módulos Python isolados |
| Integração | pytest | APIs FastAPI, banco de dados |
| Frontend | React Testing Library | Componentes React, formulários, roteamento |
| E2E (opcional) | — | Fluxo completo processo → consulta → acesso por role → log |

Cobertura mínima esperada: 80% nos módulos de domínio backend.

### Diretriz de Testes (Testing-First / TDD)

**Todas as features devem ser validadas por testes antes do código ser aceito.**

- **Antes de implementar**: a feature deve ter testes criados que definam o comportamento esperado (red-green-refactor).
- **Proibido `assert True` vazio**: testes devem validar comportamento real (status_code, json, valor, erro esperado); `assert True` sem verificação é considerado falha.
- **O código gerado só é considerado completo** quando os testes passam e validam o requisito.
- **Se o código for refatorado** (refatoração de estrutura, otimização, limpeza de código): os testes devem ser atualizados imediatamente para garantir que continuam refletindo o pleno funcionamento do sistema. Nenhuma refatoração pode ser considerada concluída sem a verificação dos testes correspondentes.
- **Em caso de falha de testes após refatoração**: reverta a alteração até que os testes estejam alinhados e passando novamente.

---

## Deploy

O desenvolvimento local usa **Docker Compose** para orquestrar FastAPI + PostgreSQL + (futuro) frontend React. Consulte `docker-project-foundations` para criar a estrutura inicial e `docker-best-practices` para boas práticas de imagens.

---

## Como usar este arquivo

- Humanos: leiam as seções relevantes antes de iniciar trabalho novo.
- Agentes DSH: consultem as skills listadas acima antes de gerar código ou specs; atualizem `GLOSSARY.md` e ADRs conforme decisões de domínio se consolidam.

---

*Este documento foi gerado a partir da entrevista `/grill-with-docs` e deve ser mantido sincronizado com o código e com as decisões de arquitetura do projeto.*