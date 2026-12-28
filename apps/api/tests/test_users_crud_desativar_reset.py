"""Issue 04e — PATCH /users/{id}/desativar e POST /users/{id}/resetar-senha (admin-only)."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine, select

from apps.api.src.main import app
from apps.api.src.infra import database
from apps.api.src.models.auth import Role
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user, password_policy, get_user_by_login

PW = "Admin#2026a"
NEW_PW = "Nova#Senha2026"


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


def _id_from_db(login):
    with Session(database.engine) as s:
        u = get_user_by_login(s, login)
        return str(u.user_id)


def test_desativar_admin_ok_sem_senha_hash(client):
    cookie = _login(client, "admin@test")
    uid = _id_from_db("adv@test")
    r = client.patch(f"/users/{uid}/desativar", cookies={"access_token": cookie})
    assert r.status_code == 200
    body = r.json()
    assert body["login"] == "adv@test"
    assert body["ativo"] is False
    assert "senha_hash" not in body


def test_desativar_usuario_desativado_nao_loga(client):
    cookie = _login(client, "admin@test")
    uid = _id_from_db("ass@test")
    r = client.patch(f"/users/{uid}/desativar", cookies={"access_token": cookie})
    assert r.status_code == 200
    r2 = client.post("/auth/login", json={"login": "ass@test", "password": PW})
    assert r2.status_code == 403


def test_desativar_404(client):
    cookie = _login(client, "admin@test")
    r = client.patch("/users/00000000-0000-0000-0000-000000000000/desativar",
                     cookies={"access_token": cookie})
    assert r.status_code == 404


@pytest.mark.parametrize("login", ["adv@test", "ass@test"])
def test_desativar_nao_admin_403(client, login):
    cookie = _login(client, login)
    uid = _id_from_db("adv@test")
    r = client.patch(f"/users/{uid}/desativar", cookies={"access_token": cookie})
    assert r.status_code == 403


def test_desativar_ultimo_admin_ativo_409(client):
    cookie = _login(client, "admin@test")
    uid = _id_from_db("admin@test")
    r = client.patch(f"/users/{uid}/desativar", cookies={"access_token": cookie})
    assert r.status_code == 409


def test_desativar_admin_com_outro_admin_ativo_ok(client):
    cookie = _login(client, "admin@test")
    with Session(database.engine) as s:
        adm2 = create_user(s, "admin2@test", "Admin Dois", Role.ADMIN, NEW_PW)
        esc = s.exec(select(Escritorio)).one()
        s.add(VinculoEscritorio(user_id=adm2.user_id, escritorio_id=esc.escritorio_id, role="assistente"))
        s.commit()
    uid2 = _id_from_db("admin2@test")
    r2 = client.patch(f"/users/{uid2}/desativar", cookies={"access_token": cookie})
    assert r2.status_code == 200
    assert r2.json()["ativo"] is False


def test_resetar_senha_admin_ok(client):
    cookie = _login(client, "admin@test")
    uid = _id_from_db("adv@test")
    r = client.post(f"/users/{uid}/resetar-senha", cookies={"access_token": cookie})
    assert r.status_code == 200
    body = r.json()
    assert "senha_temporaria" in body
    temp = body["senha_temporaria"]
    assert password_policy(temp) == []
    assert "senha_hash" not in body
    # login com a senha temporaria funciona; senha antiga nao funciona mais
    r2 = client.post("/auth/login", json={"login": "adv@test", "password": temp})
    assert r2.status_code == 200
    r3 = client.post("/auth/login", json={"login": "adv@test", "password": PW})
    assert r3.status_code == 401


def test_resetar_senha_404(client):
    cookie = _login(client, "admin@test")
    r = client.post("/users/00000000-0000-0000-0000-000000000000/resetar-senha",
                    cookies={"access_token": cookie})
    assert r.status_code == 404


@pytest.mark.parametrize("login", ["adv@test", "ass@test"])
def test_resetar_senha_nao_admin_403(client, login):
    cookie = _login(client, login)
    uid = _id_from_db("adv@test")
    r = client.post(f"/users/{uid}/resetar-senha", cookies={"access_token": cookie})
    assert r.status_code == 403
