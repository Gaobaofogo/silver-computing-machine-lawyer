# ADR-0015: Publicações do DJEN, buscadas por OAB e só de Processos cadastrados

**Status:** Accepted (2026-12-28)

O sistema busca todo dia no DJEN as publicações das OABs dos advogados e guarda **apenas** as de Processos já cadastrados. As demais são descartadas em memória: não são gravadas, mostradas nem contadas. Cada publicação guardada é uma **Publicação**, entidade nova, que gera uma Movimentação ligada a ela.

- O número CNJ é comparado só com os Processos dos Escritórios em que o advogado dono da OAB tem Vínculo `advogado` (ADR-0008). Se o número existe em dois deles, cada Escritório recebe a sua Publicação, com seu próprio estado.
- São comparados os Processos de todos os status, porque a busca por OAB já traz tudo e um Processo arquivado pode ser reaberto.
- Ao cadastrar um Processo, ou preencher seu número CNJ, o sistema busca **pelo número** todo o histórico daquele caso, porque o que saiu antes foi descartado.

## Opções consideradas

- **Buscar por número, um pedido por Processo:** acha também o que não cita a OAB do advogado e dispensa OAB. Rejeitada pelo tempo, que cresce com o número de Processos (cerca de 50 minutos por 1.000) em uma instalação que divide um só limite de requisições entre todos os Escritórios.
- **Guardar as não cadastradas em uma lista "Sem processo":** avisaria sobre casos esquecidos. Rejeitada pelo usuário: só interessam os casos cadastrados. Também evita decidir de qual Escritório é um caso desconhecido.
- **Publicação como tipo de Movimentação:** rejeitada, porque teor longo, leitura por pessoa, "tratada" e cancelamento não fazem sentido em Movimentações digitadas.

## Consequências

- Um caso não cadastrado, ou com número CNJ errado, não gera **nenhum** aviso.
- Uma publicação que não cita a OAB buscada não é encontrada no dia a dia (em uma amostra pequena, 2 de 39).
- Uma OAB errada ou ausente deixa o advogado sem publicações, então o admin precisa poder corrigi-la.
- Mudar para guardar as descartadas não recupera o passado: ele teria de ser buscado de novo.
