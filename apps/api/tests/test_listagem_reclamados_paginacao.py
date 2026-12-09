"""ADR-0012: GET /reclamados pagina no servidor (limit/offset) e devolve `total`.

Ordem fixa: alfabética pelo nome exibido (nome da PF, razão social da PJ),
reclamado_id como desempate. Sem `limit` devolve tudo (exportação);
`limit=0` devolve só `total` (Dashboard). Os filtros se somam.
"""
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.reclamado import Reclamado
from apps.api.tests._auth_stub import (
    TEST_ESCRITORIO_ID,
    disable_admin_override,
    enable_admin_override,
)

CPF_A = "411.133.456-32"
CPF_B = "529.982.247-25"
CNPJ_A = "11.222.333/0001-81"
CNPJ_B = "45.723.174/0001-10"

ENDERECO = {
    "logradouro": "Rua das Flores",
    "numero": "45",
    "bairro": "Aldeota",
    "cidade": "Fortaleza",
    "uf": "CE",
    "cep": "60010-000",
}


def _pf(nome, cpf=CPF_A):
    return {"tipo": "pf", "nome": nome, "cpf": cpf, "endereco": ENDERECO}


def _pj(razao, cnpj=CNPJ_A):
    return {"tipo": "pj", "razao": razao, "cnpj": cnpj, "endereco": ENDERECO}


@pytest.fixture()
def client():
    enable_admin_override()
    yield TestClient(app)
    disable_admin_override()


def _post(client, *bodies):
    for body in bodies:
        r = client.post("/reclamados", json=body)
        assert r.status_code == 201, r.text


def _nomes(body):
    return [r["razao"] if r["tipo"] == "pj" else r["nome"] for r in body["reclamados"]]


def test_sem_limit_devolve_todos_em_ordem_alfabetica_pf_e_pj_com_total(client):
    _post(client, _pf("Carla Dias"), _pj("Beta Comércio Ltda"), _pf("Ana Lima"), _pj("Delta Serviços SA"))
    body = client.get("/reclamados").json()
    assert body["status"] == "listado"
    assert _nomes(body) == ["Ana Lima", "Beta Comércio Ltda", "Carla Dias", "Delta Serviços SA"]
    assert body["total"] == 4


def test_limit_offset_paginam_e_total_ignora_a_pagina(client):
    _post(client, *(_pf(n) for n in ("Eva Melo", "Ana Lima", "Dora Paz", "Bruno Reis", "Carla Dias")))
    p1 = client.get("/reclamados?limit=2&offset=0").json()
    p2 = client.get("/reclamados?limit=2&offset=2").json()
    p3 = client.get("/reclamados?limit=2&offset=4").json()
    assert _nomes(p1) == ["Ana Lima", "Bruno Reis"]
    assert _nomes(p2) == ["Carla Dias", "Dora Paz"]
    assert _nomes(p3) == ["Eva Melo"]
    assert p1["total"] == p2["total"] == p3["total"] == 5


def test_limit_zero_devolve_so_o_total(client):
    _post(client, _pf("Ana Lima"), _pj("Beta Comércio Ltda"))
    body = client.get("/reclamados?limit=0").json()
    assert body["reclamados"] == []
    assert body["total"] == 2


def test_ordem_estavel_entre_paginas_com_nomes_repetidos(client):
    _post(client, *([_pf("Ana Lima")] * 5))
    todos = [r["reclamado_id"] for r in client.get("/reclamados").json()["reclamados"]]
    paginas = []
    for offset in (0, 2, 4):
        body = client.get(f"/reclamados?limit=2&offset={offset}").json()
        paginas += [r["reclamado_id"] for r in body["reclamados"]]
    assert paginas == todos
    assert len(set(paginas)) == 5


def test_filtro_de_tipo_e_aplicado(client):
    _post(client, _pf("Ana Lima"), _pj("Beta Comércio Ltda"), _pj("Alfa Indústria SA"))
    body = client.get("/reclamados?tipo=pj").json()
    assert _nomes(body) == ["Alfa Indústria SA", "Beta Comércio Ltda"]
    assert body["total"] == 2


def test_filtros_de_nome_e_razao_ignoram_maiusculas(client):
    _post(client, _pf("Ana Lima"), _pf("Bruno Reis"), _pj("Lima Transportes Ltda"))
    assert _nomes(client.get("/reclamados?nome=lima").json()) == ["Ana Lima"]
    assert _nomes(client.get("/reclamados?razao=TRANSPORTES").json()) == ["Lima Transportes Ltda"]


def test_total_conta_apos_filtro_de_documento_cifrado(client):
    _post(client, _pf("Carla Dias", CPF_B), _pf("Ana Lima", CPF_A), _pf("Bruno Reis", CPF_B))
    body = client.get("/reclamados?cpf=529982&limit=1&offset=1").json()
    assert _nomes(body) == ["Carla Dias"]
    assert body["total"] == 2


def test_filtro_de_cnpj_cifrado_aceita_com_ou_sem_pontuacao(client):
    _post(client, _pj("Beta Comércio Ltda", CNPJ_B), _pj("Alfa Indústria SA", CNPJ_A))
    assert _nomes(client.get("/reclamados?cnpj=45.723").json()) == ["Beta Comércio Ltda"]
    assert _nomes(client.get("/reclamados?cnpj=45723").json()) == ["Beta Comércio Ltda"]


def test_filtros_combinados_se_somam(client):
    _post(client, _pf("Ana Lima", CPF_B), _pf("Ana Souza", CPF_A), _pj("Ana Comércio Ltda"))
    body = client.get(f"/reclamados?tipo=pf&nome=Ana&cpf={CPF_B}").json()
    assert _nomes(body) == ["Ana Lima"]
    assert body["total"] == 1


def test_total_e_linhas_respeitam_o_tenant(client):
    _post(client, _pf("Ana Lima"))
    with Session(database.engine) as s:
        s.add(Reclamado(escritorio_id=uuid4(), tipo="pf", nome="Aaron Outro Escritorio",
                        cpf=CPF_A, endereco=ENDERECO))
        s.commit()
    body = client.get("/reclamados?limit=20&offset=0").json()
    assert _nomes(body) == ["Ana Lima"]
    assert body["total"] == 1


def test_assistente_recebe_documentos_mascarados_na_pagina(client):
    _post(client, _pf("Ana Lima", CPF_A), _pj("Beta Comércio Ltda", CNPJ_A))
    app.dependency_overrides[current_user] = lambda: {
        "user_id": "00000000-0000-0000-0000-000000000001",
        "login": "assist@test",
        "nome": "Assistente",
        "role": "assistente",
        "escritorio_id": TEST_ESCRITORIO_ID,
    }
    body = client.get("/reclamados?limit=2").json()
    assert body["total"] == 2
    pf, pj = body["reclamados"]
    assert pf["cpf"] == "***.***.***-32"
    assert pj["cnpj"] != CNPJ_A and pj["cnpj"].endswith("-81")


def test_limit_e_offset_negativos_sao_rejeitados(client):
    assert client.get("/reclamados?limit=-1").status_code == 422
    assert client.get("/reclamados?offset=-1").status_code == 422


def test_filtros_de_nome_e_razao_tratam_percent_e_sublinhado_como_texto(client):
    _post(client, _pj("Lucro 100% Ltda"), _pj("Lucro 1000 Ltda"), _pf("Ana_Lima"), _pf("Ana Lima"))
    assert _nomes(client.get("/reclamados", params={"razao": "100%"}).json()) == ["Lucro 100% Ltda"]
    assert _nomes(client.get("/reclamados", params={"nome": "a_l"}).json()) == ["Ana_Lima"]
