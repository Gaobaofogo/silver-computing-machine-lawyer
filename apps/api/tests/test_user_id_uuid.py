"""Test GET /users returns UserOut with user_id (UUID) field — Issue 01."""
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
ESCRITORIO_ID = UUID("00000000-0000-0000-0000-0000000000e1")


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
        ass = create_user(s, "ass@test", "Assistente", Role.ASSISTENTE, PW)
        s.add(Escritorio(
            escritorio_id=ESCRITORIO_ID, razao_social="Escritório Teste", nome_fantasia="Teste",
            cnpj="11.111.111/1111-11", endereco="Rua de Teste, 123", telefone="(11) 11111-1111",
            email="a@b.com", responsavel_id=adm.user_id,
        ))
        for u, papel in ((adv, "advogado"), (ass, "assistente")):
            s.add(VinculoEscritorio(user_id=u.user_id, escritorio_id=ESCRITORIO_ID, role=papel))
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


def test_get_users_returns_user_id_uuid(client):
    """GET /users should return UserOut with user_id (UUID) field."""
    cookie = _login(client, "admin@test")
    r = client.get("/users", cookies={"access_token": cookie})
    assert r.status_code == 200
    body = r.json()
    assert "users" in body
    users = body["users"]
    assert len(users) >= 3
    for u in users:
        assert "user_id" in u, "user_id field missing in UserOut"
        assert isinstance(u["user_id"], str), "user_id should be string (UUID)"
        # Validate UUID format
        import uuid
        uuid.UUID(u["user_id"])
        assert "login" in u
        assert "nome" in u
        assert "role" in u
        assert "ativo" in u
        assert "senha_hash" not in u


def test_post_users_returns_user_id_uuid(client):
    """POST /users should return UserOut with user_id (UUID) field."""
    cookie = _login(client, "admin@test")
    r = client.post("/users", cookies={"access_token": cookie},
                    json={"login": "novo@test", "nome": "Novo Usuario", "role": "advogado", "password": "Nova#Senha2026",
                          "escritorio_id": str(ESCRITORIO_ID), "oab_numero": "123456", "oab_uf": "CE"})
    assert r.status_code == 201
    body = r.json()
    assert "user_id" in body, "user_id field missing in POST /users response"
    import uuid
    uuid.UUID(body["user_id"])
    assert body["login"] == "novo@test"
    assert body["nome"] == "Novo Usuario"
    assert body["role"] == "advogado"
    assert body["ativo"] is True
    assert "senha_hash" not in body


def test_patch_user_desativar_returns_user_id_uuid(client):
    """PATCH /users/{id}/desativar should return UserOut with user_id (UUID) field."""
    cookie = _login(client, "admin@test")
    # First, create a user to desativar
    r_create = client.post("/users", cookies={"access_token": cookie},
                           json={"login": "paradesativar@test", "nome": "Para Desativar", "role": "assistente", "password": "Nova#Senha2026",
                                 "escritorio_id": str(ESCRITORIO_ID)})
    assert r_create.status_code == 201
    created_user_id = r_create.json()["user_id"]

    r = client.patch(f"/users/{created_user_id}/desativar", cookies={"access_token": cookie})
    assert r.status_code == 200
    body = r.json()
    assert "user_id" in body, "user_id field missing in PATCH /users/{id}/desativar response"
    assert body["user_id"] == created_user_id
    assert body["ativo"] is False
    assert "senha_hash" not in body