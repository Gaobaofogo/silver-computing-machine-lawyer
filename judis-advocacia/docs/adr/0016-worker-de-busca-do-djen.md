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
