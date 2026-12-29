# Padrões Técnicos — Frontend (UI/UX + Fluxos)

> **Referência apenas de padrões, NÃO definidores de entidades.** Todas as informações sobre campos, estrutura de entidades e regras de domínio estão em `judis-advocacia/GLOSSARY.md`. Neste documento, existem apenas padrões de UI/UX (formulários, navegacão, acessibilidade). Nunca ultrapasse os limites do glossário para definições de modelos.

Referencia: `GLOSSARY.md`, `AGENTS.md` (ADR-0001), `.claude/skills/baseline-ui`, `.claude/skills/react-patterns`.

---

## 1. Escopo e Objetivo

Documento de referencia para agentes que constroem a interface do sistema `JudisJMD` / `direito-projeto`. Nao e design system completo — e um guia de padroes aplicaveis ao dominio juridico.

---

## 1.1 Convenção de Idioma: Código vs Domínio

Referencia: `docs/backend-patterns.md` (§2.1), `AGENTS.md`.

O código técnico (funções, componentes, módulos) é escrito em **inglês**; nomes de domínio permanecem em **português** (`GLOSSARY.md`).

| Tipo | Regra | Exemplo |
|------|-------|---------|
| Componentes / funções / props | Inglês | `ClientForm`, `ClaimForm`, `ProcessCard`, `LoginForm`, `useProcessData()` |
| Rotulos de UI / textos ao usuário | Português (domínio) | `"CPF do Cliente"`, `"Estado Civil"`, `"Valor da Causa"`, `"Observações"` |
| Nome de arquivo (componente) | Inglês técnico | `ClientForm.tsx`, `ProcessDetail.tsx` |
| Nome de arquivo (documento) | Português / inglês conforme contexto | `frontend-patterns.md` (doc técnico) |
| Variáveis de estado / props do domínio | Português (termos do glossário) | `cliente`, `reclamado`, `processo`, `id_area`, `estado_civil` |
| Comentários no componente | Português para regras de domínio; inglês para lógica técnica | `// Cliente sempre PF per ADR-0001` vs `// Memoize render only when props change` |

---

## 2. Referência única de entidades e campos (NÃO DUPLICAR)

> **REGRA PARA AGENTES:** Todas as informações sobre entidades (`Cliente`, `Reclamado`, `Processo`, etc.), seus campos, enums (`EstadoCivil`, `Area`, `Rito`, `StatusProcesso`, etc.), value objects (`Cpf`, `ValorCausa`, etc.) e invariantes de domínio estão **apenas** em `judis-advocacia/GLOSSARY.md`. Este documento (frontend-patterns.md) é guia de padrões de UI/UX — **não contém definição de campos nem regras de negócio**.
>
> Quando precisar de qualquer campo, atributo, regra de obrigatoriedade, enumeração ou estrutura de entidade, **consulte apenas `judis-advocacia/GLOSSARY.md`**. Não insira informações de definição de entidades neste arquivo nem em nenhum outro documento além do glossário.
>
> `GLOSSARY.md` é a fonte única de verdade para o modelo de domínio deste projeto (single-context, conforme `AGENTS.md`).

---

## 2.5 Accessibility Standard (axe / WCAG)

Referencia: `baseline-ui`, `react-patterns` (accessibility-first), `tdd`.

- **Teste automatizado**: usar `axe-core` com `React Testing Library` (`@testing-library/react`); incluir `expect(screen.getByRole('button', {name: /Cadastrar Cliente/i})).toBeInTheDocument()`.
- **Padrao de query**: preferir `getByRole`, `getByLabelText` sobre `getByText` para acessibilidade.
- **Contraste**: minimo `4.5:1` para texto normal, `3:1` para texto grande; verificar com `axe` no CI.
- **Teclado**: todos os componentes interativos (`NovoClienteModal`, `LoginForm`) devem ser navegaveis por `Tab` e acionaveis por `Enter` / `Space`; foco visivel (`outline: 2px solid #005fcc`).
- **Labels**: todo input precisa `label` associado (`htmlFor`) ou `aria-label`; `CPF` e `Estado Civil` nao podem ser apenas placeholders.
- **Live regions**: mensagens de erro/sucesso devem usar `aria-live="polite"` para leitores de tela.

