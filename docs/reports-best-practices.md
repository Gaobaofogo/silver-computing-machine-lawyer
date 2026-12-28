# Boas Práticas — Geração de Relatórios PDF

> **Nota**: Esta documentação complementa o conteúdo da Seção 13 de `docs/backend-patterns.md`, que foi removida e substituída por um ponteiro para o arquivo dedicado `docs/reports-best-practices.md`.

## Visão geral
O sistema FastAPI gera PDFs programáticos via **ReportLab**, um endpoint por relatório sob `/reports` (Declaração de Hipossuficiência, Procuração, Contrato, Processos por Reclamado/Cliente, Processos filtrados e Relatório do Processo). Cada tipo de relatório tem sua própria URL específica com parâmetros definidos.

## Formato sugerido de URL e parâmetros por tipo de relatório

### 1. Relatório do Processo
- **URL**: `http://<host>:8000/reports/processo/{id_processo}`
- **Método**: `GET` (qualquer vínculo: `require_vinculo()`)
- **Resposta**: `Content-Type: application/pdf`, `Content-Disposition: attachment; filename=processo_{id_processo}.pdf`.
- **Corpo (bytes)**: uma página A4 que reproduz o `RptProcessoPorCliente` do Access. Spec [`docs/specs/relatorio-processo.md`](specs/relatorio-processo.md).
- **Erros**: 422 id malformado; 404 Processo inexistente/de outro escritório ou Escritório ausente; 403 sem vínculo; 500 documento que não decifra.

### 2. Relatório de clientes
- **URL proposta**: `http://<host>:8000/api/reports/clientes?limit=50&offset=0&nome_completo=&cpf=&estado_civil=`
- **Método**: `GET`
- **Parâmetros**:
  - `limit` (int): Quantidade máxima de registros (ex.: 50).
  - `offset` (int): Deslocamento para paginação (ex.: 0).
  - `nome_completo` (str): Filtrar por nome contém.
  - `cpf` (str): Filtrar por CPF exato.
  - `estado_civil` (str): Filtrar por estado civil (ex.: `Solteiro`, `Casado`).
- **Resposta**: JSON com lista de clientes (não PDF). Exemplos de schema:
  ```json
  [
    {
      "id": "string",
      "nome_completo": "João da Silva",
      "cpf": "123.456.789-00",
      "estado_civil": "Solteiro",
      "escritorio_id": "uuid"
    }
  ]
  ```

### 3. Relatório de movimentações
- **URL proposta**: `http://<host>:8000/api/reports/movimentacoes?processo_id=&tipo=&data_movimento=`
- **Método**: `GET`
- **Parâmetros**:
  - `processo_id` (str): Filtrar movimentações de um processo específico.
  - `tipo` (str): Tipo de movimentação (ex.: `Andamento`, `Desarquivamento`, `Andamento`).
  - `data_movimento` (str): Filtrar por data de movimentação (formato `dd/mm/aaaa`).
- **Resposta**: PDF ou JSON com lista de movimentações.

### 4. Relatório combinado (processos + movimentações)
- **URL proposta**: `http://<host>:8000/api/reports/combinadas?area=Trabalhista&status=Em+Andamento`
- **Método**: `GET`
- **Comportamento**: proposta; lista Processos com seus movimentos relacionados, filtrável por `id_reclamado` ou `id_escritorio`.

---

## Problemas e soluções (checklist de validação)

