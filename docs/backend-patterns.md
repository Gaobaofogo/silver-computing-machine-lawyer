# Padrões Técnicos — Backend (Arquitetura + API + Testes)

> **Referência apenas de padrões técnicos, NÃO definidores de entidades.** Todas as informações sobre campos, estrutura de entidades, enums e regras de domínio estão **apenas** em `judis-advocacia/GLOSSARY.md`. Neste documento existem apenas padrões de engenharia (FastAPI, SQLModel, testes, Docker). Nunca insira definições de modelos aqui — consulte sempre o glossário.

Referencia: `GLOSSARY.md`, `AGENTS.md`, `skills/repo` (`fastapi`, `python-type-safety`, `tdd`, etc.).

---

## 1. Escopo e Objetivo

Referencia para agentes que implementam a API REST, modelagem de dados, testes e containerizacao do sistema juridico. Nao e especificacao de implementacao — e guia de padroes.

---

## 2.1 Convenção de Idioma: Código vs Domínio

O código técnico é escrito em **inglês**; os nomes de domínio permanecem em **português** (vocabulário do `GLOSSARY.md`).

| Tipo | Regra | Exemplo |
|------|-------|---------|
| **Código técnico** (funções, classes, módulos, variáveis de controle) | Inglês | `create_client_service()`, `ClienteSchema`, `get_processo_by_id()`, `validar_cliente_pf` |
| **Nomes de domínio** (campos, tabelas, enums, endpoints quando refletem entidade) | Português / glossário | `cpf`, `estado_civil`, `id_processo`, `id_reclamado`, `Cliente` (modelo), `Reclamado`, `/clientes`, `/processos` |
| **Comentários / docs internos** | Português quando referem ao domínio jurídico; inglês quando são genéricos de engenharia | "Cliente sempre PF per ADR-0001" vs "Guard clause for validation" |
| **Mensagens ao usuário / API** | Português (dominio) para campos e erros; inglês apenas se for padrão técnico global | `"CPF do Cliente e obrigatorio"` (não "Client CPF is required") |

---

## 2. Referência única de entidades e campos (NÃO DUPLICAR)

> **REGRA PARA AGENTES:** Todas as informações sobre entidades (`Cliente`, `Reclamado`, `Processo`, etc.), seus campos, enums (`EstadoCivil`, `Area`, `Rito`, `StatusProcesso`, etc.), value objects (`Cpf`, `ValorCausa`, etc.) e invariantes de domínio estão **apenas** em `judis-advocacia/GLOSSARY.md`. Este documento (backend-patterns.md) é guia de padrões técnicos — **não contém definição de campos nem regras de negócio**.
>
> Quando precisar de qualquer campo, atributo, regra de obrigatoriedade, enumeração ou estrutura de entidade, **consulte apenas `judis-advocacia/GLOSSARY.md`**. Não insira informações de definição de entidades neste arquivo nem em nenhum outro documento além do glossário.
>
> `GLOSSARY.md` é a fonte única de verdade para o modelo de domínio deste projeto (single-context, conforme `AGENTS.md`).

---

## 3. Estrutura da API (FastAPI + SQLModel)

### 3.1 Dependencias e padroes

- **FastAPI** (`fastapi` skill): usar `Pydantic v2`; rotas com `APIRouter`; validacao via schemas.
- **SQLModel / SQLAlchemy 2.0** (`python-type-safety`): modelos com `table=True`; relacoes `Relationship`; chaves estrangeiras alinhadas ao glossario.
- **Async/await** (`fastapi-python`): endpoints async onde aplicavel (consultas, integrações externas); sync aceito para operacoes simples.

### 3.2 Endpoints referenciais (padroes de URL)

Usar nomes do glossario em ingles (versao tecnica) ou portugues (versao de dominio) — manter consistencia dentro do doc. Recomendado: mix, com endpoint em ingles para API, mas nomes de schema em portugues quando aplicavel.

```python
# Referencia de padrao
@router.get("/clientes")          # Lista de Clientes (PF)
@router.get("/clientes/{cpf}")     # Detalhe de Cliente
@router.post("/clientes")          # Criar Cliente (CPF + EstadoCivil obrigatorios)
@router.get("/reclamados")         # Lista de Reclamados (PF/PJ)
@router.get("/processos")         # Lista de Processos
@router.get("/processos/{id}")    # Detalhe de Processo
```

---

## 3.3 Error/Response Contract (LGPD — Mascaramento)

