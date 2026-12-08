# Boas Práticas — Geração de Relatórios PDF

> **Nota**: Esta documentação complementa o conteúdo da Seção 13 de `docs/backend-patterns.md`, que foi removida e substituída por um ponteiro para o arquivo dedicado `docs/reports-best-practices.md`.

## Visão geral
O sistema FastAPI expõe um endpoint `GET /api/reports/generate` (hoje genérico) que gera um PDF programático via **ReportLab**. A partir desta documentação, cada tipo de relatório terá sua própria URL específica com parâmetros definidos.

## Formato sugerido de URL e parâmetros por tipo de relatório

### 1. Relatório de processos (Process Summary)
- **URL**: `http://<host>:8000/api/reports/generate?area=Trabalhista&rito=Ordinario&status=Em+Andamento&page=1`
- **Método**: `GET`
- **Parâmetros**:
  - `area` (str): Filtrar por área jurídica (ex.: `Trabalhista`, `Civel`, `Previdenciario`). *Valor padrão: nenhum filtro.*
  - `rito` (str): Filtrar por rito processual (ex.: `Ordinario`, `Sumario`, `Especial`). *Valor padrão: nenhum filtro.*
  - `status` (str): Filtrar por status do processo (`Cadastrado`, `Em Andamento`, `Concluido`, `Arquivado`). *Valor padrão: nenhum filtro.*
  - `id_reclamado` (str): Filtrar por ID do reclamado. *Valor padrão: nenhum filtro.*
  - `page` (int, padrão: `1`): Número da página para paginação (suportado para futuras expansões; hoje ainda retorna todo conjunto para simplicity).
- **Resposta**: `Content-Type: application/pdf`, `Content-Disposition: attachment; filename=relatorio_processos.pdf`.
- **Corpo (bytes)**: PDF formatado com cabeçalho/título, tabela com colunas fixas e rodapé com data/hora.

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
- **Comportamento**: Mesma implementação do `generate_process_summary` mas com possibilidade de incluir movimentos relacionados por `id_reclamado` ou `id_escritorio`.

---

## Problemas e soluções (checklist de validação)

| Problema | Causa | Solução |
|---|---|---|
| **Floating-point no valor da causa** | `float(p_valor)` usado em `generate_process_summary` (linha 188, 225). Float causa erro de precisão em valores monetários. | Usar `Decimal(str(value))` ou converter a string diretamente; ou manter valor como `money` no PostgreSQL e ler como `Decimal`. |
| **Falta de fontes Unicode** | Fontes DejaVu (`/usr/share/fonts/truetype/dejavu/`) não instaladas no host. PDF aparece em fonte padrão (Times/Arial) sem acentos. | Chamar `_ensure_fonts()` no `__init__` do `ReportService` ou garantir que o Dockerfile copie/expõe as fontes. |
| **Renderização de anotações Mermaid** | `note right of ...` no diagramma dentro do PDF pode renderizar mal em GitHub/GitLab dependendo da versão do viewer. | Testar em `mermaid.live`; se houver anotações críticas, removê-las ou mover para legenda externa. |
| **Isolamento cross-tenant (404 fora do escritório)** | `require_vinculo()` + `_tenant_matches(user["escritorio_id"], row)` retorna 404 se o usuário tentar acessar dados de outro escritório. | Garantir que a rota `/api/reports/generate` sempre inclua `user=Depends(current_user)` e `db: Session = Depends(get_db)`. |
| **Assistente não pode criar/alterar `valor_causa`** | Linha 115-116 (`put_cliente`) e linha 655-656 (`pop("valor_causa")`) removem o campo para assistente. | Documentar nos docs que assistente tem leitura-restrita de `valor_causa`. Se necessário, criar rota separada com `require_role("advogado", "admin")`. |
| **Overflow de `money` (PostgreSQL)** | `money` do PostgreSQL tem range ~±79 trilhões. Se processo tiver causa > 79T, o DB overflowa silenciosamente. | Documentar limite `<0..99999999.99>`; validar no serviço antes de persistir. |
| **Timestamps sem timezone** | `datetime.now(timezone.utc)` no footer; alguns campos de `createdAt/updatedAt` assumem UTC mas não declaram explicitamente. | Explicitamente anotar `tz=timezone.utc` nos modelos e documentar que todos os timestamps são UTC. |
| **Repositórios reais (busca de clientes/reclamados/movimentos)** | `list_processos`, `get_cliente`, `get_all_reclamados` levantam `NotImplementedError`. | Implementar repositórios com SQLModel/SQLAlchemy 2.0 `select()` nas funções de infra (`infra/database.py`). |
| **Margens fixas 20mm** | `SimpleDocTemplate(..., rightMargin=20*mm, ...)` hardcoded. | Caso haja necessidade de layout diferente (ex.: A5, impressão continua), parametrizar nas configs do `ReportService`. |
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

Ao recriar um relatório do Access no ReportLab, **reproduza a ordem e formatação exatas do PDF original**:

1. **Cabeçalho da firma** — centralizado, fonte 14–16 pt (ex.: "Setor Jurídico - Diniz Macedo Advogados")
2. **Endereço da firma** — mesma largura, fonte 10–11 pt (ex.: "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN")
3. **CEP/Telefone da firma** — mesma linha ou abaixo, fonte 10 pt (ex.: "CEP 59.625-620 - Telefone: (84) 3333-4444")
4. **Título do documento** — centralizado, negrito, 12–14 pt (ex.: "PROCURAÇÃO POR CLIENTE" / "DECLARAÇÃO DE HIPOSSUFICIÊNCIA")
5. **Declaração formal** — parágrafo principal com placeholders preenchidos dos dados do cliente
6. **Dados pessoais** — grid de 3 colunas com rótulos em negrito e valores normais: nome, CPF formatado `XXX.XXX.XXX-XX`, estado civil, profissão, telefone — fallback `"Não informado"`
7. **Endereço concatenado** — **formato exato do Access**: `[logradouro], [numero] - [bairro] - [cidade] - [uf] - [cep] - [complemento]`
8. **Data de geração** — `"Mossoró - RN, DD/MM/YYYY"` usando fuso `America/Fortaleza` (obrigatório)
9. **Assinatura** — linha `"_______________________________"` + nome do cliente em linha abaixo, ambos **centralizados horizontalmente**. Linha divisória opcional entre assinatura e nome para reforçar o layout padrão (opcional conforme especificação de layout visual).

**Fontes:** sempre chamar `_ensure_fonts()` no `ReportService.__init__` para registrar DejaVuSans/Vera/Helvetica (suporte a acentos). Ver `apps/api/src/services/report.py`.

### Nota: grid de dados pessoais no relatório de hipossuficiência

O relatório de hipossuficiência deve renderizar os dados pessoais do cliente em um **grid de 3 colunas sem bordas visíveis**, conforme o PDF original do Access (`RptDeclaraçãoHipossuficiência.pdf`):

- **Não usar** parágrafos verticais (lista de linhas com `Paragraph` um abaixo do outro) — isso fazia todos os dados ficarem em uma única coluna/linha.
- **Usar** `reportlab.platypus.Table` com 3 colunas e quantas linhas forem necessárias (mínimo 4 linhas: rótulo/valor alternados, já que Observações foi removido).
- Células vazias (`""` ou string vazia) são permitidas na coluna 3 quando não há conteúdo.
- Sem `('GRID', ...)` nem `('BOX', ...)` no `TableStyle` — ReportLab não renderiza bordas por padrão.
- Usar `Paragraph` dentro das células do Table para permitir quebra automática de texto longo (ex.: endereço com várias linhas).
- Texto dos rótulos e valores na cor cinza médio (0.251), alinhamento à esquerda.
- **Rótulos de campo em negrito** (linhas pares do grid, ex.: "Informações do Autor", "Estado Civil", "Profissão", "Endereço", "CPF") e valores em texto normal (linhas ímpares). Implementação: renderizar as células de rótulo com `<b>...</b>` no `Paragraph` (a família de fontes registrada em `_ensure_fonts()` já mapeia a face bold).
- Endereço integrado dentro da célula da coluna 1 (não como parágrafo separado abaixo da tabela).
- **Observações removidas** do relatório (excluídas da lista de dados pessoais e da tabela).

### Checklist reutilizável (copie para cada nova spec de relatório)

- [ ] Query Access identificada e convertida (colchetes, `&`, placeholder, acentos, FKs)
- [ ] Layout visual mapeado: 9 elementos acima confirmados contra PDF de referência
- [ ] Endpoint backend com tenant isolation (`require_vinculo()` + `_tenant_matches`)
- [ ] CPF formatado `XXX.XXX.XXX-XX` no PDF
- [ ] Data `DD/MM/YYYY` em `America/Fortaleza`
- [ ] Botão frontend na lista (`/clientes`), `fetch` GET, download automático via `Content-Disposition: attachment`
- [ ] Acessibilidade: `aria-label`, loading state, toast de sucesso/erro
- [ ] Testes: 200 + PDF válido, 422 UUID inválido, 404 cross-tenant, conteúdo PDF validado

---

## Exemplos de uso (cURL)

### Relatório completo de todos os processos
```bash
curl -o relatorio_processos.pdf "http://localhost:8000/api/reports/generate"
```

### Relatório filtrado por área e status
```bash
curl -o relatorio_filtrado.pdf "http://localhost:8000/api/reports/generate?area=Trabalhista&status=Em+Andamento"
```

### Relatório com page (paginação placeholder)
```bash
curl -o relatorio_page1.pdf "http://localhost:8000/api/reports/generate?page=1"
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
- **Isolamento tenant**: `docs/adr/...` — regras de `_tenant_matches` e `_membro_ou_admin`.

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
- Fontes DejaVuSans/DejaVuSerif (disponíveis em imagens Docker/Linux, suportam acentos e caracteres especiais do português)

### Exemplos de Uso
```bash
# Relatório completo de hipossuficiência
curl -O http://localhost:8000/api/reports/hipossufencia/00000000-0000-0000-0000-000000000099

# Relatório filtrado por cliente (exemplo com cliente válido)
curl -O http://localhost:8000/api/reports/hipossufencia/1fe3660b-9391-4776-a099-4cb126fb1930
```

### Tarefas Futuras
- Implementar repositórios reais para busca de clientes, reclamados e movimentos.
- Adicionar suporte a filtros de data (`data_autuacao_de`, `data_autuacao_ate`).
- Implementar paginação real no PDF (múltiplas páginas para grandes conjuntos).
- Adicionar relatórios adicionais: lista de clientes, movimentações processuais individuais.
- Permitir download via S3 ou armazenamento de arquivos gerados.

> **Recomendação**: Use PDF para relatórios processuais (assinados, impressos). Use CSV/XLSX apenas para exportação de dados brutos quando o cliente solicitar importação em outro sistema.