| Problema | Causa | Solução |
|---|---|---|
| **Floating-point no valor da causa** | `float(valor)` causa erro de precisão em valores monetários. | Usar `Decimal(str(value))` ou converter a string diretamente; ou manter valor como `money` no PostgreSQL e ler como `Decimal`. |
| **Falta de fontes Unicode** | Fontes DejaVu (`/usr/share/fonts/truetype/dejavu/`) não instaladas no host. PDF aparece em fonte padrão (Times/Arial) sem acentos. | Usar a Carlito empacotada (`select_fonts()` de `access_report`), que cai em `ensure_fonts()` sem os TTFs. |
| **Renderização de anotações Mermaid** | `note right of ...` no diagramma dentro do PDF pode renderizar mal em GitHub/GitLab dependendo da versão do viewer. | Testar em `mermaid.live`; se houver anotações críticas, removê-las ou mover para legenda externa. |
| **Isolamento cross-tenant (404 fora do escritório)** | `require_vinculo()` + `_tenant_matches(row.escritorio_id, user)` retorna 404 se o usuário tentar acessar dados de outro escritório. | Garantir que toda rota `/reports/...` inclua `user=Depends(current_user)` e `db: Session = Depends(get_db)`. |
| **Assistente não pode criar/alterar `valor_causa`** | Linha 115-116 (`put_cliente`) e linha 655-656 (`pop("valor_causa")`) removem o campo para assistente. | Documentar nos docs que assistente tem leitura-restrita de `valor_causa`. Se necessário, criar rota separada com `require_role("advogado", "admin")`. |
| **Overflow de `money` (PostgreSQL)** | `money` do PostgreSQL tem range ~±79 trilhões. Se processo tiver causa > 79T, o DB overflowa silenciosamente. | Documentar limite `<0..99999999.99>`; validar no serviço antes de persistir. |
| **Timestamps sem timezone** | `datetime.now(timezone.utc)` no footer; alguns campos de `createdAt/updatedAt` assumem UTC mas não declaram explicitamente. | Explicitamente anotar `tz=timezone.utc` nos modelos e documentar que todos os timestamps são UTC. |
| **Repositórios reais (busca de clientes/reclamados/movimentos)** | `list_processos`, `get_cliente`, `get_all_reclamados` levantam `NotImplementedError`. | Implementar repositórios com SQLModel/SQLAlchemy 2.0 `select()` nas funções de infra (`infra/database.py`). |
| **Query SQL do Access executada "como está"** | Colchetes `[...]` nos nomes de coluna, operador `&` para concatenação, placeholder `[Informe o Código do Cliente]` — sintaxe nativa do Access não reconhecida pelo PostgreSQL. | **Obrigatório:** pré-processar a query antes de usar no backend: (1) remover colchetes, (2) trocar `&` por `||`, (3) substituir placeholder por bind param (`:id_cliente`), (4) mapear nomes com acento (`Observação` → `observacao`), (5) confirmar FKs do INNER JOIN. Ver seção "Pré-processamento de queries SQL do Access" abaixo. |

---

## Pré-processamento de queries SQL do Access (padrão obrigatório)

Toda query SQL oriunda do Microsoft Access **deve passar por pré-processamento** antes de ser usada em código Python/PostgreSQL. As queries do Access usam sintaxe proprietária que falha ou produz resultados errados no PostgreSQL.

### Transformações obrigatórias

| Sintaxe Access | Conversão PostgreSQL | Exemplo |
|---|---|---|
| `[Tabela.Campo]` (colchetes) | `campo` (sem aspas, minúsculo, snake_case) | `[Cliente.Endereço]` → `endereco` |
| `string1 & string2` (concatenação) | `string1 || string2` | `[Endereço] & ", " & [Número]` → `endereco || ', ' || numero` |
| `WHERE (...) = [Informe o Código do Cliente]` | `WHERE campo = :param` (bind param) | `[Informe o Código do Cliente]` → `:id_cliente` |
| Nomes com acento (`Observação`, `Profissão`) | Sem acento ou entre aspas duplas (`"Observação"`) | `Observação` → `observacao` |
| `INNER JOIN` com nomes de tabela/campo Access | Verificar FK no modelo SQLAlchemy atual | `EstadoCivil.IdArea = Cliente.IdEstadoCivil` → validar |

### Exemplo de conversão completa

**Access (original):**
```sql
SELECT Cliente.IdCliente, Cliente.Nome, Cliente.CPF, EstadoCivil.Nomenclatura, Cliente.Profissão, 
[Cliente.Endereço] & ", " & [Cliente.Número] & " - " & [Cliente.Bairro] & " - " & [Cliente.Cidade] & " - " & [Cliente.UF] & " - " & [Cliente.Cep] & " - " & [Cliente.Complemento] AS Logradouro, 
Cliente.Observação
FROM EstadoCivil INNER JOIN Cliente ON EstadoCivil.IdArea = Cliente.IdEstadoCivil
WHERE (((Cliente.IdCliente)=[Informe o Código do Cliente]));
```

