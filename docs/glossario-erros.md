# Glossário de Erros — API direito-projeto

Catálogo de status codes retornados pela API e das decisões que definem a
semântica de cada um. Criado pela issue 04c (flag `ativo` no `User`).

## Convenções
- Corpo de erro no formato FastAPI: `{"detail": "<mensagem>"}`.
- `401` = problema de autenticação (a credencial apresentada não é válida).
- `403` = problema de autorização (a credencial é válida, mas o acesso é recusado).
- `404` = recurso inexistente/invisível (usado também como anti-enumeração em tenant).
- Grafia do `detail`: os 404 das rotas de cadastro seguem o padrão curto sem
  acento `<recurso> nao encontrado` (ex.: `escritorio nao encontrado`); as
  mensagens que a tela mostra ao usuário para ele corrigir o que enviou (422 de
  regra ou de validação) e as dos relatórios levam acento (ex.: `cliente não
  encontrado no escritório`).
- Erros de validação do Pydantic (`422`) vêm como lista: `{"detail": [{"loc":
  [...], "msg": "<mensagem>", ...}]}`; a tela mostra as `msg` com
  `apiErrorMessage` de `apps/web/src/lib/api.ts`, que pode prefixá-las com um
  rótulo tirado do `loc` (ex.: `Seção 3: ...`).

## Telas de lista (frontend)

Quando a carga de uma tela de lista falha, a tabela mostra o `detail` do
backend, se houver; senão, `Erro ao carregar <itens>.` (ex.: `Erro ao carregar
processos.`). Todas as listas usam `listLoadError(error, '<itens>')` de
`apps/web/src/lib/api.ts`.

Quando `GET /vinculos/me` falha (menos 401), o usuário fica no mesmo endereço e
vê `Não foi possível carregar seus vínculos.` com o botão `Tentar novamente`. Só
quem não tem Vínculo vai para `/welcome`.

## Autenticação e usuários

| Status | Detail (case-insensitive) | Quando ocorre | Semântica |
|--------|---------------------------|----------------|-----------|
| 400 | `login/password obrigatorios` | Corpo do login sem `login` ou `password` | Requisição malformada |
| 401 | `credenciais invalidas` | `login` inexistente **ou** senha errada | Autenticação falhou; não distingue os dois casos de propósito |
| 401 | `nao autenticado` / `token invalido` | Cookie/token ausente, inválido ou expirado | Autenticação exigida |
| 403 | `usuario desativado` | Login de `User` com `ativo=false` e senha correta | Credencial válida, acesso recusado |
| 403 | `apenas advogado ou admin pode informar valor da causa` / `assistente nao pode ...` | Vínculo/role sem permissão | Autorização recusada |

## Escritório ativo (todas as rotas de negócio)

Vale para `/clientes`, `/reclamados`, `/processos`, `/movimentos`, `/publicacoes`, `/painel` e `/reports`.
O Escritório ativo vem do parâmetro de query `escritorio_id`; sem ele, é o do
Vínculo mais antigo (ADR-0008, emenda de 2026-12-17). As tabelas por rota abaixo
repetem este 403 com o mesmo significado.

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | `sem vínculo com o escritório` | Usuário (inclusive admin global) sem nenhum Vínculo; **ou** `escritorio_id` malformado, inexistente ou de um Escritório em que ele não tem Vínculo, mesmo sendo o responsável | Autorização recusada; a resposta é a mesma nos três casos do parâmetro para não revelar quais Escritórios existem (anti-enumeração). Nunca se usa outro Escritório no lugar |

## Decisão (issue 04c): 401 vs 403 para login de desativado

**Escolha: 403 Forbidden, com `detail="usuario desativado"`.**

Racional:
- `401` indica que a credencial apresentada é inválida. Aqui a senha **é
  válida**; o que falta é permissão — o `User` existe e autenticou, mas a conta
  está desligada. `403` é o código correto segundo RFC 9110 (§15.5.4) para
  "servidor entendeu a requisição, mas recusa autorizá-la".
