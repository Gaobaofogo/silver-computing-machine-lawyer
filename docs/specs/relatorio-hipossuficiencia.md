> **Superseded by `declaracao-hipossuficiencia.md`** — esta spec está substituída por [`docs/specs/declaracao-hipossuficiencia.md`](declaracao-hipossuficiencia.md). Mantida apenas como histórico; não use como referência de layout.

## Problem Statement

O usuário precisa de um relatório PDF que gera a formal "Declaração de Hipossuficiência" (Declaration of Insufficient Means). Este documento é utilizado em procedimentos judiciais para comprovação de que o cliente tem recursos financeiros insuficientes para custear custos processuais, honorários advocatícios ou outras despesas relacionadas ao processo.

O usuário forneceu:
1. Um modelo PDF anexado (`RptDeclaraçãoHipossuficiência.pdf`) mostrando o formato esperado do documento, incluindo o cabeçalho do escritório advocacia (Setor Jurídico - Diniz Macedo Advogados), os dados pessoais do cliente (CPF, endereço, estado civil, profissão, telefone, observações) e um texto de declaração.
2. Uma query SQL do Microsoft Access que especifica os campos de dados exatos a recuperar do sistema.

Atualmente, não existe endpoint no backend para gerar este tipo específico de relatório, e nem existe botão na página de clientes para acionar a geração. O serviço existente de relatórios apenas suporta resumos de processos via `GET /api/reports/generate`.

O SQL de acesso usado para buscar os dados do cliente é:

```sql
SELECT Cliente.IdCliente, Cliente.Nome, Cliente.CPF, Cliente.Telefone, EstadoCivil.Nomenclatura, Cliente.Profissão, Cliente.Observação, [Cliente.Endereço] & ", " & [Cliente.Número] & " - " & [Cliente.Bairro] & " - " & [Cliente.Cidade] & " - " & [Cliente.UF] & " - " & [Cliente.Cep] & " - " & [Cliente.Complemento] AS Logradouro
FROM EstadoCivil INNER JOIN Cliente ON EstadoCivil.IdArea = Cliente.IdEstadoCivil
WHERE (((Cliente.IdCliente)=[Informe o Código do Cliente]));
```

O relatório deve ficar no mesmo molde e template do relatório gerado no Access (basear-se no PDF anexado).

## Solution

Criar um novo endpoint FastAPI que gera um PDF de Declaração de Hipossuficiência para um cliente específico, e adicionar um botão na página "/clientes" do frontend que acione esse endpoint.

O endpoint:
- `GET /api/reports/hipossufencia/{id_cliente}` — gera a declaração de hipossuficiência para o cliente identificado por `id_cliente`
- Consulta o cliente no banco de dados (isolamento por tenant/escritório)
- Gera PDF usando ReportLab seguindo o layout do modelo fornecido
- Retorna `Response(content=pdf_bytes, media_type="application/pdf", headers={"Content-Disposition": ...})`

O frontend:
- Adiciona um botão na página de listagem de clientes (`/clientes`)
- O botão, ao ser clicado, chama o endpoint do backend e inicia o download do PDF
- O botão aparece para cada cliente (na linha) ou como ação global com seleção de cliente — definido nas user stories

## User Stories

1. As a lawyer, I want a button on the "/clientes" page to generate the Declaração de Hipossuficiência PDF for a client, so that I can quickly provide the document for court submissions.
2. As a lawyer, I want the button to be available for each client in the client list, so that I can generate declarations for specific clients individually.
3. As a lawyer, I want clicking the button to trigger the backend endpoint and download the PDF automatically, so that the workflow is seamless without leaving the page.
4. As a client, I want my declaration to include my full name so the court can identify me.
5. As a client, I want the declaration to include my CPF number so the court can verify my identity.
6. As a client, I want the declaration to include my current address (logradouro, número, bairro, cidade, UF, CEP, complemento) so the court has my official residential information.
7. As a client, I want the declaration to state my profession so the court can understand my income source and assess my financial situation.
8. As a client, I want the declaration to include my state civil status so the court can consider family circumstances.
9. As a client, I want the declaration to include my telephone so the court can contact me.
10. As a client, I want the declaration to include my observations so the court has complete information about my situation.
11. As a lawyer, I want the generated PDF to match the same template and layout as the existing Access report (RptDeclaraçãoHipossuficiência.pdf), so that the document is consistent with legacy output.
12. As a system administrator, I want only authenticated users with office linkage to access this report, so that client data remains isolated per tenant.

