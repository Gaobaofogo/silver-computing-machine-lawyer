"""Uma só regra de posse do admin nas rotas de Vínculo (ADR-0008 §5).

Spec: docs/specs/vinculos-escritorio-atual.md (Testing Decisions → Backend).
O admin administra um Escritório quando é o responsável ou tem Vínculo nele;
fora disso o Escritório responde como inexistente (404).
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
INEXISTENTE = "00000000-0000-0000-0000-0000000000ff"


def _escritorio(nome, cnpj, responsavel_id):
    return Escritorio(
        razao_social=f"{nome} Ltda", nome_fantasia=nome, cnpj=cnpj,
        endereco="Rua A, 100", telefone="(85) 3333-0001", email="a@a.com",
        responsavel_id=responsavel_id,
    )


@pytest.fixture()
def env():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    original = database.engine
    database.engine = engine
    database.init_db()

    with Session(engine) as s:
        resp = create_user(s, "resp@test", "Responsável", Role.ADMIN, PW)
        membro = create_user(s, "membro@test", "Admin Membro", Role.ADMIN, PW)
        estranho = create_user(s, "estranho@test", "Admin Estranho", Role.ADMIN, PW)
        adv = create_user(s, "adv@test", "Advogado", Role.ADVOGADO, PW)
        adv.oab_numero, adv.oab_uf = "123456", "CE"
        s.add(adv)
        sem_oab = create_user(s, "semoab@test", "Sem OAB", Role.ADVOGADO, PW)
        ass = create_user(s, "ass@test", "Assistente", Role.ASSISTENTE, PW)
        fora = create_user(s, "fora@test", "De Fora", Role.ASSISTENTE, PW)
        e = _escritorio("Escritório", "11.111.111/0001-11", resp.user_id)
        e_outro = _escritorio("Outro", "22.222.222/0001-22", estranho.user_id)
        # Onde resp@ e membro@ já veem o Advogado e o Sem OAB (só User visível pode ser vinculado).
        e_visivel = _escritorio("Visível", "33.333.333/0001-33", resp.user_id)
        s.add_all([e, e_outro, e_visivel])
        s.flush()
        v_membro = VinculoEscritorio(user_id=membro.user_id, escritorio_id=e.escritorio_id, role="advogado")
        v_ass = VinculoEscritorio(user_id=ass.user_id, escritorio_id=e.escritorio_id, role="assistente")
        v_fora = VinculoEscritorio(user_id=fora.user_id, escritorio_id=e_outro.escritorio_id, role="assistente")
        # Segundo Vínculo: o último de um assistente não pode ser removido.
        v_ass_outro = VinculoEscritorio(user_id=ass.user_id, escritorio_id=e_outro.escritorio_id, role="assistente")
        s.add_all([v_membro, v_ass, v_fora, v_ass_outro])
        for user, esc, papel in [(membro, e_visivel, "advogado"), (adv, e_visivel, "advogado"),
                                 (adv, e_outro, "advogado"), (sem_oab, e_visivel, "assistente")]:
            s.add(VinculoEscritorio(user_id=user.user_id, escritorio_id=esc.escritorio_id, role=papel))
        s.commit()
        ids = {
            "e": str(e.escritorio_id), "e_outro": str(e_outro.escritorio_id),
            "adv": str(adv.user_id), "sem_oab": str(sem_oab.user_id), "ass": str(ass.user_id),
            "fora": str(fora.user_id), "resp": str(resp.user_id), "v_ass": str(v_ass.vinculo_id),
        }

    def override_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[database.get_db] = override_db
    try:
        yield TestClient(app), ids
    finally:
        app.dependency_overrides.clear()
        database.engine = original


def _login(client, login):
    r = client.post("/auth/login", json={"login": login, "password": PW})
    assert r.status_code == 200
    return {"access_token": r.cookies.get("access_token")}


def _vincular(client, as_login, user_id, escritorio_id, role="advogado"):
    return client.post(
        "/vinculos", cookies=_login(client, as_login),
        json={"user_id": user_id, "escritorio_id": escritorio_id, "role": role},
    )


def _users_do_escritorio(client, escritorio_id):
    r = client.get(f"/vinculos/escritorio/{escritorio_id}", cookies=_login(client, "resp@test"))
    assert r.status_code == 200
    return {v["user_id"] for v in r.json()["vinculos"]}


# --- POST /vinculos -------------------------------------------------------

def test_admin_que_nao_administra_o_escritorio_nao_cria_vinculo(env):
    client, ids = env
    r = _vincular(client, "estranho@test", ids["adv"], ids["e"])
    assert r.status_code == 404
    assert r.json()["detail"] == "escritorio nao encontrado"
    assert ids["adv"] not in _users_do_escritorio(client, ids["e"])


def test_responsavel_cria_vinculo(env):
    client, ids = env
    r = _vincular(client, "resp@test", ids["adv"], ids["e"])
    assert r.status_code == 201
    assert r.json()["vinculo"]["escritorio_id"] == ids["e"]
    assert ids["adv"] in _users_do_escritorio(client, ids["e"])


def test_admin_com_vinculo_que_nao_e_responsavel_cria_vinculo(env):
    client, ids = env
    r = _vincular(client, "membro@test", ids["adv"], ids["e"])
    assert r.status_code == 201
    assert ids["adv"] in _users_do_escritorio(client, ids["e"])


def test_escritorio_inexistente_responde_404(env):
    client, ids = env
    r = _vincular(client, "resp@test", ids["adv"], INEXISTENTE)
    assert r.status_code == 404
    assert r.json()["detail"] == "escritorio nao encontrado"


def test_usuario_inexistente_responde_404(env):
    client, ids = env
    r = _vincular(client, "resp@test", INEXISTENTE, ids["e"])
    assert r.status_code == 404
    assert r.json()["detail"] == "usuario nao encontrado"


def test_usuario_que_o_admin_nao_ve_responde_igual_ao_inexistente(env):
    client, ids = env
    r = _vincular(client, "resp@test", ids["fora"], ids["e"], role="assistente")
    assert r.status_code == 404
    assert r.json()["detail"] == "usuario nao encontrado"
    assert ids["fora"] not in _users_do_escritorio(client, ids["e"])


def test_admin_vincula_a_si_mesmo(env):
    client, ids = env
    r = _vincular(client, "resp@test", ids["resp"], ids["e"], role="assistente")
    assert r.status_code == 201
    assert ids["resp"] in _users_do_escritorio(client, ids["e"])


def test_advogado_sem_oab_responde_422(env):
    client, ids = env
    r = _vincular(client, "resp@test", ids["sem_oab"], ids["e"], role="advogado")
    assert r.status_code == 422
    assert r.json()["detail"] == "vinculo com papel advogado exige oab preenchida"
    assert ids["sem_oab"] not in _users_do_escritorio(client, ids["e"])


def test_vinculo_duplicado_responde_409(env):
    client, ids = env
    r = _vincular(client, "resp@test", ids["ass"], ids["e"], role="assistente")
    assert r.status_code == 409
    assert r.json()["detail"] == "vinculo ja existe"


# --- DELETE /vinculos/{id} ------------------------------------------------

def test_responsavel_remove_vinculo(env):
    client, ids = env
    r = client.delete(f"/vinculos/{ids['v_ass']}", cookies=_login(client, "resp@test"))
    assert r.status_code == 200
    assert ids["ass"] not in _users_do_escritorio(client, ids["e"])


def test_admin_membro_que_nao_e_responsavel_remove_vinculo(env):
    client, ids = env
    r = client.delete(f"/vinculos/{ids['v_ass']}", cookies=_login(client, "membro@test"))
    assert r.status_code == 200
    assert ids["ass"] not in _users_do_escritorio(client, ids["e"])


def test_admin_de_outro_escritorio_nao_remove_vinculo(env):
    client, ids = env
    r = client.delete(f"/vinculos/{ids['v_ass']}", cookies=_login(client, "estranho@test"))
    assert r.status_code == 404
    assert r.json()["detail"] == "vinculo nao encontrado"
    assert ids["ass"] in _users_do_escritorio(client, ids["e"])


# --- GET /vinculos/escritorio/{id} ----------------------------------------

def _listar(client, as_login, escritorio_id):
    return client.get(f"/vinculos/escritorio/{escritorio_id}", cookies=_login(client, as_login))


def test_admin_que_administra_lista_todos_os_vinculos_do_escritorio(env):
    client, ids = env
    for login in ("resp@test", "membro@test"):
        r = _listar(client, login, ids["e"])
        assert r.status_code == 200
        assert {v["role"] for v in r.json()["vinculos"]} == {"advogado", "assistente"}
        assert ids["ass"] in {v["user_id"] for v in r.json()["vinculos"]}


def test_admin_que_nao_administra_nao_lista_vinculos(env):
    client, ids = env
    r = _listar(client, "estranho@test", ids["e"])
    assert r.status_code == 404
    assert r.json()["detail"] == "escritorio nao encontrado"


def test_membro_nao_admin_lista_vinculos_do_proprio_escritorio(env):
    client, ids = env
    r = _listar(client, "ass@test", ids["e"])
    assert r.status_code == 200
    assert len(r.json()["vinculos"]) == 2


def test_nao_membro_nao_lista_vinculos(env):
    client, ids = env
    r = _listar(client, "fora@test", ids["e"])
    assert r.status_code == 404
    assert r.json()["detail"] == "escritorio nao encontrado"