- O MVP é de bancada/demonstração; clareza para o operador vale mais do que
  ocultar a existência da conta. Uma mensagem explícita ("usuario desativado")
  evita o falso diagnóstico "minha senha parou de funcionar".
- Alternativa rejeitada (`401` genérico): protegeria contra enumeração de
  usuários desativados, mas exigiria um segundo canal (ex.: admin) para
  comunicar a desativação, e o próprio login de usuário inexistente já é
  indistinguível via `credenciais invalidas`; a decisão de tornar a existência
  visível aqui é explícita e deliberada, não uma omissão.
- Verificado após a senha (mesmo fluxo): usuários inativos não vazam pela
  ordem de verificação — a senha é checada primeiro, então um terceiro não
  consegue descobrir se uma conta está desativada sem conhecer a senha.

## Tokens de usuários desativados

Decisão mínima (issue 04c): **a desativação barre apenas o login**. Tokens
JWT já emitidos permanecem válidos até a expiração natural (8h) — o decorator
não revalida `ativo` em cada requisição. Justificativa: mínimo viável para o
MVP; a revalidação por request (ou denylist/rotação de `SECRET_KEY`) fica fora
do escopo da issue 04c e pode ser endereçada em issue futura.

## Decisão (issue 04g): 422 vs 403 para vínculo advogado sem OAB

**Escolha: 422 Unprocessable Content, com `detail` genérico e LGPD-friendly
(`"vinculo com papel advogado exige oab preenchida"`).**

Racional:
- `403` implica credencial válida com acesso recusado (autorização); aqui o
  problema é **estado incompleto do recurso** — falta OAB no `User` para o
  papel pretendido, não uma negação de permissão. `422` (RFC 9110 §15.5.1)
  cobre "o servidor entende o tipo de mídia da requisição, mas as instruções
  são semanticamente inválidas".
- A mensagem **não vaza** dados sensíveis: não informa se o `User` tem OAB
  parcial (só número, só UF), não repete o login nem o OAB existente; apenas
  nomeia o requisito do papel.
- A guarda vive no serviço (`services/vinculo.py::check_papel_permitido`,
  usada por `create_vinculo_checked` e por `services/usuario.py`) e levanta
  `ValueError`; as rotas `POST /vinculos` e `POST /users` mapeiam esse
  erro para `422`.

## Vínculos

Rotas `POST /vinculos`, `DELETE /vinculos/{id}` e `GET /vinculos/escritorio/{id}`
(spec `docs/specs/vinculos-escritorio-atual.md`). Regra única de posse
(ADR-0008 §5, `services/vinculo.py::escritorios_administrados`): o admin
administra um Escritório quando é o responsável **ou** tem Vínculo nele. Fora
dela o Escritório responde como inexistente (anti-enumeração).

**`POST /vinculos`** (só admin; checagens nesta ordem):

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | (de `require_role`) | Quem chama não é admin | Autorização recusada |
| 404 | `usuario nao encontrado` | `user_id` inexistente **ou** de um User que o admin não pode ver (ver Usuários, lista e ações); o próprio admin sempre pode | Anti-enumeração |
| 404 | `escritorio nao encontrado` | `escritorio_id` inexistente **ou** de Escritório que o admin não administra | Anti-enumeração |
| 422 | `vinculo com papel advogado exige oab preenchida` | Papel `advogado` para User sem `oab_numero`/`oab_uf` | Mesma decisão da 04g |
| 409 | `vinculo ja existe` | O User já tem Vínculo nesse Escritório | Conflito com o estado atual do recurso |

**`DELETE /vinculos/{id}`** (só admin; checagens nesta ordem):

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | (de `require_role`) | Quem chama não é admin | Autorização recusada |
| 404 | `vinculo nao encontrado` | Vínculo inexistente **ou** de Escritório que o admin não administra | Anti-enumeração |
| 409 | `ultimo vinculo do usuario; desative o usuario` | Único Vínculo de um advogado ou assistente (o de um admin global pode ser removido); Vínculos de Escritórios já excluídos não contam | Conflito com o estado atual do recurso; nada é removido |

