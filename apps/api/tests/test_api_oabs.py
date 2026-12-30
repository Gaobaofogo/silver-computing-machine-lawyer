"""`PUT /users/{id}/oabs` e as OABs suplementares na busca (spec publicacoes-djen).

Seam: as rotas HTTP, com o worker de verdade contra o DJEN de imitação.
"""
from uuid import UUID, uuid4

import httpx
import pytest
from sqlmodel import Session, delete

from apps.api.src.infra import database
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.publicacao import OrigemBusca, StatusBusca
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.tests._djen import (
    NUMERO, buscas, esvazia_fila, publicacoes, resultado, semeia_escritorio, semeia_processo, semeia_usuario,
)
from apps.api.tests._publicacoes import entra_como, semeia_publicacao

ANTES = "2026-12-01 09:00"


@pytest.fixture(autouse=True)
def ligada(monkeypatch):
    monkeypatch.setenv("DJEN_BUSCA_LIGADA", "true")


@pytest.fixture
def escritorio(relogio):
    relogio.vai_para(ANTES)
    return semeia_escritorio()


@pytest.fixture
def admin(escritorio):
    """Administra o Escritório pelo Vínculo; não é advogado nem tem OAB."""
    return semeia_usuario(escritorio, oab=None, papel="assistente", role=Role.ADMIN)


@pytest.fixture
def ana(escritorio):
    return semeia_usuario(escritorio, oab="12345/CE")


def _oab(texto: str) -> dict:
    numero, _, uf = texto.rpartition("/")
    return {"numero": numero, "uf": uf}


def edita(admin, user_id, principal: str | None, *suplementares: str) -> httpx.Response:
    main = _oab(principal) if principal else {"numero": None, "uf": None}
    return entra_como(admin, None, role="admin").put(f"/users/{user_id}/oabs", json={
        "oab_numero": main["numero"], "oab_uf": main["uf"],
        "oabs_suplementares": [_oab(o) for o in suplementares]})


def oabs_de(admin, user_id) -> tuple[str | None, list[str]]:
    """Como `GET /users` as mostra."""
    r = entra_como(admin, None, role="admin").get("/users")
    user = next(u for u in r.json()["users"] if u["user_id"] == str(user_id))
    principal = f"{user['oab_numero']}/{user['oab_uf']}" if user["oab_numero"] else None
    return principal, [f"{o['numero']}/{o['uf']}" for o in user["oabs_suplementares"]]


def pedidas() -> list[tuple[str, UUID]]:
    return [(b.alvo, b.escritorio_id) for b in buscas() if b.origem == OrigemBusca.OAB_NOVA]


# --- Editar ----------------------------------------------------------------------------

def test_troca_a_principal_e_a_lista_de_suplementares(admin, ana):
    r = edita(admin, ana, " 7.984 /ce", "00678-a/rn", "55/SP")

    assert r.status_code == 200, r.text
    assert (r.json()["oab_numero"], r.json()["oab_uf"]) == ("7.984", "CE")
    assert oabs_de(admin, ana) == ("7.984/CE", ["55/SP", "678-A/RN"])

    edita(admin, ana, "7.984/CE", "55/SP", "56/SP")
    assert oabs_de(admin, ana) == ("7.984/CE", ["55/SP", "56/SP"])

    edita(admin, ana, "55/SP")  # a suplementar vira a principal
    assert oabs_de(admin, ana) == ("55/SP", [])


def test_usuario_sem_vinculo_de_advogado_pode_ficar_sem_oab(admin, escritorio):
    bia = semeia_usuario(escritorio, oab="1/CE", papel="assistente")

    assert edita(admin, bia, None).status_code == 200
    assert oabs_de(admin, bia) == (None, [])


@pytest.mark.parametrize("principal, suplementares, detail", [
    ("12x45/CE", [], "OAB inválida: 12x45/CE"),
    ("12345/XX", [], "OAB inválida: 12345/XX"),
    ("/CE", [], "OAB inválida: /CE"),
    ("12345/CE", ["0/RN"], "OAB inválida: 0/RN"),
    ("12345/CE", ["9/SP", "12.345/ce"], "OAB repetida: 12345/CE"),
    ("12345/CE", ["9-A/SP", "9a/SP"], "OAB repetida: 9-A/SP"),
])
def test_oab_invalida_ou_repetida_e_422_e_nada_muda(admin, ana, principal, suplementares, detail):
    edita(admin, ana, "12345/CE", "8/SP")
    fila = len(buscas())

    r = edita(admin, ana, principal, *suplementares)

    assert (r.status_code, r.json()["detail"]) == (422, detail)
    assert oabs_de(admin, ana) == ("12345/CE", ["8/SP"])
    assert len(buscas()) == fila