**PostgreSQL (convertida):**
```sql
SELECT 
    cliente.id_cliente, 
    cliente.nome, 
    cliente.cpf, 
    estado_civil.nomenclatura, 
    cliente.profissao, 
    (cliente.endereco || ', ' || cliente.numero || ' - ' || 
     cliente.bairro || ' - ' || cliente.cidade || ' - ' || 
     cliente.uf || ' - ' || cliente.cep || ' - ' || 
     cliente.complemento) AS logradouro, 
    cliente.observacao
FROM estado_civil INNER JOIN cliente ON estado_civil.id_area = cliente.id_estado_civil
WHERE cliente.id_cliente = :id_cliente
```

### Layout visual padrão (para relatórios baseados em template do Access)

Ao recriar um relatório do Access no ReportLab, **reproduza a ordem, os textos e a formatação exatos do PDF original** — não invente campos, parágrafos ou dados que não estejam nele.

- **Declaração de Hipossuficiência:** a fonte da verdade do layout (timbre, ficha do autor com Observações, a lista de Seções da Declaração do Escritório — sem numeração, corpo em texto formatado (ADR-0014; spec [`escritorio-secoes-dos-documentos`](specs/escritorio-secoes-dos-documentos.md)) —, data, assinatura, rodapé e coordenadas) é a spec [`docs/specs/declaracao-hipossuficiencia.md`](specs/declaracao-hipossuficiencia.md), conferida contra `docs/specs/RptDeclaraçãoHipossuficiência.pdf`.
- **Procuração por Cliente:** a fonte da verdade do layout (título espaçado, seção fixa "1 - OUTORGANTE" seguida da lista de Seções da Procuração do Escritório — título em maiúsculas numerado pela posição a partir de 2, contando só as Seções com título, e corpo em texto formatado (ADR-0014; spec [`escritorio-secoes-dos-documentos`](specs/escritorio-secoes-dos-documentos.md)) —, data, assinatura, paginação e coordenadas) é a spec [`docs/specs/procuracao-por-cliente-access.md`](specs/procuracao-por-cliente-access.md), conferida contra `docs/specs/RptProcuraçãoPorCliente.pdf`. Ela substitui `docs/specs/procuracao-por-cliente.md`. Timbre, ficha, rodapé e fontes são compartilhados com a Declaração.
- **Contrato por Cliente:** a fonte da verdade do layout (seção "1- DAS PARTES" com o CONTRATANTE, com as Observações do **Processo**, CONTRATADO em texto formatado do Escritório, seguido da régua que fecha "1- DAS PARTES", "2 - O OBJETO DO CONTRATO", depois a lista de Seções do Contrato do Escritório — título em maiúsculas numerado pela posição a partir de 3, contando só as Seções com título, e corpo em texto formatado (ADR-0014; spec [`escritorio-secoes-dos-documentos`](specs/escritorio-secoes-dos-documentos.md)) —, assinaturas, testemunhas, paginação sem timbre nem título nas páginas de continuação e coordenadas) é a spec [`docs/specs/contrato-por-cliente.md`](specs/contrato-por-cliente.md), conferida contra `docs/specs/RptContratoPorCliente.pdf`. Timbre, ficha, rodapé e fontes são compartilhados com a Procuração.
- **Processos por Reclamado:** a fonte da verdade do layout (título "Processo por Reclamado", uma ficha indivisível por Processo com Rito, Reclamado e CPF/CNPJ, autor e CPF, Área, data de autuação, valor da causa, Nome do rito e Observações do **Processo**, rodapé com a data por extenso e "Página X de Y", páginas de continuação com o título e sem timbre, e coordenadas) é a spec [`docs/specs/processos-por-reclamado.md`](specs/processos-por-reclamado.md), conferida contra `docs/specs/RptProcessosPorReclamadoIndividual.pdf`. Timbre, fontes, rodapé e paginação vêm do módulo compartilhado `access_report`.
- **Relatório do Processo:** uma página com a ficha de um único Processo (cabeçalho "Ação sobre {Área} - Rito {Rito}", número, autor e réu com documentos, Área, data de autuação, valor da causa, Nome do rito e Observações, rodapé com a data por extenso e "Página 1 de 1"). Spec [`docs/specs/relatorio-processo.md`](specs/relatorio-processo.md), conferida contra `docs/specs/RptProcessoPorCliente.pdf`; layout em `services/relatorio_processo.py`.
- **Processos por Cliente:** variante do Processos por Reclamado, com o título "Processo por Cliente" (página 1 e continuações) e só os Processos do Reclamado cujo autor é o Cliente escolhido; o resto do layout é idêntico. Spec [`docs/specs/processos-por-cliente.md`](specs/processos-por-cliente.md).
- **Processos filtrados (`/reports/processos`):** reaproveita as fichas do Processos por Reclamado, com linha opcional de filtros sob o título e, no caso só-Cliente, subtítulo por Reclamado. Uma régua fina no cinza dos rótulos separa fichas consecutivas (nenhuma antes da 1ª ficha nem no topo de uma página de continuação; na variante agrupada, também acima de cada subtítulo de Reclamado após o 1º); os relatórios por parte abertos em Reclamados/Clientes não a têm. Ver "Endpoint dos Processos filtrados" abaixo e a spec [`docs/specs/relatorios-processos-por-parte.md`](specs/relatorios-processos-por-parte.md) (tela: [`processos-gerar-pdf.md`](specs/processos-gerar-pdf.md)).
- Os dados do timbre (nome, endereço, telefone) vêm sempre do **Escritório** cadastrado — nunca de valores fixos ou de exemplo.
- Campos sensíveis criptografados em repouso (ADR-0009) devem ser **descriptografados** antes de formatar (ex.: CPF `XXX.XXX.XXX-XX`).
- Data/hora de geração no fuso `America/Fortaleza`, formato `DD/MM/AAAA HH:MM:SS` (ex.: "Mossoró - RN, 07/12/2026 14:05:09").
- **Logotipo:** o logo do Escritório do usuário, lido do armazenamento de objetos (ADR-0013) pela chave `escritorios.logo` com `read_escritorio_logo(store, escritorio)` (a rota recebe o store por `Depends(get_object_store)`), centralizado no eixo do timbre. Sem logo, com o objeto ausente, com o storage fora do ar (registra um aviso no log, sem o conteúdo) ou com imagem inválida, o relatório sai sem logo e o texto do timbre sobe para o espaço da caixa.