**`GET /vinculos/escritorio/{id}`** (qualquer usuário autenticado):

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 404 | `escritorio nao encontrado` | Admin que não administra o Escritório; não-admin sem Vínculo nele; Escritório inexistente | Anti-enumeração |

## Usuários (cadastro)

Rota `POST /users` (só admin; spec
`docs/specs/usuarios-e-escritorios-do-admin.md`). Cria o `User` (advogado ou
assistente) e o Vínculo no Escritório de `escritorio_id` no mesmo commit;
qualquer erro abaixo não grava nem um nem outro.

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | (de `require_role`) | Quem chama não é admin | Autorização recusada |
| 422 | (validação do Pydantic) | `oab_numero` vazio ou só com espaços; `oab_uf` fora de duas letras | Requisição semanticamente inválida |
| 422 | `papel admin so pode ser criado por create-admin` | Papel `admin`, com ou sem `escritorio_id` | Admins globais são criados só no servidor, com `scripts/manage.py create-admin` |
| 422 | `escritorio obrigatorio` | Sem `escritorio_id` (ou nulo) | Advogado e assistente têm sempre ao menos um Vínculo |
| 422 | lista de regras da senha | Senha fora de `password_policy` | Requisição semanticamente inválida |
| 409 | `login ja existe` | `login` já cadastrado | Conflito com o estado atual do recurso |
| 404 | `escritorio nao encontrado` | `escritorio_id` inexistente **ou** de um Escritório que o admin não administra (regra única de posse, ver Vínculos) | Anti-enumeração: escritório alheio responde como inexistente |
| 422 | `vinculo com papel advogado exige oab preenchida` | Papel `advogado` sem `oab_numero`/`oab_uf` | Mesma decisão da 04g |

## Usuários (lista e ações)

Rotas `GET /users`, `PATCH /users/{id}/desativar`, `POST /users/{id}/resetar-senha` e `PUT /users/{id}/oabs`
(só admin; spec `docs/specs/usuarios-e-escritorios-do-admin.md`). O admin vê os
Users com Vínculo num Escritório que administra (regra única de posse, ver
Vínculos), mais a si mesmo (ADR-0008 §5, `services/vinculo.py::usuarios_visiveis`).
`GET /users` devolve só esses; as ações conferem a visibilidade antes de
qualquer outra regra.

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | (de `require_role`) | Quem chama não é admin | Autorização recusada |
| 404 | `usuario nao encontrado` | `id` inexistente, malformado **ou** de um User que o admin não pode ver | Anti-enumeração: User alheio responde como inexistente |
| 409 | `ultimo admin ativo nao pode ser desativado` | Só em desativar: o User é o último admin ativo | Conflito com o estado atual do recurso |
| 422 | `OAB inválida: <número>/<UF>` | Só em `/oabs`: a OAB não tem a forma "12345" ou "12345-A" (pontos e zeros à esquerda são aceitos) ou a UF não existe | Requisição semanticamente inválida; nada é gravado |
| 422 | `OAB repetida: <número>/<UF>` | Só em `/oabs`: a mesma OAB duas vezes para o User, mesmo com grafias diferentes | Requisição semanticamente inválida; nada é gravado |
| 422 | (validação do Pydantic) | Só em `/oabs`: falta `oab_numero`, `oab_uf` ou `oabs_suplementares` (a rota substitui tudo), número com mais de 20 caracteres ou campo desconhecido | Requisição malformada |
| 409 | `OAB principal obrigatória para usuário com vínculo de advogado` | Só em `/oabs`: `oab_numero` e `oab_uf` vazios para quem tem Vínculo `advogado`; Vínculos de Escritórios já excluídos não contam | Conflito com o estado atual do recurso; nada é gravado |