## Critical Steps for Implementation

### 1. Pré-processamento da query SQL do Access

A query SQL do Access **não pode ser executada diretamente** no PostgreSQL. Antes de qualquer consumo, deve ser realizada a seguinte tradução:

- **Remover colchetes `[...]` dos nomes de coluna** (ex.: `Cliente.Endereço` → `endereco`, `Cliente.Número` → `numero`, etc.)
- **Substituir `&` por `||`** para concatenação de strings (ex.: `[Endereço] & ", " & [Número]` → `endereco || ', ' || numero`)
- **Substituir o placeholder `[Informe o Código do Cliente]`** por um parâmetro nomeado (ex.: `:id_cliente` / bind param)
- **Verificar FK**: `EstadoCivil.IdArea = Cliente.IdEstadoCivil` continua válido; mapear `Observação` (com acento) como campo opcional `observacao`
- **Incluir `Cliente.Telefone`** (campo extra comparado à procuração)

### 2. Layout visual do PDF (correspondente ao template do Access)

- **Cabeçalho firmado**: `"Setor Jurídico - Diniz Macedo Advogados"` centralizado, fonte maior (14–16 pt)
- **Linha de endereço da firma**: `"Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN"`
- **CEP e telefone da firma**: `"CEP 59.625-620 - Telefone: (84) 3333-4444"`
- **Título do documento**: `"DECLARAÇÃO DE HIPOSSUFICIÊNCIA"` centralizado, negrito
- **Declaração formal**: `"Eu, {nome}, {nacionalidade}, {estado_civil}, {profissao}, portador do CPF nº {cpf_formatado}, residente e domiciliado em {endereco_concatenado}, telefone {telefone}, declaro, para os devidos fins de direito, que sou hipossuficiente..."` (texto completo conforme PDF anexo)
- **Dados pessoais**: nome, CPF formatado `XXX.XXX.XXX-XX`, estado civil, profissão, telefone, observação (fallback `"Não informado"`)
- **Endereço concatenado**: `[logradouro], [numero] - [bairro] - [cidade] - [uf] - [cep] - [complemento]` (exatamente como no template do Access)
- **Data de geração**: `"Mossoró - RN, DD/MM/YYYY"` usando fuso `America/Fortaleza`
- **Assinatura**: linha de sublinhado `"_______________________________"` seguida do nome do cliente

### 3. Botão frontend na página `/clientes`

- **Localização**: linha da tabela, coluna de ações (ao lado do botão de procuração, se ambos existirem)
- **Comportamento**: ao clicar, chamar `fetch('/api/reports/hipossufencia/${cliente.id}')` (GET); o navegador inicia download automático via header `Content-Disposition: attachment; filename=declaracao_hipossuficiencia_{id}.pdf`
- **Acessibilidade**: botão com `aria-label="Gerar Declaração de Hipossuficiência para {nome}"`, estado de loading enquanto o PDF é gerado, toast de sucesso/erro
- **Visuais**: usar tokens do ADR-0011 (paleta azul marinho `#1e3a5f`, fonte Inter, bordas arredondadas); ícone diferenciado do botão de procuração

### 4. Checklist de Conversão da Query

- [ ] Remover colchetes `[...]` dos nomes de coluna
- [ ] Substituir `&` por `||`
- [ ] Trocar placeholder `[Informe o Código do Cliente]` por bind param
- [ ] Mapear `Observação` (acento) para campo sem acento ou entre aspas
- [ ] Confirmar FK `EstadoCivil.IdArea = Cliente.IdEstadoCivil`
- [ ] Incluir `Telefone` na seleção de campos

### 5. Template reutilizável para novos relatórios