**Fontes:** Todo relatório do Access (Declaração de Hipossuficiência, Procuração, Contrato, Processos por Reclamado/Cliente e Relatório do Processo) usa a **Carlito** (OFL, métricas compatíveis com a Calibri do Access), empacotada em `apps/api/src/assets/fonts/carlito/` e selecionada por `select_fonts()` de `apps/api/src/services/access_report.py`. Sem os TTFs, cai na cadeia DejaVuSans → Vera → Helvetica via a API pública `ensure_fonts()` de `apps/api/src/services/report.py`, que devolve o nome da família registrada.

### Checklist reutilizável (copie para cada nova spec de relatório)

- [ ] Query Access identificada e convertida (colchetes, `&`, placeholder, acentos, FKs)
- [ ] Layout visual mapeado e confirmado contra o PDF de referência (ver spec do relatório)
- [ ] Endpoint backend com tenant isolation (`require_vinculo()` + `_tenant_matches`)
- [ ] CPF formatado `XXX.XXX.XXX-XX` no PDF
- [ ] Data/hora `DD/MM/AAAA HH:MM:SS` no fuso `America/Fortaleza`
- [ ] Botão frontend na lista (`/clientes`), `fetch` GET, download automático via `Content-Disposition: attachment`
- [ ] Acessibilidade: `aria-label`, loading state, toast de sucesso/erro
- [ ] Testes: 200 + PDF válido, UUID inválido (422 no path; 400 em filtros de query string, como `GET /reports/processos`), 404 cross-tenant, conteúdo PDF validado

---

## Exemplos de uso (cURL)

### Relatório do Processo
```bash
curl -b "access_token=<jwt>" -o processo.pdf "http://localhost:8000/reports/processo/<id_processo>"
```

### Exemplo de request JSON via schema
> *Nota*: Para relatórios que exigem dados de clientes ou movimentos (ex.: `/api/reports/clientes`), o schema de request seria:
> ```json
> {
>   "limit": 50,
>   "offset": 0,
>   "nome_completo": null,
>   "cpf": null,
>   "estado_civil": null
> }
> ```

---

## Referências de implementação

- **ReportLab Documentation**: https://libreportlab.readthedocs.io/
- **Padrão técnico**: este documento é a fonte canônica de geração de relatórios (ver Seção 13 de `docs/backend-patterns.md`, que mantém apenas um ponteiro para cá).
- **Vocabulário de domínio**: `GLOSSARY.md` — `Cliente`, `Processo`, `Reclamado`, `Area`, `Rito`, `EstadoCivil`.
- **Isolamento tenant**: `docs/adr/...` — regras de `_tenant_matches` e `escritorio_visivel`.

