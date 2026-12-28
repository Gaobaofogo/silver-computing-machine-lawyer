"""DELETE /vinculos/{id} — remoção de Vínculo (frontend-restructure ticket 04).

RBAC (ADR-0007): só o admin global gerencia vínculos.
Tenant (ADR-0008 §5): o admin só administra os escritórios dos quais é
responsável ou em que tem Vínculo; vínculo de escritório alheio responde 404
(não vaza existência).
Invariante (spec usuarios-e-escritorios-do-admin): advogado e assistente têm
sempre ao menos um Vínculo; remover o último responde 409.
"""
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete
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
        so_adv = create_user(s, "soadv@test", "Só Advogado", Role.ADVOGADO, PW)
        so_ass = create_user(s, "soass@test", "Só Assistente", Role.ASSISTENTE, PW)
        so_alheio = create_user(s, "soalheio@test", "Só Alheio", Role.ASSISTENTE, PW)
        v_so_adv = VinculoEscritorio(user_id=so_adv.user_id, escritorio_id=e_meu.escritorio_id, role="advogado")
        v_so_ass = VinculoEscritorio(user_id=so_ass.user_id, escritorio_id=e_meu.escritorio_id, role="assistente")
        v_so_alheio = VinculoEscritorio(user_id=so_alheio.user_id, escritorio_id=e_alheio.escritorio_id, role="assistente")
        s.add_all([v_adm, v_meu, v_alheio, v_so_adv, v_so_ass, v_so_alheio])
        s.commit()
        ids = {
            "e_meu": str(e_meu.escritorio_id),
            "e_alheio": str(e_alheio.escritorio_id),
            "v_meu": str(v_meu.vinculo_id),
            "v_alheio": str(v_alheio.vinculo_id),
            "v_adm": str(v_adm.vinculo_id),
            "v_so_adv": str(v_so_adv.vinculo_id),
            "v_so_ass": str(v_so_ass.vinculo_id),
            "v_so_alheio": str(v_so_alheio.vinculo_id),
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


@pytest.mark.parametrize("vinculo", ["v_so_adv", "v_so_ass"])
def test_ultimo_vinculo_de_advogado_ou_assistente_responde_409(env, vinculo):
    client, ids = env
    cookies = _login(client, "admin@test")
    r = client.delete(f"/vinculos/{ids[vinculo]}", cookies=cookies)
    assert r.status_code == 409
    assert r.json()["detail"] == "ultimo vinculo do usuario; desative o usuario"
    assert ids[vinculo] in _vinculo_ids(client, ids["e_meu"], cookies)


def test_ultimo_vinculo_de_admin_global_pode_ser_removido(env):
    client, ids = env
    cookies = _login(client, "admin@test")
    r = client.delete(f"/vinculos/{ids['v_adm']}", cookies=cookies)
    assert r.status_code == 200
    # Continua administrando o Escritório como Responsável.
    assert ids["v_adm"] not in _vinculo_ids(client, ids["e_meu"], cookies)


def test_ultimo_vinculo_em_escritorio_alheio_responde_404_e_nao_409(env):
    client, ids = env
    r = client.delete(f"/vinculos/{ids['v_so_alheio']}", cookies=_login(client, "admin@test"))
    assert r.status_code == 404
    assert r.json()["detail"] == "vinculo nao encontrado"
    dono = _login(client, "admin2@test")
    assert ids["v_so_alheio"] in _vinculo_ids(client, ids["e_alheio"], dono)


def test_vinculo_removido_por_pedido_simultaneo_responde_404_e_nao_409(env, monkeypatch):
    """O mesmo DELETE repetido em paralelo: o primeiro grava enquanto o segundo
    espera a trava no User, depois de já ter lido o Vínculo."""
    client, ids = env
    cookies = _login(client, "admin@test")
    ler = Session.get

    def outro_pedido_grava_durante_a_espera(session, entity, ident, **kw):
        if kw.get("with_for_update"):
            session.connection().execute(
                delete(VinculoEscritorio.__table__)
                .where(VinculoEscritorio.__table__.c.vinculo_id == UUID(ids["v_meu"]))
            )
        return ler(session, entity, ident, **kw)

    monkeypatch.setattr(Session, "get", outro_pedido_grava_durante_a_espera)
    r = client.delete(f"/vinculos/{ids['v_meu']}", cookies=cookies)
    assert r.status_code == 404
    assert r.json()["detail"] == "vinculo nao encontrado"


def test_vinculo_em_escritorio_apagado_nao_conta_como_outro_vinculo(env):
    client, ids = env
    dono = _login(client, "admin2@test")
    assert client.delete(f"/escritorios/{ids['e_alheio']}", cookies=dono).status_code == 200
    cookies = _login(client, "admin@test")
    r = client.delete(f"/vinculos/{ids['v_meu']}", cookies=cookies)
    assert r.status_code == 409
    assert r.json()["detail"] == "ultimo vinculo do usuario; desative o usuario"
    assert ids["v_meu"] in _vinculo_ids(client, ids["e_meu"], cookies)