Uma OAB que outro User já tem não é erro, e a resposta não o revela.

## Relatórios (Procuração por Cliente)

Rota `GET /reports/procuracao/{id_cliente}` (spec
`docs/specs/procuracao-por-cliente-access.md`).

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | `sem vínculo com o escritório` | Usuário (inclusive admin global) sem vínculo com escritório | Autorização recusada (mesmo detail de `require_vinculo`) |
| 403 | `apenas advogados vinculados ao escritório podem gerar a procuração` | Vínculo com papel `assistente` | Autorização recusada: só o `advogado` vinculado pode ser outorgado |
| 404 | `Cliente não encontrado ou não pertence ao seu escritório` | Cliente inexistente ou de outro escritório | Anti-enumeração em tenant |
| 404 | `Escritório do usuário não encontrado` | O vínculo aponta para um Escritório que não existe mais | Recurso inexistente |
| 409 | `OAB do advogado não cadastrada` | Advogado logado sem `oab_numero` ou `oab_uf` | Conflito com o estado atual do recurso |
| 422 | `id_cliente em formato inválido` | `id_cliente` fora do formato UUID | Requisição semanticamente inválida |
| 500 | `Não foi possível decifrar os dados sensíveis do cliente` | CPF cifrado do cliente não decifra com a `APP_CRYPTO_KEY` atual | Falha interna; nenhum dado sensível é exposto |

### Por que 409 aqui e 422 na decisão 04g

Na 04g a OAB ausente invalida **a requisição de criar um vínculo** `advogado`:
o corpo pede um estado que o `User` não suporta, então `422`. Na Procuração a
requisição (um GET com `id_cliente` válido) está correta; quem está incompleto
é **o vínculo já existente**, do qual se tenta emitir um documento. A recusa é
um conflito com o estado atual do recurso — `409` (RFC 9110 §15.5.10) —
resolvido cadastrando a OAB, não corrigindo a requisição.

## Relatórios (Contrato por Cliente)

Rotas `GET /reports/contrato/{id_cliente}/processos` (listagem do diálogo) e
`GET /reports/contrato/{id_cliente}?id_processo=…` (PDF) (spec
`docs/specs/contrato-por-cliente.md`). As linhas marcadas "só PDF" não ocorrem
na listagem.

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | `sem vínculo com o escritório` | Usuário (inclusive admin global) sem vínculo com escritório | Autorização recusada (mesmo detail de `require_vinculo`) |
| 403 | `apenas advogados vinculados ao escritório podem gerar o contrato` | Vínculo com papel `assistente` | Autorização recusada: só o `advogado` vinculado pode ser contratado |
| 404 | `Cliente não encontrado ou não pertence ao seu escritório` | Cliente inexistente ou de outro escritório | Anti-enumeração em tenant |
| 404 | `Processo não encontrado para este cliente` | Só PDF: Processo inexistente, de outro escritório ou de outro Cliente | Anti-enumeração em tenant |
| 404 | `Reclamado do processo não encontrado` | Só PDF: Reclamado do Processo inexistente ou de outro escritório | Recurso inexistente |
| 404 | `Escritório do usuário não encontrado` | Só PDF: o vínculo aponta para um Escritório que não existe mais | Recurso inexistente |
| 409 | `OAB do advogado não cadastrada` | Só PDF: advogado logado sem `oab_numero` ou `oab_uf` | Conflito com o estado atual do recurso (mesma decisão da Procuração) |
| 422 | `id_cliente em formato inválido` | `id_cliente` fora do formato UUID | Requisição semanticamente inválida |
| 422 | `id_processo em formato inválido` | Só PDF: `id_processo` fora do formato UUID | Requisição semanticamente inválida |
| 422 | (validação do FastAPI) | Só PDF: `id_processo` ausente da query | Requisição semanticamente inválida |
| 500 | `Não foi possível decifrar os dados sensíveis do cliente` | Só PDF: CPF cifrado do Cliente não decifra com a `APP_CRYPTO_KEY` atual | Falha interna; nenhum dado sensível é exposto |
| 500 | `Não foi possível decifrar os dados sensíveis do reclamado` | Só PDF: CPF/CNPJ cifrado do Reclamado não decifra com a `APP_CRYPTO_KEY` atual | Falha interna; nenhum dado sensível é exposto |

