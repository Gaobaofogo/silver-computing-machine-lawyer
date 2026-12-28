"""Issue 04d — POST /users e GET /users (admin-only, política de senha ADR-0006)."""
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine

from apps.api.src.main import app
from apps.api.src.infra import database
from apps.api.src.models.auth import Role
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user

PW = "Admin#2026a"
NEW_PW = "Nova#Senha2026"
ESCRITORIO_ID = "00000000-0000-0000-0000-0000000000e1"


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
            escritorio_id=UUID(ESCRITORIO_ID),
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


def test_post_users_admin_cria_sem_senha_hash(client):
    cookie = _login(client, "admin@test")
    r = client.post("/users", cookies={"access_token": cookie},
                    json={"login": "novo@test", "nome": "Novo Usuario", "role": "advogado", "password": NEW_PW,
                          "escritorio_id": ESCRITORIO_ID, "oab_numero": "654321", "oab_uf": "CE"})
    assert r.status_code == 201
    body = r.json()
    assert body["login"] == "novo@test"
    assert body["nome"] == "Novo Usuario"
    assert body["role"] == "advogado"
    assert body["ativo"] is True
    assert "senha_hash" not in body


def test_post_users_senha_fraca_422(client):
    cookie = _login(client, "admin@test")
    r = client.post("/users", cookies={"access_token": cookie},
                    json={"login": "fraco@test", "nome": "Fraco", "role": "assistente", "password": "123",
                          "escritorio_id": ESCRITORIO_ID})
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], list)
    assert len(r.json()["detail"]) > 0


def test_post_users_login_duplicado_409(client):
    cookie = _login(client, "admin@test")
    r = client.post("/users", cookies={"access_token": cookie},
                    json={"login": "adv@test", "nome": "Dup", "role": "advogado", "password": NEW_PW,
                          "escritorio_id": ESCRITORIO_ID, "oab_numero": "654321", "oab_uf": "CE"})
    assert r.status_code == 409


def test_post_users_role_invalido_422(client):
    cookie = _login(client, "admin@test")
    r = client.post("/users", cookies={"access_token": cookie},
                    json={"login": "x@test", "nome": "X", "role": "superadmin", "password": NEW_PW,
                          "escritorio_id": ESCRITORIO_ID})
    assert r.status_code == 422


def test_get_users_admin_lista_sem_senha_hash(client):
    cookie = _login(client, "admin@test")
    r = client.get("/users", cookies={"access_token": cookie})
    assert r.status_code == 200
    users = r.json()["users"]
    logins = {u["login"] for u in users}
    assert {"admin@test", "adv@test", "ass@test"} <= logins
    for u in users:
        assert "senha_hash" not in u
        assert "ativo" in u


@pytest.mark.parametrize("login", ["adv@test", "ass@test"])
def test_post_users_nao_admin_403(client, login):
    cookie = _login(client, login)
    r = client.post("/users", cookies={"access_token": cookie},
                    json={"login": "y@test", "nome": "Y", "role": "assistente", "password": NEW_PW,
                          "escritorio_id": ESCRITORIO_ID})
    assert r.status_code == 403


@pytest.mark.parametrize("login", ["adv@test", "ass@test"])
def test_get_users_nao_admin_403(client, login):
    cookie = _login(client, login)
    r = client.get("/users", cookies={"access_token": cookie})
    assert r.status_code == 403
