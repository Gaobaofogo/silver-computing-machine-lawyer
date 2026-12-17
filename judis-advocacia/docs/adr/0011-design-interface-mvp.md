# ADR-0011: Design de Interface — Dashboard Jurídico (MVP)

## Status
Accepted

## Context

- O frontend (React 18/19 + TypeScript) do JudisAdvocacia precisa de uma interface **profissional, moderna, funcional e mobile-first** que sirva desktop e celular.
- Até então não havia decisão formal sobre identidade visual, padrão de telas, navegação, formulários, estados de UI e acessibilidade.
- O domínio impõe restrições relevantes: dados sensíveis (LGPD), controle de acesso por papel (Admin / Advogado / Assistente) e **isolamento por Escritório (tenant)** — ver ADR-0007 e ADR-0008.
- Uma rodada de *grilling* (entrevista por design tree, skill `grilling`) consolidou 20 decisões em 5 rodadas. Este ADR registra o resultado.

## Decision

### 1. Identidade visual e tokens
- **Paleta**: azul marinho (`#1e3a5f`) como primária, cinza neutro e branco de fundo; verde = sucesso, vermelho = erro, âmbar = atenção. Transmite confiança e profissionalismo (domínio jurídico).
- **Tipografia**: fonte **Inter** com escala modular (`12 / 14 / 16 / 20 / 24 / 32 / 48`).
- **Dark mode**: **fora da v1**; design tokens preparados (CSS variables) para permitir ativação futura.

### 2. Stack de UI
- **Radix UI** (primitivas acessíveis) + **Tailwind CSS** + tokens próprios — sem bibliotecas opinativas (MUI/AntD).
- **Recharts** para os gráficos/indicadores do Dashboard.
- **React Router framework mode**: `loaders` para leitura, `actions` para criação/edição (sem client-side fetch concorrente).

### 3. Arquitetura de telas
- **Navegação**: sidebar fixa no desktop; **bottom nav** no mobile.
- **Telas**: Login, Dashboard, Processos, Clientes, Reclamados, Movimentações, Escritórios, Admin.
- **Padrão de telas por entidade**: lista por entidade + **modal/bottom-sheet** para criar/editar; **Processo** ganha **página de detalhe dedicada com abas** (Dados gerais, Partes, Movimentações, Histórico).
- **Formulários**: **wizard multi-etapas** para Processo (dados básicos → partes → movimentações); modal simples para as demais entidades.

### 4. Dashboard
- Cards de resumo (totais de processos, clientes, reclamados, movimentações).
- Lista de processos recentes/atualizados.
- Gráficos/indicadores (Recharts).
- **Fora**: atalhos de cadastro rápido.

### 5. Busca, filtros e relatórios
- Busca textual + **filtros com chips** (área, rito, status, período).
- Relatórios: exportação **PDF + CSV** (listas e detalhe do processo; movimentações em CSV).

### 6. Estados e acessibilidade
- **Skeletons** de carregamento, **empty states** ilustrados com CTA, **erros inline** nos campos + toast.
- **WCAG 2.2 AA**: contraste, navegação por teclado, foco visível, rótulos ARIA, leitores de tela.

## Consequences

### Positive
- Interface consistente e moderna, com linguagem visual coerente em desktop e mobile (mobile-first).
- Acessibilidade desde o início (componentes Radix + meta WCAG 2.2 AA).
- Base escalável: tokens + componentes reutilizáveis (DRY) e alinhamento com skills do repo (`baseline-ui`, `react-patterns`, `react-router-framework-mode`).
- Padrão previsível de tela por entidade, reduzindo decisões repetidas nos tickets.

### Negative
- Custo inicial de setup de tokens e componentes base.
- Curva de aprendizado para Radix/Tailwind na equipe.
- O wizard de Processo adiciona complexidade em relação a um formulário único.
- Ausência de dark mode na v1 pode frustrar expectativa de usuários.

## Implementation Plan

Tickets verticais (ordem sugerida, com blockers):

