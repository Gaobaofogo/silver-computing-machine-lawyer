# Spec Review: procuração-por-cliente (v2 — ajustada)

> **Status:** `superseded` — substituída por [`docs/specs/procuracao-por-cliente-access.md`](procuracao-por-cliente-access.md). O layout, o conteúdo jurídico e o outorgado (advogado logado) seguem a nova spec. A orientação de "template reutilizável" abaixo (tradução do SQL do Access, "Não informado" em campos vazios, cabeçalho fixo da firma) não se aplica mais. Mantida apenas como histórico.

## Problem Statement

O usuário precisa de um relatório PDF que gera a formal "Procuração por Cliente". Este documento é utilizado em procedimentos judiciais para comprovação de que o cliente está autorizado a atuar em processos. O relatório deve conter os dados do cliente conforme solicitado no Access e seguir o mesmo molde e template do relatório gerado no Access.

O usuário forneceu:
1. Um modelo PDF de exemplo (RptProcuraçãoPorCliente.pdf) mostrando o formato esperado do documento, incluindo o cabeçalho da firma (Setor Jurídico - [Nome da Firma]), os dados pessoais do cliente (CPF, endereço completo, estado civil, profissão, observações) e o texto da procuração.
2. Uma query SQL do Access que especifica os campos de dados exatos a recuperar do sistema.

Atualmente, não existe endpoint no backend para gerar este tipo específico de relatório, e nem existe botão na página de clientes para acionar a geração. O serviço existente de relatórios apenas suporta resumos de processos via `GET /api/reports/generate`.

O SQL de acesso usado para buscar os dados do cliente é:

```sql
SELECT Cliente.IdCliente, Cliente.Nome, Cliente.CPF, EstadoCivil.Nomenclatura, Cliente.Profissão, [Cliente.Endereço] & ", " & [Cliente.Número] & " - " & [Cliente.Bairro] & " - " & [Cliente.Cidade] & " - " & [Cliente.UF] & " - " & [Cliente.Cep] & " - " & [Cliente.Complemento] AS Logradouro, Cliente.Observação
FROM EstadoCivil INNER JOIN Cliente ON EstadoCivil.IdArea = Cliente.IdEstadoCivil
WHERE (((Cliente.IdCliente)=[Informe o Código do Cliente]));
```

O relatório deve ficar no mesmo molde e template do relatório gerado no Access (basear-se no PDF anexado).

## Solution

Criar um novo endpoint backend que gera um PDF de Procuração por Cliente para um cliente específico, e adicionar um botão na página "/clientes" do frontend que acione esse endpoint.

O endpoint:
- `GET /reports/procuracao/{id_cliente}` — gera a procuração por cliente para o cliente identificado por `id_cliente`
- Consulta o cliente no banco de dados com isolamento por tenant/escritório
- Gera PDF seguindo o layout do modelo fornecido
- Retorna o arquivo PDF para download automático no navegador

O frontend:
- Adiciona um botão na página de listagem de clientes (`/clientes`)
- O botão, ao ser clicado, chama o endpoint do backend e inicia o download do PDF
- O botão aparece para cada cliente na linha da tabela

## User Stories

1. As a lawyer, I want a button on the "/clientes" page to generate the Procuração por Cliente PDF for a client, so that I can quickly provide the document for court submissions.
2. As a lawyer, I want the button to be available for each client in the client list, so that I can generate procurements for specific clients individually.
3. As a lawyer, I want clicking the button to trigger the endpoint and download the PDF automatically, so that the workflow is seamless without leaving the page.
4. As a client, I want my procurement to include my full name so the court can identify me.
5. As a client, I want my procurement to include my CPF number so the court can verify my identity.
6. As a client, I want my procurement to include my current address (logradouro, número, bairro, cidade, UF, CEP, complemento) so the court can see my official residential information.
7. As a client, I want my procurement to state my profession so the court can understand my income source and assess my legal capacity.
8. As a client, I want my procurement to include my state civil status so the court can consider family circumstances.
9. As a client, I want my procurement to include my observations so the court has complete information about my situation.
10. As a lawyer, I want the generated PDF to match the same template and layout as the existing Access report (RptProcuraçãoPorCliente.pdf), so that the document is consistent with legacy output.
11. As a system administrator, I want only authenticated users with office linkage to access this report, so that client data remains isolated per tenant.

## Critical Steps for Implementation

### 1. Pré-processamento da query SQL do Access

A query SQL do Access **não pode ser executada diretamente** no PostgreSQL. Antes de qualquer consumo, deve ser realizada a seguinte tradução:

- **Remover colchetes `[...]` dos nomes de coluna** (ex.: `Cliente.Endereço` → `endereco`, `Cliente.Número` → `numero`, etc.)
- **Substituir `&` por `||`** para concatenação de strings (ex.: `[Endereço] & ", " & [Número]` → `endereco || ', ' || numero`)
- **Substituir o placeholder `[Informe o Código do Cliente]`** por um parâmetro nomeado (ex.: `:id_cliente` / bind param)
- **Verificar FK**: `EstadoCivil.IdArea = Cliente.IdEstadoCivil` continua válido; mapear `Observação` (com acento) como campo opcional `observacao`

### 2. Layout visual do PDF (correspondente ao template do Access)

