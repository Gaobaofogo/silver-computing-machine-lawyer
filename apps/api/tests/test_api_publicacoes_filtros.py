"""Filtros de `GET /publicacoes` (spec publicacoes-djen).

Seam: a rota HTTP, com o usuário simulado e as Publicações semeadas no banco.
"""
from datetime import datetime, timezone
from uuid import uuid4

import pytest

from apps.api.src.services.auth import encode_token
from apps.api.tests._djen import NUMERO, OUTRO_NUMERO, semeia_escritorio, semeia_processo, semeia_usuario
from apps.api.tests._publicacoes import entra_como, semeia_publicacao

INSTANTE = datetime(2026, 12, 28, 12, tzinfo=timezone.utc)


@pytest.fixture
def escritorio():
    return semeia_escritorio()


@pytest.fixture
def processo(escritorio):
    return semeia_processo(escritorio)


@pytest.fixture
def client(escritorio):
    return entra_como(semeia_usuario(escritorio, oab="12345/CE"), escritorio)


def _filtra(client, **params) -> set[str]:
    """Ids que passam pelos filtros; confere que o total os acompanha."""
    r = client.get("/publicacoes", params=params)
    assert r.status_code == 200, r.text
    ids = {p["publicacao_id"] for p in r.json()["publicacoes"]}
    so_total = client.get("/publicacoes", params={**params, "limit": 0}).json()
    assert r.json()["total"] == so_total["total"] == len(ids)
    return ids


# --- Situação e leitura -----------------------------------------------------------

def test_situacao(client, processo):
    pendente = semeia_publicacao(processo)
    tratada = semeia_publicacao(processo, tratada_em=INSTANTE)
    cancelada = semeia_publicacao(processo, cancelada_em=INSTANTE)
    cancelada_tratada = semeia_publicacao(processo, cancelada_em=INSTANTE, tratada_em=INSTANTE)

    assert _filtra(client) == _filtra(client, situacao="pendentes") == {pendente, cancelada}
    assert _filtra(client, situacao="tratadas") == {tratada, cancelada_tratada}
    assert _filtra(client, situacao="canceladas") == {cancelada, cancelada_tratada}
    assert _filtra(client, situacao="todas") == {pendente, tratada, cancelada, cancelada_tratada}


def test_nao_lidas_sao_as_pendentes_que_este_usuario_nao_abriu(client, escritorio, processo):
    nova = semeia_publicacao(processo)
    aberta = semeia_publicacao(processo)
    semeia_publicacao(processo, tratada_em=INSTANTE)
    client.get(f"/publicacoes/{aberta}")

    assert _filtra(client, nao_lidas="true") == {nova}
    assert _filtra(client, nao_lidas="true", situacao="todas") == {nova}
    assert _filtra(client, nao_lidas="true", situacao="tratadas") == set()
    assert _filtra(client, nao_lidas="false") == {nova, aberta}
    colega = entra_como(semeia_usuario(escritorio), escritorio)
    assert _filtra(colega, nao_lidas="true") == {nova, aberta}


# --- Minhas -----------------------------------------------------------------------

OABS = {"12345/CE", "12345-A/CE", "112345/CE", "123456/CE", "12345/RN"}


@pytest.mark.parametrize("oab_do_usuario, casa", [
    ("12345/CE", "12345/CE"),
    ("012.345/CE", "12345/CE"),
    ("12345A/CE", "12345-A/CE"),
    ("12345/RN", "12345/RN"),
])
def test_minhas_compara_a_oab_inteira_na_forma_normal(escritorio, processo, oab_do_usuario, casa):
    por_oab = {oab: semeia_publicacao(processo, oabs=f"|999/SP|{oab}|") for oab in OABS}
    semeia_publicacao(processo)  # sem advogados
    client = entra_como(semeia_usuario(escritorio, oab=oab_do_usuario), escritorio)

    assert _filtra(client, minhas="true") == {por_oab[casa]}
    assert len(_filtra(client, minhas="false")) == len(OABS) + 1


@pytest.mark.parametrize("oab", [None, "sem numero/CE"])
def test_minhas_sem_oab_valida_nao_traz_nada(escritorio, processo, oab):
    semeia_publicacao(processo)
    semeia_publicacao(processo, oabs="|12345/CE|")
    client = entra_como(semeia_usuario(escritorio, oab=oab), escritorio)

    assert _filtra(client, minhas="true") == set()


# --- Tipo, tribunal, período, Processo ----------------------------------------------

def test_tipo_e_tribunal(client, processo):
    intimacao = semeia_publicacao(processo, tipo="Intimação", tribunal="TRT1")
    edital = semeia_publicacao(processo, tipo="Edital", tribunal="TRT10")
    semeia_publicacao(processo, tipo=None, tribunal=None)

    assert _filtra(client, tipo="edital") == {edital}
    assert _filtra(client, tipo="ntima") == {intimacao}
    assert _filtra(client, tribunal=" trt1 ") == {intimacao}  # a sigla inteira: não é o TRT10
    assert len(_filtra(client, tipo=" ", tribunal=" ")) == 3