1. Definir design tokens (CSS vars + `tailwind.config`) e tipografia Inter.
2. Shell de navegação responsivo: sidebar desktop + bottom nav mobile.
3. Componentes base: `Button`, `Input`, `Card`, `Modal`/`BottomSheet`, `Tabs`, `Chip`, `Toast`, `Skeleton`, `EmptyState`.
4. Páginas de lista + busca/filtros (Processos, Clientes, Reclamados, Movimentações, Escritórios).
5. Página de detalhe do Processo com abas.
6. Wizard de Processo + formulários modais das demais entidades.
7. Dashboard (cards, lista recente, gráficos Recharts).
8. Relatórios PDF/CSV.
9. Acessibilidade (WCAG 2.2 AA) + testes RTL.
10. Migrar as telas e componentes existentes (`apps/web/src/components/*`) para o novo design system, sem perda de funcionalidade.

## Related
- ADR-0007: Matriz RBAC MVP
- ADR-0008: Escritório como fronteira de tenant
- ADR-0010: Componentes de campo com máscara
- `AGENTS.md` — stack, gitflow, skills e convenções
- Skills: `baseline-ui`, `react-patterns`, `react-router-framework-mode`, `grilling`
- Spec: `docs/specs/ui-design.md`

## Emenda (2026-12-08): o que foi efetivamente adotado

**Status:** Accepted. Ajusta as seções 2 e 3 ao código real.

- **Dados:** TanStack Query (`useQuery`/`useMutation`) é a única forma de buscar e alterar dados. O React Router continua no modo declarativo (`react-router-dom` 6), **sem loaders/actions**. Migrar exigiria reescrever todas as telas, com pouco ganho.
- **Radix UI** é usado apenas **dentro de `src/ui/`** (Dialog, AlertDialog, Tabs, Toast, Popover). As telas importam somente de `ui/`, nunca de `@radix-ui/*`.
- **Tokens:** as variáveis CSS em `index.css` são a fonte única; o `tailwind.config.js` referencia essas variáveis. A paleta azul-marinho deste ADR vale até o redesign. `appleTokens.ts` e `design-tokens.ts` foram descartados.
- **Feedback:** toasts não bloqueantes via `useToast()`, confirmação via `useConfirm()` (promise), `alert()`/`window.confirm` proibidos. Toda ação destrutiva passa por confirmação. O `Modal` não impõe rodapé; quem chama fornece os botões.
- **Listas:** `useEntityList` (filtros na URL, paginação) + `DataTable` (skeleton, vazio, erro). `ui/Badge` com tons genéricos; o mapeamento status → tom fica em cada domínio.
- **Detalhe do Processo:** recebe só o `id` e busca os próprios dados. Abas apenas com conteúdo existente (Dados gerais, Movimentações). Edição em Modal com react-hook-form.
- **Pastas:** `src/ui/`, `src/fields/`, `src/layout/`, `src/features/<domínio>/` (nomes do GLOSSARY), com os testes ao lado do código.
- **Pendentes da v1:** bottom nav mobile e wizard de Processo.

## Emenda (2026-12-17): telas unidas em páginas com abas

**Status:** Accepted. Ajusta a lista de telas da seção 3. Spec: `docs/specs/unificar-paginas.md`.

- **Telas da sidebar:** Dashboard, Processos, Partes e, para admins, Escritórios, Auditoria e Usuários. **Processos** tem as abas Processos e Movimentações; **Partes** tem as abas Clientes e Reclamados; **Usuários** passa a mostrar também os Vínculos do Escritório ativo. O item fica ativo nas duas abas e nas páginas de detalhe.
- **Uma rota por aba:** as abas mantêm os endereços `/processos`, `/movimentacoes`, `/clientes` e `/reclamados`. Não há endereço próprio para Partes nem parâmetro `?aba=`: as listas usam as mesmas chaves na URL (`page`, `cpf`), e caminhos separados impedem que o filtro de uma passe para a outra.
- **`layout/TabbedPage`** é a rota-mãe de cada par: título, abas (`ui/Tabs`) e a rota filha como painel. Não conhece o domínio; a tabela de rotas diz quais listas ficam juntas, e as pastas de `features/` não se importam por causa das abas. O título e o espaçamento externo são dela, não das listas.
- **Filtros lembrados:** a query string de cada aba fica em memória enquanto o usuário está na página, sem `novo` nem `escritorio_id`. Sair da página ou trocar de Escritório a esquece. Nunca vai para `localStorage` ou `sessionStorage`, porque pode ter nome ou CPF (LGPD). A URL sempre vence (ADR-0012).
- **Erros de renderização:** nas páginas com abas, o `RouteErrorBoundary` fica dentro do painel, e as abas continuam utilizáveis.
