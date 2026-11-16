# ADR-0008 — Escritório como fronteira de tenant (multi-tenancy)

Status: decidido na sessão 2026-11-11

## Contexto

Durante a entrevista (`grill-with-docs`) e revisão do modelo de domínio (`domain-modeling`), identificamos que o sistema JudisAdvocacia precisa de **isolamento de dados por escritório** para cumprir requisitos de LGPD, controle de acesso por role e escalabilidade operacional. Atualmente, o modelo permite que usuários acessem dados de qualquer escritório, o que é inadequado para cenários reais onde cada escritório é uma entidade jurídica independente com dados sensíveis próprios.

## Decisões

1. **Escritório como agregado raiz**: `Escritório` é a entidade raiz do novo agrupamento de domínio. Todo dado sensível (`Processo`, `CadastroCliente`, `Reclamado`, `MovimentoProcessual`) pertence a exatamente um Escritório.

2. **Vínculo N:N com papel**: Usuário e Escritório mantêm relação **N:N** via entidade `VinculoEscritorio`, com atributos `userId`, `escritorioId` e `role` (`advogado` ou `assistente`). O Admin global (`admin`) não aparece no vínculo — é uma permissão de criação/administração, não de atuação.

3. **Oab no User**: O Value Object `Oab { numero, ufSeccional }` é persistido no `User` e exigido ao criar o vínculo `advogado`. Validação apenas de formato/UF (sem integração externa) para MVP.

4. **Catálogos globais**: `Area`, `Rito`, `EstadoCivil`, `UF` são **compartilhados** entre escritórios (catálogos de domínio, não de negócio).

5. **Admin enxerga apenas seus escritórios**: Admin (papel `admin`) administra N escritórios e tem acesso apenas aos dados desses escritórios. Não vê escritórios de outros admins.

6. **Auto-vinculação de admin como advogado**: Admin pode se vincular como `advogado` em qualquer escritório que administra, mantendo poderes globais de admin e capacidades de advogado.

7. **Migração**: Script de carga associará todos os registros existentes ao Escritório “Escritório Principal” (criado automaticamente no primeiro `create-admin`).

## Trade-offs

- **Isolamento total vs compartilhamento**: Escritório como fronteira de tenant garante isolamento LGPD, mas impede compartilhamento direto de dados entre escritórios (ex.: relatórios consolidados). Solução: integração via API ou exportação periódica (fase 2).
- **Complexidade de RBAC**: RBAC passa a ser verificado por **membership** por escritório (não por role global), exigindo validação de `VinculoEscritorio` em cada request. Reduz risco de acesso indevido entre escritórios.
- **JWT mais enxuto**: JWT permanece sem claims de role de negócio (ex.: `advogado`), mantendo tamanho pequeno e simplificando assinatura. Escopo vai na URL (`/escritorios/{escritorioId}/...`).
- **Operacional**: Criação de escritório requer `create-admin` (admin global) — evita múltiplos admins no mesmo escritório no MVP e simplifica gestão de posse.

## Consequências

- **RBAC**: `require_role` do ADR-0007 é substituído por `require_vinculo(escritorio_id, role)` nas rotas de processo, cliente e reclamado.
- **Auditoria**: `logs_acesso` ganha campo `escritorioId` (nulo apenas em operações globais de admin).
- **Modelo de dados**: `Processo`, `CadastroCliente`, `Reclamado` e `MovimentoProcessual` carregam `escritorioId` obrigatório; `Area`, `Rito`, `EstadoCivil` e `UF` são tabelas globais.
- **Frontend**: Seletor de escritório no UI quando usuário tem >1 vínculo; sem vínculo, nada é exibido.
- **ADR-0006/0007**: Ganham nota de status: **partially superseded by 0008** (JWT sem claim de role de negócio; RBAC por membership; modelo de domínio estendido).

## Referências

- `judis-advocacia/GLOSSARY.md` — definição de `Escritório`, `Vínculo`, `Oab`, `Escritório Principal`
- `AGENTS.md` — vocabulário de domínio atualizado
- `estrutura-pastas.md` — organização de pastas por tenant (escreve por escritório)

## Implementação
Status de implementação (2026-11-12): modelos `Escritorio`, `VinculoEscritorio`, campos `escritorio_id` em `Cliente`, `Processo`, `Reclamado`; commit com criação de rotas `/escritorios` e `/vinculos`; `logs_acesso.escritorio_id`; `require_vinculo` como dependency; testes de integração cobrindo CRUD de Escritório e Vínculo.

**Correção (2026-11-16, issue mvp-gaps 05):** o item "escopo na URL" declarado acima **não corresponde ao código**. As rotas de negócio são flat (`/processos`, `/clientes`, `/reclamados`, `/movimentos`); o isolamento de tenant é resolvido do vínculo do usuário logado (variante a, `require_vinculo` + `escritorio_id` do vínculo mais antigo), não do prefixo `/escritorios/{id}/...`. O escopo na URL fica para evolução futura (fora do MVP).