Referencias de comando:

```bash
# Exemplo de teste com axe
npm test -- --testNamePattern="accessibility"
# Ou diretamente
npx axe-core --tags wcag2a,section508
```

---

## 3.2 Responsive / Breakpoints (Mobile-First)

Referencia: `react-patterns`, `baseline-ui` (design tokens responsivo), `.claude/skills/react-best-practices`.

Regra: mobile-first — escrever CSS base para telas pequenas, depois aumentar com media queries (`min-width`).

| Breakpoint | Nome | Regra de layout |
|------------|------|-----------------|
| `< 640px` | `sm` (mobile) | Layout single-column (`NovoClienteModal`: campos empilhados; `ProcessoCard`: titulo, valor, data — tudo vertical). Menu de navegacao vira `hamburger` ou `dropdown`. |
| `640px - 1024px` | `md` (tablet) | `ProcessoCard` usa grid 2 colunas; `NovoClienteModal` usa 2 colunas (nome | CPF/EstadoCivil). |
| `> 1024px` | `lg` (desktop) | `ProcessoCard` usa grid 3 colunas (numero | valor | data); `NovoReclamadoModal` usa layout lado a lado (tipo PF/PJ | campos condicionais). |

Padroes por componente:

- `ProcessoCard`: `< 768px` stack vertical (`flex-direction: column`); `> 768px` `flex-direction: row` com espaco entre.
- `NovoClienteModal`: `< 640px` single-column; `> 640px` 2-colunas (`nome` ocupa 60%, `CPF` e `EstadoCivil` 40%).
- `LoginForm`: sempre centralizado, largura max `400px`, single-column.
- `ProcessoDetalhe`: `< 768px` tabs viram `accordion`; `> 768px` tabs horizontais.

Referencia de implementacao (React / CSS):

```css
/* Referencia de breakpoint (nao implementacao completa) */
.card-container {
  display: grid;
  grid-template-columns: 1fr; /* mobile first */
}
@media (min-width: 768px) {
  .card-container { grid-template-columns: repeat(2, 1fr); }
}
@media (min-width: 1024px) {
  .card-container { grid-template-columns: repeat(3, 1fr); }
}
```

Nota: `.claude/skills/react-patterns` trata Server/Client Components; nao trata responsividade diretamente — esta secao supre essa lacuna.

---

## 3. Design Tokens e Padroes Visuais

Baseado em `baseline-ui`; nao inventar paleta nova sem decisao de ADR.

- **Cores**: neutro juridico (cinza-escuro, branco, azul-escuro para acao primaria). Evitar cores vibrantes (associadas a geral, nao a advocacia).
- **Fontes**: sans-serif legivel (Inter / system-ui); tamanho base 16px; escala tipografica consistente.
- **Espacamento**: 8px grid (padding/margin). Componentes com bordas sutis, sombra leve ou nenhuma (formalidade).
- **Acessibilidade**: contraste minimo 4.5:1; teclado navegavel; rotulos `aria-label` para todos os campos sensiveis.

---

## 4. Componentes de UI (mapeados ao dominio)

### 4.1 Formulario de Cliente (PF obrigatorio) — campos conforme `GLOSSARY.md`

```tsx
// Componente: NovoClienteModal
// Regra: Cliente = sempre PF per ADR-0001 (consultar GLOSSARY.md)
// Campos: consultar GLOSSARY.md §4.2 — CadastroCliente (nome, cpf, estadoCivil, endereco, observacao, etc.)
// Nenhum campo CNPJ — regra no glossário
```

- **CPF**: input com mascara `000.000.000-00`; validacao de digito verificador; label com informacao LGPD.
- **EstadoCivil**: select (Solteiro, Casado, Divorciado, Viuvio, etc.) — termos do glossario.
- **Observacoes**: textarea; se conter dados sensiveis, mostrar badge "Dados sensiveis — LGPD".

