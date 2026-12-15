"""DELETE /vinculos/{id} — remoção de Vínculo (frontend-restructure ticket 04).

RBAC (ADR-0007): só o admin global gerencia vínculos.
Tenant (ADR-0008 §5): o admin só administra os escritórios dos quais é
responsável ou em que tem Vínculo; vínculo de escritório alheio responde 404
(não vaza existência).
"""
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

PW = "Adv#2026aa"


def _login(client, login):
    r = client.post("/auth/login", json={"login": login, "password": PW})
    assert r.status_code == 200
    return {"access_token": r.cookies.get("access_token")}


def _escritorio(nome, cnpj, responsavel_id):
    return Escritorio(
        razao_social=f"{nome} Ltda", nome_fantasia=nome, cnpj=cnpj,
        endereco="Rua A, 100", telefone="(85) 3333-0001", email="a@a.com",
        responsavel_id=responsavel_id,
    )


@pytest.fixture()
def env():
    test_engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    original_engine = database.engine
    database.engine = test_engine
    database.init_db()

    with Session(test_engine) as s:
        adm = create_user(s, "admin@test", "Administrador", Role.ADMIN, PW)
        outro_adm = create_user(s, "admin2@test", "Outro Admin", Role.ADMIN, PW)
        adv = create_user(s, "adv@test", "Advogado", Role.ADVOGADO, PW)
        e_meu = _escritorio("Escritório do Admin", "11.111.111/0001-11", adm.user_id)
        e_alheio = _escritorio("Escritório Alheio", "22.222.222/0001-22", outro_adm.user_id)
        s.add_all([e_meu, e_alheio])
        s.flush()
        v_adm = VinculoEscritorio(user_id=adm.user_id, escritorio_id=e_meu.escritorio_id, role="advogado")
        v_meu = VinculoEscritorio(user_id=adv.user_id, escritorio_id=e_meu.escritorio_id, role="advogado")
        v_alheio = VinculoEscritorio(user_id=adv.user_id, escritorio_id=e_alheio.escritorio_id, role="advogado")
        s.add_all([v_adm, v_meu, v_alheio])
        s.commit()
        ids = {
            "e_meu": str(e_meu.escritorio_id),
            "e_alheio": str(e_alheio.escritorio_id),
            "v_meu": str(v_meu.vinculo_id),
            "v_alheio": str(v_alheio.vinculo_id),
        }

    def override_db():
        with Session(test_engine) as session:
            yield session

    app.dependency_overrides[database.get_db] = override_db
    try:
        yield TestClient(app), ids
    finally:
        app.dependency_overrides.clear()
        database.engine = original_engine


def _vinculo_ids(client, escritorio_id, cookies):
    r = client.get(f"/vinculos/escritorio/{escritorio_id}", cookies=cookies)
    assert r.status_code == 200
    return {v["vinculo_id"] for v in r.json()["vinculos"]}


def test_admin_remove_vinculo_do_proprio_escritorio(env):
    client, ids = env
    cookies = _login(client, "admin@test")
    r = client.delete(f"/vinculos/{ids['v_meu']}", cookies=cookies)
    assert r.status_code == 200
    assert r.json() == {"status": "deletado"}
    assert ids["v_meu"] not in _vinculo_ids(client, ids["e_meu"], cookies)


def test_admin_nao_remove_vinculo_de_escritorio_alheio(env):
    client, ids = env
    cookies = _login(client, "admin@test")
    r = client.delete(f"/vinculos/{ids['v_alheio']}", cookies=cookies)
    assert r.status_code == 404
    assert r.json()["detail"] == "vinculo nao encontrado"
    dono = _login(client, "admin2@test")
    assert ids["v_alheio"] in _vinculo_ids(client, ids["e_alheio"], dono)


def test_nao_admin_nao_remove_vinculo(env):
    client, ids = env
    cookies = _login(client, "adv@test")
    r = client.delete(f"/vinculos/{ids['v_meu']}", cookies=cookies)
    assert r.status_code == 403
    assert ids["v_meu"] in _vinculo_ids(client, ids["e_meu"], cookies)


def test_remover_vinculo_inexistente_responde_404(env):
    client, _ = env
    r = client.delete(
        "/vinculos/00000000-0000-0000-0000-00000000abcd", cookies=_login(client, "admin@test")
    )
    assert r.status_code == 404
