# ADR-0017: O teor das Publicações fica sem cifra e sem máscara

**Status:** Accepted (2026-12-28)

O teor de uma **Publicação** é guardado em texto claro e mostrado como publicado a todos os Vínculos, inclusive `assistente`, mesmo quando contém CPF ou CNPJ. É uma exceção deliberada ao ADR-0007 (assistente não vê CPF em texto puro) e ao ADR-0009 (CPF/CNPJ cifrados em repouso): o teor já é público no DJEN, e em texto claro pode ser pesquisado por palavra.

A exceção vale só para o teor da Publicação. CPF e CNPJ dos cadastros continuam cifrados e mascarados. A Movimentação gerada não copia o teor.

## Consequências

- O acesso às Publicações é registrado em `logs_acesso`, como o dos demais dados do Processo, e cópias de segurança do banco passam a conter esses textos.
- As Publicações são guardadas enquanto o Processo existir; excluir o Processo as exclui, com suas Movimentações do DJEN.
- **Em aberto, para um advogado confirmar:** se guardar o teor sem cifra, mostrá-lo sem máscara e não ter prazo de descarte atende à LGPD.