### 4.2 Formulario de Reclamado (PF ou PJ) — campos conforme `GLOSSARY.md`

```tsx
// Componente: NovoReclamadoModal
// Regra: Reclamado pode ser PF (Cpf) ou PJ (CNPJ) — consultar GLOSSARY.md §2.2, §4.2
// Campos: consultar GLOSSARY.md (nome, cpf/cnpj, tipo PF/PJ, observacoes, etc.)
```

- **Tipo**: `PF` ou `PJ`; muda o campo de identificacao.
- **Validador**: CPF valida com digito; CNPJ valida com digito.

### 4.3 Tela de Processo (detalhe) — campos conforme `GLOSSARY.md`

```tsx
// Componente: ProcessoDetalhe
// Campos: consultar GLOSSARY.md §4.1 (processoId, numeroProcesso, dataAutuacao, valorCausa,
//         idArea, idRito, idCliente, idReclamado, status, observacao, etc.)
```

- `ValorCausa`: input com mascara monetaria (ex.: `R$ 10.000,00`).
- `Observacoes`: se contiver dados sensiveis, mostrar alerta de privacidade.

---

### 4.4 State Management Decision Tree (useState / useContext / Store)

Referencia: `react-patterns` (State Location Decision Tree).

| Contexto | Recomendacao | Razao |
|----------|--------------|-------|
| **Formulário local** (NovoClienteModal, NovoReclamadoModal) | `useState` / `useForm` (React Hook Form) | Dados locais; nao compartilhados com outros componentes. |
| **Autenticacao / Role** (quem pode ver/editar) | `useContext` (`AuthContext`) | Compartilhado entre rotas (`/clientes`, `/processos`); baixa frequencia de mudanca. |
| **Processo detalhado + edição simultanea** (multi-user concurrent) | `useState` local no componente + sincronizacao via `SWR` / `TanStack Query` se servidor externo; nao usar `useContext` para dados de alta frequencia (evita re-render cascata). | `Processo` pode ser editado por advogados; se alta frequencia, contexto causaria re-renderes desnecessarios na arvore. |
| **Estado global da aplicacao** (lista de processos, filtros) | Se apenas uma origem de verdade (ex.: `ProcessoList` carregado uma vez): `useState` no componente pai + props. Se multusarios concorrentes: considerar `Zustand` / `Jotai` (apenas se `useContext` provar inadequado). | Evitar store externo sem necessidade (complexidade). |

Regra pratica para `Processo` + `Cliente`:

- `NovoClienteModal` → `useForm` (local).
- `ProcessoDetalhe` → `useState` para edicao local + `useEffect` para carregar do servidor; se outro usuario editar, usar `SWR` para revalidar, nao contexto.
- `Auth` / `Role` → `useContext` (compartilhado, baixa frequencia).

Nota: se o projeto crescer para `multi-context` (`GLOSSARY-MAP.md`), reavaliar store quando houver necessidade de sincronizacao entre `cliente`, `reclamado` e `processo` em tempo real.

---

## 5. Fluxos de Navegacao e Tela por Funcao

### 5.1 Estrutura de telas por papel (role-based layout)

| Funcao | Tela inicial | Navegacao principal | Componentes chave |
|--------|--------------|---------------------|-------------------|
| **Advogado / Usuario** | Dashboard com lista de `Processos` | Lista → Detalhe → Edicao (Cliente/Reclamado) | `ProcessoCard`, `ProcessoDetalhe`, `NovoClienteModal` |
| **Atendente / Cadastro** | Lista de `Clientes` | Lista → Cadastro Cliente → Cadastro Reclamado → Associacao a Processo | `NovoClienteModal`, `NovoReclamadoModal`, `AssociarReclamado` |
| **Admin / Gestor** | Relatorio / Estatisticas por `Area` e `Rito` | Dashboard → Filtros → Exportacao | `AreaFilter`, `RitoFilter`, `Relatorio` |

### 5.2 Fluxo de Login, Logout e Esqueci a Senha

```tsx
// Flow: Login → Dashboard (redirecionado por role) → Logout (limpa session, volta para Login)
// Recuperacao: Login → "Esqueci a senha" → Email → Link de reset (expira em 1h, LGPD: nao expor CPF no email)
```