- **Cabeçalho firmado**: `"Setor Jurídico - Diniz Macedo Advogados"` centralizado, fonte maior (14–16 pt)
- **Linha de endereço da firma**: `"Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN"`
- **CEP e telefone**: `"CEP 59.625-620 - Telefone: (84) 3333-4444"`
- **Declaração formal**: `"Eu, {nome}, por este instrumento particular de procuração..."`
- **Dados pessoais**: nome, CPF formatado `XXX.XXX.XXX-XX`, estado civil, profissão, telefone, observação (fallback `"Não informado"`)
- **Endereço concatenado**: `[logradouro], [numero] - [bairro] - [cidade] - [uf] - [cep] - [complemento]` (exatamente como no template do Access)
- **Declaração formal alternativa**: `"Declaro, para os devidos fins, que outorgou procuração ao advogado para atuar em meu nome..."`
- **Data de geração**: `"Mossoró - RN, DD/MM/YYYY"` usando fuso `America/Fortaleza`
- **Assinatura**: linha de sublinhado `"_______________________________"` seguida do nome do cliente

### 3. Botão frontend na página `/clientes`

- **Localização**: linha da tabela, coluna de ações
- **Comportamento**: ao clicar, chamar `fetch('/reports/procuracao/${cliente.id}')` (GET); o navegador inicia download automático via header `Content-Disposition: attachment; filename=procuracao_por_cliente_{id}.pdf`
- **Acessibilidade**: botão com `aria-label="Gerar Procuração por Cliente para {nome}"`, estado de loading enquanto o PDF é gerado, toast de sucesso/erro
- **Visuais**: usar tokens do ADR-0011 (paleta azul marinho `#1e3a5f`, fonte Inter, bordas arredondadas)

### 4. Checklist de Conversão da Query

- [ ] Remover colchetes `[...]` dos nomes de coluna
- [ ] Substituir `&` por `||`
- [ ] Trocar placeholder `[Informe o Código do Cliente]` por bind param
- [ ] Mapear `Observação` (acento) para campo sem acento ou entre aspas
- [ ] Confirmar FK `EstadoCivil.IdArea = Cliente.IdEstadoCivil`

### 5. Template reutilizável para novos relatórios

> Esta seção serve de modelo para qualquer relatório futuro que venha de uma query do Access. Ao receber uma nova query:
> 1. Identificar e remover colchetes `[...]`.
> 2. Trocar `&` por `||`.
> 3. Traduzir o placeholder `[Informe o ...]` por um bind param.
> 4. Mapear nomes com acento (`Observação`) para nomes sem acento ou entre aspas.
> 5. Confirmar a junção `INNER JOIN` corresponde ao modelo atual.
> 6. Só então usar a query traduzida no `ReportService`.
>
> **Layout visual:** sempre partir do PDF de referência do Access e reproduzir, na ordem: cabeçalho da firma → **linha divisória** → endereço da firma → **linha divisória** → dados pessoais → endereço concatenado no formato Access → declaração formal → **linha divisória** → data de geração (`America/Fortaleza`, `DD/MM/YYYY`) → **linha divisória** → assinatura (linha de sublinhado `"_______________________________"` + nome do cliente, ambos centralizados na horizontal). Usar fontes Unicode (`_ensure_fonts()`) e os tokens de UI do ADR-0011 para manter o padrão visual.

## Implementation Decisions

- Endpoint pattern follows existing report generation in the backend: tenant-isolated via authentication dependency, returns PDF bytes as `Response` with `Content-Disposition: attachment`.
- Report PDF generation uses ReportLab (same library used by existing report endpoints), matching the visual layout of the Access-generated PDF.
- The address field is concatenated from separate endereco components (logradouro, numero, bairro, cidade, UF, cep, complemento) into a single formatted string, matching the Access SQL concatenation pattern.
- CPF is formatted in the Brazilian mask (XXX.XXX.XXX-XX) for readability.
- The endpoint is accessible only to users with a valid tenant context (office link), ensuring LGPD-compliant data isolation.

## Testing Decisions

- Tests should validate external behavior only: endpoint returns 200 with valid PDF bytes, 422 for invalid UUID, 404 for client not found or belonging to another office.
- Follow existing test patterns used for the report-hipossuficiencia endpoint (test_api_hipossuficiencia.py).
- Verify PDF content includes the expected client fields (name, CPF, state civil, profession, address).

## Out of Scope

- Any report format other than PDF.
- Integration with email sending or external document storage.
- Editing or signing the procurement document within the frontend.

## Further Notes

- Spec follows project conventions: `docs/specs/<slug>.md` with lowercase hyphen-separated slugs; slug is `procuracao-por-cliente`.
- SQL joins `EstadoCivil` with `Cliente` via `EstadoCivil.IdArea = Cliente.IdEstadoCivil`; current schema has `estado_civil` as enum directly on `Cliente`.
- Aligns with ADR-0001 (Cliente is always PF with CPF obrigatório and EstadoCivil obrigatório).
- Timezone for generation date: America/Fortaleza.
- **Layout fidedigno ao modelo do PDF original (`RptProcuraçãoPorCliente.pdf`):**
  - Cabeçalho da firma no topo (cor cinza escuro 0.4)
  - Endereço e contato do escritório na mesma cor
  - Título "Procuração por Cliente" com letter-spacing
  - Dados pessoais (nome, CPF mascarado LGPD, estado civil, profissão, endereço concatenado no formato Access: logradouro, numero - bairro - cidade - uf - cep - complemento)
  - Observações incluídas (diferente do declaração de hipossuficiência — aqui o campo Observações é gerado)
  - Data de geração centralizada
  - Assinatura centralizada
  - Uma única página
