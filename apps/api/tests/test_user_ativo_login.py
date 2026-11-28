"""Issue 04c — flag `ativo` no User: login de usuário desativado rejeitado (403)."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine

from apps.api.src.main import app
from apps.api.src.infra import database
from apps.api.src.models.auth import Role, User
from apps.api.src.services.auth import hash_password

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
        s.add(User(
            login="ativo@test", nome="Usuário Ativo", role=Role.ADMIN,
            senha_hash=hash_password(PW), ativo=True,
        ))
        s.add(User(
            login="inativo@test", nome="Usuário Inativo", role=Role.ADMIN,
            senha_hash=hash_password(PW), ativo=False,
        ))
        s.commit()

    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        database.engine = original


def test_login_usuario_ativo_retorna_200(client):
    r = client.post("/auth/login", json={"login": "ativo@test", "password": PW})
    assert r.status_code == 200
    assert r.json()["user"]["login"] == "ativo@test"
    assert r.cookies.get("access_token")


def test_login_usuario_desativado_rejeitado_403(client):
    r = client.post("/auth/login", json={"login": "inativo@test", "password": PW})
    assert r.status_code == 403
    assert "desativado" in r.json()["detail"].lower()
