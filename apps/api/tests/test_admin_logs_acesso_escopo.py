"""GET /admin/logs_acesso mostra só os logs dos Escritórios dos quais o admin
logado é responsável (mesma regra do DELETE /vinculos/{id}, ADR-0008 §5).

O Escritório de uma linha de log é a coluna `logs_acesso.escritorio_id`,
gravada a partir do vínculo do usuário no momento do acesso.
"""
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.audit import LogsAcesso
from apps.api.src.models.escritorio import Escritorio
from apps.api.tests._auth_stub import (
    TEST_ESCRITORIO_ID,
    disable_admin_override,
    enable_admin_override,
)

BASE = datetime(2026, 11, 18, 10, 0, tzinfo=timezone.utc)
OUTRO_ESCRITORIO_ID = "00000000-0000-0000-0000-0000000000aa"


@pytest.fixture()
def client():
    enable_admin_override()
    with Session(database.engine) as s:
        s.add(Escritorio(
            escritorio_id=UUID(OUTRO_ESCRITORIO_ID),
            razao_social="Escritório de Outro Admin", nome_fantasia="Outro",
            cnpj="22.222.222/0001-22", endereco="Rua Dois, 2",
            telefone="(22) 2222-2222", email="outro@escritorio.test",
            responsavel_id=uuid4(),
        ))
        s.commit()
    yield TestClient(app)
    disable_admin_override()


def _seed(*entradas):
    """entradas: (minutos após BASE, escritorio_id, path)."""
    with Session(database.engine) as s:
        for minutos, escritorio_id, path in entradas:
            s.add(LogsAcesso(ts=BASE + timedelta(minutes=minutos), escritorio_id=escritorio_id,
                             op="GET", path=path, status_code=200))
        s.commit()


def test_admin_ve_logs_do_escritorio_do_qual_e_responsavel(client):
    _seed((1, TEST_ESCRITORIO_ID, "/clientes/meu"))
    body = client.get("/admin/logs_acesso").json()
    assert [log["path"] for log in body["logs"]] == ["/clientes/meu"]


def test_admin_nao_ve_logs_de_escritorio_de_outro_admin_nem_sem_escritorio(client):
    _seed((1, TEST_ESCRITORIO_ID, "/clientes/meu"),
          (2, OUTRO_ESCRITORIO_ID, "/clientes/alheio"),
          (3, None, "/clientes/sem-escritorio"))
    body = client.get("/admin/logs_acesso").json()
    assert [log["path"] for log in body["logs"]] == ["/clientes/meu"]


def test_total_conta_so_as_linhas_visiveis(client):
    _seed((1, TEST_ESCRITORIO_ID, "/a"), (2, TEST_ESCRITORIO_ID, "/b"),
          (3, OUTRO_ESCRITORIO_ID, "/c"), (4, None, "/d"))
    assert client.get("/admin/logs_acesso?limit=0").json()["total"] == 2
    assert client.get("/admin/logs_acesso?limit=1").json()["total"] == 2