- **Login**: campos `email` + `senha`; botao "Entrar"; link "Esqueci a senha".
- **Esqueci a senha**: apenas email; mensagem de confirmacao generica (nao confirmar existencia de conta).
- **Logout**: botao visivel; acao limpa storage / cookie de sessao.
- **Sessao / Token — Proibicao LGPD**: nao salvar `JWT`, `access_token` nem dados sensiveis (`CPF`, `RG`) em `localStorage`, `sessionStorage` ou `IndexedDB`. Usar `httpOnly` cookie (`cookie: access_token=...; HttpOnly; Secure; SameSite=Strict`) gerenciado pelo servidor; `fetch` envia automaticamente via `credentials: 'include'`. Se `useContext` (`AuthContext`) precisa do papel (`role`), armazenar apenas `role` (string), nunca o token completo.
- **Bearer header**: se a API exige `Authorization: Bearer`, o frontend nao deve construir o header com token armazenado no JS — o cookie `httpOnly` e enviado pelo navegador; apenas o backend valida o JWT.

---

### 5.3 Fluxo de Acesso por Role

Referencia: `AGENTS.md` (gitflow), `GLOSSARY.md` (Cliente, Reclamado, Processo).

- **Advogado**: acesso total a `Processo` (ler, editar, criar), `Cliente` (ler/editar), `Reclamado` (ler/editar).
- **Atendente / Cadastro**: apenas cadastro (criar/ler `Cliente`, `Reclamado`); nao edita `Processo` sem autorizacao.
- **Admin / Gestor**: acesso a relatorios (`Area`, `Rito`, `ValorCausa`).

---

### 5.4 Loading / Error / Empty States

Referencia: `react-patterns`, `baseline-ui` (feedback patterns).

- **Skeleton / Loading**: ao carregar `ProcessoDetalhe` ou lista de processos, usar `Skeleton` (forma simplificada de `ProcessoCard`) enquanto `useQuery` / `SWR` carrega. Nao mostrar tela vazia.
- **ErrorBoundary**: envolver `ProcessoDetalhe` com `ErrorBoundary`; se falhar, mostrar mensagem generica ("Erro ao carregar processo") sem expor detalhes internos.
- **NotFound / Vazio**: se `Processo` com `IdProcesso` nao existe (404) ou lista retorna vazio, mostrar `NotFound` com acao de retorno (`"Voltar para lista de processos"`).
- **LGPD em erro**: se erro envolve dados sensiveis, mascarar `CPF` mesmo na mensagem de erro (`"CPF do Cliente nao encontrado"` — sem expor o valor).

---

## 6. Padroes de Formulario (LGPD + Dados Sensiveis)

- **Campos obrigatorios**: `required` + `aria-required="true"`.
- **Máscaras obrigatórias no frontend — CPF, CNPJ, Telefone e CEP**: os quatro campos abaixo DEVEM ter máscara de entrada (`input mask`) no frontend, e o valor submetido na API DEVE já estar no formato mascarado. Nunca enviar dígitos crus (ex.: `00000000000`) para a API — o backend rejeita com `422 Unprocessable Entity`. O objetivo da máscara é garantir que o valor enviado ao backend case exatamente com o regex que o backend valida.
  - **CPF**: máscara `000.000.000-00` — regex `^\d{3}\.\d{3}\.\d{3}-\d{2}$` (mesmo `CPF_REGEX` do backend: `apps/api/src/schemas/cliente.py` / `schemas/reclamado.py`).
  - **CNPJ** (quando Reclamado for pessoa jurídica): máscara `00.000.000/0000-00` — regex `^\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}$` (mesmo `CNPJ_REGEX` do backend: `apps/api/src/schemas/cliente.py` / `schemas/reclamado.py`).
  - **Telefone**: máscara `(99) 9999-9999` ou `(99) 99999-9999` (formato brasileiro, fixo ou celular) — regex de input `^\(\d{2}\) \d{4,5}-\d{4}$`. Nota: o backend hoje valida apenas `min_length=8` e `max_length=20` para `telefone` (`apps/api/src/schemas/cliente.py`); a máscara no frontend é obrigatória para garantir envio consistente e legível, com o regex acima como contrato de UI, mesmo sem regex no schema Pydantic ainda.
  - **CEP**: máscara `00000-000` — regex de input `^\d{5}-\d{3}$`. Nota: o backend hoje valida apenas `min_length=8` e `max_length=9` para `cep` (`EnderecoSchema` em `apps/api/src/schemas/endereco.py`, usado por Cliente e Reclamado); o formato mascarado (9 caracteres) satisfaz esse limite, e a máscara no frontend é obrigatória para envio consistente e legível, com o regex acima como contrato de UI.
