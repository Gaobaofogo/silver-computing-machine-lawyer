# ADR-0014: Seções em texto formatado (ProseMirror JSON → ReportLab)

**Status:** Accepted (2026-12-16)

Por pedido do PO, o conteúdo livre dos **Documentos do Escritório** (Declaração de Hipossuficiência, Procuração por Cliente, Contrato por Cliente) deixa de ser um conjunto fixo de colunas de texto simples no `Escritorio`, cada uma ligada a um título hard-coded no layout ("2 - OUTORGADO", "3 - ATIVIDADE" … "8 - FORO"). Passa a ser uma **lista ordenada de Seções por Documento**, definida pelo admin, cada uma com título opcional e corpo em **texto formatado**:

- **Formato do corpo:** documento **ProseMirror/TipTap em JSON**, guardado como está. O backend valida contra uma *allowlist* de nós e marcas (parágrafo com alinhamento, negrito, itálico, sublinhado, tachado, realce amarelo, tamanhos e cores de um conjunto fixo, listas, tabelas simples sem mesclagem, quebra de página) e percorre a árvore para montar os flowables do ReportLab. Nó, marca ou atributo fora da allowlist → 422. O `contratado` (corpo de "CONTRATADO", que continua fixo dentro de "1 - DAS PARTES") usa o mesmo formato.
- **Persistência:** tabela filha `secoes_documento` (`escritorio_id`, `documento`, `posicao`, `titulo`, `corpo`); a lista de um Documento é sempre substituída inteira numa transação (`PUT /escritorios/{id}/documentos/{documento}`), sem CRUD por Seção.
- **Títulos e numeração:** o título é digitado sem número; o PDF imprime "N - TÍTULO" em maiúsculas, numerando pela posição a partir da numeração fixa do Documento (Procuração a partir de 2, Contrato a partir de 3, Declaração sem número). Seção sem título não consome número. Os blocos montados a partir de dados (ficha do Cliente, Objeto do Contrato, data, assinaturas, testemunhas) continuam fixos no layout.
- **Migração:** os 9 textos antigos (`declaracao_hipossuficiencia`, `outorgado`, `contratado`, `atividade`, `das_despesas`, `atos_processuais`, `honorarios`, `duracao_e_rescisao`, `foro`) viram Seções (e o `contratado` em JSON) com os títulos que os relatórios imprimiam, uma linha por parágrafo, justificado; depois as colunas são removidas. Os PDFs existentes saem iguais.

**Opções consideradas:**
- **HTML sanitizado**: rejeitada; exigiria sanitização tipo bleach e um parser HTML → markup do ReportLab, mais frágil e com superfície de injeção maior. A árvore JSON é validada e percorrida sem parsing.
- **Lista em coluna JSON no `escritorios`**: rejeitada; `posicao` e `titulo` ficariam sem restrições no banco e a linha do Escritório cresceria a cada Documento.
- **Número digitado no título**: rejeitada; inserir ou reordenar Seções obrigaria a renumerar à mão.
- **Vários modelos nomeados por Documento** (ex.: contrato trabalhista × cível) e **campos variáveis** no corpo (`{{cliente.nome}}`): fora do escopo; o formato JSON permite acrescentar um nó de variável depois sem migrar os dados.

**Consequências:** o editor do frontend precisa produzir exatamente o subconjunto da allowlist (extensões TipTap restritas, tamanhos e cores fixos), e qualquer formatação nova exige mudar a allowlist e o renderizador do ReportLab ao mesmo tempo. O "tamanho Normal" é o tamanho de corpo de cada Documento, não um valor global.
