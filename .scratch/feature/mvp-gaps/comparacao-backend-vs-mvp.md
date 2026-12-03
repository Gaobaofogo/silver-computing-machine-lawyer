# Comparação — Backend hoje vs. o que falta para o MVP

**Data:** 2026-11-14 (15:53−03:00)
**Referências de objetivo:** `.scratch/feature/mvp/mvp-goal.md` (critérios de aceite), `judis-advocacia/spec.md` (API), ADR-0001/0005/0006/0007/0008, GLOSSARY.md.
**Evidência:** verificação direta no código + suítes de 2026-11-14 15:51 —
backend **199 passed / 8 failed** (testes Reclamado com `escritorio_id` NOT NULL),
cobertura **74%** total (`database.py` 54%, `main.py` 70%) — exigido ≥ 80%;
frontend **28/28 RTL green** (critério pedia 17/17; excede).
**Veredito:** o ciclo central (login → cliente → processo → movimento → EM_ANDAMENTO) funciona, mas o backend **não atinge o critério de aceite do MVP** hoje: os 5 gaps bloqueantes estão nos clusters A–E abaixo, um spec por cluster em `issues/`.

---

## ✅ Implementado e verificado (alinhado)

| Capacidade | Evidência no código | Ref |
|---|---|---|
| Login JWT HS256 `{sub,nome,role,exp}`, bcrypt cost 12, cookie HttpOnly/Strict, exp 8h | `main.py:197-214`, `services/auth.py` | ADR-0006 ✔ |
| `POST /auth/login`, `GET /me`, `GET /health`, `/admin/logs_acesso` (admin-only) | `main.py:197,217,229,234` | ADR-0006/0007 ✔ |
| RBAC grosso: `require_role` nas rotas; assistente não exclui; PUT bloqueia `valor_causa` | `auth/dependencies.py:32-37`, `main.py:78,130,144-162` | ADR-0007 parcial ✔ |
| Máscara CPF/CNPJ para assistente; middleware LGPD loga metadados (sem CPF) | `utils/lgpd_mask.py`, `middleware/lgpd_audit.py`, `auth/dependencies.py:45-86` | ADR-0001/0006 ✔ |
| Domínio: Cliente PF (CPF/EstadoCivil/UF), Reclamado PF/PJ, Processo com VOs `NumeroProcesso`/`ValorCausa`, máquina de estados `transicionar_status`, `MovimentoProcessual` | `models/*`, `services/processo.py` | ADR-0001/0005 ✔ |
| Escritório/Vínculo (modelos, rotas admin `/escritorios`, `/vinculos`, validação OAB no vínculo advogado) | `models/escritorio.py`, `vinculo.py`, `main.py:257-321` | ADR-0008 (fundação) ✔ |
| CRUD clientes/reclamados/processos/movimentos navegável via curl | rotas em `main.py:59-194`; e2e verificado na sessão de 2026-11-14 | — ✔ |

## ❌ Faltando / em desacordo (com spec)

### Cluster A — Isolamento de tenant (ADR-0008) — `issues/01` — **o maior bloco**
- `require_vinculo` existe mas é **código morto**: usada só por `tests/test_require_vinculo.py`; nenhuma rota de negócio exige vínculo (`auth/dependencies.py:93`).
- **Escopo na URL não existe** — ADR-0008:"Escopo vai na URL (`/escritorios/{escritorioId}/...`)" e "`require_role` é substituído por `require_vinculo` nas rotas de processo, cliente e reclamado". Hoje `/clientes`, `/reclamados`, `/processos`, `/movimentos` são globais: qualquer autenticado lê/escreve dados de **qualquer** escritório.
- `POST /processos` **não tem `current_user`** (`main.py:138`) — `escritorio_id`/`id_escritorio` vem do payload (`schemas/processo.py:18`, `schemas/cliente.py:21`, `schemas/reclamado.py:22`), sem validar vínculo; nada deriva tenant do usuário.
- **Frontend tem zero referências a `escritorio`** (grep vazio) → cadastro via browser retorna 422 (verificado via curl). O browser nunca envia o campo exigido pelo schema.
- `logs_acesso.escritorio_id` só preenchido para paths `/escritorios|/vinculos` (heurística de prefixo, `auth/dependencies.py:66-74`); rotas de negócio gravam `NULL` — viola "nulo apenas em operações globais de admin".
- Leituras cross-tenant: `GET /escritorios/{id}` e `GET /vinculos/escritorio/{id}` exigem só `current_user` (`main.py:266,310`) — qualquer autenticado lê dados de qualquer escritório.
- O rodapé do ADR-0008 ("Implementação 2026-11-12 … escopo na URL; testes de integração cobrindo CRUD") **não corresponde ao código**.

### Cluster B — Critérios de aceite do MVP — `issues/02`
- **Seed automático não integrado**: compose não define `ADMIN_LOGIN`/`ADMIN_PASSWORD`; admin criado à mão. Critério 1 exige falhar se ausentes.
- **Cobertura 74% < 80%** (exigido).
- **8 testes falhando**: `test_api_reclamado_routes.py` (5) e `test_rotas_red.py` (3) — fixtures não acompanham `escritorio_id` NOT NULL.
- **Portas**: compose sobe web em 5173 e db host em 5433; o critério diz api 8000/web 8080/postgres 5432 (5432 do host ocupado por outro projeto → desvio documentado mas não refletido no critério).

