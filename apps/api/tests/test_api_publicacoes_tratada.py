"""Tratar, reabrir e "próxima pendente" (spec publicacoes-djen).

Seam: as rotas HTTP, com o usuário simulado e as Publicações semeadas no banco.
"""
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from sqlmodel import Session

from apps.api.src.infra import database
from apps.api.src.models.auth import User
from apps.api.tests._djen import publicacoes, semeia_escritorio, semeia_processo, semeia_usuario
from apps.api.tests._publicacoes import entra_como, semeia_publicacao

INSTANTE = datetime(2026, 12, 28, 12, tzinfo=timezone.utc)


@pytest.fixture
def escritorio():
    return semeia_escritorio()


@pytest.fixture
def ana(escritorio):
    return _usuario("Ana Teste", escritorio)


@pytest.fixture
def processo(escritorio):
    return semeia_processo(escritorio)


@pytest.fixture
def client(ana, escritorio):
    return entra_como(ana, escritorio)


def _usuario(nome, *escritorios, **campos):
    user_id = semeia_usuario(*escritorios, **campos)
    with Session(database.engine) as s:
        s.get(User, user_id).nome = nome
        s.commit()
    return user_id


def _tratar(client, publicacao_id, **json):
    return client.post(f"/publicacoes/{publicacao_id}/tratar", json=json)


def _reabrir(client, publicacao_id):
    return client.post(f"/publicacoes/{publicacao_id}/reabrir")


def _abre(client, publicacao_id):
    r = client.get(f"/publicacoes/{publicacao_id}")
    assert r.status_code == 200, r.text
    return r.json()["publicacao"]


def _pendentes(client):
    return client.get("/publicacoes").json()["publicacoes"]


def _tratamento(publicacao):
    return tuple(publicacao[campo] for campo in ("tratada_em", "tratada_por", "nota"))


# --- Tratar -----------------------------------------------------------------------

def test_tratar_registra_quem_quando_e_a_nota_para_todo_o_escritorio(client, escritorio, processo, relogio):
    pid = semeia_publicacao(processo)
    relogio.vai_para("2026-12-28 09:30")

    r = _tratar(client, pid, nota="  Prazo na agenda.\nFalar com o cliente.  ")

    assert (r.status_code, r.json()["status"]) == (200, "tratada")
    esperado = ("2026-12-28T12:30:00+00:00", "Ana Teste", "Prazo na agenda.\nFalar com o cliente.")
    assert _tratamento(r.json()["publicacao"]) == esperado
    colega = entra_como(_usuario("Bia Teste", escritorio), escritorio)
    assert _tratamento(_abre(colega, pid)) == esperado
    assert _pendentes(colega) == []


@pytest.mark.parametrize("corpo", [{}, {"json": {}}, {"json": {"nota": None}}, {"json": {"nota": " \n "}}])
def test_a_nota_e_opcional(client, processo, corpo):
    pid = semeia_publicacao(processo)

    r = client.post(f"/publicacoes/{pid}/tratar", **corpo)

    assert r.status_code == 200
    assert r.json()["publicacao"]["nota"] is None


def test_nota_tem_limite_de_2000_caracteres(client, processo):
    pid = semeia_publicacao(processo)

    assert _tratar(client, pid, nota="a" * 2001).status_code == 422
    assert _abre(client, pid)["tratada_em"] is None
    assert _tratar(client, pid, nota="ç" * 2000).json()["publicacao"]["nota"] == "ç" * 2000


def test_corpo_com_campo_desconhecido_e_recusado(client, processo):
    pid = semeia_publicacao(processo)

    assert _tratar(client, pid, tratada_por=str(uuid4())).status_code == 422
    assert _abre(client, pid)["tratada_em"] is None


@pytest.mark.parametrize("abriu_antes", [True, False])
def test_tratar_marca_como_lida_so_para_quem_tratou(client, escritorio, processo, abriu_antes):
    pid = semeia_publicacao(processo)
    if abriu_antes:
        _abre(client, pid)

    assert _tratar(client, pid).status_code == 200
    _reabrir(client, pid)

    assert [p["lida"] for p in _pendentes(client)] == [True]
    colega = entra_como(semeia_usuario(escritorio), escritorio)
    assert [p["lida"] for p in _pendentes(colega)] == [False]


def test_ja_tratada_devolve_409_e_mantem_o_primeiro_autor(client, escritorio, processo, relogio):
    pid = semeia_publicacao(processo)
    primeira = _tratar(client, pid, nota="Da Ana.").json()["publicacao"]
    relogio.vai_para("2026-12-29 10:00")
    colega = entra_como(_usuario("Bia Teste", escritorio), escritorio)

    r = _tratar(colega, pid, nota="Da Bia.")

    assert (r.status_code, r.json()["detail"]) == (409, "publicacao ja tratada")
    assert _tratamento(_abre(colega, pid)) == _tratamento(primeira)


