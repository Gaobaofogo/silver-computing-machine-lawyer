# 05: Higiene e segurança — SECRET_KEY, Decimal, contradição do ADR-0007, docs

**What to build:** remover as divergências de doc e as dívidas de segurança que travam o hand-off do MVP.

**Status:** needs-human na **D3** (matriz ADR-0007 vs nota §5 sobre `DELETE /processos`); resto ready-for-agent.

**Fonte:** ADR-0006; ADR-0007; ADR-0008; `comparacao-backend-vs-mvp.md` cluster E.

- [ ] **D3** resolvida e registrada: `DELETE /processos` é advogado ✔ (matriz) ou admin-only (nota §5)? Código hoje segue a nota (`main.py:164`). Emendar o ADR (com Data) ou o código — nunca deixar os dois divergirem.
- [ ] `SECRET_KEY` fail-fast: sem env e sem `DEV_MODE` explícito, a API não sobe (`services/auth.py:8` — fallback hardcoded `MVP_SECRET_KEY_FALLBACK_INSECURE_DEFAULT` hoje).
- [ ] `PUT /processos` compara `valor_causa` em `Decimal`, não `float(...)` (`main.py:157`) — perda de precisão de moeda.
- [ ] `logs_acesso` distingue alteração de `valor_causa` como operação sensível (op detalhado ou campo extra; hoje só path/método).
- [ ] Rodapé "Implementação" do ADR-0008 corrigido para o estado real (ou concluído via spec 01) — hoje declara "escopo na URL" que o código não tem.
- [ ] `mvp-goal.md:17` emendado com a ratificação **D5** (fundação de tenant no MVP, UX multi-escritório fora).
- [ ] `docker-compose.yml` comentado: por que 5433/5173 (conflito de host) até a **D4** do spec 02.

**Critérios de aceite:** nenhum fallback de secret em prod; comparação Decimal testada com centavos (`0.01`); ADRs e mvp-goal sem contradição; `git grep MVP_SECRET_KEY_FALLBACK` só aparece com guarda DEV_MODE.

**Plano TDD:** teste de comparação Decimal primeiro; teste de fail-fast do secret (processo não boota sem env); então docs.
