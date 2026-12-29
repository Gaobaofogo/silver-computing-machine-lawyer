# ADR-0012: Paginação de listas no servidor

**Status:** Accepted (2026-12-08)

As listas de domínio (`/clientes`, `/reclamados`, `/processos`, `/movimentos`) e `/admin/logs_acesso` paginam no servidor:
- Aceitam `limit`/`offset`.
- Adicionam `total` (contagem após os filtros) ao envelope já existente, por exemplo `{status, clientes, total}`. É uma mudança aditiva, então os consumidores atuais continuam funcionando, e o Dashboard pode ler totais com `limit=0` em vez de baixar listas inteiras.
- A ordem é fixa e estável: mais recentes primeiro (criação desc, id como desempate) para Processos, Movimentações e logs; ordem alfabética por nome para Clientes e Reclamados.
- Não há ordenação por coluna na v1.
- No frontend: 20 itens por página, `?page=` na URL junto dos filtros, e mudar um filtro volta à página 1. Uma `page` além da última mostra a última (troca o endereço com replace).
- A exportação (PDF/CSV) inclui **todas** as linhas filtradas, não apenas a página visível.
- As demais listas de admin (Escritórios, Usuários, Vínculos) são pequenas e paginam no cliente.

**Opção considerada:** `total` em um header `X-Total-Count`. Rejeitada porque exigiria expor o header via CORS e repassá-lo no proxy do Vite.

## Emenda (2026-12-29): Publicações

`/publicacoes` pagina do mesmo jeito, mas a ordem é outra: **data de disponibilização** desc, e não a de criação, porque uma busca pode trazer no mesmo dia Publicações de várias datas. O id do DJEN desc desempata e, como dois Processos do Escritório podem ter a mesma Publicação do DJEN, o id da Publicação desc vem por último. "Próxima pendente" segue essa ordem.

A aba **Publicações do Processo** também pagina no servidor, mas a página dela não vai para a URL: a aba aberta também não está na URL, e um `?page=` sozinho apontaria para uma lista que não aparece ao recarregar.
