"""ADR-0012: GET /admin/logs_acesso pagina no servidor (limit/offset) e devolve `total`.

Ordem fixa: mais novo primeiro (ts desc), log_id como desempate. Sem `limit`
devolve tudo; `limit=0` devolve só `total`. `busca` filtra por op ou path.
"""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.audit import LogsAcesso
from apps.api.tests._auth_stub import TEST_ESCRITORIO_ID, disable_admin_override, enable_admin_override

BASE = datetime(2026, 11, 18, 10, 0, tzinfo=timezone.utc)


@pytest.fixture()
def client():
    enable_admin_override()
    yield TestClient(app)
    disable_admin_override()


def _seed(*entradas):
    """entradas: (minutos após BASE, op, path), no Escritório do admin logado."""
    with Session(database.engine) as s:
        for minutos, op, path in entradas:
            s.add(LogsAcesso(ts=BASE + timedelta(minutes=minutos), escritorio_id=TEST_ESCRITORIO_ID,
                             op=op, path=path, status_code=200))
        s.commit()


def _paths(body):
    return [log["path"] for log in body["logs"]]


def test_sem_limit_devolve_todos_do_mais_novo_ao_mais_antigo_com_total(client):
    _seed((1, "GET", "/a"), (3, "GET", "/c"), (2, "GET", "/b"))
    body = client.get("/admin/logs_acesso").json()
    assert body["status"] == "ok"
    assert _paths(body) == ["/c", "/b", "/a"]
    assert body["total"] == 3
    assert len({log["log_id"] for log in body["logs"]}) == 3  # chave estável para a tabela


def test_limit_offset_paginam_e_total_ignora_a_pagina(client):
    _seed(*((m, "GET", f"/p{m}") for m in range(1, 6)))
    p1 = client.get("/admin/logs_acesso?limit=2&offset=0").json()
    p2 = client.get("/admin/logs_acesso?limit=2&offset=2").json()
    p3 = client.get("/admin/logs_acesso?limit=2&offset=4").json()
    assert _paths(p1) == ["/p5", "/p4"]
    assert _paths(p2) == ["/p3", "/p2"]
    assert _paths(p3) == ["/p1"]
    assert p1["total"] == p2["total"] == p3["total"] == 5


def test_limit_zero_devolve_so_o_total(client):
    _seed((1, "GET", "/a"), (2, "GET", "/b"))
    body = client.get("/admin/logs_acesso?limit=0").json()
    assert body["logs"] == []
    assert body["total"] == 2


def test_ordem_estavel_entre_paginas_com_ts_repetido(client):
    _seed(*((0, "GET", f"/mesmo{i}") for i in range(5)))
    todos = _paths(client.get("/admin/logs_acesso").json())
    paginas = []
    for offset in (0, 2, 4):
        paginas += _paths(client.get(f"/admin/logs_acesso?limit=2&offset={offset}").json())
    assert paginas == todos
    assert len(set(paginas)) == 5


def test_busca_filtra_por_op_ou_path_e_total_conta_apos_filtro(client):
    _seed((1, "GET", "/clientes"), (2, "POST", "/processos"), (3, "LOGOUT", "/auth/logout"),
          (4, "GET", "/processos/1"))
    por_path = client.get("/admin/logs_acesso?busca=processos&limit=1").json()
    assert _paths(por_path) == ["/processos/1"]
    assert por_path["total"] == 2
    por_op = client.get("/admin/logs_acesso?busca=logout").json()
    assert _paths(por_op) == ["/auth/logout"]
    assert por_op["total"] == 1


def test_limit_e_offset_negativos_sao_recusados(client):
    assert client.get("/admin/logs_acesso?limit=-1").status_code == 422
    assert client.get("/admin/logs_acesso?offset=-1").status_code == 422


def test_busca_trata_percent_e_sublinhado_como_texto(client):
    _seed((1, "GET", "/clientes/100%"), (2, "GET", "/clientes/1000"), (3, "GET", "/a_b"), (4, "GET", "/axb"))
    assert _paths(client.get("/admin/logs_acesso", params={"busca": "100%"}).json()) == ["/clientes/100%"]
    assert _paths(client.get("/admin/logs_acesso", params={"busca": "a_b"}).json()) == ["/a_b"]
