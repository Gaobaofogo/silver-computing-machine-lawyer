"""`POST /publicacoes/busca`: "Buscar agora" (specs publicacoes-djen e hora-da-busca-djen).

Seam: a rota HTTP com relógio falso; quem busca é o worker de verdade, contra o DJEN de
imitação.
"""
import httpx
import pytest
from sqlmodel import Session, delete

from apps.api.src.infra import database
from apps.api.src.models.auth import OabSuplementar, Role, User
from apps.api.src.models.publicacao import OrigemBusca, StatusBusca, TipoBusca
from apps.api.src.models.vinculo import VinculoEscritorio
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


def tambem_tem(user_id, numero, uf):
    with Session(database.engine) as s:
        s.add(OabSuplementar(user_id=user_id, numero=numero, uf=uf))
        s.commit()


def test_so_as_oabs_validas_de_quem_pediu_entram_na_fila_sem_chamar_o_djen(djen, relogio, escritorio):
    # O segundo Escritório não duplica as buscas.
    ana = semeia_usuario(escritorio, semeia_escritorio("Outro Teste"), oab="1/CE")
    tambem_tem(ana, "2-A", "RN")
    tambem_tem(ana, "x", "CE")
    semeia_usuario(escritorio, oab="001/CE")  # um colega com a mesma OAB
    semeia_usuario(escritorio, oab="3/CE")
    relogio.vai_para("2026-12-28 14:32")

    r = pede(ana, escritorio)

    assert (r.status_code, r.json()) == (202, {"status": "pedida"})
    assert [(b.alvo, b.tipo, b.origem, b.escritorio_id, b.user_id, b.status) for b in buscas()] == [
        (alvo, TipoBusca.OAB, OrigemBusca.BUSCAR_AGORA, escritorio, ana, StatusBusca.PENDENTE)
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


def test_nao_substitui_a_busca_diaria(worker, djen, relogio, escritorio):
    ana = semeia_usuario(escritorio)
    busca_feita("12345/CE", "2026-12-27 05:06")
    relogio.vai_para("2026-12-28 04:50")
    pede(ana, escritorio)
    esvazia_fila(worker)
    relogio.vai_para("2026-12-28 05:00")
    pede(ana, escritorio)
    esvazia_fila(worker)

    assert [b.origem for b in buscas()][1:] == [OrigemBusca.BUSCAR_AGORA, OrigemBusca.AUTOMATICA]


# --- Uma vez a cada 15 minutos, por pessoa ---------------------------------------------

@pytest.mark.parametrize("segundos, faltam", [
    (0, "15 minutos"), (61, "14 minutos"), (13 * 60 + 1, "2 minutos"), (14 * 60, "1 minuto"),
    (15 * 60 - 1, "1 minuto"),
])
def test_pedido_cedo_demais_diz_quantos_minutos_faltam(relogio, escritorio, segundos, faltam):
    ana = semeia_usuario(escritorio)
    relogio.vai_para("2026-12-28 14:32")
    pede(ana, escritorio)
    relogio.avanca(segundos)

    r = pede(ana, escritorio)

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


def test_os_15_minutos_valem_em_todos_os_escritorios_de_quem_pediu(relogio, escritorio):
    outro = semeia_escritorio("Outro Teste")
    ana = semeia_usuario(escritorio, outro)
    relogio.vai_para("2026-12-28 14:32")
    pede(ana, escritorio)

    assert em(status(ana, outro)["buscar_agora_em"]) == "2026-12-28 14:47"
    assert pede(ana, outro).status_code == 429
    assert len(buscas()) == 1


@pytest.mark.parametrize("oab_do_colega", ["2/CE", "12345/CE"])
def test_o_pedido_de_um_colega_nao_segura_o_meu(relogio, escritorio, oab_do_colega):
    ana = semeia_usuario(escritorio)
    bia = semeia_usuario(escritorio, oab=oab_do_colega)
    relogio.vai_para("2026-12-28 14:32")
    pede(ana, escritorio)

    assert status(bia, escritorio)["buscar_agora_em"] is None
    assert pede(bia, escritorio).status_code == 202


def test_de_dois_pedidos_ao_mesmo_tempo_so_um_entra_na_fila(relogio, escritorio, monkeypatch):
    """O primeiro grava enquanto o segundo espera a trava no User."""
    ana = semeia_usuario(escritorio)
    relogio.vai_para("2026-12-28 14:32")
    ler = Session.get

    def outro_pedido_grava_durante_a_espera(session, entity, ident, **kw):
        if entity is User and kw.get("with_for_update"):
            busca_feita("12345/CE", "2026-12-28 14:32", origem=OrigemBusca.BUSCAR_AGORA,
                        escritorio_id=escritorio, user_id=ana, status=StatusBusca.PENDENTE)
        return ler(session, entity, ident, **kw)

    monkeypatch.setattr(Session, "get", outro_pedido_grava_durante_a_espera)

    assert pede(ana, escritorio).status_code == 429
    assert len(buscas()) == 1


def test_busca_automatica_nao_conta_para_os_15_minutos(relogio, escritorio):
    ana = semeia_usuario(escritorio)
    busca_feita("12345/CE", "2026-12-28 14:30")
    relogio.vai_para("2026-12-28 14:32")

    assert pede(ana, escritorio).status_code == 202


# --- Recusas ---------------------------------------------------------------------------

def test_sem_oab_valida_409(relogio, escritorio):
    ana = semeia_usuario(escritorio, oab="x/CE")
    semeia_usuario(escritorio)  # a OAB válida do colega não serve
    r = pede(ana, escritorio)
    assert (r.status_code, r.json()["detail"]) == (
        409, "Você não tem uma OAB válida cadastrada.")
    assert buscas() == []


def test_desligada_409(monkeypatch, relogio, escritorio):
    monkeypatch.delenv("DJEN_BUSCA_LIGADA")
    r = pede(semeia_usuario(escritorio), escritorio)
    assert (r.status_code, r.json()["detail"]) == (
        409, "A busca de publicações está desligada nesta instalação.")
    assert buscas() == []


def test_sem_vinculo_403(relogio, escritorio):
    r = pede(semeia_usuario(escritorio), None)
    assert (r.status_code, r.json()["detail"]) == (403, "sem vínculo com o escritório")
    assert buscas() == []


def test_o_papel_no_vinculo_decide_quem_pode(relogio, escritorio):
    """O assistente não pede, nem com papel global de advogado e OAB; o admin vinculado como
    advogado pede."""
    bia = semeia_usuario(escritorio, papel="assistente")
    r = pede(bia, escritorio)
    assert (r.status_code, r.json()["detail"]) == (
        403, "apenas advogados vinculados ao escritório podem buscar agora")
    assert buscas() == []

    admin = semeia_usuario(escritorio, oab="2/CE", role=Role.ADMIN)
    assert pede(admin, escritorio, role="admin").status_code == 202


def test_o_assistente_nao_recebe_a_espera_do_pedido_que_fez_como_advogado(relogio, escritorio):
    outro = semeia_escritorio("Outro Teste")
    ana = semeia_usuario(escritorio)
    with Session(database.engine) as s:
        s.add(VinculoEscritorio(user_id=ana, escritorio_id=outro, role="assistente"))
        s.commit()
    relogio.vai_para("2026-12-28 14:32")
    pede(ana, escritorio)

    assert status(ana, outro)["buscar_agora_em"] is None


# --- Para quem a busca pedida conta -----------------------------------------------------

def test_conta_em_todos_os_escritorios_de_quem_pediu_e_em_nenhum_outro(
        worker, djen, relogio, escritorio):
    outro, alheio = semeia_escritorio("Outro Teste"), semeia_escritorio("Alheio Teste")
    ana = semeia_usuario(escritorio, outro)
    colega = semeia_usuario(outro)  # a mesma OAB, em outro Escritório que não o do pedido
    bruno = semeia_usuario(outro, oab=None, papel="assistente")
    bia = semeia_usuario(alheio)  # a mesma OAB
    busca_feita("12345/CE", "2026-12-28 05:06")
    relogio.vai_para("2026-12-28 14:32")
    antes = {(quem, onde): status(quem, onde) for quem, onde in ((colega, outro), (bia, alheio))}
    pede(ana, escritorio)
    vista_por = [(ana, escritorio), (ana, outro), (bruno, outro)]

    assert [status(*v)["busca_em_curso"] for v in vista_por] == [True] * 3
    assert {v: status(*v) for v in antes} == antes
    esvazia_fila(worker)

    assert [em(status(*v)["atualizado_em"]) for v in vista_por] == ["2026-12-28 14:32"] * 3
    assert {v: status(*v) for v in antes} == antes


def test_sai_da_fila_so_quando_quem_pediu_nao_tem_mais_a_oab(worker, djen, relogio, escritorio):
    """Quem saiu do Escritório do pedido, mas é advogado em outro, ainda espera por ela."""
    outro = semeia_escritorio("Outro Teste")
    ana = semeia_usuario(escritorio, outro)
    busca_feita("12345/CE", "2026-12-28 05:06")
    relogio.vai_para("2026-12-28 14:32")

    def sai_de(onde):
        with Session(database.engine) as s:
            s.exec(delete(VinculoEscritorio).where(VinculoEscritorio.escritorio_id == onde))
            s.commit()

    pede(ana, escritorio)
    sai_de(escritorio)
    esvazia_fila(worker)
    assert djen.oabs_buscadas == ["12345/CE"]

    relogio.vai_para("2026-12-28 15:00")
    pede(ana, outro)
    sai_de(outro)
    semeia_usuario(escritorio)  # outra pessoa, com a mesma OAB
    busca_feita("12345/CE", "2026-12-28 15:00")
    esvazia_fila(worker)
    assert djen.oabs_buscadas == ["12345/CE"]


@pytest.mark.parametrize("mesma_pessoa, mesmo_escritorio, tenta_de_novo", [
    (True, True, False), (True, False, False), (False, True, False), (False, False, True),
])
def test_a_que_falhou_para_quando_a_mesma_pessoa_ou_escritorio_pede_outra(
        worker, djen, relogio, escritorio, mesma_pessoa, mesmo_escritorio, tenta_de_novo):
    outro = semeia_escritorio("Outro Teste")
    ana, bia = semeia_usuario(escritorio, outro), semeia_usuario(escritorio, outro)
    busca_feita("12345/CE", "2026-12-28 05:06")
    relogio.vai_para("2026-12-28 14:32")
    pede(ana, escritorio)
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)
    relogio.vai_para("2026-12-28 14:50")
    pede(ana if mesma_pessoa else bia, escritorio if mesmo_escritorio else outro)
    esvazia_fila(worker)
    relogio.vai_para("2026-12-28 15:10")
    esvazia_fila(worker)

    primeira = next(b for b in buscas() if b.origem == OrigemBusca.BUSCAR_AGORA)
    assert primeira.status == (StatusBusca.CONCLUIDA if tenta_de_novo else StatusBusca.FALHOU)


def test_a_automatica_mais_nova_substitui_a_pedida_que_falhou(worker, djen, relogio, escritorio):
    ana = semeia_usuario(escritorio)
    busca_feita("12345/CE", "2026-12-27 05:06")
    relogio.vai_para("2026-12-28 04:50")
    pede(ana, escritorio)
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)
    relogio.vai_para("2026-12-28 05:30")
    esvazia_fila(worker)

    assert [b.status for b in buscas()][1:] == [StatusBusca.FALHOU, StatusBusca.CONCLUIDA]