Referencia: `GLOSSARY.md` (Dados Sensiveis: CPF, RG, CTPS, PIS/PASEP sob LGPD).

| Situacao | Regra | Padrao |
|----------|-------|--------|
| Excecao de dominio levantada na rota | Mensagem nao deve expor CPF completo | Usar `mask_cpf(value)` ou `***.***.***-**`; incluir apenas os 4 ultimos digitos se necessario para identificacao. |
| Log de auditoria (audit log) | Registra acao (quem/criou/consultou) e referencia (id_processo, id_cliente), nao o dado sensivel completo | Log: `audit(action="consultar_cliente", id_cliente=123, timestamp=...)`; nao incluir `cpf_completo`. |
| Resposta de erro ao cliente | Se o erro envolve dados sensiveis, mascarar antes de incluir no JSON de resposta | `{"erro":"CPF do Cliente invalido","campo":"cpf","referencia":"***.***.***-**"}` |
| `observacoes` em erro | Se `observacoes` contiver dados sensiveis, nao incluir no trace/stack; usar `mask_observacoes()` | Nao logar `observacoes` completo; referenciar apenas `id_processo`. |

Implementacao: criar `utils/lgpd_mask.py` com `mask_cpf()`, `mask_cnpj()`, `mask_observacoes()`; importar no service/dependency; nunca no router direto.

---
## 3.4 Contrato de entrada: máscaras obrigatórias no frontend (CPF / CNPJ / Telefone / CEP)

> Esta seção registra um **contrato de interface** entre frontend e backend: o frontend DEVE aplicar máscara de entrada nos campos CPF, CNPJ, Telefone e CEP e submeter à API o valor **já no formato mascarado**, de forma que ele case com o regex validado pelo backend.

| Campo | Máscara (frontend) | Regex esperado pelo backend | Regra do schema/backend |
|-------|--------------------|-----------------------------|-------------------------|
| CPF | `000.000.000-00` | `^\d{3}\.\d{3}\.\d{3}-\d{2}$` | `CPF_REGEX` em `schemas/cliente.py` e `schemas/reclamado.py`; `cpf` obrigatório para PF. |
| CNPJ | `00.000.000/0000-00` | `^\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}$` | `CNPJ_REGEX`; obrigatório para `tipo=pj` do Reclamado; ADR-0001: Cliente não tem CNPJ. |
| Telefone | `(99) 9999-9999` ou `(99) 99999-9999` | `^\(\d{2}\) \d{4,5}-\d{4}$` (contrato de UI) | `telefone: str \| None` com `min_length=8`, `max_length=20` (Pydantic). Sem regex ainda no schema; a máscara do frontend é obrigatória para envio consistente. |
| CEP | `00000-000` | `^\d{5}-\d{3}$` (contrato de UI) | `cep: str` com `min_length=8`, `max_length=9` em `EnderecoSchema` (`schemas/endereco.py`, usado por Cliente e Reclamado); o formato mascarado (9 caracteres) satisfaz o limite, e a máscara do frontend é obrigatória para envio consistente. |

- **Consequência de descumprir o contrato**: se o frontend enviar dígitos crus (ex.: CPF `00000000000` sem pontos/traço), o Pydantic levanta `422 Unprocessable Entity` com `detail` apontando para o campo inválido. O backend **não** aplica máscara nem normalização automática — o valor deve chegar exatamente no padrão do regex.
- **Resposta de erro**: quando o backend rejeitar com `422`, o JSON `detail` contém `loc` (caminho do campo, ex.: `["body","cpf"]`) e `msg` com o regex violado; o frontend deve exibir esse `msg` ao usuário, não um erro genérico (ver `apiFetch`/`lib/api.ts` do frontend).
- **Retorno ao cliente**: CPF/CNPJ nunca voltam em texto puro para `assistente`; usar `mask_cpf()`/`mask_cnpj()` no serviço (LGPD). Ver `§3.3 Error/Response Contract (LGPD — Mascaramento)`.

---

## 4. Separacao de Validacao

Referencia: `fastapi`, `fastapi-python`, `python-patterns` (guard clauses).

Recomendado: adicionar `Depends(auth_verify)` como dependency nos endpoints que manipulam `Cliente`, `Reclamado` e `Processo` (LGPD exige controle de acesso). Nao implementar a logica completa neste documento de referencia — apontar para futuro ADR ou `docs/auth-pattern.md`.

Padrao minimo (pointer):