---

## Tabela de compatibilidade de formatos

| Formato | Quando usar | Biblioteca | Observação |
|---|---|---|---|
| **PDF** | Relatórios formais, impressão, assinatura digital, layout complexo | ReportLab | Suporta Unicode (DejaVu), tabelas, rodapé/headere. |
| **CSV** | Exportação de dados para planilhas (Excel/Google Sheets), importação em sistemas externos | Python `csv` stdlib | Não suporta formatação (moeda, data) rica; apenas valores separados por vírgula. |
| **XLSX** | Relatórios que precisam de formatação de células (cores, negrito, bordas), gráficos | `openpyxl` ou `pandas` | Maior tamanho de arquivo que CSV; pode lidar com maiores volumes que PDF. |

> **Recomendação**: Use PDF para relatórios processuais (assinados, impressos). Use CSV/XLSX apenas para exportação de dados brutos quando o cliente solicitar importação em outro sistema.

---

## Endpoint de Relatório de Hipossuficiência (Process Summary)

### URL e Parâmetros
- **GET** `/api/reports/hipossufencia/{id_cliente}`
- **Parâmetros obrigatórios**:
  - `id_cliente` (str, UUID): ID do cliente
  - `user` (User via dependency `current_user`): Usuário autenticado com vínculo ao escritório

### Resposta
- **Content-Type**: `application/pdf`
- **Headers**: `Content-Disposition: attachment; filename=declaracao_hipossufencia_{id_cliente}.pdf`
- **Body** (bytes): PDF formatado com:
  - Cabeçalho com título e endereço da firma
  - Dados do cliente (nome, CPF, estado civil, profissão, telefone, observação)
  - Endereço completo (logradouro + complemento)
  - Declaração formal de hipossuficiência
  - Rodapé com data/hora de geração

### Bibliotecas Utilizadas
- **ReportLab** (pure Python, alta controle, sem deps externas)
- Fonte Carlito empacotada via `access_report` (fallback `ensure_fonts()`: DejaVuSans → Vera → Helvetica); ver **Fontes** acima

### Exemplos de Uso
```bash
# Relatório completo de hipossuficiência
curl -O http://localhost:8000/api/reports/hipossufencia/00000000-0000-0000-0000-000000000099

# Relatório filtrado por cliente (exemplo com cliente válido)
curl -O http://localhost:8000/api/reports/hipossufencia/1fe3660b-9391-4776-a099-4cb126fb1930
```

## Endpoint da Procuração por Cliente

### URL e Parâmetros
- **GET** `/reports/procuracao/{id_cliente}` (no frontend, via proxy: `/api/reports/procuracao/{id_cliente}`)
- `id_cliente` (UUID): Cliente do escritório do usuário logado.
- **Autorização:** exige vínculo `advogado` com o escritório. O advogado logado é o **outorgado** da procuração (nome, OAB e endereço do escritório). Admin global só gera depois de se autovincular como `advogado`.

### Respostas
- **200** `application/pdf`, `Content-Disposition: attachment; filename=procuracao_por_cliente_{id_cliente}.pdf`. O PDF traz o CPF completo do outorgante (descriptografado).
- **403** sem vínculo com o escritório, ou com vínculo `assistente` ("apenas advogados vinculados ao escritório podem gerar a procuração").
- **404** Cliente inexistente ou de outro escritório.
- **404** Escritório do usuário não encontrado (o vínculo aponta para um Escritório inexistente): "Escritório do usuário não encontrado".
- **409** advogado sem OAB cadastrada (número ou UF): "OAB do advogado não cadastrada".
- **422** `id_cliente` fora do formato UUID.
- **500** CPF do cliente não decifra com a chave atual: "Não foi possível decifrar os dados sensíveis do cliente" (nenhum dado sensível é exposto).

### Auditoria LGPD
Cada geração grava uma linha em `logs_acesso` pelo middleware de `/reports`, só com metadados (usuário, rota, método, status). Nunca são registrados os bytes do PDF, o CPF descriptografado nem a OAB do advogado.

## Endpoints do Contrato por Cliente