## Relatórios (Processos por Reclamado)

Rota `GET /reports/processos-por-reclamado/{id_reclamado}` (spec
`docs/specs/processos-por-reclamado.md`). Advogados e assistentes vinculados
podem gerar; para assistentes o valor da causa sai em branco.

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | `sem vínculo com o escritório` | Usuário (inclusive admin global) sem vínculo com escritório | Autorização recusada (mesmo detail de `require_vinculo`) |
| 404 | `Reclamado não encontrado ou não pertence ao seu escritório` | Reclamado inexistente ou de outro escritório | Anti-enumeração em tenant |
| 404 | `Nenhum processo cadastrado para este reclamado` | Reclamado do escritório sem nenhum Processo do escritório | Recurso inexistente: não há o que relatar |
| 404 | `Escritório do usuário não encontrado` | O vínculo aponta para um Escritório que não existe mais | Recurso inexistente |
| 422 | `id_reclamado em formato inválido` | `id_reclamado` fora do formato UUID | Requisição semanticamente inválida |
| 500 | `Não foi possível decifrar os dados sensíveis do reclamado` | CPF/CNPJ cifrado do Reclamado não decifra com a `APP_CRYPTO_KEY` atual | Falha interna; nenhum dado sensível é exposto |
| 500 | `Não foi possível decifrar os dados sensíveis do cliente` | CPF cifrado do Cliente (autor) de algum Processo não decifra com a `APP_CRYPTO_KEY` atual | Falha interna; nenhum dado sensível é exposto |

## Processos (cadastro)

Rota `POST /processos` (spec `docs/specs/processo-cadastro-modal.md`).

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | `sem vínculo com o escritório` | Usuário (inclusive admin global) sem vínculo com escritório | Autorização recusada (mesmo detail de `require_vinculo`) |
| 403 | `apenas advogado ou admin pode informar valor da causa` | Assistente envia `valor_causa` | Autorização recusada (ADR-0001) |
| 422 | `cliente não encontrado no escritório` | `id_cliente` inexistente ou de outro escritório | Corpo referencia uma entidade inválida |
| 422 | `reclamado não encontrado no escritório` | `id_reclamado` inexistente ou de outro escritório | Corpo referencia uma entidade inválida |
| 422 | (validação do Pydantic) | Número CNJ fora do padrão, Observação fora de 2..2000 caracteres, valor da causa negativo, acima de 99.999.999,99 ou com mais de 2 casas | Requisição semanticamente inválida |

### Por que 422 e não 404 para Cliente/Reclamado

O recurso da rota (`/processos`) existe; o que está errado é **um id dentro do
corpo**, que não aponta para um Cliente ou Reclamado do escritório. Um 404
diria que a URL não existe; aqui a requisição é bem formada mas
semanticamente inválida — `422`. A mesma mensagem cobre "inexistente" e "de
outro escritório", para não revelar dados de outros tenants (ADR-0008). As
checagens rodam depois da checagem de permissão do valor da causa, então o 403
da assistente continua tendo precedência.

## Processos (filtros da lista e do relatório)

