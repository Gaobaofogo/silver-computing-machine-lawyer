"""ADR-0012: GET /processos pagina no servidor (limit/offset) e devolve `total`.

Ordem fixa: mais recentes primeiro (created_at desc), processo_id como
desempate. Sem `limit` devolve tudo (exportação); `limit=0` devolve só `total`
(Dashboard).
"""
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.processo import Area, Processo, Rito
from apps.api.tests._auth_stub import (
    TEST_ESCRITORIO_ID,
    disable_admin_override,
    enable_admin_override,
)

BASE = datetime(2026, 1, 1, tzinfo=timezone.utc)


@pytest.fixture()
def client():
    enable_admin_override()
    yield TestClient(app)
    disable_admin_override()


def _seed(*specs, escritorio_id=TEST_ESCRITORIO_ID):
    """Cada spec: (numero, dias_apos_BASE[, area]). Datas de criação controladas."""
    with Session(database.engine) as s:
        for spec in specs:
            numero, dias, *resto = spec
            s.add(Processo(
                id_cliente=uuid4(),
                id_escritorio=UUID(escritorio_id),
                id_reclamado=uuid4(),
                numero_processo=numero,
                valor_causa=Decimal("1000.00"),
                id_area=resto[0] if resto else Area.CIVEL,
                id_rito=Rito.ORDINARIO,
                created_at=BASE + timedelta(days=dias),
            ))
        s.commit()


def _numeros(body):
    return [p["numero_processo"] for p in body["processos"]]


def test_sem_limit_devolve_todos_mais_recentes_primeiro_com_total(client):
    _seed(("A", 1), ("C", 3), ("B", 2))
    body = client.get("/processos").json()
    assert body["status"] == "listado"
    assert _numeros(body) == ["C", "B", "A"]
    assert body["total"] == 3


def test_limit_offset_paginam_e_total_ignora_a_pagina(client):
    _seed(("A", 1), ("B", 2), ("C", 3), ("D", 4), ("E", 5))
    p1 = client.get("/processos?limit=2&offset=0").json()
    p2 = client.get("/processos?limit=2&offset=2").json()
    p3 = client.get("/processos?limit=2&offset=4").json()
    assert _numeros(p1) == ["E", "D"]
    assert _numeros(p2) == ["C", "B"]
    assert _numeros(p3) == ["A"]
    assert p1["total"] == p2["total"] == p3["total"] == 5


def test_limit_zero_devolve_so_o_total(client):
    _seed(("A", 1), ("B", 2))
    body = client.get("/processos?limit=0").json()
    assert body["processos"] == []
    assert body["total"] == 2


def test_ordem_estavel_entre_paginas_com_mesma_data_de_criacao(client):
    _seed(*[(f"P{i}", 1) for i in range(5)])
    todos = [p["processo_id"] for p in client.get("/processos").json()["processos"]]
    paginas = []
    for offset in (0, 2, 4):
        body = client.get(f"/processos?limit=2&offset={offset}").json()
        paginas += [p["processo_id"] for p in body["processos"]]
    assert paginas == todos
    assert len(set(paginas)) == 5


def test_total_conta_apos_filtro_de_area(client):
    _seed(("A", 1, Area.TRABALHISTA), ("B", 2, Area.CIVEL), ("C", 3, Area.TRABALHISTA))
    body = client.get("/processos?area=Trabalhista&limit=1").json()
    assert _numeros(body) == ["C"]
    assert body["total"] == 2


def test_total_e_linhas_respeitam_o_tenant(client):
    _seed(("A", 1))
    _seed(("Outro", 9), escritorio_id=str(uuid4()))
    body = client.get("/processos?limit=20&offset=0").json()
    assert _numeros(body) == ["A"]
    assert body["total"] == 1


def test_assistente_nao_recebe_valor_da_causa_na_pagina(client):
    _seed(("A", 1), ("B", 2))
    app.dependency_overrides[current_user] = lambda: {
        "user_id": "00000000-0000-0000-0000-000000000001",
        "login": "assist@test",
        "nome": "Assistente",
        "role": "assistente",
        "escritorio_id": TEST_ESCRITORIO_ID,
    }
    body = client.get("/processos?limit=1").json()
    assert body["total"] == 2
    assert _numeros(body) == ["B"]
    assert "valor_causa" not in body["processos"][0]


def test_limit_e_offset_negativos_sao_rejeitados(client):
    assert client.get("/processos?limit=-1").status_code == 422
    assert client.get("/processos?offset=-1").status_code == 422


def test_id_reclamado_invalido_da_400(client):
    _seed(("A", 1))
    r = client.get("/processos?id_reclamado=nao-e-uuid")
    assert r.status_code == 400
    assert r.json() == {"detail": "id_reclamado em formato inválido"}
