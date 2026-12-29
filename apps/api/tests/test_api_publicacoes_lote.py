"""`POST /publicacoes/tratar-em-lote` (spec publicacoes-djen).

Seam: a rota HTTP, com o usuário simulado e as Publicações semeadas no banco.
"""
from datetime import datetime, timezone
from uuid import UUID, uuid4

import pytest

from apps.api.tests._djen import publicacoes, semeia_escritorio, semeia_processo, semeia_usuario
from apps.api.tests._publicacoes import entra_como, semeia_publicacao

INSTANTE = datetime(2026, 12, 20, 12, tzinfo=timezone.utc)
MUDOU = "a lista mudou; confira e tente de novo"


@pytest.fixture
def escritorio():
    return semeia_escritorio()


@pytest.fixture
def ana(escritorio):
    return semeia_usuario(escritorio)


@pytest.fixture
def processo(escritorio):
    return semeia_processo(escritorio)


@pytest.fixture
def client(ana, escritorio):
    return entra_como(ana, escritorio)


def _lote(client, **json):
    return client.post("/publicacoes/tratar-em-lote", json=json)


def _tratadas() -> dict[str, tuple]:
    return {str(p.publicacao_id): (p.tratada_por, p.tratada_em, p.nota)
            for p in publicacoes() if p.tratada_em}


def _estado():
    return sorted((p.model_dump() for p in publicacoes()), key=lambda p: str(p["publicacao_id"]))


# --- Por ids ----------------------------------------------------------------------

def test_por_ids_marca_so_as_escolhidas_com_autor_e_hora(client, ana, processo, relogio):
    a, b, fora = (semeia_publicacao(processo) for _ in range(3))
    relogio.vai_para("2026-12-28 09:30")

    r = _lote(client, ids=[a, b, a])

    assert (r.status_code, r.json()) == (200, {"status": "tratadas", "alteradas": 2})
    quando = datetime(2026, 12, 28, 12, 30, tzinfo=timezone.utc)
    assert _tratadas() == {a: (ana, quando, None), b: (ana, quando, None)}
    assert [p["publicacao_id"] for p in client.get("/publicacoes").json()["publicacoes"]] == [fora]


def test_as_ja_tratadas_mantem_autor_data_e_nota(client, ana, escritorio, processo):
    colega = semeia_usuario(escritorio)
    antiga = semeia_publicacao(processo, tratada_em=INSTANTE, tratada_por=colega, nota="Da Bia.")
    nova = semeia_publicacao(processo)

    assert _lote(client, ids=[antiga, nova]).json()["alteradas"] == 1

    assert _tratadas()[antiga] == (colega, INSTANTE, "Da Bia.")
    assert _tratadas()[nova][0] == ana
    assert _lote(client, ids=[antiga, nova]).json()["alteradas"] == 0


def test_id_de_fora_do_escritorio_devolve_404_e_nada_muda(client, processo):
    minha = semeia_publicacao(processo)
    alheia = semeia_publicacao(semeia_processo(semeia_escritorio("Outro")))
    antes = _estado()

    for id_ in (alheia, str(uuid4()), "nao-e-um-id"):
        r = _lote(client, ids=[minha, id_])
        assert (r.status_code, r.json()["detail"]) == (404, "publicacao nao encontrada")
    assert _estado() == antes


def test_ate_100_ids(client, processo):
    ids = [semeia_publicacao(processo) for _ in range(101)]

    assert _lote(client, ids=ids).status_code == 422
    assert _tratadas() == {}
    assert _lote(client, ids=ids[:100]).json()["alteradas"] == 100


# --- Pelos filtros ----------------------------------------------------------------