Rotas `GET /processos` e `GET /reports/processos` (mesmos filtros; spec
`docs/specs/dashboard-visao-do-escritorio.md`). Valor vazio de `area`, `rito`
ou `status` também é inválido.

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 400 | `data_autuacao_de invalida (YYYY-MM-DD)` / `data_autuacao_ate invalida (YYYY-MM-DD)` | Data fora do formato ISO | Requisição malformada |
| 400 | `data_autuacao_de nao pode ser maior que data_autuacao_ate` | Período invertido | Requisição malformada |
| 400 | `area invalida` | `area` fora do enum Área | Requisição malformada |
| 400 | `rito invalida` | `rito` fora do enum Rito | Requisição malformada |
| 400 | `status invalido` | `status` que não é um StatusProcesso nem `ativos` | Requisição malformada |
| 400 | `id_cliente em formato inválido` / `id_reclamado em formato inválido` | Id de parte fora do formato UUID | Requisição malformada |
| 403 | `sem vínculo com o escritório` | Usuário (inclusive admin global) sem vínculo com escritório | Autorização recusada (mesmo detail de `require_vinculo`) |

## Publicações

Rotas `GET /publicacoes`, `GET /publicacoes/{id}`, `GET` e `POST /publicacoes/busca`,
`PUT /publicacoes/busca/hora`, `POST /publicacoes/{id}/tratar`,
`POST /publicacoes/{id}/reabrir` e `POST /publicacoes/tratar-em-lote` (spec
`docs/specs/publicacoes-djen.md`). `advogado` e `assistente` recebem as mesmas respostas
(ADR-0017), menos em `GET` e `POST /publicacoes/busca` e em `PUT /publicacoes/busca/hora`
(spec `docs/specs/hora-da-busca-djen.md`).

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | `sem vínculo com o escritório` | Usuário (inclusive admin global) sem vínculo com escritório | Autorização recusada (mesmo detail de `require_vinculo`) |
| 404 | `publicacao nao encontrada` | `id` inexistente, fora do formato UUID **ou** de Publicação de outro Escritório; nada muda nem é marcado como lido | Anti-enumeração |
| 409 | `A busca de publicações está desligada nesta instalação.` | `POST /publicacoes/busca` sem `DJEN_BUSCA_LIGADA=true` | Conflito com o estado atual |
| 403 | `apenas advogados vinculados ao escritório podem buscar agora` | `POST /publicacoes/busca` de quem tem outro papel no Vínculo com o Escritório ativo; um admin vinculado como `advogado` pode | Autorização recusada |
| 409 | `Você não tem uma OAB válida cadastrada.` | `POST /publicacoes/busca` de quem não tem OAB a buscar, mesmo que um colega tenha | Conflito com o estado atual |
| 429 | `Uma busca já foi pedida há pouco. Aguarde N minutos para pedir outra.` | `POST /publicacoes/busca` a menos de 15 minutos do último pedido da mesma pessoa, em qualquer Escritório; o de um colega não conta; `Retry-After` traz os segundos | Limite de pedidos |
| 403 | `apenas advogados vinculados ao escritório podem escolher a hora da busca` | `PUT /publicacoes/busca/hora` de quem tem outro papel no Vínculo com o Escritório ativo; um admin vinculado como `advogado` pode, e só muda a própria hora | Autorização recusada |
| 422 | `Escolha uma hora entre 03:00 e 23:59. Antes das 03:00, as publicações do dia podem ainda não estar no DJEN.` | `PUT /publicacoes/busca/hora` com hora de 00:00 a 02:59; a hora em vigor fica | Requisição semanticamente inválida |
| 422 | (validação do Pydantic) | `PUT /publicacoes/busca/hora` com `hora` ausente, vazia ou fora do formato `HH:MM`, ou com campo desconhecido | Requisição malformada |
| 409 | `publicacao ja tratada` | `tratar` numa Publicação já Tratada; autor, data e nota do primeiro ficam | Conflito com o estado atual |
| 404 | `publicacao nao encontrada` | `tratar-em-lote` por `ids`: algum deles inexistente, fora do formato UUID ou de outro Escritório; nenhuma muda | Anti-enumeração |
| 409 | `a lista mudou; confira e tente de novo` | `tratar-em-lote` por `filtros`: o total filtrado já não é o `total` enviado; nenhuma muda | Conflito com o estado atual |
| 422 | (validação do Pydantic) | `tratar-em-lote` sem `ids` nem `filtros` com `total`, com os dois modos juntos, com lista vazia ou mais de 100 `ids`, ou com campo ou filtro desconhecido | Requisição malformada |
| 422 | (validação do Pydantic) | `limit` ou `offset` negativo ou que não é número | Requisição malformada |
| 422 | (validação do Pydantic) | Filtro inválido, inclusive vazio: `situacao` fora de `pendentes`, `tratadas`, `canceladas` e `todas`; `nao_lidas` ou `minhas` que não é booleano; data fora do formato ISO; `processo_id` fora do formato UUID | Requisição malformada |
| 422 | `data_de nao pode ser maior que data_ate` (dentro da validação do Pydantic) | Período invertido | Requisição malformada |
| 422 | (validação do Pydantic) | `nota` com mais de 2.000 caracteres ou campo desconhecido no corpo de `tratar` | Requisição semanticamente inválida |

