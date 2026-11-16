# 03: Contrato da spec API — lista de processos com filtros, catálogos, criptografia em repouso

**What to build:** os endpoints do contrato `judis-advocacia/spec.md` que ainda não existem: `GET /processos` com filtros, catálogos globais de apoio, e a decisão registrada sobre criptografia de CPF/CNPJ.

**Status:** ready-for-agent (lista + catálogos) — bloqueado pela **D2** (criptografia em repouso).

**Fonte:** `judis-advocacia/spec.md:24,27,46,53-55,64,70`; ADR-0008 §4 (catálogos globais); `comparacao-backend-vs-mvp.md` cluster C.

## Lista de processos (spec.md:46)
- [ ] `GET /processos?area={id}&rito={id}&data_autuacao_de={YYYY-MM-DD}&data_autuacao_ate={YYYY-MM-DD}&id_reclamado={id}` — hoje só existe `GET /processos/{id}`.
- [ ] Validação de datas (400 se de > até); consulta por `data_autuacao` e `valor_causa` usa os índices do spec.md:42.
- [ ] Escopo tenant conforme spec 01 (client deriva escritório do vínculo ou URL escopada).
- [ ] Assistente recebe dados sem `valor_causa` (mesma regra do ADR-0007 / spec 04).

## Catálogos globais (spec.md:53-55)
- [ ] `GET /areas`, `GET /ritos`, `GET /estados_civis` — respondidos a partir dos enums/tabelas atuais; sem dados de negócio por escritório (ADR-0008 §4).
- [ ] Decisão registrada: exigem autenticação ou são públicos? Spec não diz — default mínimo LGPD: autenticado.
- [ ] Frontend passa a consumir os catálogos em vez de hardcode (se o escopo incluir web).

## Criptografia em repouso — DECISÃO D2 (humano)
- [ ] Escolher e **registrar ADR** se mudar a spec: (i) `pgcrypto` no Postgres (spec literal), (ii) AES-256 na aplicação (chave em env), (iii) adiar com risco LGPD explícito registrado.
- [ ] Se (i) ou (ii): colunas CPF/CNPJ cifradas + migração; pseudonimização automática só em dev/test (spec.md:27); assistente continua recebendo máscara (regressão obrigatória).
- [ ] `git grep` pós-migração: nenhum CPF/CNPJ plaintext em fixtures/seeds.

**Critérios de aceite:** filtros cobertos por testes (incluindo range de datas inválido); catálogos 200; decisão D2 registrada em ADR (ou risco aceito por escrito).

**Plano TDD:** testes de filtro primeiro (vermelho) → implementação (verde) → regression check LGPD (máscara assistente).
