"""O admin só enxerga e altera os Escritórios que administra (ADR-0008 §5).

Spec: docs/specs/usuarios-e-escritorios-do-admin.md (Escritórios). Administrar é
ser o Responsável ou ter Vínculo; fora disso o Escritório responde como
inexistente (404) em toda rota de `/escritorios`. O membro continua lendo o seu.
"""
import io
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import Session, select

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
        ids = {"meu": str(meu.escritorio_id), "alheio": str(alheio.escritorio_id), "resp": str(resp.user_id),
               "membro": str(membro.user_id), "estranho": str(estranho.user_id)}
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


def _editar(client, eid, cookies, responsavel_id=None):
    """Sem `responsavel_id`, manda o atual (ou um inexistente, se quem edita não vê o Escritório)."""
    if responsavel_id is None:
        atual = _consultar(client, eid, cookies).json().get("escritorio", {})
        responsavel_id = atual.get("responsavel_id", INEXISTENTE)
    return client.put(f"/escritorios/{eid}", cookies=cookies, json={
        "razao_social": "Editado Ltda", "nome_fantasia": "Editado", "cnpj": "11.111.111/0001-11",
        "endereco": "Rua B, 200", "responsavel_id": responsavel_id,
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


# --- POST /escritorios: vários admins administram o mesmo Escritório ---------

def _pedir_criacao(client, cookies, responsavel_id):
    return client.post("/escritorios", cookies=cookies, json={
        "razao_social": "Novo Ltda", "nome_fantasia": "Novo", "cnpj": "33.333.333/0001-33",
        "endereco": "Rua C, 300", "responsavel_id": responsavel_id,
    })


def _criar(client, cookies, responsavel_id):
    r = _pedir_criacao(client, cookies, responsavel_id)
    assert r.status_code == 201
    return r.json()["escritorio"]["id"]


def _papeis(client, eid, cookies):
    """(user_id, papel) de cada Vínculo do Escritório."""
    r = client.get(f"/vinculos/escritorio/{eid}", cookies=cookies)
    assert r.status_code == 200
    return sorted((v["user_id"], v["role"]) for v in r.json()["vinculos"])


@pytest.mark.parametrize("oab, papel", [(("12345", "CE"), "advogado"), ((None, None), "assistente")])
def test_criador_que_nao_e_o_responsavel_tambem_administra_o_escritorio(env, oab, papel):
    client, ids = env
    with Session(database.engine) as s:
        criador = create_user(s, "criador@test", "Admin Criador", Role.ADMIN, PW)
        criador.oab_numero, criador.oab_uf = oab
        # O Responsável escolhido precisa ser visível a quem cria.
        do_criador = _escritorio("Do Criador", "44.444.444/0001-44", criador.user_id)
        s.add_all([criador, do_criador])
        s.flush()
        s.add(VinculoEscritorio(user_id=UUID(ids["resp"]), escritorio_id=do_criador.escritorio_id, role="assistente"))
        s.commit()
        criador_id = str(criador.user_id)
    do_criador, do_responsavel = _login(client, "criador@test"), _login(client, "resp@test")

    novo = _criar(client, do_criador, ids["resp"])

    esperado = sorted([(criador_id, papel), (ids["resp"], "assistente")])
    for cookies, logo in [(do_criador, LOGO), (do_responsavel, OUTRO_LOGO)]:
        assert _papeis(client, novo, cookies) == esperado
        lista = client.get("/escritorios", cookies=cookies).json()["escritorios"]
        assert novo in [e["escritorio_id"] for e in lista]
        assert _enviar_logo(client, novo, cookies, logo).status_code == 200
        assert _ler_logo(client, novo, cookies).content == logo


def test_criador_que_e_o_responsavel_ganha_um_so_vinculo(env):
    client, ids = env
    dono = _login(client, "resp@test")
    novo = _criar(client, dono, ids["resp"])
    assert _papeis(client, novo, dono) == [(ids["resp"], "assistente")]


def test_dois_admins_vinculados_administram_o_mesmo_escritorio(env):
    """Nenhum dos dois é o Responsável: basta o Vínculo."""
    client, ids = env
    with Session(database.engine) as s:
        outro = create_user(s, "membro2@test", "Outro Membro", Role.ADMIN, PW)
        s.add(VinculoEscritorio(user_id=outro.user_id, escritorio_id=UUID(ids["meu"]), role="assistente"))
        s.commit()
    for login in ("membro@test", "membro2@test"):
        cookies = _login(client, login)
        assert _editar(client, ids["meu"], cookies).status_code == 200
        assert _gravar_documento(client, ids["meu"], cookies, SECOES).status_code == 200
        assert [e["escritorio_id"] for e in client.get("/escritorios", cookies=cookies).json()["escritorios"]] == [ids["meu"]]


# --- Responsável: só um User que o admin vê -----------------------------------

RESPONSAVEL_RECUSADO = (422, {"detail": "responsavel nao encontrado"})


def _linhas():
    """Ids de todos os Escritórios e Vínculos gravados."""
    with Session(database.engine) as s:
        return (set(s.exec(select(Escritorio.escritorio_id))), set(s.exec(select(VinculoEscritorio.vinculo_id))))


def test_criar_escritorio_nao_da_acesso_a_um_user_alheio(env):
    """Criar um Escritório em nome de um User alheio o tornaria visível a quem cria,
    que então poderia desativá-lo ou resetar a senha dele."""
    client, ids = env
    dono, alvo, antes = _login(client, "resp@test"), ids["estranho"], _linhas()

    r = _pedir_criacao(client, dono, alvo)

    assert (r.status_code, r.json()) == RESPONSAVEL_RECUSADO
    assert _linhas() == antes
    r = client.post(f"/users/{alvo}/resetar-senha", cookies=dono)
    assert (r.status_code, r.json()) == (404, {"detail": "usuario nao encontrado"})


def test_criar_escritorio_com_responsavel_inexistente_responde_igual_ao_invisivel(env):
    client, _ = env
    antes = _linhas()
    r = _pedir_criacao(client, _login(client, "resp@test"), INEXISTENTE)
    assert (r.status_code, r.json()) == RESPONSAVEL_RECUSADO
    assert _linhas() == antes


@pytest.mark.parametrize("novo", ["estranho", None])
def test_trocar_o_responsavel_por_user_invisivel_ou_inexistente_e_recusado(env, novo):
    client, ids = env
    dono = _login(client, "resp@test")
    antes = _consultar(client, ids["meu"], dono).json()
    r = _editar(client, ids["meu"], dono, ids[novo] if novo else INEXISTENTE)
    assert (r.status_code, r.json()) == RESPONSAVEL_RECUSADO
    assert _consultar(client, ids["meu"], dono).json() == antes


def test_trocar_o_responsavel_por_user_visivel(env):
    client, ids = env
    r = _editar(client, ids["meu"], _login(client, "resp@test"), ids["membro"])
    assert r.status_code == 200
    assert r.json()["escritorio"]["responsavel_id"] == ids["membro"]


@pytest.mark.parametrize("legado", ["estranho", None])
def test_responsavel_antigo_invisivel_ou_inexistente_continua_aceito_na_edicao(env, legado):
    client, ids = env
    atual = ids[legado] if legado else INEXISTENTE
    with Session(database.engine) as s:
        s.get(Escritorio, UUID(ids["meu"])).responsavel_id = UUID(atual)
        s.commit()
    r = _editar(client, ids["meu"], _login(client, "membro@test"), atual)
    assert r.status_code == 200
    assert (r.json()["escritorio"]["nome_fantasia"], r.json()["escritorio"]["responsavel_id"]) == ("Editado", atual)