### Cluster C — Contrato da spec API — `issues/03`
- **`GET /processos` (lista) ausente** — a spec pede `?area=&rito=&data_autuacao_de=&data_autuacao_ate=&id_reclamado=`; só existe `GET /processos/{id}`.
- **`GET /areas`, `GET /ritos`, `GET /estados_civis` ausentes** — catálogos globais (ADR-0008 §4); hoje enums Python e a UI hardcode.
- **CPF/CNPJ sem criptografia em repouso** — spec: AES-256 via `pgcrypto`; colunas `String` plaintext. Sem decisão registrada sobre pgcrypto vs. criptografia na aplicação.

### Cluster D — Matriz RBAC / ciclo de vida do usuário — `issues/04`
- **Gestão de usuários inexistente**: matriz exige CRUD de usuários + desativar + reset senha + roles (admin-only). Nenhuma rota `/users`; `User` nem tem flag de ativo.
- **`POST /processos` aceita `valor_causa` de assistente** — PUT bloqueia (`main.py:152-158`), POST não. Helper `can_alter_valor_causa` existe mas é código morto (`services/processo_access.py`).
- **`POST /auth/logout` inexistente** — frontend chama e tolera a ausência; cookie não expira server-side.

### Cluster E — Higiene e segurança — `issues/05`
- `SECRET_KEY` com fallback **hardcoded inseguro** (`services/auth.py:8`) — ADR-0006 espera env obrigatório; sem fail-fast.
- `PUT /processos` compara `valor_causa` via `float(...)` — perda de precisão; deveria ser `Decimal`.
- **Contradição interna no ADR-0007**: matriz diz "Processo — excluir: advogado ✔"; nota §5 diz "delete de Processo exige administrador (somente)". Código segue a nota. Doc precisa ser reconciliado.
- Código morto: `processo_access.py` (helpers nunca usados pós-cluster D), placeholder `lgpd_audit` em `dependencies.py:40-42`.
- `POST /processos` não marca alteração de `valor_causa` como operação sensível no log (aceitável, mas registrável).

## Critério de aceite do MVP, ponto a ponto (2026-11-14)

| # | Critério (mvp-goal.md) | Estado |
|---|---|---|
| 1 | compose limpo sobe 3 containers; seed `ADMIN_LOGIN`/`ADMIN_PASSWORD` integrado | ❌ seed manual; portas 5433/5173 vs 5432/8080 |
| 2 | Login JWT + cookie + 8h | ✅ |
| 3 | Fluxo central navegável nas 3 personas (mesma sessão) | 🟡 curl ok; browser 422 (sem `escritorio_id`); assistente pode setar `valor_causa` via POST |
| 4 | Backend ≥ 80% cobertura; RTL 17/17 | ❌ 74%; ✅ 28/28; ❌ 8 testes falhando |
| 5 | Docs (Glossário + ADRs 0005/0006/0007 consistentes) | 🟡 Glossário ok; ADR-0007 autocontradição; ADR-0008 rodapé "implementado" falso |

## Tensão de escopo a resolver (decisão humana)
`mvp-goal.md:17` exclui "múltiplos tenants/escritórios" dos non-goals; o ADR-0008 (2026-11-11) decide Escritório como fronteira de tenant e manda migrar as rotas para `require_vinculo` + escopo na URL. Leitura coerente: **fundação de tenant entra no MVP** (LGPD), **UX multi-escritório não entra** (seletor só se >1 vínculo — na prática 1). Precisa de ratificação e emenda do `mvp-goal.md` para não haver dois "objetivos" divergentes.

## Decisões que travam as specs (pedir ao usuário)
1. **D1 — Modelo de escopo do tenant:** (a) derivar `escritorio_id` do vínculo do usuário logado com URLs flat (mudança mínima, corrige o 422, isola dados); ou (b) URLs escopadas `/escritorios/{id}/...` + seletor no frontend (literal ADR-0008). Impacto no spec 01.
2. **D2 — Criptografia em repouso:** pgcrypto no Postgres vs. AES-256 na aplicação vs. adiar com risco registrado (LGPD). Impacto no spec 03.
3. **D3 — `DELETE /processos`:** matriz ADR-0007 (advogado ✔) ou nota (admin-only)? Código segue a nota. Impacto no spec 05.
4. **D4 — Portas do compose:** alterar compose para web 8080 e expor 5432 (conflito com `marcenaria_db` do host exige renomear/parar o outro projeto) **ou** emendar o critério para 5433/5173 com justificativa. Impacto no spec 02.
5. **D5 — Escopo do MVP:** ratificar que a fundação de tenant (ADR-0008) está dentro do MVP e emendar `mvp-goal.md:17`. Impacto global.

## Ordem de implementação recomendada
1. **01** (destrava 3/422 e 8 testes quebrados junto com fixtures)
2. **02** (seed + cobertura + compose — critério de aceite)
3. **03** (contrato API)
4. **04** (ciclo RBAC completo)
5. **05** (higiene)
