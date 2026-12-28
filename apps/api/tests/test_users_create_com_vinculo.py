"""POST /users cria o User e o Vínculo no Escritório atual numa só operação.

Specs: docs/specs/usuarios-vinculo-ao-criar-e-filtro-instantaneo.md (Backend) e
docs/specs/usuarios-e-escritorios-do-admin.md (Escritório obrigatório, sem papel admin).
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


def test_advogado_sem_oab_422_e_nao_grava_user(ctx):
    r = _post_user(ctx, role="advogado", escritorio_id=ctx["escritorio_id"])
    assert r.status_code == 422
    assert r.json()["detail"] == "vinculo com papel advogado exige oab preenchida"
    assert _user(ctx, "novo@test") is None
    assert _vinculos_de(ctx, "novo@test") == []


def test_advogado_com_oab_grava_oab_e_vinculo_advogado(ctx):
    r = _post_user(ctx, role="advogado", escritorio_id=ctx["escritorio_id"],
                   oab_numero="123456", oab_uf="ce")
    assert r.status_code == 201
    body = r.json()
    assert body["oab_numero"] == "123456"
    assert body["oab_uf"] == "CE"
    assert body["vinculo"]["role"] == "advogado"
    u = _user(ctx, "novo@test")
    assert (u.oab_numero, u.oab_uf) == ("123456", "CE")
    vins = _vinculos_de(ctx, "novo@test")
    assert [v.role for v in vins] == ["advogado"]


def test_escritorio_inexistente_404_e_nao_grava_user(ctx):
    r = _post_user(ctx, role="assistente", escritorio_id=ESCRITORIO_INEXISTENTE)
    assert r.status_code == 404
    assert r.json()["detail"] == "escritorio nao encontrado"
    assert _user(ctx, "novo@test") is None


@pytest.mark.parametrize("com_escritorio", [True, False])
def test_papel_admin_422_e_nao_grava_user(ctx, com_escritorio):
    extra = {"escritorio_id": ctx["escritorio_id"]} if com_escritorio else {}
    r = _post_user(ctx, role="admin", **extra)
    assert r.status_code == 422
    assert r.json()["detail"] == "papel admin so pode ser criado por create-admin"
    assert _user(ctx, "novo@test") is None


@pytest.mark.parametrize("extra", [{}, {"escritorio_id": None}])
@pytest.mark.parametrize("papel", [
    {"role": "assistente"},
    {"role": "advogado", "oab_numero": "123456", "oab_uf": "CE"},
])
def test_sem_escritorio_422_e_nao_grava_user(ctx, papel, extra):
    r = _post_user(ctx, **papel, **extra)
    assert r.status_code == 422
    assert r.json()["detail"] == "escritorio obrigatorio"
    assert _user(ctx, "novo@test") is None


def test_login_duplicado_409_nao_cria_vinculo(ctx):
    antes = len(_vinculos_de(ctx, "ass@test"))
    r = _post_user(ctx, login="ass@test", role="assistente", escritorio_id=ctx["escritorio_id"])
    assert r.status_code == 409
    assert r.json()["detail"] == "login ja existe"
    assert len(_vinculos_de(ctx, "ass@test")) == antes


def test_senha_fraca_422_nao_cria_user_nem_vinculo(ctx):
    r = _post_user(ctx, role="assistente", escritorio_id=ctx["escritorio_id"], password="123")
    assert r.status_code == 422
    assert _user(ctx, "novo@test") is None


@pytest.mark.parametrize("uf", ["C", "CEA", "C1", ""])
def test_oab_uf_invalida_422(ctx, uf):
    r = _post_user(ctx, role="advogado", escritorio_id=ctx["escritorio_id"],
                   oab_numero="123456", oab_uf=uf)
    assert r.status_code == 422
    assert _user(ctx, "novo@test") is None


def test_nao_admin_403(ctx):
    r = _post_user(ctx, as_login="ass@test", role="assistente", escritorio_id=ctx["escritorio_id"])
    assert r.status_code == 403
    assert _user(ctx, "novo@test") is None


def test_assistente_criado_com_vinculo_acessa_rota_de_negocio(ctx):
    r = _post_user(ctx, role="assistente", escritorio_id=ctx["escritorio_id"])
    assert r.status_code == 201
    cookie = _login(ctx["client"], "novo@test", NEW_PW)
    r = ctx["client"].get("/clientes", cookies={"access_token": cookie})
    assert r.status_code == 200


# ADR-0008 §5: o admin só enxerga os escritórios de que é responsável ou em que
# tem Vínculo; escritório alheio responde como inexistente (anti-enumeração).

def _novo_escritorio(ctx, cnpj, responsavel_login, vincular_login=None):
    with Session(ctx["engine"]) as s:
        resp = s.exec(select(User).where(User.login == responsavel_login)).first()
        if resp is None:
            resp = create_user(s, responsavel_login, "Outro Admin", Role.ADMIN, PW)
        esc = Escritorio(
            razao_social=f"Escritório {cnpj}", nome_fantasia=f"Esc {cnpj}", cnpj=cnpj,
            endereco="Rua de Teste, 456", telefone="(11) 22222-2222", email="c@d.com",
            responsavel_id=resp.user_id,
        )
        s.add(esc); s.flush()
        if vincular_login:
            u = s.exec(select(User).where(User.login == vincular_login)).first()
            s.add(VinculoEscritorio(user_id=u.user_id, escritorio_id=esc.escritorio_id, role="advogado"))
        s.commit()
        return str(esc.escritorio_id)


def test_escritorio_alheio_404_e_nao_grava_user(ctx):
    alheio = _novo_escritorio(ctx, "22.222.222/2222-22", "outro@test")
    r = _post_user(ctx, role="assistente", escritorio_id=alheio)
    assert r.status_code == 404
    assert r.json()["detail"] == "escritorio nao encontrado"
    assert _user(ctx, "novo@test") is None


def test_admin_responsavel_sem_vinculo_pode_vincular(ctx):
    proprio = _novo_escritorio(ctx, "33.333.333/3333-33", "admin@test")
    r = _post_user(ctx, role="assistente", escritorio_id=proprio)
    assert r.status_code == 201
    assert r.json()["vinculo"]["escritorio_id"] == proprio


def test_admin_com_vinculo_sem_ser_responsavel_pode_vincular(ctx):
    membro = _novo_escritorio(ctx, "44.444.444/4444-44", "outro@test", vincular_login="admin@test")
    r = _post_user(ctx, role="assistente", escritorio_id=membro)
    assert r.status_code == 201
    assert r.json()["vinculo"]["escritorio_id"] == membro


@pytest.mark.parametrize("oab", ["   ", ""])
def test_oab_numero_em_branco_422_e_nao_grava_user(ctx, oab):
    r = _post_user(ctx, role="advogado", escritorio_id=ctx["escritorio_id"],
                   oab_numero=oab, oab_uf="CE")
    assert r.status_code == 422
    assert _user(ctx, "novo@test") is None


def test_oab_numero_com_espacos_nas_pontas_e_aparado(ctx):
    r = _post_user(ctx, role="advogado", escritorio_id=ctx["escritorio_id"],
                   oab_numero="  123456 ", oab_uf="CE")
    assert r.status_code == 201
    assert r.json()["oab_numero"] == "123456"
