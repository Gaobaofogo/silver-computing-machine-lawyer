"""Issue 04a — Logout real: POST /auth/logout expira o cookie e loga LOGOUT."""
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
        esc = Escritorio(
            razao_social="Escritório Teste", nome_fantasia="Teste", cnpj="11.111.111/1111-11",
            endereco="Rua de Teste, 123", telefone="(11) 11111-1111", email="a@b.com",
            responsavel_id=adm.user_id,
        )
        s.add(esc); s.flush()
        for u, papel in ((adm, "advogado"), (adv, "advogado")):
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


def test_logout_expira_cookie_e_registra_log(client):
    cookie_adv = _login(client, "adv@test")
    r = client.post("/auth/logout", cookies={"access_token": cookie_adv})
    assert r.status_code == 200
    set_cookie = r.headers.get("set-cookie", "")
    assert "access_token=" in set_cookie
    assert "max-age=0" in set_cookie.lower()
    assert "expires=" in set_cookie.lower()
    # Log visível em /admin/logs_acesso (admin) com op=LOGOUT
    cookie_adm = _login(client, "admin@test")
    r_logs = client.get("/admin/logs_acesso", cookies={"access_token": cookie_adm})
    assert r_logs.status_code == 200
    logs = r_logs.json()["logs"]
    logout_logs = [l for l in logs if l["op"] == "LOGOUT"]
    assert logout_logs, f"expected LOGOUT log, got {logs}"
    assert logout_logs[0]["path"] == "/auth/logout"
    assert logout_logs[0]["status_code"] == 200
    assert logout_logs[0]["user_id"]


def test_logout_invalida_cookie_roundtrip(client):
    cookie_adv = _login(client, "adv@test")
    r = client.post("/auth/logout", cookies={"access_token": cookie_adv})
    assert r.status_code == 200
    # cookie expirado: /me com o token antigo (sem cookie válido) → 401
    r_me = client.get("/me")
    assert r_me.status_code == 401


def test_logout_sem_cookie_retorna_401(client):
    r = client.post("/auth/logout")
    assert r.status_code == 401