```python
# Referencia de seamless auth (sem implementacao completa aqui)
from dependencies.auth import auth_verify

@router.get("/clientes/{cpf}")
def consultar_cliente(
    cpf: str,
    auth: AuthPayload = Depends(auth_verify),  # dependency, nao if no router
    service: ClienteService = Depends(get_cliente_service)
):
    # Nenhum if de auth na rota; auth_verify levanta HTTPException se falhar
    return service.consultar_por_cpf(cpf, auth)
```

Nota: `auth_verify` nao esta definido neste documento — e um pointer para implementacao futura. Se for criado ADR, referenciar aqui.

---

### 4.1 Auth/Access-Control Seam — JWT Bearer Token (Padrao de Autenticacao)

Referencia: `fastapi`, `fastapi-python` (Pydantic v2, JWT dependencias), `python-type-safety`.

- **Token**: `JWT` com `Bearer` enviado no header `Authorization: Bearer <token>`.
- **Expiracao**: `exp` = 8 horas (ou conforme ADR futuro).
- **Payload**: `{ "sub": "advogado_123", "role": "advogado", "iss": "judis-jmd" }`; `role` usado para autorizacao (ADR-0001 contexto: Cliente = PF; Reclamado = PF/PJ).
- **Refresh**: token rotativo (refresh token armazenado em `httpOnly` cookie, nunca no frontend `localStorage`).
- **Revisao**: nao expor `CPF` ou `Observacoes` no payload JWT (LGPD); apenas identificadores internos (`sub`, `role`).

---

## 5. Separacao de Validacao (Router Fino — Padrao FastAPI)

Referencia: `fastapi`, `python-patterns` (guard clauses, composicao).
Objetivo: evitar `if`s de regra de negocio dentro da funcao da rota.

### 4.1 Padrao de separacao (3 camadas)

| Camada | Responsabilidade | Onde fica | O que nao faz |
|--------|------------------|-----------|---------------|
| **Schema (Pydantic)** | Validacao de ENTRADA: campos obrigatorios (`required`), formatos (`min_length`, `email`), tipos. | `schemas/cliente.py` | Nao valida regra de negocio (ex.: "Cliente nao pode ser PJ" — isso e do dominio, nao do formato). |
| **Dependency / Service** | Validacao de NEGOCIO: `Cliente = PF`, `CPF obrigatorio`, `EstadoCivil obrigatorio`, `Reclamado = PF ou PJ`. | `dependencies/validacao.py` ou `services/cliente_service.py` | Nao valida formato de campo (isso e do Pydantic); levanta `HTTPException` se a regra quebrar. |
| **Router (`@router.post`)** | Apenas orquestra: recebe schema validado, chama dependency/service, retorna resposta. | `routes/clientes.py` | Nenhum `if` de regra de negocio; nenhum `if campo_vazio`; apenas chamada de funcao. |

### 4.2 Exemplo de referencia (nao codigo completo)

```python
# Schema (validacao de ENTRADA — Pydantic automatico)
# Pattern regex obrigatorio para CPF (ADR-0001): ^\d{3}\.\d{3}\.\d{3}-\d{2}$
# CNPJ (quando aplicável a Reclamado PJ): ^\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}$
# Telefone/CEP: frontend DEVE enviar `(99) 99999-9999` / `00000-000` (ver §3.4 máscaras obrigatórias)
class ClienteSchema(BaseModel):
    cpf: str = Field(..., min_length=11, max_length=11)
    nome: str
    estado_civil: EstadoCivilEnum  # nao opcional — entrada valida
    # Sem campo CNPJ (ADR-0001); sem tipo "pj"

# Dependency / Service (validacao de NEGOCIO)
# Ex.: verificar se o cliente com esse CPF ja existe; se sim, rejeitar.
# Ex.: garantir que EstadoCivil e um valor do glossario.
# Levanta HTTPException se quebrar.

# Router (fino)
@router.post("/clientes")
def criar_cliente(
    cliente: ClienteSchema,
    service: ClienteService = Depends(get_cliente_service),
    validacao: ValidacaoCliente = Depends(validar_cliente_pf)
):
    # Nenhum if de regra; apenas delegacao
    return service.criar(cliente, validacao)
```

### 4.3 Regra: se encontrar `if` de negocio na rota, mover

- Se o `if` verifica campo vazio ou tipo → mover para `Pydantic` (`Field(...)`).
- Se o `if` aplica `ADR-0001` (`Cliente = PF`, `CPF = obrigatorio`) → mover para `dependency` ou `service`.
- Se o `if` formata resposta ou mascara `CPF` → mover para `service` ou `utils/mascara.py`, nao para rota.

