"""ADR-0012: GET /clientes pagina no servidor (limit/offset) e devolve `total`.

Ordem fixa: nome_completo, cliente_id como desempate. Sem `limit` devolve
tudo (exportação); `limit=0` devolve só `total` (Dashboard).
"""
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.cliente import Cliente, EstadoCivil
from apps.api.tests._auth_stub import (
    TEST_ESCRITORIO_ID,
    disable_admin_override,
    enable_admin_override,
)

CPF_A = "411.133.456-70"
CPF_B = "529.982.247-25"


def _cliente(nome, cpf=CPF_A, status=None):
    body = {
        "nome_completo": nome,
        "cpf": cpf,
        "endereco": {
            "logradouro": "Rua das Flores",
            "numero": "45",
            "bairro": "Aldeota",
            "cidade": "Fortaleza",
            "uf": "CE",
            "cep": "60010-000",
        },
        "estado_civil": "Solteiro",
    }
    if status:
        body["status"] = status
    return body


@pytest.fixture()
def client():
    enable_admin_override()
    yield TestClient(app)
    disable_admin_override()


def _seed(client, *nomes):
    for nome in nomes:
        r = client.post("/clientes", json=_cliente(nome))
        assert r.status_code == 201, r.text


def _nomes(body):
    return [c["nome_completo"] for c in body["clientes"]]


def test_sem_limit_devolve_todos_em_ordem_alfabetica_com_total(client):
    _seed(client, "Carla Dias", "Ana Lima", "Bruno Reis")
    body = client.get("/clientes").json()
    assert body["status"] == "listado"
    assert _nomes(body) == ["Ana Lima", "Bruno Reis", "Carla Dias"]
    assert body["total"] == 3


def test_limit_offset_paginam_e_total_ignora_a_pagina(client):
    _seed(client, "Eva Melo", "Ana Lima", "Dora Paz", "Bruno Reis", "Carla Dias")
    p1 = client.get("/clientes?limit=2&offset=0").json()
    p2 = client.get("/clientes?limit=2&offset=2").json()
    p3 = client.get("/clientes?limit=2&offset=4").json()
    assert _nomes(p1) == ["Ana Lima", "Bruno Reis"]
    assert _nomes(p2) == ["Carla Dias", "Dora Paz"]
    assert _nomes(p3) == ["Eva Melo"]
    assert p1["total"] == p2["total"] == p3["total"] == 5


def test_limit_zero_devolve_so_o_total(client):
    _seed(client, "Ana Lima", "Bruno Reis")
    body = client.get("/clientes?limit=0").json()
    assert body["clientes"] == []
    assert body["total"] == 2


def test_ordem_estavel_entre_paginas_com_nomes_repetidos(client):
    _seed(client, *(["Ana Lima"] * 5))
    todos = [c["cliente_id"] for c in client.get("/clientes").json()["clientes"]]
    paginas = []
    for offset in (0, 2, 4):
        body = client.get(f"/clientes?limit=2&offset={offset}").json()
        paginas += [c["cliente_id"] for c in body["clientes"]]
    assert paginas == todos
    assert len(set(paginas)) == 5


def test_total_conta_apos_filtro_de_nome(client):
    _seed(client, "Ana Lima", "Ana Souza", "Bruno Reis")
    body = client.get("/clientes?nome_completo=Ana&limit=1").json()
    assert _nomes(body) == ["Ana Lima"]
    assert body["total"] == 2


def test_total_conta_apos_filtro_de_cpf_cifrado(client):
    for nome, cpf in (("Carla Dias", CPF_B), ("Ana Lima", CPF_A), ("Bruno Reis", CPF_B)):
        assert client.post("/clientes", json=_cliente(nome, cpf)).status_code == 201
    body = client.get("/clientes?cpf=529.982&limit=1&offset=1").json()
    assert _nomes(body) == ["Carla Dias"]
    assert body["total"] == 2


def test_filtros_combinados_se_somam(client):
    client.post("/clientes", json=_cliente("Ana Lima", CPF_B, status="Inativo"))
    client.post("/clientes", json=_cliente("Bruno Reis", CPF_B, status="Ativo"))
    client.post("/clientes", json=_cliente("Carla Dias", CPF_A, status="Inativo"))
    body = client.get("/clientes?cpf=529.982&status=Inativo").json()
    assert _nomes(body) == ["Ana Lima"]
    assert body["total"] == 1


def test_total_e_linhas_respeitam_o_tenant(client):
    _seed(client, "Ana Lima")
    with Session(database.engine) as s:
        s.add(Cliente(
            escritorio_id=uuid4(),
            nome_completo="Aaron Outro Escritorio",
            cpf=CPF_A,
            endereco={"logradouro": "Rua X", "numero": "1", "bairro": "Centro",
                      "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"},
            estado_civil=EstadoCivil.SOLTEIRO,
        ))
        s.commit()
    body = client.get("/clientes?limit=20&offset=0").json()
    assert _nomes(body) == ["Ana Lima"]
    assert body["total"] == 1


def test_assistente_recebe_cpf_mascarado_na_pagina(client):
    _seed(client, "Ana Lima", "Bruno Reis")
    app.dependency_overrides[current_user] = lambda: {
        "user_id": "00000000-0000-0000-0000-000000000001",
        "login": "assist@test",
        "nome": "Assistente",
        "role": "assistente",
        "escritorio_id": TEST_ESCRITORIO_ID,
    }
    body = client.get("/clientes?limit=1").json()
    assert body["total"] == 2
    assert [c["cpf"] for c in body["clientes"]] == ["***.***.***-70"]


def test_limit_e_offset_negativos_sao_rejeitados(client):
    assert client.get("/clientes?limit=-1").status_code == 422
    assert client.get("/clientes?offset=-1").status_code == 422


def test_filtro_de_nome_trata_percent_e_sublinhado_como_texto(client):
    _seed(client, "Ana_Lima", "Ana Lima", "Bia 100% Reis", "Bia 1000 Reis")
    assert _nomes(client.get("/clientes", params={"nome_completo": "a_l"}).json()) == ["Ana_Lima"]
    assert _nomes(client.get("/clientes", params={"nome_completo": "100%"}).json()) == ["Bia 100% Reis"]
