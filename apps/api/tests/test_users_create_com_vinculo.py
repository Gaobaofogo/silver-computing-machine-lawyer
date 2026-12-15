"""POST /users cria o User e o Vínculo no Escritório atual numa só operação.

Spec: docs/specs/usuarios-vinculo-ao-criar-e-filtro-instantaneo.md (Backend).
"""
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine, select

from apps.api.src.main import app
from apps.api.src.infra import database
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user

PW = "Admin#2026a"
NEW_PW = "Nova#Senha2026"
ESCRITORIO_INEXISTENTE = "00000000-0000-0000-0000-0000000000ff"


@pytest.fixture()
def ctx():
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
        ass = create_user(s, "ass@test", "Assistente", Role.ASSISTENTE, PW)
        esc = Escritorio(
            razao_social="Escritório Teste", nome_fantasia="Teste", cnpj="11.111.111/1111-11",
            endereco="Rua de Teste, 123", telefone="(11) 11111-1111", email="a@b.com",
            responsavel_id=adm.user_id,
        )
        s.add(esc); s.flush()
        for u, papel in ((adm, "advogado"), (ass, "assistente")):
            s.add(VinculoEscritorio(user_id=u.user_id, escritorio_id=esc.escritorio_id, role=papel))
        s.commit()
        escritorio_id = str(esc.escritorio_id)

    try:
        yield {"client": TestClient(app), "engine": engine, "escritorio_id": escritorio_id}
    finally:
        app.dependency_overrides.clear()
        database.engine = original


def _login(client, login, password=PW):
    r = client.post("/auth/login", json={"login": login, "password": password})
    assert r.status_code == 200
    return r.cookies.get("access_token")


def _post_user(ctx, as_login="admin@test", **body):
    cookie = _login(ctx["client"], as_login)
    payload = {"login": "novo@test", "nome": "Novo Usuario", "password": NEW_PW}
    payload.update(body)
    return ctx["client"].post("/users", cookies={"access_token": cookie}, json=payload)


def _user(ctx, login):
    with Session(ctx["engine"]) as s:
        return s.exec(select(User).where(User.login == login)).first()


def _vinculos_de(ctx, login):
    with Session(ctx["engine"]) as s:
        u = s.exec(select(User).where(User.login == login)).first()
        if u is None:
            return []
        return list(s.exec(select(VinculoEscritorio).where(VinculoEscritorio.user_id == u.user_id)))


def test_assistente_com_escritorio_cria_user_e_vinculo(ctx):
    r = _post_user(ctx, role="assistente", escritorio_id=ctx["escritorio_id"])
    assert r.status_code == 201
    body = r.json()
    assert body["login"] == "novo@test"
    assert body["vinculo"]["role"] == "assistente"
    assert body["vinculo"]["escritorio_id"] == ctx["escritorio_id"]
    vins = _vinculos_de(ctx, "novo@test")
    assert len(vins) == 1
    assert vins[0].role == "assistente"
    assert str(vins[0].escritorio_id) == ctx["escritorio_id"]