- **Validação no input**: os campos acima DEVEM recusar (ou normalizar na `onChange`/`onBlur` antes de submeter) qualquer valor que não case com o regex — o backend é a última barreira (`422`), não o único ponto de controle; o frontend também valida.
- **Mensagens de erro**: usar termos do glossario (ex.: "CPF do Cliente e obrigatorio" nao "Campo CPF invalid."). Quando o backend devolver `422`, o erro de campo `detail` DEVE ser superfície de UI também (ex.: exibir `"CPF fora do pattern ^\\d{3}\\.\\d{3}\\.\\d{3}-\\d{2}$"`), nunca apenas um `"Erro na API (422)."` genérico.
- **Mask obrigatória aplica-se a todos os lugares**: formulários (`NovoClienteModal`, `NovoReclamadoModal`), filtros, buscas e exibição de telefone/CPF/CNPJ/CEP em telas de detalhe (nunca exibir valor não mascarado para CPF/CNPJ).
- **Detalhe da API (contrato)**: o cliente HTTP (`apiFetch`/`lib/api.ts`) DEVE preservar o `body` do erro (`ApiError.body`) para que o componente possa ler o `detail` e exibir a mensagem exata do campo inválido; o laconismo `"Erro na API (<status>)."` é insuficiente para bugs de validação como este.
- **Confirmacoes**: ao salvar `Cliente`, confirmar que `EstadoCivil` e `CPF` foram preenchidos (ADR-0001).

---

## 6.5 Design Tokens (Referencia a arquivo concreto)

Referencia: `.claude/skills/baseline-ui`, `baseline-ui` (design tokens, composição acessível).

- **Arquivo de referência**: o bloco `:root` de `apps/web/src/index.css` é a fonte única de cores e raios (emenda ADR-0011). `apps/web/tailwind.config.js` apenas mapeia os nomes do tema para essas variáveis. Lista de nomes em `docs/ui/apple-design.md` §2.
- **Regras**: nao criar novos tokens de cor sem decisao de arquitetura (ADR). Usar apenas tokens definidos neste arquivo.
- **Aplicação**: componentes e telas usam os nomes do tema Tailwind (`bg-primary`, `text-on-primary`, `border-border`, `rounded-md`), nunca hex, classes da paleta crua (`zinc-*`, `rose-*`, `white`…) nem classes arbitrárias `[var(--…)]`.
- **Nota de decisão**: tema escuro, se vier, sobrescreve as mesmas variáveis em um seletor `.dark`; exige ADR futuro.

---

## 7. Referencias de Pattern (skills)

- Comentarios de componente devem apontar para `react-patterns` (hooks discipline, Server/Client boundaries).
- Testes de componente: `React Testing Library`; cobrir fluxo de cadastro de Cliente com CPF valido + CPF invalido.
- **Nao `assert True` vazio**: cada teste deve validar comportamento real (`toBeInTheDocument`, `toHaveTextContent`, `getByRole`); `expect(...).toBe(true)` sem verificação e falha.
- Design tokens: consultar `baseline-ui`; nao criar nova paleta sem ADR.

---

## 8. Out of Scope

