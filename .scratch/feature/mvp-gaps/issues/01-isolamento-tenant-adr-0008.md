# 01: Isolamento de tenant — fechar a migração ADR-0008 no backend

**What to build:** toda rota de negócio (`/clientes`, `/reclamados`, `/processos`, `/movimentos`) passa a exigir vínculo com o escritório e a resolver `escritorio_id` do usuário logado — não do payload. `logs_acesso.escritorio_id` deixa de ser NULL nas rotas de negócio.

**Status:** decidida — D1 resolvida na entrevista `/grill-with-docs` (2026-11-15): **variante (a)** adotada; variante (b) descartada.

**Fonte:** ADR-0008 (decisões 1, 2, 5, 7; Consequências RBAC/Auditoria); `mvp-goal.md` critério 3; `comparacao-backend-vs-mvp.md` cluster A.

## Decisão D1 — Variante (a): derivar tenant do vínculo, URLs flat (adotada)

- URLs permanecem flat: `/clientes`, `/reclamados`, `/processos`, `/movimentos` (sem `/escritorios/{id}/...`).
- `escritorio_id`/`id_escritorio` removidos dos schemas de criação (`schemas/cliente.py`, `schemas/reclamado.py`, `schemas/processo.py`); tenant resolvido do `current_user` via vínculo `VinculoEscritorio`.
- Admin global mantém bypass (ADR-0008 §2) — não precisa de vínculo para operar, mas `logs_acesso.escritorio_id` fica nulo apenas em operações globais de admin.
- Variantes (b) — URLs escopadas `/escritorios/{id}/...` com seletor no frontend — descartada (frontend não referencia `escritorio` hoje; 422 do browser corrigido sem tocar no frontend).

## Checklist — variante (a)

- [x] `require_vinculo` exigido em **todas** as rotas de negócio (POST/PUT/DELETE/GET de clientes, reclamados, processos e movimentos); admin global mantém bypass (ADR-0008 §2). — provado por `tests/test_require_vinculo.py` (fixtures reais de vínculo seedado em `tests/_auth_stub.py`) e pelo ciclo completo verde em `tests/test_api_reclamado_routes.py` / `tests/test_rotas_red.py`.
- [x] `escritorio_id`/`id_escritorio` removidos dos schemas de criação; tenant resolvido do `current_user`. — provado por `tests/test_tenant_isolation.py::TestSchemasNaoAceitamTenant` (payload com `escritorio_id`/`id_escritorio` rejeitado via `extra="forbid"`).
- [x] `GET /{recurso}/{id}` verifica que o registro pertence ao escritório do usuário (404 caso contrário — isolamento cross-tenant na leitura). — provado por `tests/test_tenant_isolation.py::TestIsolamentoCrossTenant` (cliente e processo cruzado → 404).
- [x] `GET /escritorios/{id}` e `GET /vinculos/escritorio/{id}` restritos a admin ou membro do escritório. — provado por `tests/test_tenant_isolation.py::TestEscritorioAdminOuMembro` (membro lê o seu → 200, outro → 404; admin global lê → 200).
- [x] `middleware_log` preenche `escritorio_id` via vínculo do usuário logado, não só por prefixo de path; nulo apenas em operações globais de admin. — provado por `tests/test_tenant_isolation.py::TestMiddlewareLogVinculo` (logs de negócio carregam o tenant do vínculo) e `::TestMiddlewareLogAdminGlobal` (admin sem vínculo → 403 + `escritorio_id` nulo no log).

## Checklist — comum

- [x] 8 testes quebrados reinstaurados com fixtures de vínculo (`tests/test_api_reclamado_routes.py`, `tests/test_rotas_red.py` — vínculo real seedado via `tests/_auth_stub.py`; `escritorio_id` NOT NULL); payloads de criação sem `escritorio_id`. — 12 testes verdes.
- [x] Teste de isolamento: usuário do escritório A não lê/altera/escreve recurso do escritório B (403/404). — `tests/test_tenant_isolation.py` (18 testes: leitura/alteração/exclusão de cliente, leitura/movimentação/listagem de processo e vínculos/escritórios).
- [x] E2E curl do ciclo central sem `escritorio_id` no payload (variante a). — `scripts/e2e_curl.sh` (exit 0; ciclo login → cliente → reclamado → processo → movimento → consultas + assert de `logs_acesso.escritorio_id` não-nulo).

## Critérios de aceite

- 8 testes verdes. — sim: `test_api_reclamado_routes.py` (6) + `test_rotas_red.py` (6) = 12 verdes.
- Isolamento comprovado por teste (cross-tenant → 403/404). — sim (18 testes em `tests/test_tenant_isolation.py`).
- `logs_acesso.escritorio_id` não-nulo nas rotas de negócio. — sim (assert em teste e no `scripts/e2e_curl.sh`).
- Cobertura dos módulos tocados sobe. — suíte total 228 testes verdes (era 145 passando antes com 65 vermelhos).

## Plano TDD

Testes de isolamento primeiro (vermelho) → implementação (verde) → refatoração elimina o dead code de `require_vinculo` ou o reutiliza de verdade. Nenhum `assert True`.
