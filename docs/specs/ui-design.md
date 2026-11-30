# Spec: Interface do Dashboard Jurídico (MVP)

## Problem Statement

The JudisAdvocacia application lacks a unified, professional and modern interface that integrates consultation of processes, registration of clients/defendants and management of procedural movements, with clear navigation between contexts and mobile-first support. There is no formal decision on visual identity, screen patterns, navigation structure, form behavior, state handling or accessibility — decisions that were consolidated through a `grilling` interview (skill `grilling`) across five rounds.

The domain already defines the key entities (Cliente, Processo, Reclamado, Área, Rito, EstadoCivil, Escritório — ADRs 0001–0010) and the tenant isolation boundary (ADR-0008). However, the UI does not reflect these decisions consistently.

## Solution

Implement a complete frontend design system and screen set following the decisions recorded in ADR-0011:

### 1. Stack e identidade visual
- **Radix UI** primitives + Tailwind CSS with design tokens (color, typography, breakpoints).
- Paleta: azul marinho `#1e3a5f` primário, cinza neutro, branco; verde/sucesso, vermelho/erro, âmbar/atenção.
- Fonte Inter escala modular (12/14/16/20/24/32/48).
- Dark mode fora da v1 (tokens preparados).

### 2. Navegação
- **Desktop**: sidebar fixa com links principais.
- **Mobile**: bottom navigation.
- Switch entre escritórios via selector no header (baseado em ADR-0007 / ADR-0008).

### 3. Padrão de telas por entidade
- **Login**: autenticação, redirecionamento conforme vínculo office.
- **Dashboard**: cards de resumo, lista processos recentes, gráficos Recharts.
- **Processos**: lista + página de detalhe com abas (dados, partes, movimentações, histórico); wizard multi-etapa para criar/editar.
- **Clientes**: lista + modal bottom-sheet para criar/editar.
- **Reclamados**: lista + modal bottom-sheet para criar/editar.
- **Movimentações**: lista + formulário modal para registrar nova movimentação.
- **Escritórios**: lista admin + CRUD.
- **Admin**: controle de usuários/vinculos, roles (advogado/assistente).

### 4. Estados de UI
- Skeletons para carregamento.
- Empty states ilustrados com chamada à ação (CTA).
- Erros inline nos campos + toast no topo.

### 5. Acessibilidade
- Meta **WCAG 2.2 AA**: contraste, navegação por teclado, foco visível, rótulos ARIA, suporte a leitores de tela.

### 6. Relatórios
- Exportação **PDF** (listas e detalhes de processo) e **CSV** (movimentações).
- Botão "Gerar relatório" na ação de lista.

## User Stories

1. **Como admin**, quero um dashboard que mostre resumo dos processos, clientes e reclamados do meu escritório, com gráficos de rápido olhar.
2. **Como advogado**, quero ver apenas os dados do escritório ao qual fui vinculado e atuar como advogado (com OAB válida).
3. **Como assistente**, quero consultar processos e movimentações, mas sem acessar campos sensíveis como valor da causa.
4. **Como usuário**, quero navegar entre desktop e mobile sem perder contexto — layout que se adapta fluidamente.
5. **Como usuário**, quero buscar processos por área, rito, status e período, com filtros que ficam visíveis como chips.
6. **Como admin**, quero gerar relatórios em PDF/CSV para exportar dados do sistema.
7. **Como usuário**, quero ver estados de carregamento óbvios (skeletons) e mensagens claras quando não houver dados (empty state).
8. **Como usuário**, quero que todas as telas existentes (login, listas, detalhes, cadastros e admin) sejam migradas para o novo design system, mantendo o comportamento atual.

## Implementation Decisions

- **Loaders/actions**: usar React Router framework mode (loaders para leitura, actions para mutações) — padrão do projeto (skill `react-router-framework-mode`).
- **Biblioteca de componentes**: Radix UI + Tailwind + tokens próprios (não MUI/Ant Design).
- **Gráficos**: Recharts para os indicadores do Dashboard.
- **Formulários**: wizard multi-etapas para Processo; modal simples para Cliente, Reclamado.
- **Dark mode**: não na v1; tokens preparados (CSS variables).
- **Acessibilidade**: WCAG 2.2 AA como meta; componentes Radix já atendem boa parte; testes manuais com leitor de tela.
- **Migração**: todas as telas e componentes já existentes em `apps/web/src/components/` devem ser migrados para o novo design system, sem perda de funcionalidade (ver ticket 10).

## Out of Scope (v1)

- Dark mode efetivo.
- Internacionalização / multilingual do UI.
- Integração com provedores de identidade externos.
- Relatórios avançados que agreguem dados across offices (futuro).
- Testes automatizados completos (serão definidos em tickets seguintes).

## Further Notes

- Este spec assume o backend já expõe as APIs necessárias (processos, clientes, reclamados, movimentações, escritórios, vínculos, roles) conforme o domínio JudisAdvocacia.
- O design segue os tokens e padrões do `baseline-ui` e das `react-patterns` documentados em `AGENTS.md`.
- Todos os componentes novos devem ser responsivos e atender WCAG 2.1 AA como piso mínimo; meta é WCAG 2.2 AA.
