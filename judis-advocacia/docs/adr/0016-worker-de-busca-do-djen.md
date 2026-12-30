# ADR-0016: Um worker separado faz todas as buscas no DJEN

**Status:** Accepted (2026-12-28)

A busca diária precisa de algo sempre ligado, e o DJEN limita as requisições por IP, que todos os Escritórios da instalação dividem. Por isso um **worker** (mesmo código e imagem da API, outro serviço do Docker Compose) é o único que fala com o DJEN, uma requisição por vez. A API nunca chama o DJEN: ela grava um pedido de busca no Postgres, e o worker o atende. Não há Redis, Celery nem outro serviço de fila.

- A busca automática roda todo dia às 05:00 (America/Sao_Paulo) e, se falhar, tenta de novo a cada 30 minutos.
- Toda busca por OAB cobre os **últimos 30 dias** e ignora o que já está guardado, porque o DJEN não informa o que mudou. Essa única regra atende a primeira busca de uma OAB, os dias com o servidor desligado e os cancelamentos tardios.
- O aviso de falha é calculado pela API a partir da última busca concluída, e não pelo worker, para aparecer também quando o worker está parado.

## Opções consideradas

- **Agendador dentro da API:** rejeitado; reiniciar a API interrompe a busca, e duas cópias da API buscariam em dobro.
- **Cron do servidor:** rejeitado; fica fora do repositório e não atende pedidos feitos na tela.
- **Janela de 7 dias:** rejeitada; economiza poucos minutos, perde cancelamentos tardios e exige regra própria para OAB nova.

## Consequências

- Só pode haver **um** worker por instalação. Usar vários IPs para fugir do limite é uso abusivo segundo o CNJ.
- Um cancelamento feito mais de 30 dias depois da disponibilização não é percebido.

## Emenda (2026-12-30): cada advogado escolhe a hora da sua busca

A busca automática deixa de rodar às 05:00 para todos. Cada advogado tem a sua **Hora da busca** (03:00 a 23:59, padrão 05:00), que vale para todas as suas OABs em todos os seus Escritórios e que só ele altera. Continua uma busca por dia, com uma única exceção (a busca extra, abaixo), e o resto desta ADR não muda: um só worker, uma requisição por vez, janela de 30 dias e nova tentativa a cada 30 minutos.

- **O dia deixa de ser a unidade.** O worker e o status perguntam "quando foi a última vez que a hora deste advogado chegou?", e não "já passou das 05:00 de hoje?". É o que faz funcionar uma hora como 23:50, cujo prazo termina no dia seguinte.
- **Alterar a hora nunca deixa o dia sem busca.** Se a de hoje ainda não foi feita e a hora nova já passou, a busca entra na fila no momento da alteração, e a hora nova segue valendo a partir de amanhã. Se a de hoje já foi feita, a hora nova começa amanhã, e por isso alterá-la várias vezes não acumula buscas.
- **Busca extra.** Se a alteração deixaria mais de 24 horas entre a última busca e a próxima, o worker faz uma busca a mais, uma só vez, nas últimas 05:00 antes de a hora nova começar a valer. De 05:00 para 23:59, com a de hoje já feita: amanhã às 05:00 e às 23:59, e depois só às 23:59. Se a de hoje ainda não foi feita e não há 05:00 antes da hora nova, a busca extra é no momento da alteração: às 06:00, de 07:00 para 23:59, busca às 06:00 e às 23:59. Sem isso, o intervalo poderia chegar a cerca de 43 horas; com isso, uma alteração não deixa mais de 26.
- **A mesma OAB em duas contas** é buscada na hora de cada uma, e uma vez só se as horas forem iguais. Assim, a escolha feita em um Escritório não atrasa nem revela nada a outro.
- **O advogado vê só a sua busca:** o status, os avisos de falha e o "Buscar agora" passam a ser das OABs dele. O assistente continua vendo o status e os avisos do Escritório inteiro, sem o botão.

### Opções consideradas

- **Uma hora por Escritório:** era a recomendação técnica, porque a lista de Publicações e a marca de tratada são do Escritório todo. Rejeitada pelo usuário: a escolha é de cada advogado.
- **Uma hora para a instalação:** rejeitada; a escolha de um Escritório mudaria a dos outros.
- **Várias buscas por dia:** rejeitada; multiplica as requisições no limite que todos dividem, e o "Buscar agora" já atende o caso.
- **Permitir de 00:00 a 02:59:** rejeitada; o arquivo do dia do DJEN só fica pronto a partir das 03:00, e uma busca antes disso poderia trazer as Publicações do dia só no dia seguinte.
- **Aceitar o intervalo longo depois de adiar a hora,** só avisando na tela: rejeitada pelo usuário em favor da busca extra, que custa uma busca por alteração.
- **Avisos de falha para todos do Escritório,** como era: rejeitada pelo usuário.

### Consequências

- Em um Escritório **só de advogados**, ninguém é avisado quando a busca de um colega ausente falha, e ninguém pode pedi-la por ele.
- A lista do Escritório chega em partes durante o dia. Uma Publicação que cita dois advogados chega na hora do primeiro.
- O intervalo entre duas buscas pode chegar a 26 horas ao alterar a hora (de 03:00 para 05:00, com a de hoje já feita), ou a 29 com várias alterações seguidas na madrugada.
- Adiar a hora custa até uma busca a mais por OAB no limite de requisições que todos dividem.
- A hora escolhida é a de **entrar na fila**. Se muitos escolherem a mesma, as últimas terminam depois.
