"""O admin só enxerga e altera os Escritórios que administra (ADR-0008 §5).

Spec: docs/specs/usuarios-e-escritorios-do-admin.md (Escritórios). Administrar é
ser o Responsável ou ter Vínculo; fora disso o Escritório responde como
inexistente (404) em toda rota de `/escritorios`. O membro continua lendo o seu.
"""
import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import Session

from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.auth import Role
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user
from apps.api.src.services.object_storage import InMemoryObjectStore, get_object_store

PW = "Adv#2026aa"
INEXISTENTE = "00000000-0000-0000-0000-0000000000ff"
NAO_ENCONTRADO = (404, {"detail": "escritorio nao encontrado"})


def _png(size) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, (200, 30, 30)).save(buf, format="PNG")
    return buf.getvalue()


LOGO, OUTRO_LOGO = _png((8, 8)), _png((4, 4))
SECOES = [{"titulo": "Foro", "corpo": None}]


def _escritorio(nome, cnpj, responsavel_id):
    return Escritorio(
        razao_social=f"{nome} Ltda", nome_fantasia=nome, cnpj=cnpj,
        endereco="Rua A, 100", responsavel_id=responsavel_id,
    )


@pytest.fixture()
def env():
    """Escritório "Meu" (Responsável: resp@; Vínculos: membro@, adv@), com logo e
    Seções, e "Alheio" (Responsável: estranho@)."""
    store = InMemoryObjectStore()
    app.dependency_overrides[get_object_store] = lambda: store
    with Session(database.engine) as s:
        resp = create_user(s, "resp@test", "Responsável", Role.ADMIN, PW)
        membro = create_user(s, "membro@test", "Admin Membro", Role.ADMIN, PW)
        estranho = create_user(s, "estranho@test", "Admin Estranho", Role.ADMIN, PW)
        adv = create_user(s, "adv@test", "Advogado", Role.ADVOGADO, PW)
        meu = _escritorio("Meu", "11.111.111/0001-11", resp.user_id)
        alheio = _escritorio("Alheio", "22.222.222/0001-22", estranho.user_id)
        s.add_all([meu, alheio])
        s.flush()
        for user in (membro, adv):
            s.add(VinculoEscritorio(user_id=user.user_id, escritorio_id=meu.escritorio_id, role="advogado"))
        s.commit()
        ids = {"meu": str(meu.escritorio_id), "alheio": str(alheio.escritorio_id), "resp": str(resp.user_id)}
    client = TestClient(app)
    dono = _login(client, "resp@test")
    assert _enviar_logo(client, ids["meu"], dono, LOGO).status_code == 200
    assert _gravar_documento(client, ids["meu"], dono, SECOES).status_code == 200
    yield client, ids
    app.dependency_overrides.clear()


def _login(client, login):
    r = client.post("/auth/login", json={"login": login, "password": PW})
    assert r.status_code == 200
    return {"access_token": r.cookies.get("access_token")}


def _consultar(client, eid, cookies):
    return client.get(f"/escritorios/{eid}", cookies=cookies)


def _editar(client, eid, cookies):
    return client.put(f"/escritorios/{eid}", cookies=cookies, json={
        "razao_social": "Editado Ltda", "nome_fantasia": "Editado", "cnpj": "11.111.111/0001-11",
        "endereco": "Rua B, 200", "responsavel_id": INEXISTENTE,
    })


def _apagar(client, eid, cookies):
    return client.delete(f"/escritorios/{eid}", cookies=cookies)


def _enviar_logo(client, eid, cookies, logo=OUTRO_LOGO):
    return client.put(f"/escritorios/{eid}/logo", cookies=cookies,
                      files={"arquivo": ("logo.png", logo, "image/png")})


def _remover_logo(client, eid, cookies):
    return client.delete(f"/escritorios/{eid}/logo", cookies=cookies)


def _ler_logo(client, eid, cookies):
    return client.get(f"/escritorios/{eid}/logo", cookies=cookies)


def _ler_documento(client, eid, cookies):
    return client.get(f"/escritorios/{eid}/documentos/procuracao", cookies=cookies)


def _gravar_documento(client, eid, cookies, secoes=()):
    return client.put(f"/escritorios/{eid}/documentos/procuracao", cookies=cookies,
                      json={"secoes": list(secoes)})


ROTAS = [_consultar, _editar, _apagar, _enviar_logo, _remover_logo, _ler_logo, _ler_documento, _gravar_documento]


@pytest.mark.parametrize("rota", ROTAS)
def test_escritorio_de_outro_admin_responde_404_e_nao_muda(env, rota):
    client, ids = env
    dono = _login(client, "resp@test")
    cadastro = _consultar(client, ids["meu"], dono).json()

    r = rota(client, ids["meu"], _login(client, "estranho@test"))

    assert (r.status_code, r.json()) == NAO_ENCONTRADO
    assert _consultar(client, ids["meu"], dono).json() == cadastro
    assert cadastro["escritorio"]["nome_fantasia"] == "Meu"
    assert _ler_logo(client, ids["meu"], dono).content == LOGO
    assert _ler_documento(client, ids["meu"], dono).json()["secoes"] == SECOES


@pytest.mark.parametrize("rota", ROTAS)
@pytest.mark.parametrize("eid", [INEXISTENTE, "nao-e-uuid"])
def test_escritorio_inexistente_responde_igual_ao_alheio(env, rota, eid):
    client, _ = env
    r = rota(client, eid, _login(client, "estranho@test"))
    assert (r.status_code, r.json()) == NAO_ENCONTRADO


def test_corpo_invalido_nao_revela_escritorio_alheio(env):
    client, ids = env
    r = client.put(f"/escritorios/{ids['meu']}", json={}, cookies=_login(client, "estranho@test"))
    assert (r.status_code, r.json()) == NAO_ENCONTRADO


@pytest.mark.parametrize("rota", ROTAS)
@pytest.mark.parametrize("login", ["resp@test", "membro@test"])
def test_admin_que_administra_como_responsavel_ou_por_vinculo_passa(env, rota, login):
    client, ids = env
    r = rota(client, ids["meu"], _login(client, login))
    assert r.status_code == 200, r.text


def test_advogado_membro_le_o_escritorio_e_o_logo(env):
    client, ids = env
    adv = _login(client, "adv@test")
    assert _consultar(client, ids["meu"], adv).json()["escritorio"]["nome_fantasia"] == "Meu"
    assert _ler_logo(client, ids["meu"], adv).content == LOGO


def test_advogado_nao_le_escritorio_de_que_nao_e_membro(env):
    client, ids = env
    adv = _login(client, "adv@test")
    for rota in (_consultar, _ler_logo):
        r = rota(client, ids["alheio"], adv)
        assert (r.status_code, r.json()) == NAO_ENCONTRADO


@pytest.mark.parametrize("login, nomes", [
    ("resp@test", ["Meu"]), ("membro@test", ["Meu"]), ("estranho@test", ["Alheio"]),
])
def test_lista_so_os_escritorios_que_o_admin_administra(env, login, nomes):
    client, _ = env
    r = client.get("/escritorios", cookies=_login(client, login))
    assert r.status_code == 200
    assert [e["nome_fantasia"] for e in r.json()["escritorios"]] == nomes


def test_membro_de_escritorio_apagado_recebe_404(env):
    client, ids = env
    adv = _login(client, "adv@test")
    assert _apagar(client, ids["meu"], _login(client, "resp@test")).status_code == 200
    for rota in (_consultar, _ler_logo):
        r = rota(client, ids["meu"], adv)
        assert (r.status_code, r.json()) == NAO_ENCONTRADO