def test_periodo_inclui_as_duas_pontas(client, processo):
    d26, d27, d28 = (semeia_publicacao(processo, data=f"2026-12-{d}") for d in (26, 27, 28))

    assert _filtra(client, data_de="2026-12-27") == {d27, d28}
    assert _filtra(client, data_ate="2026-12-27") == {d26, d27}
    assert _filtra(client, data_de="2026-12-27", data_ate="2026-12-27") == {d27}


def test_processo_id(client, escritorio, processo):
    outro = semeia_processo(escritorio, OUTRO_NUMERO)
    pid = semeia_publicacao(processo)
    semeia_publicacao(outro)
    alheio = semeia_processo(semeia_escritorio("Outro Escritório"))
    semeia_publicacao(alheio)

    assert _filtra(client, processo_id=str(processo)) == {pid}
    assert _filtra(client, processo_id=str(alheio)) == set()


# --- Busca ------------------------------------------------------------------------

def test_busca_palavras_do_texto_em_qualquer_ordem_e_linha(client, processo):
    pid = semeia_publicacao(processo, texto="Fica a parte\n\nintimada da Penhora.")
    semeia_publicacao(processo, texto="Fica a parte citada.")

    for busca in ("penhora", "parte intimada", "intimada  fica", " PENHORA "):
        assert _filtra(client, busca=busca) == {pid}, busca
    assert _filtra(client, busca="penhora citada") == set()
    assert len(_filtra(client, busca="  ")) == 2


@pytest.mark.parametrize("busca", [NUMERO, "00012345620265070001", "0001234-56", "1234562026"])
@pytest.mark.parametrize("numero_gravado", [NUMERO, "00012345620265070001"])
def test_busca_numero_do_processo_com_ou_sem_pontuacao(client, escritorio, busca, numero_gravado):
    pid = semeia_publicacao(semeia_processo(escritorio, numero_gravado))
    semeia_publicacao(semeia_processo(escritorio, OUTRO_NUMERO))

    assert _filtra(client, busca=busca) == {pid}


def test_busca_numero_e_palavra_juntos(client, processo):
    pid = semeia_publicacao(processo, texto="Penhora deferida.")
    semeia_publicacao(processo, texto="Sentença.")

    assert _filtra(client, busca=f"{NUMERO} penhora") == {pid}


def test_busca_trata_curingas_como_texto(client, processo):
    porcento = semeia_publicacao(processo, texto="Multa de 10% ao mês.")
    sublinhado = semeia_publicacao(processo, texto="Arquivo anexo_1 juntado.")
    barra = semeia_publicacao(processo, texto="Pasta c:\\autos.")
    semeia_publicacao(processo, texto="Multa de 100 reais, anexos 1.")

    assert _filtra(client, busca="10%") == _filtra(client, busca="%") == {porcento}
    assert _filtra(client, busca="anexo_1") == _filtra(client, busca="_") == {sublinhado}
    assert _filtra(client, busca="\\") == {barra}
    assert _filtra(client, busca="-") == set()  # só pontuação não é número de processo


def test_busca_nao_procura_no_texto_original(client, processo):
    semeia_publicacao(processo, texto="Limpo.", texto_original="<table>Limpo.</table>")

    assert _filtra(client, busca="table") == set()


# --- Juntos e inválidos -------------------------------------------------------------

def test_os_filtros_se_somam(client, processo):
    certo = {"oabs": "|12345/CE|", "tipo": "Edital", "tribunal": "TST", "data": "2026-12-20",
             "texto": "Penhora.", "cancelada_em": INSTANTE}
    alvo = semeia_publicacao(processo, **certo)
    for errado in ({"oabs": "|"}, {"tipo": "Intimação"}, {"tribunal": "TRT7"}, {"data": "2026-12-19"},
                   {"data": "2026-12-21"}, {"texto": "Outro."}, {"cancelada_em": None}, {"tratada_em": INSTANTE}):
        semeia_publicacao(processo, **{**certo, **errado})

    assert _filtra(client, situacao="canceladas", nao_lidas="true", minhas="true", tipo="Edital",
                   tribunal="TST", data_de="2026-12-20", data_ate="2026-12-20", busca="penhora",
                   processo_id=str(processo)) == {alvo}


@pytest.mark.parametrize("params", [
    {"situacao": "lidas"}, {"situacao": ""}, {"nao_lidas": "talvez"}, {"minhas": "talvez"},
    {"data_de": "28/12/2026"}, {"data_ate": ""}, {"processo_id": "nao-e-um-id"},
    {"data_de": "2026-12-28", "data_ate": "2026-12-27"},
])
def test_valor_invalido_devolve_422(client, params):
    r = client.get("/publicacoes", params=params)

    assert r.status_code == 422, r.text


# --- /me: quem não tem OAB precisa saber por que "Minhas" vem vazia ------------------

@pytest.mark.parametrize("oab, tem", [("12345/CE", True), (None, False), ("sem numero/CE", False)])
def test_me_diz_se_o_usuario_tem_oab_valida(escritorio, oab, tem):
    client = entra_como(uuid4(), escritorio)
    token = encode_token(semeia_usuario(escritorio, oab=oab), "Usuário de Teste", "advogado")

    r = client.get("/me", cookies={"access_token": token})

    assert (r.status_code, r.json()["tem_oab_valida"]) == (200, tem)