@pytest.mark.parametrize("corpo", [
    {},
    {"oab_numero": "1", "oab_uf": "CE"},  # sem a lista: não se adivinha que é para apagar
    {"oabs_suplementares": []},
    {"oab_numero": "1" * 21, "oab_uf": "CE", "oabs_suplementares": []},
    {"oab_numero": "1", "oab_uf": "CE", "oabs_suplementares": [{"numero": "2" * 21, "uf": "CE"}]},
    {"oab_numero": "1", "oab_uf": "CE", "oabs_suplementares": [], "role": "admin"},
])
def test_corpo_malformado_e_422(admin, ana, corpo):
    r = entra_como(admin, None, role="admin").put(f"/users/{ana}/oabs", json=corpo)

    assert r.status_code == 422
    assert oabs_de(admin, ana) == ("12345/CE", [])


def test_tirar_a_principal_de_quem_e_advogado_e_409_e_nada_muda(admin, ana):
    r = edita(admin, ana, None, "8/SP")

    assert (r.status_code, r.json()["detail"]) == (
        409, "OAB principal obrigatória para usuário com vínculo de advogado")
    assert oabs_de(admin, ana) == ("12345/CE", [])
    assert buscas() == []


def test_vinculo_de_escritorio_excluido_nao_prende_a_oab_principal(admin, escritorio):
    excluido = semeia_escritorio("Excluído Teste")
    bia = semeia_usuario(excluido, oab="1/CE")
    with Session(database.engine) as s:
        s.add(VinculoEscritorio(user_id=bia, escritorio_id=escritorio, role="assistente"))
        s.exec(delete(Escritorio).where(Escritorio.escritorio_id == excluido))
        s.commit()

    assert edita(admin, bia, None).status_code == 200


def test_quem_o_admin_nao_ve_e_404_igual_a_um_id_que_nao_existe(admin, relogio):
    alheio = semeia_usuario(semeia_escritorio("Outro Teste"), oab="1/CE")

    respostas = [edita(admin, quem, "2/CE") for quem in (alheio, uuid4(), "nao-e-uuid")]

    assert {(r.status_code, r.json()["detail"]) for r in respostas} == {(404, "usuario nao encontrado")}
    with Session(database.engine) as s:
        assert s.get(User, alheio).oab_numero == "1"


@pytest.mark.parametrize("role", ["advogado", "assistente"])
def test_quem_nao_e_admin_recebe_403_ate_nas_proprias(escritorio, ana, role):
    r = entra_como(ana, escritorio, role=role).put(
        f"/users/{ana}/oabs", json={"oab_numero": "2", "oab_uf": "CE", "oabs_suplementares": []})

    assert r.status_code == 403
    with Session(database.engine) as s:
        assert s.get(User, ana).oab_numero == "12345"


# --- A busca pedida na hora ---------------------------------------------------------------

def test_so_a_oab_nova_e_buscada_uma_vez_por_escritorio_de_advogado(admin, escritorio, relogio):
    outro, so_assistente = semeia_escritorio("Outro Teste"), semeia_escritorio("Terceiro Teste")
    ana = semeia_usuario(escritorio, outro, oab="12345/CE")
    with Session(database.engine) as s:
        s.add(VinculoEscritorio(user_id=ana, escritorio_id=so_assistente, role="assistente"))
        s.commit()

    edita(admin, ana, "12.345/CE", "678/RN")  # a principal só mudou de grafia

    assert set(pedidas()) == {("678/RN", escritorio), ("678/RN", outro)}
    assert len(pedidas()) == 2

    edita(admin, ana, "678/RN", "12345/CE")  # trocam de lugar: nenhuma é nova
    assert len(pedidas()) == 2


