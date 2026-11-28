# 02: Critérios de aceite do MVP — seed automático, cobertura, portas

**What to build:** `docker compose up --build` em caminho limpo sobe 3 containers com seed de admin integrado e falha-fast se `ADMIN_LOGIN`/`ADMIN_PASSWORD` ausentes; cobertura backend ≥ 80%; 8 testes quebrados zerados.

**Status:** ready-for-agent — **D4 resolvida em 2026-11-16** (sessão `/grill-with-docs`): emenda ao `mvp-goal.md` critério 1 para `5433/8000/5173`, com justificativa do conflito de host (`5432` ocupado pelo projeto `marcenaria_db`). Compose mantido como está. Registrada aqui e no `mvp-goal.md`.

**Fonte:** `.scratch/feature/mvp/mvp-goal.md` critérios 1 e 4; `comparacao-backend-vs-mvp.md` cluster B.

- [ ] Compose declara `ADMIN_LOGIN`/`ADMIN_PASSWORD` (via `.env`); entrypoint da api roda `scripts/manage.py create-admin` antes do uvicorn; primeiro boot cria o admin e associa legados ao "Escritório Principal" (ADR-0008 §7). Ausentes → container exit não-zero (fail-fast, não aviso).
- [x] **D4** resolvida e registrada: emenda do `mvp-goal.md` para portas `5433/8000/5173` com justificativa (conflito do `5432` do host com `marcenaria_db`).
- [ ] `pytest-cov` declarado em `apps/api/requirements.txt` (hoje instalado à mão no `.venv`).
- [ ] Guardrail mecânico: `pytest --cov-fail-under=80` verde **dentro do container api** (`docker compose run --rm api pytest --cov-fail-under=80`) — cobertura **total** ≥ 80%. Módulos críticos (`infra/database.py` 54%, `main.py` 70%, `auth/dependencies.py` ~68%) são metas de rastreio, **não** gate; sobem como consequência dos testes de comportamento.
- [ ] 8 falhas backend zeradas — **pré-condição**: issue 01 (fixtures de vínculo) implementada; este ticket apenas verifica o zero, não reimplementa.
- [ ] Frontend RTL permanece ≥ 17/17 (hoje 28/28) — regressão apenas.

**Critérios de aceite:** clone limpo → `docker compose up --build` → 3 containers healthy → login com `ADMIN_*` funciona → `docker compose run --rm api pytest --cov-fail-under=80` verde.

**Plano TDD:** coverage é critério, não objetivo — escrever testes de comportamento dos gaps (seed, fail-fast, isolamento) e deixar a cobertura subir como consequência; proibido teste de `assert True` para inflar número.
