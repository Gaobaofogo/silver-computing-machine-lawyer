"""`POST /publicacoes/busca`: "Buscar agora" (spec publicacoes-djen).

Seam: a rota HTTP com relógio falso; quem busca é o worker de verdade, contra o DJEN de
imitação.
"""
import httpx
import pytest

from apps.api.src.models.publicacao import OrigemBusca, StatusBusca, TipoBusca
from apps.api.tests._djen import (
    buscas, esvazia_fila, publicacoes, resultado, semeia_escritorio, semeia_processo, semeia_usuario,
)
from apps.api.tests._publicacoes import entra_como
from apps.api.tests.test_api_status_da_busca import busca_feita, em, status

FALHAS = [httpx.Response(500)] * 3


@pytest.fixture(autouse=True)
def ligada(monkeypatch):
    monkeypatch.setenv("DJEN_BUSCA_LIGADA", "true")


@pytest.fixture
def escritorio(relogio):
    relogio.vai_para("2026-12-01 09:00")
    return semeia_escritorio()


def pede(user_id, escritorio_id, **campos):
    return entra_como(user_id, escritorio_id, **campos).post("/publicacoes/busca")


def test_cria_uma_busca_por_oab_valida_do_escritorio_sem_chamar_o_djen(djen, relogio, escritorio):
    ana = semeia_usuario(escritorio, oab="1/CE")
    semeia_usuario(escritorio, oab="001/CE")  # a mesma OAB
    semeia_usuario(escritorio, oab="2-A/RN")
    semeia_usuario(escritorio, oab="x/CE")
    semeia_usuario(escritorio, oab="3/CE", papel="assistente")
    semeia_usuario(escritorio, oab="4/CE", ativo=False)
    semeia_usuario(semeia_escritorio("Outro Teste"), oab="5/CE")
    relogio.vai_para("2026-12-28 14:32")

    r = pede(ana, escritorio)

    assert (r.status_code, r.json()) == (202, {"status": "pedida"})
    assert [(b.alvo, b.tipo, b.origem, b.escritorio_id, b.status) for b in buscas()] == [
        (alvo, TipoBusca.OAB, OrigemBusca.BUSCAR_AGORA, escritorio, StatusBusca.PENDENTE)
        for alvo in ("1/CE", "2-A/RN")]
    assert djen.pedidos == []


def test_o_worker_faz_a_busca_e_o_status_acompanha(worker, djen, relogio, escritorio):
    ana = semeia_usuario(escritorio)
    semeia_processo(escritorio)
    busca_feita("12345/CE", "2026-12-28 05:06")
    djen.publica("12345/CE", resultado())
    relogio.vai_para("2026-12-28 14:32")
    assert status(ana, escritorio)["busca_em_curso"] is False

    pede(ana, escritorio)

    busca = status(ana, escritorio)
    assert (busca["estado"], busca["busca_em_curso"], busca["falhou"]) == ("buscando", True, False)
    esvazia_fila(worker)
    busca = status(ana, escritorio)
    assert (busca["estado"], busca["busca_em_curso"], busca["falhou"]) == ("em_dia", False, False)
    assert em(busca["atualizado_em"]) == "2026-12-28 14:32"
    assert len(publicacoes()) == 1


def test_quando_falha_o_status_diz_que_parou_e_que_falhou(worker, djen, relogio, escritorio):
    ana = semeia_usuario(escritorio)
    busca_feita("12345/CE", "2026-12-28 05:06")
    relogio.vai_para("2026-12-28 14:32")
    pede(ana, escritorio)
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)

    busca = status(ana, escritorio)
    assert (busca["estado"], busca["busca_em_curso"], busca["falhou"]) == ("buscando", False, True)

    relogio.avanca(30 * 60)
    esvazia_fila(worker)
    busca = status(ana, escritorio)
    assert (busca["estado"], busca["falhou"]) == ("em_dia", False)


