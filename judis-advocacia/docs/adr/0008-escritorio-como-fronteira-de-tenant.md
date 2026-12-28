# ADR-0008 — Escritório como fronteira de tenant (multi-tenancy)

Status: decidido na sessão 2026-11-11

## Contexto

Durante a entrevista (`grill-with-docs`) e revisão do modelo de domínio (`domain-modeling`), identificamos que o sistema JudisAdvocacia precisa de **isolamento de dados por escritório** para cumprir requisitos de LGPD, controle de acesso por role e escalabilidade operacional. Atualmente, o modelo permite que usuários acessem dados de qualquer escritório, o que é inadequado para cenários reais onde cada escritório é uma entidade jurídica independente com dados sensíveis próprios.

## Decisões

1. **Escritório como agregado raiz**: `Escritório` é a entidade raiz do novo agrupamento de domínio. Todo dado sensível (`Processo`, `CadastroCliente`, `Reclamado`, `MovimentoProcessual`) pertence a exatamente um Escritório.

2. **Vínculo N:N com papel**: Usuário e Escritório mantêm relação **N:N** via entidade `VinculoEscritorio`, com atributos `userId`, `escritorioId` e `role` (`advogado` ou `assistente`). O Admin global (`admin`) não aparece no vínculo — é uma permissão de criação/administração, não de atuação.

3. **Oab no User**: O Value Object `Oab { numero, ufSeccional }` é persistido no `User` e exigido ao criar o vínculo `advogado`. Validação apenas de formato/UF (sem integração externa) para MVP.

4. **Catálogos globais**: `Area`, `Rito`, `EstadoCivil`, `UF` são **compartilhados** entre escritórios (catálogos de domínio, não de negócio).

5. **Admin enxerga apenas seus escritórios**: Admin (papel `admin`) administra N escritórios e tem acesso apenas aos dados desses escritórios. Não vê escritórios de outros admins. *(Definição de “administra” e alcance: emenda de 2026-12-28.)*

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

## Emenda (2026-12-17): Escritório ativo pelo parâmetro `escritorio_id`

Spec `docs/specs/unificar-paginas.md`. Substitui a correção de 2026-11-16, em que o tenant era sempre o do Vínculo mais antigo. As rotas de negócio continuam flat.

- O **Escritório ativo** de uma requisição vem do parâmetro de query `escritorio_id`, conferido com os Vínculos do usuário logado a cada requisição:
  1. Parâmetro presente e o User tem Vínculo nesse Escritório: é ele.
  2. Parâmetro presente, mas malformado, desconhecido ou de um Escritório sem Vínculo: **nenhum** Escritório ativo. Nunca se usa outro no lugar.
  3. Parâmetro ausente: o do Vínculo mais antigo.
- No caso 2 as rotas de negócio respondem o mesmo 403 `sem vínculo com o escritório`, sem revelar quais Escritórios existem. As rotas globais de admin não dependem do Escritório ativo.
- Ser responsável pelo Escritório ou admin global não basta para ativá-lo: é preciso o Vínculo (§6).
- O papel exigido para emitir Contrato e Procuração é o do Vínculo no Escritório ativo.
- `logs_acesso.escritorio_id` guarda o Escritório ativo e fica vazio nas requisições recusadas (caso 2), além das feitas por quem não tem Vínculo. O id recusado não é registrado.
- Uma única função, `auth/dependencies.py::resolve_escritorio_ativo`, aplica a regra para `current_user`, a auditoria e `GET /me`.

## Emenda (2026-12-28): o que o admin administra e enxerga

Spec `docs/specs/usuarios-e-escritorios-do-admin.md`. Precisa a §5, que valia só para as rotas de Vínculo.

- O admin **administra** um Escritório quando é o Responsável **ou** tem Vínculo nele. É a única regra de posse, definida em `services/vinculo.py::escritorios_administrados`, e não depende do Escritório ativo.
- **Escritórios:** o admin lista, consulta, edita e exclui só os que administra, e o mesmo vale para o logo e os Documentos do Escritório.
- **Usuários:** o admin vê só os Users com Vínculo em ao menos um Escritório que administra, mais a si mesmo. Desativar e resetar a senha valem só para eles. Outro admin global só aparece se tiver Vínculo num desses Escritórios; um User compartilhado com o Escritório de outro admin pode ser desativado ou ter a senha resetada por qualquer um dos dois.
- **Vários admins por Escritório:** o Escritório tem um só Responsável, mas todo admin com Vínculo nele também o administra. `POST /escritorios` vincula o Responsável e, se for outro, o admin que o criou (`advogado` com OAB completa, senão `assistente`).
- **Vincular:** `POST /vinculos` só aceita um User que o admin vê; senão bastaria saber o id de um User alheio para vinculá-lo e então desativá-lo ou resetar a senha dele. `manage.py link-user` roda no servidor e não tem essa checagem. Pelo mesmo motivo, o Responsável escolhido ao criar um Escritório, ou ao trocá-lo na edição, precisa ser um User que o admin vê.
- **Último Vínculo:** advogado e assistente não ficam sem Vínculo. Excluir um Escritório não apaga os Vínculos dele, e esses não contam como outro Vínculo.
- O que fica fora disso responde **404**, igual a um id inexistente, para não revelar quais Escritórios e Users existem.
