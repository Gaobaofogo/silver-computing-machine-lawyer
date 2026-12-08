# 04: Ciclo RBAC completo — gestão de usuários, logout, ValorCausa no POST

**What to build:** as capacidades de admin da matriz ADR-0007 que hoje não existem, mais a violação de ValorCausa na criação de processo e o logout real.

**Status:** EPIC — **dividida em 2026-11-16** em sub-issues executáveis por um único comando TDD cada (a versão original não cabia em um ciclo TDD). Não implementar a partir deste arquivo diretamente; usar as sub-issues.

**Fonte:** ADR-0007 (matriz + gestão de usuários); `mvp-goal.md` personas/matriz; ADR-0006; ADR-0008 (supersede parcialmente a ADR-0007); `comparacao-backend-vs-mvp.md` cluster D. Baseline verificada em 2026-11-16: **251/251 testes verdes** (`.venv/bin/python -m pytest apps/api/tests -q`, SQLite in-memory via `conftest.py`).

## Sub-issues (cada uma com comando TDD único)

| # | Arquivo | Escopo | Depende de |
|---|---------|--------|-----------|
| 04a | `04a-logout-backend.md` | `POST /auth/logout` backend: expira cookie + `logs_acesso` — ✅ done 2026-11-16 | — |
| 04b | `04b-logout-frontend.md` | `useAuth.tsx` para de tolerar ausência de logout — ✅ done 2026-11-16 | 04a |
| 04c | `04c-user-ativo-login.md` | Flag `User.ativo`; login de desativado rejeitado (decidir 401 vs 403 + glossário de erros) — ✅ done 2026-11-16 | — |
| 04d | `04d-users-crud-criar-listar.md` | `POST`/`GET /users` admin-only, policy de senha ADR-0006 — ✅ done 2026-11-16 | — |
| 04e | `04e-users-crud-desativar-reset-senha.md` | Desativar + resetar senha admin-only — ✅ done 2026-11-16 | 04c, 04d |
| 04f | `04f-post-processos-valor-causa.md` | `POST /processos`: assistente + `valor_causa` → 403 (integra `can_alter_valor_causa`) — ✅ done 2026-11-16 | — |
| 04g | `04g-vinculo-advogado-oab.md` | Enforcement de OAB na criação de vínculo `advogado` (ADR-0008) — ✅ done 2026-11-16 (guarda em serviço; rota HTTP e manage.py pendentes de decisão humana) | — |
| 04h | `04h-matriz-rbac-revalidacao.md` | Suíte 3 personas × operações-chave (critério 4 `mvp-goal.md`) — ✅ done 2026-11-16 | 04a, 04c–04g |
| 04i | `04i-higiene-dead-code.md` | `LGPDAuditMiddleware` integrado ou removido; dead code pós-04f — ✅ done 2026-11-16 | 04f |

## Fatos corrigidos na divisão (verificados por repo-explorer / test-runner em 2026-11-16)

- `main.py:299-305` **não é** o enforcement de OAB (é `POST /escritorios`); enforcement de OAB **não existe** → virou sub-issue própria 04g (greenfield, não "manter cobertura").
- `auth/dependencies.py:40-42` **não é** o placeholder `lgpd_audit` (é o `except` do `decode_token` → 401); placeholder real é `middleware/lgpd_audit.py` → tratado em 04i.
- `services/processo_access.py` está importado apenas por teste — dead code até 04f integrá-lo.
- `/auth/logout`, `/users` e flag `ativo` **não existem** → greenfield em 04a/04d/04e/04c.
- Frontend: `useAuth.tsx` já chama `POST /auth/logout` mas tolera ausência → 04b.
- Testes stub da issue 04 vivem em `apps/api/tests/test_gestao_usuarios_logout.py` (fixtures/payload helpers, sem casos); cada sub-issue cria seu próprio arquivo de teste para isolar o comando TDD.
- Schema via `create_all` (sem Alembic até a issue 03); se a 03 já foi mergeada, 04c deve gerar migração.

**Critérios de aceite (épico, herdados):** admin CRUD de usuários coberto por testes (403/404/200 por persona); logout invalida cookie; assistente não cria processo com `valor_causa`; matriz revalidada verde.

**Ordem sugerida:** 04f, 04c/04d em paralelo → 04a → 04b, 04e, 04g → 04h → 04i.

## Onda 1 — resultado (2026-11-16, orquestrador + tdd-implementer)

04f, 04a, 04c, 04d, 04g **done**, cada uma com gate `test-runner` (comando único + suíte completa): baseline subiu de 251 → **272/272 verdes**. Nenhum commit feito (diff acumulado na working tree por design — commit seletivo por arquivo fica a cargo do humano). Pendências registradas nas issues: migration `0002_user_ativo` criada mas NÃO aplicada; 04g escalada (sem rota HTTP de vínculos; `manage.py` auto-vínculo sem OAB). 

## Onda 2 — resultado (2026-11-16)

04b (logout frontend — vitest 33/33), 04e (desativar/resetar senha — 11/11), 04i (higiene dead code — 11/11, can_access removido, LGPDAuditMiddleware mantido), 04h (matriz RBAC revalidada — 37/37, guard de arquivamento aplicado) **done**; cada uma com gate `test-runner` (comando único + suíte completa): baseline final da onda **319/319 verdes**. Nenhum commit; diff acumulado.
