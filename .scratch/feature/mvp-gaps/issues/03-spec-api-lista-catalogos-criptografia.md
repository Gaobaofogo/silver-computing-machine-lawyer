# 03: Contrato da spec API — lista de processos com filtros + criptografia em repouso

**What to build:** o endpoint `GET /processos` com filtros do contrato `judis-advocacia/spec.md` (hoje só existe `GET /processos/{id}`) e a criptografia de CPF/CNPJ em repouso, com a decisão D2 já tomada nesta sessão.

**Status:** ready-for-agent (integral). Decisão D2 resolvida em 2026-11-16 — ver seção "Criptografia em repouso".

**Fonte:** `judis-advocacia/spec.md:24,27,42,46,53-55,64,70`; ADR-0007 (matriz RBAC); ADR-0008 §4 e §Consequências (tenant + catálogos globais); `comparacao-backend-vs-mvp.md` cluster C. Fatos de código verificados por `repo-explorer` em 2026-11-16 (rotas em `apps/api/src/main.py:71-300`; enums em `models/processo.py:10,18` e `models/cliente.py:9,23`; tenant em `auth/dependencies.py:22-79`; máscara em `utils/lgpd_mask.py`; sem criptografia, sem Alembic, sem índice em `data_autuacao`/`valor_causa`).

## Fora de escopo (decisão 2026-11-16)
- **Catálogos globais NÃO recebem rotas.** `Area`, `Rito`, `EstadoCivil`, `UF` são enums Python globais no backend e terão enums espelhados no frontend; não há tabelas nem endpoints `GET /areas` etc. A divergência com `spec.md:53-55` é intencional e será registrada no ADR criado por este ticket.
- Pseudonimização ativa: não há seeds no repo; CPFs de teste são fictícios. Fica a cargo do agente apenas garantir (git grep) que nenhum teste/fixture use CPF real — sem trabalho de criação.

## Lista de processos (spec.md:24,46)
- [ ] `GET /processos?area={id}&rito={id}&data_autuacao_de={YYYY-MM-DD}&data_autuacao_ate={YYYY-MM-DD}&id_reclamado={id}` — hoje só existe `GET /processos/{id}`.
- [ ] Validação de datas (400 se `de > até`); consulta por `data_autuacao` usa índice a ser criado; `valor_causa` também indexado (spec.md:42).
- [ ] Criar `index=True` em `data_autuacao` e `valor_causa` (spec.md:42) — hoje inexistente (`models/processo.py`).
- [ ] Escopo tenant via `require_vinculo` + `escritorio_id` do vínculo mais antigo (variante (a), igual às demais rotas flat; **não** usar prefixo `/escritorios/{id}/...` — ver ADR-0008 correção de 2026-11-16).
- [ ] Assistente recebe dados sem `valor_causa` (mesma regra do ADR-0007 / filtro equivalente em `PUT /processos/{id}`); máscara de CPF via `utils/lgpd_mask.py`.
- [ ] Isolamento cross-tenant verificado: processo de outro escritório → 404 (padrão `_tenant_matches`).

## Criptografia em repouso — DECISÃO D2 (resolvida 2026-11-16)
Decisão: **(ii) AES-256 na aplicação, chave em variável de ambiente.** Diverge da spec literal "pgcrypto" e, por isso, exige:
- [ ] Criar `docs/adr/0009-*.md` (novo ADR) registrando: escolha AES-256 app-level (chave em env), alternativas consideradas (pgcrypto / adiar com risco LGPD aceito), e a remoção das rotas de catálogo de `spec.md`.
- [ ] Editar `judis-advocacia/spec.md` (linhas ~27, 46, 53-55, 64, 70) para refletir: AES-256 na aplicação, ausência de rotas de catálogo, índice em `data_autuacao`/`valor_causa` mantido.
- [ ] Colunas CPF (`cliente.cpf`), CNPJ/CPF de `reclamado` e CNPJ de `escritório` cifradas em repouso; helper único de cifra/decifra na aplicação.
- [ ] **Introduzir Alembic** (não existe migração hoje — schema é `create_all`) e criar migração que cifra dados existentes CPF/CNPJ em texto claro; documentar downgrade.
- [ ] Pseudonimização só em dev/test: nenhum trabalho ativo — apenas verificação `git grep` por CPF/CNPJ real em fixtures/seeds/testes (deve dar vazio).
- [ ] Assistente continua recebendo máscara (`***.***.***-XX`) — regression test obrigatório antes/depois da migração.
- [ ] `git grep` pós-migração: nenhum CPF/CNPJ plaintext em fixtures/seeds.

**Critérios de aceite:** filtros cobertos por testes (incluindo range de datas inválido → 400); lista respeita tenant e oculta `valor_causa` para assistente; ADR criado e `spec.md` editado; migração Alembic cifra dados existentes; máscara assistente verde; `git grep` limpo.

**Plano TDD:** testes de filtro primeiro (vermelho) → índices + endpoint (verde) → ADR + spec.md editados → Alembic + migração de cifragem (vermelho→verde) → regression check LGPD (máscara assistente).