---

## 6. Referência de invariantes (CONSULTAR APENAS `GLOSSARY.md`)

> **NÃO DUPLICAR AQUI:** As invariantes (`Cliente = PF`, `CPF obrigatório`, `EstadoCivil obrigatório`, `Reclamado = PF/PJ`, `ValorCausa`, `Observacoes` LGPD, etc.) estão definidas apenas em `judis-advocacia/GLOSSARY.md`. Este arquivo não contém definições de regra de negócio.
>
> Consultar `GLOSSARY.md` (seção 7 — Regras dos agregados) para invariantes completas.

---

## 7. Referência de modelagem (CONSULTAR APENAS `GLOSSARY.md`)

> **NÃO DUPLICAR AQUI:** A estrutura das tabelas (`Cliente`, `Reclamado`, `Processo`, `MovimentoProcessual`, etc.), os tipos (`String`, `money`, `UUID`, `DateTime`), multiplicidades (`1`, `0..1`, `1..*`) e associações estão apenas no glossário.
>
> Consultar `GLOSSARY.md` (seções 2, 4 — Entidades, Value Objects, Agregados, Diagramas UML) para a definição completa do modelo.
>
> Implementação técnica (SQLModel / SQLAlchemy): consultar `python-patterns` + `fastapi-python` skills; a definição dos campos vem do glossário, nunca deste arquivo.

---

## 8. Padroes de Teste (pytest / TDD)

Baseado em `python-testing-patterns` e `tdd`.

### 6.1 Estrutura de teste

- **Nao `assert True` vazio**: cada caso deve validar comportamento real (`status_code`, `json`, `ValueError`, `mascara`). `assert True` sem verificação e falha.
- **AAA**: Arrange-Act-Assert.
- **Seams**: testar apenas interfaces publicas (endpoints, schemas), nao implementacao interna.
- **Fixtures**: `client` (FastAPI TestClient), `db_session`, `cliente_pf` (objeto de exemplo valido com CPF + EstadoCivil).

### 6.2 Casos obrigatorios (referencia)

```python
# Referencia de casos de teste

def test_cliente_criado_com_cpf_e_estado_civil():
    # Red-green: falha antes do codigo, passa depois
    
def test_cliente_rejeita_cnpj():
    # ADR-0001: Cliente não pode ter CNPJ
    
def test_reclamado_aceita_pf_e_pj():
    # Regra: Reclamado pode ser PF ou PJ
    
def test_processo_requer_reclamado_e_area():
    # Regra de negocio
    
def test_observacoes_nao_expostas_em_log():
    # LGPD: dados sensiveis nao aparecem em logs
```

### 6.3 Cobertura

- Minimo 80% nos modulos de dominio backend (`cliente`, `reclamado`, `processo`, `area`, `rito`).
- Testes de integracao: usar `pytest` + banco de teste (SQLite em memoria ou PostgreSQL de teste via Docker Compose).
- Dependencias de teste (`pytest`, `pypdf`, `Pillow`) ficam em `apps/api/requirements-dev.txt` (inclui `requirements.txt`): `pip install -r apps/api/requirements-dev.txt`.

---

## 8.4 Fixture Location

Referencia: `python-testing-patterns`, `tdd`.

Fixtures nomeados no doc (`cliente_pf`, `db_session`) residem nestes locais:

| Fixture | Local | Objetivo |
|---------|-------|----------|
| `cliente_pf` | `tests/conftest.py` ou `tests/fixtures/cliente_pf.py` | Objeto de exemplo valido: Cliente PF com CPF + EstadoCivil. |
| `reclamado_pf` / `reclamado_pj` | `tests/fixtures/reclamado.py` | Exemplos PF e PJ para testes de Reclamado. |
| `processo_exemplo` | `tests/fixtures/processo.py` | Processo de referencia com Area, Rito, Reclamado ligados. |
| `db_session` | `tests/conftest.py` | Session de banco (SQLite em memoria ou PostgreSQL de teste). |

Regra de convivencia: um `conftest.py` por modulo (ou `tests/common/`) Shared fixes (ex.: `db_session`); fixtures especificos por modulo em `tests/fix/<modulo>/`.

---

## 9. Docker / Infra (referencia rapida)

Referencia `docker-project-foundations` + `docker-best-practices`.

