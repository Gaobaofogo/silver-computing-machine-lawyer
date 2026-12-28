# ADR-0009 — Criptografia em repouso AES-256 app-level e catálogos como enums

Status: decidido na sessão 2026-11-16 (issue mvp-gaps 03, decisão D2)

## Contexto

A spec (`docs/specs/judis-advocacia.md`) exigia CPF/CNPJ cifrados em repouso com
`pgcrypto/AES` (PostgreSQL) e expunha rotas de catálogo globais
(`GET /areas`, `GET /ritos`, `GET /estados_civis`). Ao implementar o MVP
verificou-se, com fatos de código (issue 03, seção "Fonte"):

- não existe Alembic nem qualquer mecanismo de migração — o schema é
  `create_all` em `apps/api/src/infra/database.py`;
- CPF/CNPJ estavam em texto claro;
- os catálogos (`Area`, `Rito`, `EstadoCivil`, `UF`) já são enums Python
  globais no backend, sem tabelas nem rotas de listagem.

## Decisões

1. **Criptografia AES-256 na aplicação (app-level), chave em variável de
   ambiente** — diverge da spec literal "pgcrypto". A cifra/decifra acontece
   no helper único `apps/api/src/services/crypto.py` (AES-256-GCM via
   `cryptography`), com chave em `APP_CRYPTO_KEY` (32 bytes, base64). Colunas
   cifradas: `clientes.cpf`, `reclamados.cpf`/`reclamados.cnpj`,
   `escritorios.cnpj`.
2. **Catálogos globais NÃO recebem rotas**: `Area`, `Rito`, `EstadoCivil`,
   `UF` são enums Python no backend e terão enums espelhados no frontend.
   A divergência com `docs/specs/judis-advocacia.md:53-55` é intencional; não há tabelas nem
   endpoints `GET /areas` etc.
3. **Índices**: `processos.data_autuacao` (campo `data_autua`) e
   `processos.valor_causa` ganham `index=True` (docs/specs/judis-advocacia.md:42), cobertos pela
   migração Alembic.
4. **Introdução de Alembic**: primeira migração `0001` aplica índices e
   cifra CPF/CNPJ existentes em texto claro. Downgrade documentado: remove
   índices e decifra colunas de volta para texto claro (ambiente controlado).
5. **Pseudonimização**: apenas em dev/test (CPFs de teste já são fictícios);
   nenhuma seed com CPF real é criada — verificado por `git grep`.

**Emenda (2026-12-28):** CPF/CNPJ que apareçam no teor de uma Publicação do DJEN não são cifrados (ADR-0017).

## Alternativas consideradas

- **pgcrypto (especificação literal)**: descartada — exige extensão Postgres,
  não funciona no SQLite dos testes e mistura preocupação de segurança ao
  banco.
- **Adiar criptografia com risco LGPD aceito**: descartada — CPF/CNPJ em
  texto claro viola requisito de LGPD já no MVP.

## Consequências

- Toda leitura de CPF/CNPJ passa pelo helper (decifra); toda escritura
  cifra. Assistente continua recebendo máscara (`***.***.***-XX`) —
  regression test obrigatório antes/depois da migração.
- `APP_CRYPTO_KEY` precisa existir em dev/prod; ausência → fail-fast no boot
  (exceto ambiente de teste, que provê chave fixa via conftest).
- `docs/specs/judis-advocacia.md` é editado para refletir: AES-256 app-level, ausência de rotas de
  catálogo, índices em `data_autuacao`/`valor_causa`.

## Referências

- Issue `.scratch/feature/mvp-gaps/issues/03-spec-api-lista-catalogos-criptografia.md`
- `docs/specs/judis-advocacia.md:24,27,42,46,53-55,64,70`
- ADR-0007 (matriz RBAC), ADR-0008 §4 (tenant + catálogos globais)

## Implementação

Status (2026-11-16): helper `services/crypto.py` + testes unitários; índice
`data_autua`/`valor_causa` em `models/processo.py`; endpoint
`GET /processos` com filtros e escopo tenant; Alembic inicializado com
migração `0001` cifrando dados existentes; `docs/specs/judis-advocacia.md` atualizado.