### URL e Parâmetros
- **GET** `/reports/contrato/{id_cliente}/processos`: lista os Processos do Cliente para o diálogo de escolha (`processo_id`, `numero_processo`, `data_autua`, `area`, `rito`, `reclamado_nome`; nunca `valor_causa`, documentos ou observações). Ordem: `data_autua` desc (nulas por último), depois `created_at` desc.
- **GET** `/reports/contrato/{id_cliente}?id_processo={uuid}`: gera o PDF do contrato para um Processo do Cliente.
- **Autorização:** exige vínculo `advogado` com o escritório. O advogado logado é o **Contratado** (nome, OAB e endereço do escritório). Admin global só gera depois de se autovincular como `advogado`.

### Respostas
- **200** `application/pdf`, `Content-Disposition: attachment; filename=contrato_por_cliente_{id_cliente}_{id_processo}.pdf`. O PDF traz o CPF do Contratante e o CPF/CNPJ do Reclamado completos (descriptografados e mascarados no formato).
- **403** sem vínculo ou com vínculo `assistente` ("apenas advogados vinculados ao escritório podem gerar o contrato").
- **404** Cliente inexistente ou de outro escritório; "Processo não encontrado para este cliente"; "Reclamado do processo não encontrado"; "Escritório do usuário não encontrado".
- **409** "OAB do advogado não cadastrada".
- **422** ids fora do formato UUID ou `id_processo` ausente.
- **500** documento do cliente ou do reclamado não decifra com a chave atual.

### Auditoria LGPD
As duas rotas ficam sob `/reports`, então cada requisição grava uma linha em `logs_acesso` só com metadados. Nunca são registrados os bytes do PDF, CPF/CNPJ descriptografados, as Observações nem a OAB do advogado.


## Endpoint do Processos por Reclamado

### URL e Parâmetros
- **GET** `/reports/processos-por-reclamado/{id_reclamado}`: PDF com todos os Processos do Escritório contra o Reclamado, cada um com seu Cliente (autor). Ordem: `data_autua` desc (nulas por último), depois `created_at` asc.
- **Autorização:** qualquer vínculo (`advogado` ou `assistente`). Para `assistente` o **Valor da causa** sai em branco (o rótulo fica), a mesma regra de `GET /processos`. Admin global só gera depois de se autovincular.

### Respostas
- **200** `application/pdf`, `Content-Disposition: attachment; filename=processos_por_reclamado_{id_reclamado}.pdf`. O PDF traz o CPF/CNPJ do Reclamado e o CPF de cada autor completos (descriptografados e mascarados no formato).
- **403** sem vínculo.
- **404** "Reclamado não encontrado ou não pertence ao seu escritório"; "Nenhum processo cadastrado para este reclamado"; "Escritório do usuário não encontrado".
- **422** "id_reclamado em formato inválido".
- **500** "Não foi possível decifrar os dados sensíveis do reclamado" ou "… do cliente".

### Auditoria LGPD
A rota fica sob `/reports`, então cada requisição grava uma linha em `logs_acesso` só com metadados. Nunca são registrados os bytes do PDF, CPF/CNPJ descriptografados nem as Observações.


## Endpoints do Processos por Cliente

Variante do Processos por Reclamado (spec [`docs/specs/processos-por-cliente.md`](specs/processos-por-cliente.md)): mesmo builder e layout, com o título "Processo por Cliente" e o filtro pelo Cliente. Qualquer vínculo; para `assistente` o **Valor da causa** sai em branco.

### URL e Parâmetros
- **GET** `/reports/processos-por-cliente/{id_cliente}/reclamados`: opções do diálogo. **200** `{"reclamados": [{"reclamado_id", "nome", "quantidade_processos"}]}`, um item por Reclamado contra o qual o Cliente tem Processos no Escritório, ordenado por `nome` (sem diferenciar maiúsculas); lista vazia se o Cliente não tem Processos. Nunca traz documentos, valores ou observações.
- **GET** `/reports/processos-por-cliente/{id_cliente}?id_reclamado={uuid}`: PDF com os Processos do Reclamado cujo autor é o Cliente, na ordem do Processos por Reclamado.

### Respostas
- **200** `application/pdf`, `Content-Disposition: attachment; filename=processos_por_cliente_{id_cliente}_{id_reclamado}.pdf`.
- **403** sem vínculo.
- **404** "Cliente não encontrado ou não pertence ao seu escritório"; "Reclamado não encontrado ou não pertence ao seu escritório" (só o PDF); "Nenhum processo deste cliente contra este reclamado"; "Escritório do usuário não encontrado".
- **422** "id_cliente em formato inválido"; "id_reclamado em formato inválido"; `id_reclamado` ausente (422 padrão do FastAPI).
- **500** "Não foi possível decifrar os dados sensíveis do reclamado" ou "… do cliente".