`processo_id` de outro Escritório ou inexistente não é erro: a lista vem vazia.
`tipo`, `tribunal` e `busca` são texto livre e, vazios, não filtram. "Minhas" de quem
não tem OAB válida também vem vazia; `GET /me` traz `tem_oab_valida`, e a tela explica.

`reabrir` uma Publicação Pendente não é erro: responde 200 e não muda nada. No
`tratar-em-lote`, as já Tratadas também não são erro: ficam como estão, e `alteradas`
diz quantas mudaram.

O 409 aparece na página como
`Esta publicação já foi marcada como tratada por outra pessoa.`, seguido do estado atual.
Na página da Publicação, o 404 aparece como `Publicação não encontrada.` e qualquer outra
falha como `Erro ao carregar a publicação.`

`GET /publicacoes/busca` responde 200 em todos os estados da busca no DJEN, inclusive
quando ela falha: `estado` é `em_dia`, `buscando`, `atrasada`, `sem_oab` ou `desligada`, e
o erro técnico fica só em `buscas_djen` e nos logs. `visao` diz de quem é a resposta, pelo
Vínculo no Escritório ativo e não pelo papel global: `propria`, para `advogado`, fala só
das OABs dele, e nada do que acontece com as de um colega aparece; `escritorio`, para
`assistente`, fala das OABs de todos os advogados e traz os nomes dos afetados.
`busca_em_curso` diz se alguma espera a vez ou está rodando, `falhou` se a mais nova de
alguma OAB falhou e espera a nova tentativa, e `buscar_agora_em` quando a pessoa pode
pedir outra (vazio: já pode, ou é `assistente` e não pede). `hora_busca` é a hora da busca
diária de quem consulta e `proxima_busca_em` a próxima, repetida em `busca_extra_em`
enquanto ela for a busca extra; as três são vazias para o `assistente`, que não vê a hora
de ninguém, e as duas últimas também com a busca desligada ou sem OAB válida.
`PUT /publicacoes/busca/hora` responde o mesmo que `GET /publicacoes/busca` e salva a hora
mesmo nesses dois casos. Se a busca de hoje não foi feita e a hora nova já passou, ou a
busca extra não tem 05:00 a esperar, também a pede agora, e `busca_em_curso` vem
verdadeiro; isso não conta nos 15 minutos de "Buscar agora". Se a própria consulta falha,
a tela diz
`Não foi possível verificar se as publicações estão atualizadas. Confira no DJEN.` Recusas
de `POST /publicacoes/busca` aparecem como vieram; qualquer outra falha, como
`Erro ao pedir a busca de publicações.` As de `PUT /publicacoes/busca/hora` aparecem no
campo do diálogo, que não fecha; sem motivo do servidor,
`Erro ao alterar a hora da busca.`

## Dashboard (painel)

Rota `GET /painel` (spec `docs/specs/dashboard-visao-do-escritorio.md`). Sem
parâmetros além do `escritorio_id`; para assistentes a resposta só não traz
`valor_ativo` (não é erro).

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | `sem vínculo com o escritório` | Usuário (inclusive admin global) sem vínculo com escritório | Autorização recusada (mesmo detail de `require_vinculo`) |