- `Dockerfile`: multi-stage (build + production); nao incluir `requirements-dev.txt` na imagem final.
- `docker-compose.yml`: FastAPI + PostgreSQL + (opcional) frontend; volume para persistencia.
- `.dockerignore`: excluir `.git`, `.env`, `tests/` (se nao necessario na imagem).

---

## 10. Padroes de Qualidade (code-review)

Quando implementar, usar `/tdd` + `/code-review` com dois eixos:
- **Padroes**: segue `python-patterns` (PEP 8, guard clauses, composicao)?
- **Spec**: atende `GLOSSARY.md` e `ADR-0001`?

---

## 11. Referencias de Documentos

- `docs/agents/domain.md` — como ler o glossario
- `docs/agents/issue-tracker.md` — onde publicar specs (GitHub)
- `AGENTS.md` — dominio juridico, stack, fluxo gitflow
- `GLOSSARY.md` — vocabulario obrigatorio

---

## 12. Out of Scope

- Implementacao completa (este doc e referencia).
- Decisoes de UI que nao afetam backend (ex.: cores — ver `frontend-patterns.md`).
- Definicao de novos ADRs (usar ADR-0001; criar apenas se surgir nova decisao de arquitetura).
- **No e spec formal** para `/implement-spec`: este documento e referencia de padroes. Para implementacao baseada em spec, usar `/to-spec` + `/to-tickets` derivando deste e do `GLOSSARY.md`.

---

*Escrito com assistencia de `/grill-with-docs`, `/writing-for-agents`, alinhado a `GLOSSARY.md` e `ADR-0001`. Atualizar quando schema, glossario ou ADRs mudarem.*

## 13. Geração de Relatórios PDF

Esta seção documenta o endpoint para geração de relatórios PDF via backend FastAPI, usando a biblioteca **ReportLab**.

### 13.1 Endpoint

```
GET /api/reports/generate
```

### 13.2 Parâmetros de Query

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `area` | `str` | Filtro por área jurídica (ex.: `Trabalhista`, `Civel`, `Previdenciario`). |
| `rito` | `str` | Filtro por rito processual (ex.: `Ordinario`, `Sumario`, `Especial`). |
| `status` | `str` | Filtro por status do processo (`Cadastrado`, `Em Andamento`, `Concluido`, `Arquivado`). |
| `id_reclamado` | `str` | Filtro por ID do reclamado. |
| `page` | `int` (padrão: `1`) | Número da página para paginação (suportado para futuras expansões). |

### 13.3 Resposta

- **Content-Type**: `application/pdf`
- **Headers**: `Content-Disposition: attachment; filename=relatorio_processos.pdf`
- **Body**: Bytes do arquivo PDF formatado com:
  - Cabeçalho com título e período
  - Tabela com colunas: ID Processo, Número, Cliente, Reclamado, Escritório, Área, Rito, Status, Valor (R$), Data Autuação, Último Movimento, Observação
  - Rodapé com data/hora de geração
  - FONTES: DejaVuSans / DejaVuSerif (Unicode compatível com português)

### 13.4 Bibliotecas Utilizadas

- **ReportLab** (pure Python, alta controle, sem deps externas)
- Fontes DejaVuSans/DejaVuSerif (disponíveis em imagens Docker/Linux, suportam acentos e caracteres especiais do português)

### 13.5 Exemplos de Uso

```bash
# Relatório completo de todos os processos
curl -O http://localhost:8000/api/reports/generate

# Relatório filtrado por área e status
curl "http://localhost:8000/api/reports/generate?area=Trabalhista&status=Em+Andamento"

# Relatório com paginação (exemplo - ainda retorna todo conjunto para simplicity)
curl "http://localhost:8000/api/reports/generate?page=1"
```

### 13.6 Tarefas Futuras

- Implementar repositórios reais para busca de clientes, reclamados e movimentos.
- Adicionar suporte a filtros de data (`data_autuacao_de`, `data_autuacao_ate`).
- Implementar paginação real no PDF (múltiplas páginas para grandes conjuntos).
- Adicionar relatórios adicionais: lista de clientes, movimentações processuais individuais.
- Permitir download via S3 ou armazenamento de arquivos gerados.

### 13.7 Referências

- `docs/backend-patterns.md` — padrões gerais de backend (FastAPI, SQLModel, testes).
- `GLOSSARY.md` — vocabulário de domínio para campos do relatório.
- `ReportLab Documentation` — https://libreportlab.readthedocs.io/
