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
        s.add_all([e, e_outro])
        s.flush()
        v_membro = VinculoEscritorio(user_id=membro.user_id, escritorio_id=e.escritorio_id, role="advogado")
        v_ass = VinculoEscritorio(user_id=ass.user_id, escritorio_id=e.escritorio_id, role="assistente")
        v_fora = VinculoEscritorio(user_id=fora.user_id, escritorio_id=e_outro.escritorio_id, role="assistente")
        s.add_all([v_membro, v_ass, v_fora])
        s.commit()
        ids = {
            "e": str(e.escritorio_id), "e_outro": str(e_outro.escritorio_id),
            "adv": str(adv.user_id), "sem_oab": str(sem_oab.user_id), "ass": str(ass.user_id),
            "v_ass": str(v_ass.vinculo_id),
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