# --- Reabrir ----------------------------------------------------------------------

def test_reabrir_apaga_quem_quando_e_nota_e_volta_a_lista(client, escritorio, processo):
    pid = semeia_publicacao(processo)
    _tratar(client, pid, nota="Feito.")
    colega = entra_como(semeia_usuario(escritorio), escritorio)

    r = _reabrir(colega, pid)

    assert (r.status_code, r.json()["status"]) == (200, "reaberta")
    assert _tratamento(r.json()["publicacao"]) == (None, None, None)
    assert [p["publicacao_id"] for p in _pendentes(colega)] == [pid]


def test_reabrir_uma_pendente_nao_muda_nada(client, processo, relogio):
    pid = semeia_publicacao(processo)
    antes = publicacoes()[0].model_dump()
    relogio.vai_para("2026-12-29 10:00")

    r = _reabrir(client, pid)

    assert r.status_code == 200
    assert _tratamento(r.json()["publicacao"]) == (None, None, None)
    assert publicacoes()[0].model_dump() == antes


def test_pode_tratar_de_novo_depois_de_reabrir(client, escritorio, processo):
    pid = semeia_publicacao(processo)
    _tratar(client, pid, nota="Engano.")
    _reabrir(client, pid)
    colega = entra_como(_usuario("Bia Teste", escritorio), escritorio)

    assert _tratamento(_tratar(colega, pid).json()["publicacao"])[1:] == ("Bia Teste", None)


# --- Próxima pendente --------------------------------------------------------------

def test_proxima_pendente_segue_a_ordem_da_lista_ate_o_fim(client, escritorio, processo):
    outro = semeia_processo(escritorio)  # mesmo número: mesma Publicação do DJEN duas vezes
    for p, data, djen_id in ((processo, "2026-12-26", 900), (processo, "2026-12-28", 800),
                             (processo, "2026-12-28", 802), (outro, "2026-12-28", 802),
                             (processo, "2026-12-27", 950)):
        semeia_publicacao(p, data=data, djen_id=djen_id)
    ordem = [p["publicacao_id"] for p in _pendentes(client)]
    assert len(ordem) == 5

    percurso = [ordem[0]]
    while (proxima := _abre(client, percurso[-1])["proxima_pendente_id"]) and len(percurso) < 9:
        percurso.append(proxima)

    assert percurso == ordem


def test_proxima_pendente_pula_as_tratadas_e_as_de_outro_escritorio(client, processo):
    ultima = semeia_publicacao(processo, data="2026-12-20")
    semeia_publicacao(processo, data="2026-12-21", tratada_em=INSTANTE)
    semeia_publicacao(semeia_processo(semeia_escritorio("Outro")), data="2026-12-22")
    atual = semeia_publicacao(processo, data="2026-12-23")
    semeia_publicacao(processo, data="2026-12-24")

    assert _abre(client, atual)["proxima_pendente_id"] == ultima
    # A mesma depois de tratar e de reabrir: a posição na lista não muda.
    assert _tratar(client, atual).json()["publicacao"]["proxima_pendente_id"] == ultima
    assert _reabrir(client, atual).json()["publicacao"]["proxima_pendente_id"] == ultima
    assert _abre(client, ultima)["proxima_pendente_id"] is None


# --- Acesso ----------------------------------------------------------------------

@pytest.mark.parametrize("acao", ["tratar", "reabrir"])
def test_outro_escritorio_recebe_404_e_nada_muda(processo, acao):
    pid = semeia_publicacao(processo)
    tratada = semeia_publicacao(processo, tratada_em=INSTANTE, nota="Feito.")
    antes = [p.model_dump() for p in publicacoes()]
    outro = semeia_escritorio("Outro Escritório")
    client = entra_como(semeia_usuario(outro), outro)

    for id_ in (pid, tratada, uuid4(), "nao-e-um-id"):
        r = client.post(f"/publicacoes/{id_}/{acao}")
        assert (r.status_code, r.json()["detail"]) == (404, "publicacao nao encontrada")
    assert [p.model_dump() for p in publicacoes()] == antes


@pytest.mark.parametrize("acao", ["tratar", "reabrir"])
@pytest.mark.parametrize("role", ["advogado", "admin"])
def test_sem_vinculo_devolve_403(ana, processo, acao, role):
    pid = semeia_publicacao(processo)

    assert entra_como(ana, None, role).post(f"/publicacoes/{pid}/{acao}").status_code == 403


@pytest.mark.parametrize("papel", ["advogado", "assistente"])
def test_advogado_e_assistente_podem_tratar_e_reabrir(escritorio, processo, papel):
    pid = semeia_publicacao(processo)
    client = entra_como(semeia_usuario(escritorio, papel=papel), escritorio, papel)

    assert _tratar(client, pid).status_code == 200
    assert _reabrir(client, pid).status_code == 200