@pytest.mark.parametrize("campos", [{"papel": "assistente"}, {"ativo": False}])
def test_quem_nao_se_qualifica_nao_pede_busca(admin, escritorio, campos):
    bia = semeia_usuario(escritorio, oab="1/CE", **campos)

    assert edita(admin, bia, "2/CE", "3/CE").status_code == 200
    assert buscas() == []


def test_a_oab_nova_e_buscada_fora_da_hora_da_busca_automatica(admin, ana, escritorio, worker, djen, relogio):
    semeia_processo(escritorio)
    djen.publica("678/RN", resultado())
    relogio.vai_para("2026-12-27 05:00")
    esvazia_fila(worker)
    djen.pedidos.clear()
    relogio.vai_para("2026-12-28 03:00")

    edita(admin, ana, "12345/CE", "678/RN")
    esvazia_fila(worker)

    assert djen.oabs_buscadas == ["678/RN"]
    assert len(publicacoes()) == 1


def test_a_oab_nova_e_buscada_uma_vez_so_ate_a_hora_seguinte(admin, ana, worker, djen, relogio):
    relogio.vai_para("2026-12-28 05:00")
    esvazia_fila(worker)
    djen.pedidos.clear()
    relogio.vai_para("2026-12-28 10:00")

    edita(admin, ana, "12345/CE", "678/RN")
    esvazia_fila(worker)
    assert djen.oabs_buscadas == ["678/RN"]

    relogio.vai_para("2026-12-29 05:00")
    esvazia_fila(worker)
    assert djen.oabs_buscadas == ["678/RN", "12345/CE", "678/RN"]


def test_a_oab_nova_passa_na_frente_das_automaticas(admin, ana, escritorio, worker, djen, relogio):
    semeia_usuario(escritorio, oab="1/CE")
    relogio.vai_para("2026-12-28 05:00")
    worker.ciclo()  # cria as automáticas e faz a primeira
    djen.pedidos.clear()

    edita(admin, ana, "12345/CE", "99999/SP")
    worker.ciclo()

    assert djen.oabs_buscadas == ["99999/SP"]


def test_dois_usuarios_com_a_mesma_oab_e_uma_busca_so(admin, ana, escritorio, worker, djen, relogio):
    outro = semeia_escritorio("Outro Teste")
    semeia_usuario(outro, oab="678/RN")

    com_dono = edita(admin, ana, "12345/CE", "678/RN")
    sem_dono = edita(admin, ana, "12345/CE", "679/RN")

    assert (com_dono.status_code, sem_dono.status_code) == (200, 200)
    assert com_dono.json().keys() == sem_dono.json().keys()
    bia = semeia_usuario(escritorio, oab="1/CE")
    antes = len(pedidas())
    edita(admin, bia, "1/CE", "679/RN")  # a de Ana ainda está na fila e serve às duas
    assert len(pedidas()) == antes
    # De manhã, a OAB das duas é buscada uma vez.
    relogio.vai_para("2026-12-28 03:00")
    esvazia_fila(worker)
    relogio.vai_para("2026-12-28 05:00")
    djen.pedidos.clear()
    esvazia_fila(worker)
    assert djen.oabs_buscadas.count("679/RN") == 1


def test_oab_que_um_colega_ja_tem_nao_mexe_no_status(admin, ana, escritorio, worker, relogio):
    bia = semeia_usuario(escritorio, oab="1/CE")
    relogio.vai_para("2026-12-28 05:00")
    esvazia_fila(worker)
    antes = entra_como(ana, escritorio).get("/publicacoes/busca").json()["busca"]
    assert antes["estado"] == "em_dia"

    relogio.vai_para("2026-12-28 10:00")
    assert edita(admin, bia, "1/CE", "12345/CE").status_code == 200
    relogio.vai_para("2026-12-28 13:30")  # com o worker parado

    assert entra_como(ana, escritorio).get("/publicacoes/busca").json()["busca"] == antes


def test_oab_de_colega_de_outro_escritorio_e_buscada_para_o_novo(admin, escritorio):
    outro = semeia_escritorio("Outro Teste")
    semeia_usuario(outro, oab="678/RN")
    bia = semeia_usuario(escritorio, oab="1/CE")

    edita(admin, bia, "1/CE", "678/RN")

    assert pedidas() == [("678/RN", escritorio)]


# --- As suplementares valem como a principal -------------------------------------------------