def test_pelos_filtros_marca_exatamente_as_da_lista(client, escritorio, processo):
    alvo = {semeia_publicacao(processo, tipo="Citação", data=f"2026-12-{dia}") for dia in range(10, 32)}
    semeia_publicacao(processo, tipo="Edital", data="2026-12-15")
    semeia_publicacao(processo, tipo="Citação", data="2026-12-01")
    semeia_publicacao(semeia_processo(semeia_escritorio("Outro")), tipo="Citação", data="2026-12-15")
    # Como a tela os manda: os textos do endereço.
    filtros = {"tipo": "Citação", "data_de": "2026-12-10", "nao_lidas": "true", "processo_id": str(processo)}
    total = client.get("/publicacoes", params={**filtros, "limit": 0}).json()["total"]
    assert total == 22

    r = _lote(client, filtros=filtros, total=total)

    assert (r.status_code, r.json()["alteradas"]) == (200, 22)
    assert set(_tratadas()) == alvo


def test_sem_filtros_sao_as_pendentes_do_escritorio(client, processo):
    pendentes = {semeia_publicacao(processo) for _ in range(3)}
    antiga = semeia_publicacao(processo, tratada_em=INSTANTE)

    assert _lote(client, filtros={}, total=3).json()["alteradas"] == 3
    assert set(_tratadas()) == {*pendentes, antiga}
    assert _tratadas()[antiga][1] == INSTANTE


def test_com_todas_o_total_e_o_da_lista_e_so_as_pendentes_mudam(client, processo):
    antiga = semeia_publicacao(processo, tratada_em=INSTANTE, nota="Antes.")
    semeia_publicacao(processo)

    assert _lote(client, filtros={"situacao": "todas"}, total=2).json()["alteradas"] == 1
    assert _tratadas()[antiga] == (None, INSTANTE, "Antes.")


def test_mais_de_um_bloco_de_ids_muda_por_inteiro(client, processo):
    for _ in range(1001):
        semeia_publicacao(processo)

    assert _lote(client, filtros={}, total=1001).json()["alteradas"] == 1001
    assert len(_tratadas()) == 1001


@pytest.mark.parametrize("total", [1, 3])
def test_total_diferente_do_que_a_pessoa_viu_devolve_409_e_nada_muda(client, processo, total):
    for _ in range(2):
        semeia_publicacao(processo)
    antes = _estado()

    r = _lote(client, filtros={}, total=total)

    assert (r.status_code, r.json()["detail"]) == (409, MUDOU)
    assert _estado() == antes


# --- Corpo ------------------------------------------------------------------------

@pytest.mark.parametrize("corpo", [
    {}, {"ids": []}, {"total": 1}, {"filtros": {}}, {"filtros": {}, "total": -1},
    {"filtros": {"situacao": "nenhuma"}, "total": 1},
    {"filtros": {"tribunall": "TRT7"}, "total": 1},  # ignorado, trataria mais do que o pedido
    {"filtros": {}, "total": 1, "nota": "x"},
])
def test_corpo_invalido_devolve_422_e_nada_muda(client, processo, corpo):
    semeia_publicacao(processo)

    assert _lote(client, **corpo).status_code == 422
    assert _tratadas() == {}


def test_ids_e_filtros_juntos_devolve_422(client, processo):
    pid = semeia_publicacao(processo)

    assert _lote(client, ids=[pid], filtros={}, total=1).status_code == 422
    assert _lote(client, ids=[pid], total=1).status_code == 422
    assert _tratadas() == {}


# --- Acesso -----------------------------------------------------------------------

@pytest.mark.parametrize("role", ["advogado", "admin"])
def test_sem_vinculo_devolve_403(ana, processo, role):
    pid = semeia_publicacao(processo)

    assert _lote(entra_como(ana, None, role), ids=[pid]).status_code == 403
    assert _tratadas() == {}


def test_assistente_tambem_pode(escritorio, processo):
    pid = semeia_publicacao(processo)
    assistente: UUID = semeia_usuario(escritorio, papel="assistente")

    assert _lote(entra_como(assistente, escritorio, "assistente"), ids=[pid]).json()["alteradas"] == 1
    assert _tratadas()[pid][0] == assistente