> Esta seção serve de modelo para qualquer relatório futuro que venha de uma query do Access. Ao receber uma nova query:
> 1. Identificar e remover colchetes `[...]`.
> 2. Trocar `&` por `||`.
> 3. Traduzir o placeholder `[Informe o ...]` por um bind param.
> 4. Mapear nomes com acento (`Observação`) para nomes sem acento ou entre aspas.
> 5. Confirmar a junção `INNER JOIN` corresponde ao modelo atual.
> 6. Só então usar a query traduzida no `ReportService`.
>
> **Layout visual:** sempre partir do PDF de referência do Access e reproduzir, na ordem: cabeçalho da firma → **linha divisória** → endereço da firma → **linha divisória** → título do documento → identificação do cliente ("Eu, ...") → **linha divisória** → dados pessoais em grid de 3 colunas sem bordas (inclui nome, estado civil, profissão, endereço concatenado no formato Access, CPF, telefone, observações) → **linha divisória** → declaração formal → data de geração (`America/Fortaleza`, `DD/MM/YYYY`) → **linha divisória** → assinatura (linha de sublinhado `"_______________________________"` + nome do cliente, ambos centralizados na horizontal). Usar fontes Unicode (`_ensure_fonts()`) e os tokens de UI do ADR-0011 para manter o padrão visual.

## Implementation Decisions

- Endpoint pattern follows existing report generation in the backend: tenant-isolated via authentication dependency, returns PDF bytes as `Response` with `Content-Disposition: attachment`.
- Report PDF generation uses ReportLab (same library used by existing report endpoints), matching the visual layout of the Access-generated PDF.
- The address field is concatenated from separate endereco components (logradouro, numero, bairro, cidade, UF, cep, complemento) into a single formatted string, matching the Access SQL concatenation pattern.
- CPF is formatted in the Brazilian mask (XXX.XXX.XXX-XX) for readability.
- The endpoint is accessible only to users with a valid tenant context (office link), ensuring LGPD-compliant data isolation.

## Testing Decisions

- Tests should validate external behavior only: endpoint returns 200 with valid PDF bytes, 422 for invalid UUID, 404 for client not found or belonging to another office.
- Follow existing test patterns used for the report-hipossuficiencia endpoint (test_api_hipossuficiencia.py).
- Verify PDF content includes the expected client fields (name, CPF, state civil, profession, address, telephone).

## Out of Scope

- Any report format other than PDF.
- Integration with email sending or external document storage.
- Editing or signing the declaration document within the frontend.

## Further Notes

- Spec follows project conventions: `docs/specs/<slug>.md` with lowercase hyphen-separated slugs; slug is `relatorio-hipossuficiencia`.
- Builds on existing `ReportService` class in `apps/api/src/services/report.py`; new method follows same pattern as `generate_process_summary`.
- The PDF template from `RptDeclaraçãoHipossuficiência.pdf` shows: header "Setor Jurídico - Diniz Macedo Advogados", address "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN – CEP 59.625-620", phone numbers, client details, and formal declaration text.
- Access SQL joins `EstadoCivil` with `Cliente` via `EstadoCivil.IdArea = Cliente.IdEstadoCivil`; current schema has `estado_civil` as enum directly on `Cliente`.
- Aligns with ADR-0001 (Cliente is always PF with CPF obrigatório and EstadoCivil obrigatório).
- Timezone for generation date: America/Fortaleza.
- **Added:** Critical steps for implementation (preprocess SQL, layout, frontend button, query checklist) and reusable template for future reports.
- **Layout fidedigno ao PDF original (RptDeclaraçãoHipossuficiência.pdf):**
  - Logo do escritório no topo (`/home/gabao/foto.jpg`), com espaço reservado caso falhe
  - Cabeçalho "Setor Jurídico - Diniz Macedo Advogados" em cinza escuro (0.4)
  - Endereço e contato do escritório na mesma cor cinza escuro (0.4)
  - Título "DECLARAÇÃO DE HIPOSSUFICIÊNCIA" com letter-spacing
  - Linha separadora entre cabeçalho e corpo
  - Tabela de dados em grid de 3 colunas sem bordas/linhas visíveis (grid structural apenas de alinhamento), com quantas linhas forem necessárias: rótulo na linha par e valor na linha ímpar. Colunas: col 1 = Informações do Autor / Endereço; col 2 = Estado Civil / CPF; col 3 = Profissão
  - **Rótulos de campo em negrito** (ex.: "Informações do Autor", "Estado Civil", "Profissão", "Endereço", "CPF"); valores em texto normal
  - Rótulos e valores na cor cinza médio (0.251)
  - Data e assinatura centralizadas, na cor cinza médio (0.251)
  - Uma única página
  - **Campo Observações removido** do relatório (não exibir a linha "Observações"/observação)