- Design system completo (tokens globais, tema escuro/claro nao definido, nao usar sem ADR).
- Implementacao real de componentes (este doc e referencia, nao codigo).
- Mobile-native (isto e web React 18/19, nao React Native).
- **Nao e spec formal para `/implement-spec`**: este documento e referencia de padroes. Para implementacao baseada em spec, usar `/to-spec` + `/to-tickets` derivando deste e do `GLOSSARY.md` (mesma regra do `docs/backend-patterns.md`).

---

*Escrito com assistencia de `/grill-with-docs`, `/writing-for-agents`, alinhado a `GLOSSARY.md` e `ADR-0001`. Atualizar quando `GLOSSARY.md` ou ADRs mudarem.*

> **Nota:** A UI do frontend agora segue o **Apple Design System**. Consulte a documentação completa em `docs/ui/apple-design.md` para padrões, tokens e exemplos de componentes reutilizáveis em `src/ui/`.

---

## 9. Data layer (react-query v5, RHF)

Convenções para a camada de dados do frontend (spec §2.4 / ADR-0009):

- **Wrapper único**: toda chamada HTTP passa por `apiFetch<T>(path, init)` em `src/lib/api.ts`. Proibido `fetch` direto em componentes/hooks.
- **Credenciais**: `credentials: 'include'` sempre (cookie HttpOnly, ADR-0006). Token nunca em localStorage.
- **Erros tipados**: respostas não-ok lançam `ApiError` com `status` + `body` parseado. 401 limpa auth storage e redireciona para `/login`.
- **DTOs**: tipos e enums compartilhados em `src/types/api.ts` (espelham os `*_to_dict` do backend; ids com o nome da entidade, ex. `cliente_id`). Respostas seguem `{ status, ... }`. Tipos usados por uma só tela ficam no `features/<domínio>/` dela.
- **react-query v5** (consolidação em F9): queries por recurso (`['processos']`, `['processo', id]`, `['movimentos', id]`); `queryFn` = `apiFetch`; mutações invalidam as chaves afetadas; sem fetch manual em `useEffect` para dados de servidor. **QueryClient compartilhado** em `src/lib/queryClient.ts` (`staleTime: 0`, `retry: false` em queries e mutations); **sem persistência de cache** (LGPD — dados sensíveis só em memória); React Query Devtools apenas em `DEV`.
- **React Hook Form**: formulários de cadastro/edição usam RHF + validação declarativa; sem `useState` por campo; erros exibidos via `formState.errors` com `role="alert"`/`aria-describedby`. Migrados para RHF: `NovoClienteModal` e `NovoReclamadoModal` (F3); demais formulários devem seguir o mesmo padrão.
- **Tailwind / PostCSS**: `tailwind.config.js` + `postcss.config.js` presentes em `apps/web/` (ESM, F1); `src/index.css` com `@tailwind base/components/utilities`; import de `./index.css` em `src/main.tsx`. Não usar CSS-in-JS ad-hoc; utilitários Tailwind + tokens do §6.5.
- **Pastas (emenda ADR-0011)**: `src/ui/` (blocos compartilhados, sem conhecimento de domínio), `src/fields/` (campos de formulário e máscaras), `src/layout/` (Sidebar, página com abas `TabbedPage`, guardas de rota, WelcomePage), `src/features/<domínio>/` (`clientes`, `reclamados`, `processos`, `movimentos`, `publicacoes`, `admin`, `auth`, `dashboard`: telas, formulários, mapeamentos de status e testes). Código transversal em `src/lib/`, `src/hooks/`, `src/contexts/`, `src/types/`. Testes ao lado do arquivo (`X.test.tsx`); setup do vitest em `src/setupTests.ts`.
- **Rotas / Data-layer**: rotas declarativas em `src/App.tsx`, que importa as telas de `src/features/<domínio>/` (`/processos`, `/processos/:id`, `/admin/auditoria`, `/admin/usuarios`, `/login`…); NavBar por role (F8); camada de dados = `apiFetch` + react-query (sem fetch direto); 401 → redirect `/login` via `apiFetch`.
- **Testes**: mockar `fetch` via `vi.stubGlobal`/`vi.fn`; validar `credentials: 'include'`, parse JSON, `ApiError` em não-ok e redirect em 401 (ver `src/lib/api.test.ts`).