def test_atrasada_continua_atrasada_mas_mostra_a_busca_em_curso(relogio, escritorio):
    ana = semeia_usuario(escritorio)
    relogio.vai_para("2026-12-28 14:32")
    pede(ana, escritorio)

    busca = status(ana, escritorio)

    assert (busca["estado"], busca["busca_em_curso"]) == ("atrasada", True)


# --- Uma vez a cada 15 minutos, por Escritório -----------------------------------------

@pytest.mark.parametrize("segundos, faltam", [
    (0, "15 minutos"), (61, "14 minutos"), (13 * 60 + 1, "2 minutos"), (14 * 60, "1 minuto"),
    (15 * 60 - 1, "1 minuto"),
])
def test_pedido_cedo_demais_diz_quantos_minutos_faltam(relogio, escritorio, segundos, faltam):
    ana = semeia_usuario(escritorio)
    bia = semeia_usuario(escritorio, oab=None, papel="assistente")
    relogio.vai_para("2026-12-28 14:32")
    pede(ana, escritorio)
    relogio.avanca(segundos)

    r = pede(bia, escritorio)  # o limite é do Escritório, não de quem pediu

    assert r.status_code == 429
    assert r.json()["detail"] == f"Uma busca já foi pedida há pouco. Aguarde {faltam} para pedir outra."
    assert r.headers["Retry-After"] == str(15 * 60 - segundos)
    assert len(buscas()) == 1


def test_o_status_diz_quando_da_para_pedir_de_novo(relogio, escritorio):
    ana = semeia_usuario(escritorio)
    relogio.vai_para("2026-12-28 14:32")
    assert status(ana, escritorio)["buscar_agora_em"] is None
    pede(ana, escritorio)
    assert em(status(ana, escritorio)["buscar_agora_em"]) == "2026-12-28 14:47"

    relogio.vai_para("2026-12-28 14:47")

    assert status(ana, escritorio)["buscar_agora_em"] is None
    assert pede(ana, escritorio).status_code == 202


def test_o_pedido_de_um_escritorio_nao_segura_o_do_outro(relogio, escritorio):
    outro = semeia_escritorio("Outro Teste")
    ana = semeia_usuario(escritorio, outro)
    relogio.vai_para("2026-12-28 14:32")
    pede(ana, escritorio)

    assert status(ana, outro)["buscar_agora_em"] is None
    assert pede(ana, outro).status_code == 202


def test_busca_automatica_nao_conta_para_os_15_minutos(relogio, escritorio):
    ana = semeia_usuario(escritorio)
    busca_feita("12345/CE", "2026-12-28 14:30")
    relogio.vai_para("2026-12-28 14:32")

    assert pede(ana, escritorio).status_code == 202


# --- Recusas ---------------------------------------------------------------------------

def test_sem_oab_valida_409(relogio, escritorio):
    ana = semeia_usuario(escritorio, oab="x/CE")
    r = pede(ana, escritorio)
    assert (r.status_code, r.json()["detail"]) == (
        409, "Nenhum advogado do escritório tem uma OAB válida cadastrada.")
    assert buscas() == []


def test_desligada_409(monkeypatch, relogio, escritorio):
    monkeypatch.delenv("DJEN_BUSCA_LIGADA")
    r = pede(semeia_usuario(escritorio), escritorio)
    assert (r.status_code, r.json()["detail"]) == (
        409, "A busca de publicações está desligada nesta instalação.")
    assert buscas() == []


def test_sem_vinculo_403_e_assistente_pode(relogio, escritorio):
    semeia_usuario(escritorio)
    bia = semeia_usuario(escritorio, oab=None, papel="assistente")
    r = pede(bia, None)
    assert (r.status_code, r.json()["detail"]) == (403, "sem vínculo com o escritório")
    assert buscas() == []
    assert pede(bia, escritorio, role="assistente").status_code == 202
