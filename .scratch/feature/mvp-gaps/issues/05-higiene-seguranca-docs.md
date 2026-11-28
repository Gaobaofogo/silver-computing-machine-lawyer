# 05: Higiene e segurança — SECRET_KEY, Decimal, contradição do ADR-0007, docs

**What to build:** remover as divergências de doc e as dívidas de segurança que travam o hand-off do MVP.

**Status:** done sessão 2026-11-16 (D3 ratificada pelo humano: matriz vence, advogado pode `DELETE /processos`)

**Fonte:** ADR-0006; ADR-0007; ADR-0008; `comparacao-backend-vs-mvp.md` cluster E.

- [x] **D3** resolvida e registrada: `DELETE /processos` é advogado ✔ (matriz ADR-0007) — ratificada pelo humano em 2026-11-16. Emendada a nota §5 do ADR-0007; código já seguia a matriz (`require_role("advogado","admin")`), nenhuma divergência.
- [x] `SECRET_KEY` fail-fast: `services/auth.py` — sem env e sem `DEV_MODE=true` explícito, import da API levanta `RuntimeError`; `encode_token`/`decode_token` usam `SECRET_KEY` de módulo carregada no boot. Compose define `DEV_MODE=true` (dev local).
- [x] `PUT /processos` compara `valor_causa` em `Decimal(str(...))` vs `current.valor_causa` (sem `float`); testado com diferença de exatamente `0.01` (`apps/api/tests/test_higiene_seguranca.py`).
- [x] `logs_acesso` distingue alteração de `valor_causa`: nova op `PUT_VALOR_CAUSA` (coluna `op` widened para 32) gravada no `PUT /processos/{id}` quando `valor_causa` muda; falha de auditoria não derruba a request. Verificada via `GET /admin/logs_acesso`.
- [x] Rodapé "Implementação" do ADR-0008 corrigido: "escopo na URL" marcado como não correspondente ao código (rotas flat; tenant do vínculo mais antigo).
- [x] `mvp-goal.md` emendado com a ratificação **D5** (fundação de tenant dentro do MVP; UX multi-escritório fora).
- [x] `docker-compose.yml` comentado: 5433 e 5173 (conflito de host / padrão Vite) até a **D4** do spec 02; `DEV_MODE=true` documentado.

**Critérios de aceite:** nenhum fallback de secret em prod; comparação Decimal testada com centavos (`0.01`); ADRs e mvp-goal sem contradição; `git grep MVP_SECRET_KEY_FALLBACK` só aparece com guarda DEV_MODE.

**Plano TDD:** teste de comparação Decimal primeiro; teste de fail-fast do secret (processo não boota sem env); então docs.