def test_suplementar_e_buscada_toda_manha_e_aparece_no_status(admin, ana, escritorio, worker, djen, relogio):
    edita(admin, ana, "12345/CE", "678/RN")
    relogio.vai_para("2026-12-27 05:00")
    esvazia_fila(worker)
    relogio.vai_para("2026-12-28 05:00")
    djen.pedidos.clear()
    djen.responde_com(None, *[httpx.Response(500)] * 3)
    esvazia_fila(worker)

    assert djen.oabs_buscadas == ["12345/CE"] + ["678/RN"] * 3
    relogio.vai_para("2026-12-28 08:00")
    status = entra_como(ana, escritorio).get("/publicacoes/busca").json()["busca"]
    assert status["estado"] == "atrasada"
    assert [a["oab"] for a in status["advogados_afetados"]] == ["678/RN"]


def test_trocar_a_principal_com_uma_suplementar_nao_mexe_no_status(admin, ana, escritorio, worker, relogio):
    edita(admin, ana, "12345/CE", "678/RN")
    relogio.vai_para("2026-12-28 05:00")
    esvazia_fila(worker)
    relogio.vai_para("2026-12-28 10:00")

    edita(admin, ana, "678/RN", "12345/CE")

    assert entra_como(ana, escritorio).get("/publicacoes/busca").json()["busca"]["estado"] == "em_dia"


def test_minhas_inclui_as_suplementares(admin, ana, escritorio):
    processo = semeia_processo(escritorio)
    da_principal = semeia_publicacao(processo, oabs="|12345/CE|")
    da_suplementar = semeia_publicacao(processo, oabs="|678/RN|")
    semeia_publicacao(processo, oabs="|678/CE|")
    edita(admin, ana, "12345/CE", "678/RN")

    r = entra_como(ana, escritorio).get("/publicacoes", params={"minhas": "true"})

    assert {p["publicacao_id"] for p in r.json()["publicacoes"]} == {da_principal, da_suplementar}


# --- Quem sai ------------------------------------------------------------------------------

@pytest.mark.parametrize("sai", ["remover vinculo", "desativar", "tirar a oab"])
def test_oab_de_quem_saiu_nao_e_mais_buscada_e_as_publicacoes_ficam(
        admin, ana, escritorio, worker, djen, relogio, sai):
    processo = semeia_processo(escritorio)
    outro = semeia_escritorio("Outro Teste")
    with Session(database.engine) as s:
        vinculo = VinculoEscritorio(user_id=ana, escritorio_id=outro, role="assistente")
        s.add(vinculo)
        s.commit()
    semeia_publicacao(processo)
    # Uma busca que falhou e uma que ainda espera a vez.
    relogio.vai_para("2026-12-28 03:00")
    edita(admin, ana, "12345/CE", "678/RN", "679/RN")
    djen.responde_com(*[httpx.Response(500)] * 3)
    worker.ciclo()
    http = entra_como(admin, None, role="admin")
    if sai == "remover vinculo":
        lista = http.get(f"/vinculos/escritorio/{escritorio}").json()["vinculos"]
        vinculo_id = next(v["vinculo_id"] for v in lista if v["user_id"] == str(ana))
        assert http.delete(f"/vinculos/{vinculo_id}").status_code == 200
    elif sai == "desativar":
        assert http.patch(f"/users/{ana}/desativar").status_code == 200
    else:
        assert edita(admin, ana, "1/SP").status_code == 200
    djen.pedidos.clear()

    relogio.vai_para("2026-12-28 05:00")
    esvazia_fila(worker)

    assert set(djen.oabs_buscadas) == ({"1/SP"} if sai == "tirar a oab" else set())
    assert all(b.status == StatusBusca.CONCLUIDA for b in buscas())  # nada fica esperando
    assert len(publicacoes()) == 1


def test_busca_pedida_por_quem_perdeu_a_oab_para_mesmo_que_outro_escritorio_a_tenha(
        admin, ana, worker, djen, relogio):
    semeia_usuario(semeia_escritorio("Outro Teste"), oab="678/RN")
    relogio.vai_para("2026-12-27 05:00")
    esvazia_fila(worker)
    djen.pedidos.clear()
    relogio.vai_para("2026-12-28 03:00")
    edita(admin, ana, "12345/CE", "678/RN")
    edita(admin, ana, "12345/CE")

    esvazia_fila(worker)

    assert djen.pedidos == []