### Auditoria LGPD
As duas rotas ficam sob `/reports`: cada requisição grava uma linha em `logs_acesso` só com metadados.

## Endpoint dos Processos filtrados

Relatório do botão "Gerar PDF" da página Processos (`/processos`; specs [`docs/specs/relatorios-processos-por-parte.md`](specs/relatorios-processos-por-parte.md) e [`docs/specs/processos-gerar-pdf.md`](specs/processos-gerar-pdf.md), que absorveu a antiga tela Relatórios). Usa a mesma validação e a mesma consulta de `GET /processos` (sem paginação), para que a tabela e o PDF nunca divirjam. As decisões (variante, ordem, agrupamento) ficam em `services/relatorio_processos_filtrados.py`; o desenho, em `services/processos_por_reclamado.py`.

### URL e Parâmetros
- **GET** `/reports/processos?id_cliente=&id_reclamado=&area=&rito=&data_autuacao_de=&data_autuacao_ate=`, todos opcionais e combinados com E. Datas em `YYYY-MM-DD`; `area`/`rito` são os valores dos enums.
- **Autorização:** qualquer vínculo (`require_vinculo()`). Para `assistente` o **Valor da causa** sai em branco (o rótulo fica).
- **Ordem das fichas:** `data_autua` desc (nulas por último), depois `created_at` asc, como nos outros relatórios de Processos.

### Layouts (pelas partes filtradas)

| `id_cliente` | `id_reclamado` | Título | Corpo | Arquivo |
|---|---|---|---|---|
| — | sim | "Processo por Reclamado" | uma ficha por Processo | `processos_por_reclamado_{id_reclamado}.pdf` |
| sim | sim | "Processo por Cliente" | uma ficha por Processo | `processos_por_cliente_{id_cliente}_{id_reclamado}.pdf` |
| sim | — | "Processos por Cliente" | agrupado por Reclamado: subtítulo (nome e documento) por grupo, grupos em ordem alfabética do nome de exibição; o subtítulo nunca fica sozinho no pé da página | `processos_por_cliente_{id_cliente}.pdf` |
| — | — | "Relatório de Processos" | uma ficha por Processo, cada uma com o seu Reclamado | `relatorio_processos.pdf` |

**Linha de filtros:** com Área, Rito ou período, sai uma linha sob o título, só com o que foi informado, ex.: "Área: Trabalhista · Rito: Ordinário · Autuação de 01/01/2025 até 31/12/2025" (ou "Autuação a partir de …" / "Autuação até …"). Sem esses filtros não há linha e o PDF fica igual ao do Access.

### Respostas
- **200** `application/pdf`, `Content-Disposition: attachment; filename=…` (tabela acima).
- **400** mesmas mensagens de `GET /processos`: "id_cliente em formato inválido"; "id_reclamado em formato inválido"; "area invalida"; "rito invalida"; "data_autuacao_de invalida (YYYY-MM-DD)" (idem `_ate`); "data_autuacao_de nao pode ser maior que data_autuacao_ate". Aqui o UUID malformado é **400**, não 422, porque é filtro de query string, como em `GET /processos`.
- **403** sem vínculo.
- **404** "Cliente não encontrado ou não pertence ao seu escritório"; "Reclamado não encontrado ou não pertence ao seu escritório"; "Nenhum processo encontrado para os filtros informados"; "Escritório do usuário não encontrado".
- **500** "Não foi possível decifrar os dados sensíveis do reclamado" ou "… do cliente".

### Auditoria LGPD
A rota fica sob `/reports`: cada requisição grava uma linha em `logs_acesso` só com metadados.


### Tarefas Futuras
- Implementar repositórios reais para busca de clientes, reclamados e movimentos.
- Implementar paginação real no PDF (múltiplas páginas para grandes conjuntos).
- Adicionar relatórios adicionais: lista de clientes, movimentações processuais individuais.
- Permitir download via S3 ou armazenamento de arquivos gerados.

> **Recomendação**: Use PDF para relatórios processuais (assinados, impressos). Use CSV/XLSX apenas para exportação de dados brutos quando o cliente solicitar importação em outro sistema.
