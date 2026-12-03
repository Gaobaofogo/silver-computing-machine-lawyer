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
