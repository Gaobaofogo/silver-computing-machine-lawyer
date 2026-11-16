# 04: Ciclo RBAC completo — gestão de usuários, logout, ValorCausa no POST

**What to build:** as capacidades de admin da matriz ADR-0007 que hoje não existem, mais a violação de ValorCausa na criação de processo e o logout real.

**Status:** ready-for-agent.

**Fonte:** ADR-0007 (matriz + gestão de usuários); `mvp-goal.md` personas/matriz; ADR-0006; `comparacao-backend-vs-mvp.md` cluster D.

- [ ] `POST /auth/logout`: expira o cookie server-side (cookie vazio + Max-Age=0 e registro em `logs_acesso`); frontend deixa de "tolerar" a ausência.
- [ ] `/users` CRUD admin-only (`require_role("admin")`): criar (política de senha ADR-0006: 10+ chars, número, símbolo, maiúscula), listar, **desativar**, resetar senha.
- [ ] `User` ganha flag `ativo` (default true); login de usuário desativado rejeitado (403) — decidir 401 vs 403 e registrar no glossário de erros.
- [ ] `POST /processos` reutiliza `can_alter_valor_causa` (`services/processo_access.py`, hoje dead code): assistente com `valor_causa` no payload → 403; advogado/admin → 201. (Hoje o POST aceita de qualquer role — viola a matriz.)
- [ ] `Oab` exigida no vínculo `advogado` já funciona (`main.py:299-305`) — manter cobertura de teste.
- [ ] Matriz RBAC **revalidada** por suite: 3 personas × operações-chave (criar/ler/alterar valor_causa/excluir/arquivar/auditar) — critério 4 do `mvp-goal.md`.
- [ ] Dead code removido ou integrado: `processo_access.py`, placeholder `lgpd_audit` em `auth/dependencies.py:40-42`.

**Critérios de aceite:** admin CRUD de usuários coberto por testes (403/404/200 por persona); logout invalida cookie; assistente não cria processo com `valor_causa`; matriz revalidada verde.

**Plano TDD:** testes de persona primeiro (vermelho) → rotas (verde) → refatoração dos helpers mortos.
