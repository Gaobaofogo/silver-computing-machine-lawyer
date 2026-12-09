"""Issue 04f — POST /processos respeita a matriz ADR-0007 (valor_causa só advogado/admin)."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine

from apps.api.src.main import app
from apps.api.src.infra import database
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user
from apps.api.tests._partes import seed_partes

PW = "Admin#2026a"


@pytest.fixture()
def client():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    original = database.engine
    database.engine = engine
    database.init_db()

    def override_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[database.get_db] = override_db
    with Session(engine) as s:
        adm = create_user(s, "admin@test", "Administrador", Role.ADMIN, PW)
        adv = create_user(s, "adv@test", "Advogado", Role.ADVOGADO, PW)
        adv.oab_numero, adv.oab_uf = "123456", "CE"
        ass = create_user(s, "ass@test", "Assistente", Role.ASSISTENTE, PW)
        esc = Escritorio(
            razao_social="Escritório Teste", nome_fantasia="Teste", cnpj="11.111.111/1111-11",
            endereco="Rua de Teste, 123", telefone="(11) 11111-1111", email="a@b.com",
            responsavel_id=adm.user_id,
        )
        s.add(esc); s.flush()
        for u, papel in ((adm, "advogado"), (adv, "advogado"), (ass, "assistente")):
            s.add(VinculoEscritorio(user_id=u.user_id, escritorio_id=esc.escritorio_id, role=papel))
        s.commit()

    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        database.engine = original


def _login(client, login):
    r = client.post("/auth/login", json={"login": login, "password": PW})
    assert r.status_code == 200
    return r.cookies.get("access_token")


def _payload(client, token, **over):
    base = {
        **seed_partes(client, {"access_token": token}),
        "numero_processo": "0001234-56.2026.8.06.0001",
        "data_autua": "2026-11-09",
        "valor_causa": 15000.50,
        "id_area": "Trabalhista",
        "id_rito": "Ordinario",
        "status": "Cadastrado",
        "observacao": "Obs válida",
    }
    base.update(over)
    return base


def test_assistente_com_valor_causa_403(client):
    token = _login(client, "ass@test")
    r = client.post("/processos", json=_payload(client, token), cookies={"access_token": token})
    assert r.status_code == 403


def test_advogado_com_valor_causa_201(client):
    token = _login(client, "adv@test")
    r = client.post("/processos", json=_payload(client, token, numero_processo="0001234-57.2026.8.06.0001"), cookies={"access_token": token})
    assert r.status_code == 201


def test_admin_com_valor_causa_201(client):
    token = _login(client, "admin@test")
    r = client.post("/processos", json=_payload(client, token, numero_processo="0001234-58.2026.8.06.0001"), cookies={"access_token": token})
    assert r.status_code == 201


def test_assistente_sem_valor_causa_201(client):
    token = _login(client, "ass@test")
    payload = _payload(client, token)
    payload.pop("valor_causa")
    r = client.post("/processos", json=payload, cookies={"access_token": token})
    assert r.status_code == 201
