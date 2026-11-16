# 02: Critérios de aceite do MVP — seed automático, cobertura, portas

**What to build:** `docker compose up --build` em caminho limpo sobe 3 containers com seed de admin integrado e falha-fast se `ADMIN_LOGIN`/`ADMIN_PASSWORD` ausentes; cobertura backend ≥ 80%; 8 testes quebrados zerados.

**Status:** ready-for-agent — bloqueado apenas pela **D4** (portas: alterar compose para web 8080/db 5432, ou emendar o critério para 5433/5173 com justificativa do conflito de host).

**Fonte:** `mvp-goal.md` critérios 1 e 4; `comparacao-backend-vs-mvp.md` cluster B.

- [ ] Compose define `ADMIN_LOGIN`/`ADMIN_PASSWORD`; primeiro boot cria o admin via `scripts/manage.py create-admin` e associa legados ao "Escritório Principal" (ADR-0008 §7). Ausentes → compose falha, não avisa.
- [ ] **D4** resolvida e registrada: portas do critério (5432/8000/8080) **ou** emenda do `mvp-goal.md` com justificativa (5432 do host ocupado pelo projeto `marcenaria_db`).
- [ ] Cobertura backend ≥ 80% total e nos módulos críticos: `infra/database.py` (54% hoje), `main.py` (70%), `auth/dependencies.py` (~68%).
- [ ] 8 falhas zeradas (via spec 01 — fixtures de vínculo).
- [ ] `pytest-cov` declarado em `apps/api/requirements.txt` (hoje instalado à mão no `.venv`).
- [ ] `pytest --cov-fail-under=80` passa localmente (guardrail mecânico do critério 4).
- [ ] Frontend RTL permanece ≥ 17/17 (hoje 28/28) — regressão apenas.

**Critérios de aceite:** clone limpo → `docker compose up --build` → 3 containers healthy → login com `ADMIN_*` funciona → `pytest --cov-fail-under=80` verde.

**Plano TDD:** coverage é critério, não objetivo — escrever testes de comportamento dos gaps (seed, fail-fast, isolamento) e deixar a cobertura subir como consequência; proibido teste de `assert True` para inflar número.