## Escritórios

Rotas `POST /escritorios` e `/escritorios/{id}` (spec `docs/specs/usuarios-e-escritorios-do-admin.md`).
Mesma regra única de posse dos Vínculos: o admin só consulta, edita e apaga os
Escritórios que administra, e o mesmo vale para o logo e os Documentos do
Escritório. `GET /escritorios` lista só esses. O não-admin lê (`GET
/escritorios/{id}` e `GET /escritorios/{id}/logo`) os Escritórios em que tem
Vínculo. O 404 vem antes de ler ou alterar qualquer coisa e antes da validação
dos campos do corpo.

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | (de `require_role`) | Não-admin numa rota só de admin (lista, edição, exclusão, envio e remoção do logo, Documentos) | Autorização recusada |
| 404 | `escritorio nao encontrado` | Escritório inexistente, `id` fora do formato UUID, Escritório que o admin não administra ou, na leitura, de que o não-admin não é membro | Anti-enumeração |
| 422 | `responsavel nao encontrado` | `POST /escritorios`, ou `PUT /escritorios/{id}` que troca o Responsável, com `responsavel_id` inexistente **ou** de um User que o admin não pode ver (ver Usuários, lista e ações). Na edição, o Responsável atual é sempre aceito | Anti-enumeração: User alheio responde como inexistente; nada é gravado |
| 404 | `logo nao encontrado` | `GET /escritorios/{id}/logo` de um Escritório que o usuário pode ver, mas sem logo | Recurso inexistente |

## Documentos do Escritório (Seções)

Rotas `GET` e `PUT /escritorios/{id}/documentos/{documento}` (só admin; spec
`docs/specs/escritorio-secoes-dos-documentos.md`, ADR-0014). `documento` é
`declaracao-hipossuficiencia`, `procuracao` ou `contrato`. Um `422` no `PUT`
não altera o que estava salvo.

| Status | Detail | Quando ocorre | Semântica |
|--------|--------|----------------|-----------|
| 403 | (de `require_role`) | Quem chama não é admin | Autorização recusada |
| 404 | `documento nao encontrado` | `documento` fora dos três acima | Recurso inexistente |
| 404 | `escritorio nao encontrado` | Escritório inexistente, `id` fora do formato UUID **ou** Escritório que o admin não administra (ver Escritórios) | Anti-enumeração |
| 422 | `contratado só é aceito no documento contrato` | `contratado` enviado para a Declaração ou a Procuração | Requisição semanticamente inválida |
| 422 | `msg`: `no máximo 50 Seções por documento` | Mais de 50 Seções (`loc`: `["body", "secoes"]`) | Validação do corpo |
| 422 | `msg`: `título da Seção acima de 200 caracteres` | Título aparado com mais de 200 caracteres (`loc`: `["body", "secoes", i, "titulo"]`) | Validação do corpo |
| 422 | `msg`: `corpo da Seção acima de 200 KB` / `contratado acima de 200 KB` | JSON serializado do corpo (ou do CONTRATADO) acima de 200 KB | Validação do corpo |
| 422 | `msg`: `Seção sem título ou corpo` | Seção com título em branco e corpo sem conteúdo visível (`loc`: `["body", "secoes", i]`) | Validação do corpo |
| 422 | `msg`: `texto formatado inválido: <motivo>` | Corpo ou CONTRATADO fora da allowlist do texto formatado (nó, marca, atributo, cor ou tamanho não permitidos; lista com mais de 3 níveis; tabela mal formada) | Validação do corpo |

As `msg` de validação vêm sem o prefixo `Value error, ` do Pydantic. A aba do
documento mostra cada uma prefixada pela Seção do `loc` (`Seção 3: Seção sem
título ou corpo`); as demais saem como vieram.
