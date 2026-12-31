"""`PUT /publicacoes/busca/hora`: cada advogado escolhe a hora da sua busca diária (spec
hora-da-busca-djen).

Seam: a rota HTTP com relógio falso; quem busca é o worker de verdade, contra o DJEN de
imitação.
"""
from datetime import time

import pytest
from sqlmodel import Session

from apps.api.src import worker as modulo_do_worker
from apps.api.src.infra import database
from apps.api.src.models.auth import OabSuplementar, Role, User
from apps.api.src.models.publicacao import OrigemBusca, StatusBusca
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.hora_da_busca import muda_hora
from apps.api.tests._djen import buscas, esvazia_fila, publicacoes, resultado, semeia_escritorio, semeia_processo
from apps.api.tests._publicacoes import entra_como
from apps.api.tests.test_api_status_da_busca import (  # noqa: F401 — fixtures
    FALHAS, advogado, busca_feita, em, escritorio, ligada, status,
)

FORA_DO_LIMITE = ("Escolha uma hora entre 03:00 e 23:59. Antes das 03:00, as publicações do dia "
                  "podem ainda não estar no DJEN.")


def escolhe(user_id, escritorio_id, hora, **campos):
    return entra_como(user_id, escritorio_id, **campos).put("/publicacoes/busca/hora", json={"hora": hora})


def mudou(user_id, escritorio_id, hora) -> dict:
    r = escolhe(user_id, escritorio_id, hora)
    assert r.status_code == 200, r.text
    assert r.json() == {"status": "ok", "busca": status(user_id, escritorio_id)}
    return r.json()["busca"]


def roda(worker, relogio, *momentos) -> list[str]:
    """Esvazia a fila em cada momento e diz quando cada busca foi criada."""
    for momento in momentos:
        relogio.vai_para(momento)
        esvazia_fila(worker)
    return [em(b.created_at.isoformat()) for b in buscas()]


# --- O que a mudança faz com as buscas -------------------------------------------------

def test_quem_nunca_escolheu_ve_as_5_e_a_proxima(relogio, escritorio):
    ana = advogado("Ana", escritorio)
    busca_feita("12345/CE", "2026-12-28 05:00")
    relogio.vai_para("2026-12-28 04:59")
    assert em(status(ana, escritorio)["proxima_busca_em"]) == "2026-12-28 05:00"
    relogio.vai_para("2026-12-28 05:00")
    busca = status(ana, escritorio)
    assert (busca["hora_busca"], em(busca["proxima_busca_em"])) == ("05:00", "2026-12-29 05:00")


def test_se_a_de_hoje_nao_foi_feita_busca_hoje_na_hora_nova(worker, relogio, escritorio):
    ana = advogado("Ana", escritorio, hora="16:00")
    roda(worker, relogio, "2026-12-27 16:00", "2026-12-28 10:00")

    busca = mudou(ana, escritorio, "14:00")

    assert (busca["hora_busca"], em(busca["proxima_busca_em"])) == ("14:00", "2026-12-28 14:00")
    assert roda(worker, relogio, "2026-12-28 13:59", "2026-12-28 14:00", "2026-12-28 16:00",
                "2026-12-29 13:59", "2026-12-29 14:00") == [
        "2026-12-27 16:00", "2026-12-28 14:00", "2026-12-29 14:00"]


def test_se_a_de_hoje_foi_feita_a_hora_nova_vale_a_partir_de_amanha(worker, relogio, escritorio):
    ana = advogado("Ana", escritorio)
    roda(worker, relogio, "2026-12-28 05:00", "2026-12-28 10:00")

    assert em(mudou(ana, escritorio, "04:00")["proxima_busca_em"]) == "2026-12-29 04:00"

    assert roda(worker, relogio, "2026-12-28 14:00", "2026-12-29 03:59", "2026-12-29 04:00",
                "2026-12-29 05:00", "2026-12-30 04:00") == [
        "2026-12-28 05:00", "2026-12-29 04:00", "2026-12-30 04:00"]


def test_varias_mudancas_no_dia_nao_causam_uma_segunda_busca(worker, relogio, escritorio):
    ana = advogado("Ana", escritorio)
    roda(worker, relogio, "2026-12-28 05:00", "2026-12-28 10:00")
    for hora in ("11:00", "04:00", "23:59", "05:00", "12:00"):
        # Com uma hora mais tarde, a próxima é a extra, uma só.
        assert em(mudou(ana, escritorio, hora)["proxima_busca_em"]) == f"2026-12-29 {min(hora, '05:00')}"
        roda(worker, relogio, "2026-12-28 10:01")

    assert roda(worker, relogio, "2026-12-28 12:00", "2026-12-28 23:59", "2026-12-29 05:00",
                "2026-12-29 11:59", "2026-12-29 12:00") == [
        "2026-12-28 05:00", "2026-12-29 05:00", "2026-12-29 12:00"]


@pytest.mark.parametrize("respostas", [FALHAS, None])
def test_a_que_falhou_ou_espera_conta_como_feita_e_continua_tentando(
        worker, djen, relogio, escritorio, respostas):
    ana = advogado("Ana", escritorio)
    if respostas:
        relogio.vai_para("2026-12-28 05:00")
        djen.responde_com(*respostas)
        esvazia_fila(worker)
    else:
        busca_feita("12345/CE", "2026-12-28 05:00", status=StatusBusca.PENDENTE,
                    iniciada_em=None, terminada_em=None)
    relogio.vai_para("2026-12-28 05:10")

    assert em(mudou(ana, escritorio, "14:00")["proxima_busca_em"]) == "2026-12-29 05:00"

    relogio.vai_para("2026-12-28 05:40")
    esvazia_fila(worker)
    [busca] = buscas()
    assert busca.status == StatusBusca.CONCLUIDA
    assert roda(worker, relogio, "2026-12-28 14:00", "2026-12-29 05:00", "2026-12-29 14:00") == [
        "2026-12-28 05:00", "2026-12-29 05:00", "2026-12-29 14:00"]


def test_salvar_a_mesma_hora_nao_muda_nada(worker, relogio, escritorio):
    ana = advogado("Ana", escritorio, hora="14:00")
    relogio.vai_para("2026-12-28 14:00")  # a de hoje ainda não entrou na fila
    antes = status(ana, escritorio)

    assert mudou(ana, escritorio, "14:00") == antes

    assert roda(worker, relogio, "2026-12-28 14:01") == ["2026-12-28 14:01"]


def test_a_hora_vale_para_todas_as_oabs_e_escritorios_e_so_para_a_pessoa(worker, relogio, escritorio):
    outro = semeia_escritorio("Outro Teste")
    ana = advogado("Ana", escritorio, outro, oab="1/CE")
    bia = advogado("Bia", escritorio, oab="3/CE")
    with Session(database.engine) as s:
        s.add(OabSuplementar(user_id=ana, numero="2", uf="RN"))
        s.commit()
    roda(worker, relogio, "2026-12-28 05:00")

    mudou(ana, escritorio, "14:00")

    assert status(ana, outro)["hora_busca"] == "14:00"
    assert status(bia, escritorio)["hora_busca"] == "05:00"
    roda(worker, relogio, "2026-12-29 05:00", "2026-12-29 14:00")
    assert [(b.alvo, em(b.created_at.isoformat())) for b in buscas()[3:]] == [
        ("1/CE", "2026-12-29 05:00"), ("2/RN", "2026-12-29 05:00"),  # a extra de Ana
        ("3/CE", "2026-12-29 05:00"), ("1/CE", "2026-12-29 14:00"), ("2/RN", "2026-12-29 14:00")]


def test_vinculo_novo_e_buscado_logo_mesmo_antes_de_a_hora_nova_chegar(worker, relogio, escritorio):
    ana = advogado("Ana", escritorio)
    roda(worker, relogio, "2026-12-28 05:00", "2026-12-28 10:00")
    mudou(ana, escritorio, "14:00")
    outro = semeia_escritorio("Outro Teste")
    with Session(database.engine) as s:
        s.add(VinculoEscritorio(user_id=ana, escritorio_id=outro, role="advogado"))
        s.commit()

    assert roda(worker, relogio, "2026-12-28 10:01", "2026-12-28 11:00") == [
        "2026-12-28 05:00", "2026-12-28 10:01"]


# --- A hora nova já passou e a busca de hoje não foi feita: busca agora ------------------

def test_busca_agora_e_vale_como_a_do_dia(worker, relogio, escritorio):
    ana = advogado("Ana", escritorio, hora="14:00")
    roda(worker, relogio, "2026-12-27 14:00", "2026-12-28 10:00")

    busca = mudou(ana, escritorio, "05:00")

    assert (busca["estado"], busca["busca_em_curso"]) == ("buscando", True)
    assert em(busca["proxima_busca_em"]) == "2026-12-29 05:00"
    assert busca["buscar_agora_em"] is None  # não conta nos 15 minutos
    [_, pedida] = buscas()
    assert (pedida.origem, pedida.status, pedida.escritorio_id, pedida.user_id) == (
        OrigemBusca.HORA_ALTERADA, StatusBusca.PENDENTE, escritorio, ana)
    assert roda(worker, relogio, "2026-12-28 10:00", "2026-12-28 14:00", "2026-12-29 04:59",
                "2026-12-29 05:00", "2026-12-29 14:00") == [
        "2026-12-27 14:00", "2026-12-28 10:00", "2026-12-29 05:00"]
    assert status(ana, escritorio)["estado"] == "em_dia"


def test_outra_mudanca_no_mesmo_dia_vale_a_partir_de_amanha(worker, relogio, escritorio):
    ana = advogado("Ana", escritorio, hora="14:00")
    roda(worker, relogio, "2026-12-27 14:00", "2026-12-28 10:00")
    # Seguidas, com a primeira ainda na fila, e depois de o worker a fazer.
    for hora in ("05:00", "06:00", "05:00", "16:00"):
        mudou(ana, escritorio, hora)
    roda(worker, relogio, "2026-12-28 10:05")
    for hora, proxima in (("04:00", "04:00"), ("12:00", "05:00")):  # a das 05:00 é a extra
        assert em(mudou(ana, escritorio, hora)["proxima_busca_em"]) == f"2026-12-29 {proxima}"

    assert roda(worker, relogio, "2026-12-28 12:00", "2026-12-28 23:59", "2026-12-29 05:00",
                "2026-12-29 12:00") == [
        "2026-12-27 14:00", "2026-12-28 10:00", "2026-12-29 05:00", "2026-12-29 12:00"]


def test_uma_busca_por_oab_da_pessoa_antes_das_automaticas(worker, djen, relogio, escritorio):
    outro = semeia_escritorio("Outro Teste")
    advogado("Bia", escritorio, oab="1/CE", hora="10:00")
    advogado("Caio", escritorio, oab="2/CE", hora="10:00")
    ana = advogado("Ana", escritorio, outro, oab="8/CE", hora="14:00")
    with Session(database.engine) as s:
        s.add(OabSuplementar(user_id=ana, numero="9", uf="RN"))
        s.commit()
    roda(worker, relogio, "2026-12-27 14:00", "2026-12-28 09:59")
    djen.pedidos.clear()
    relogio.vai_para("2026-12-28 10:00")
    worker.ciclo()  # cria as automáticas de Bia e Caio e faz a primeira

    mudou(ana, escritorio, "05:00")
    esvazia_fila(worker)

    assert djen.oabs_buscadas == ["1/CE", "8/CE", "9/RN", "2/CE"]


def test_traz_as_publicacoes_de_todos_os_escritorios_da_pessoa(worker, djen, relogio, escritorio):
    outro = semeia_escritorio("Outro Teste")
    ana = advogado("Ana", escritorio, outro, hora="14:00")
    semeia_processo(outro)
    roda(worker, relogio, "2026-12-27 14:00", "2026-12-28 10:00")
    djen.publica("12345/CE", resultado())

    mudou(ana, escritorio, "05:00")
    esvazia_fila(worker)

    assert len(publicacoes()) == 1
    assert em(status(ana, outro)["atualizado_em"]) == "2026-12-28 10:00"


def test_a_que_falha_tenta_de_novo_e_o_aviso_vem_depois_de_3_horas(worker, djen, relogio, escritorio):
    ana = advogado("Ana", escritorio, hora="14:00")
    roda(worker, relogio, "2026-12-27 14:00", "2026-12-28 10:00")
    mudou(ana, escritorio, "05:00")
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)
    busca = status(ana, escritorio)
    assert (busca["estado"], busca["falhou"]) == ("buscando", True)
    relogio.vai_para("2026-12-28 12:59")
    assert not atrasada(ana, escritorio)
    relogio.vai_para("2026-12-28 13:00")
    assert atrasada(ana, escritorio)

    esvazia_fila(worker)  # já passaram os 30 minutos

    assert [b.status for b in buscas()] == [StatusBusca.CONCLUIDA] * 2
    assert status(ana, escritorio)["estado"] == "em_dia"


@pytest.mark.parametrize("no_mesmo_escritorio", [True, False])
def test_nao_vale_como_a_do_dia_de_outro_dono_da_oab(worker, relogio, escritorio, no_mesmo_escritorio):
    ana = advogado("Ana", escritorio, hora="14:00")
    da_bia = escritorio if no_mesmo_escritorio else semeia_escritorio("Outro Teste")
    bia = advogado("Bia", da_bia, hora="10:30")
    roda(worker, relogio, "2026-12-27 10:30", "2026-12-27 14:00", "2026-12-28 10:00")

    mudou(ana, escritorio, "05:00")
    # Nem impede a de hoje dela, que muda de hora depois.
    relogio.vai_para("2026-12-28 10:10")
    mudou(bia, da_bia, "10:20")

    assert roda(worker, relogio, "2026-12-28 10:20", "2026-12-28 10:30")[2:] == [
        "2026-12-28 10:00", "2026-12-28 10:20"]


def test_a_de_um_colega_pedida_em_outro_escritorio_vale_como_a_automatica_dele(worker, relogio, escritorio):
    """Ana ganhou o Vínculo depois da sua hora: até a próxima, é julgada pela de Bia."""
    outro = semeia_escritorio("Outro Teste")
    bia = advogado("Bia", escritorio, outro, hora="14:00")
    roda(worker, relogio, "2026-12-27 14:00", "2026-12-28 09:00")
    ana = advogado("Ana", escritorio)
    roda(worker, relogio, "2026-12-28 09:00")
    relogio.vai_para("2026-12-28 10:00")

    mudou(bia, outro, "05:00")

    assert roda(worker, relogio, "2026-12-28 10:00", "2026-12-28 13:00") == [
        "2026-12-27 14:00", "2026-12-28 10:00"]
    assert status(ana, escritorio)["estado"] == "em_dia"


def test_o_pedido_de_um_colega_nao_substitui_a_que_falhou(worker, djen, relogio, escritorio):
    """A de Ana é a do dia dela também no Escritório de que Carla não faz parte."""
    outro = semeia_escritorio("Outro Teste")
    ana = advogado("Ana", escritorio, outro, hora="14:00")
    carla = advogado("Carla", escritorio, hora="14:00")
    roda(worker, relogio, "2026-12-27 14:00", "2026-12-28 10:00")
    mudou(ana, escritorio, "05:00")
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)

    relogio.vai_para("2026-12-28 10:10")
    assert entra_como(carla, escritorio).post("/publicacoes/busca").status_code == 202
    esvazia_fila(worker)
    assert status(ana, outro)["falhou"]
    roda(worker, relogio, "2026-12-28 10:45", "2026-12-28 13:30")

    assert StatusBusca.FALHOU not in {b.status for b in buscas()}
    assert [status(ana, onde)["estado"] for onde in (escritorio, outro)] == ["em_dia", "em_dia"]


def test_uma_mais_nova_da_mesma_pessoa_substitui_a_que_falhou(worker, djen, relogio, escritorio):
    outro = semeia_escritorio("Outro Teste")
    ana = advogado("Ana", escritorio, outro, hora="14:00")
    roda(worker, relogio, "2026-12-27 14:00", "2026-12-28 10:00")
    mudou(ana, escritorio, "05:00")
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)
    relogio.vai_para("2026-12-28 10:10")
    assert entra_como(ana, outro).post("/publicacoes/busca").status_code == 202

    roda(worker, relogio, "2026-12-28 10:10", "2026-12-28 13:30")

    assert [b.status for b in buscas()] == [
        StatusBusca.CONCLUIDA, StatusBusca.FALHOU, StatusBusca.CONCLUIDA]


def test_de_duas_mudancas_ao_mesmo_tempo_so_uma_pede_busca(monkeypatch, relogio, escritorio):
    """A primeira é salva enquanto a segunda, que já tinha lido o User, espera a trava nele."""
    ana = advogado("Ana", escritorio, hora="14:00")
    with Session(database.engine) as s:
        s.add(OabSuplementar(user_id=ana, numero="9", uf="RN"))
        s.commit()
    busca_feita("12345/CE", "2026-12-27 14:00")
    busca_feita("9/RN", "2026-12-27 14:00")
    relogio.vai_para("2026-12-28 10:00")
    ler = Session.get
    outra, ja_lido = [time(5)], []

    def outra_mudanca_e_salva_durante_a_espera(session, entity, ident, **kw):
        if entity is User and kw.get("with_for_update") and outra:
            ja_lido.append(ler(session, User, ident))
            with Session(database.engine) as s:
                muda_hora(s, escritorio, ana, outra.pop())
        return ler(session, entity, ident, **kw)

    monkeypatch.setattr(Session, "get", outra_mudanca_e_salva_durante_a_espera)

    busca = mudou(ana, escritorio, "06:00")

    assert not outra  # a rota pediu a trava
    assert [b.alvo for b in buscas()[2:]] == ["12345/CE", "9/RN"]
    assert (busca["hora_busca"], em(busca["proxima_busca_em"])) == ("06:00", "2026-12-29 06:00")


# --- OAB ou Vínculo mais novo que a última vez que a hora chegou: não falta nenhuma ----------

def troca_oabs(user_id, escritorio_id, *oabs):
    """Um admin grava as OABs da pessoa: a primeira é a principal."""
    (numero, uf), *extras = (oab.split("/") for oab in oabs)
    r = entra_como(user_id, escritorio_id, role="admin").put(f"/users/{user_id}/oabs", json={
        "oab_numero": numero, "oab_uf": uf,
        "oabs_suplementares": [{"numero": n, "uf": u} for n, u in extras]})
    assert r.status_code == 200, r.text


@pytest.mark.parametrize("oabs", [("2/CE",), ("1/CE", "2/CE")])
@pytest.mark.parametrize("nova, amanha", [("04:00", ["04:00"]), ("09:00", ["05:00", "09:00"]),
                                          ("14:00", ["05:00", "14:00"])])
def test_com_uma_oab_nova_a_de_hoje_continua_feita(
        worker, djen, relogio, escritorio, oabs, nova, amanha):
    ana = advogado("Ana", escritorio, oab="1/CE")
    roda(worker, relogio, "2026-12-28 05:00", "2026-12-28 10:00")
    troca_oabs(ana, escritorio, *oabs)
    roda(worker, relogio, "2026-12-28 10:00")
    relogio.vai_para("2026-12-28 10:30")

    mudou(ana, escritorio, nova)

    roda(worker, relogio, "2026-12-28 10:30", "2026-12-28 14:00", "2026-12-28 23:59")
    assert djen.oabs_buscadas == ["1/CE", "2/CE"]
    roda(worker, relogio, *(f"2026-12-29 {hora}" for hora in ("04:00", "05:00", "09:00", "14:00")))
    assert [em(b.created_at.isoformat()) for b in buscas() if b.alvo == "2/CE"][1:] == [
        f"2026-12-29 {hora}" for hora in amanha]


def test_se_a_da_oab_antiga_falta_a_mudanca_busca_agora(worker, djen, relogio, escritorio):
    ana = advogado("Ana", escritorio, oab="1/CE")
    roda(worker, relogio, "2026-12-27 05:00")
    relogio.vai_para("2026-12-28 10:00")  # o worker não rodou às 05:00
    troca_oabs(ana, escritorio, "1/CE", "2/CE")

    mudou(ana, escritorio, "09:00")

    assert [(b.alvo, b.origem) for b in buscas() if b.origem == OrigemBusca.HORA_ALTERADA] == [
        ("1/CE", OrigemBusca.HORA_ALTERADA), ("2/CE", OrigemBusca.HORA_ALTERADA)]


@pytest.mark.parametrize("nova", ["04:00", "09:00", "14:00"])
@pytest.mark.parametrize("worker_ja_viu", [True, False])
def test_vinculo_novo_tem_uma_busca_so_no_dia_da_mudanca(
        worker, relogio, escritorio, nova, worker_ja_viu):
    relogio.vai_para("2026-12-28 10:00")
    ana = advogado("Ana", escritorio)
    if worker_ja_viu:
        esvazia_fila(worker)

    mudou(ana, escritorio, nova)

    assert roda(worker, relogio, "2026-12-28 10:00", "2026-12-28 14:00", "2026-12-28 23:59") == [
        "2026-12-28 10:00"]


@pytest.mark.parametrize("oab, chave", [("12345/CE", "false"), ("x/CE", "true"), (None, "true")])
def test_busca_desligada_ou_sem_oab_valida_salva_a_hora_e_nao_busca(
        monkeypatch, relogio, escritorio, oab, chave):
    monkeypatch.setenv("DJEN_BUSCA_LIGADA", chave)
    ana = advogado("Ana", escritorio, oab=oab, hora="14:00")
    relogio.vai_para("2026-12-28 10:00")

    busca = mudou(ana, escritorio, "05:00")

    assert (busca["hora_busca"], busca["proxima_busca_em"], buscas()) == ("05:00", None, [])


def test_mudanca_enquanto_o_worker_ve_o_que_falta_nao_causa_duas_buscas(
        monkeypatch, worker, relogio, escritorio):
    """Às 14:00 o worker já leu que falta a busca de Ana quando ela muda para as 05:00."""
    ana = advogado("Ana", escritorio, hora="14:00")
    roda(worker, relogio, "2026-12-27 14:00")
    relogio.vai_para("2026-12-28 14:00")
    decide = modulo_do_worker._falta_buscar
    mudancas = ["05:00"]

    def decide_e_ana_muda(*args):
        falta = decide(*args)
        if mudancas:
            mudou(ana, escritorio, mudancas.pop())
        return falta

    monkeypatch.setattr(modulo_do_worker, "_falta_buscar", decide_e_ana_muda)
    esvazia_fila(worker)

    assert [b.origem for b in buscas()] == [OrigemBusca.AUTOMATICA, OrigemBusca.HORA_ALTERADA]


@pytest.mark.parametrize("oab, chave", [("12345/CE", "false"), ("x/CE", "true"), (None, "true")])
def test_sem_busca_a_fazer_a_hora_e_salva_e_nao_ha_proxima(
        monkeypatch, relogio, escritorio, oab, chave):
    monkeypatch.setenv("DJEN_BUSCA_LIGADA", chave)
    ana = advogado("Ana", escritorio, oab=oab)
    relogio.vai_para("2026-12-28 10:00")

    busca = mudou(ana, escritorio, "14:00")

    assert (busca["hora_busca"], busca["proxima_busca_em"]) == ("14:00", None)
    assert buscas() == []


# --- A busca extra, quando a mudança deixa mais de 24 horas sem busca ----------------------

def proximas(busca: dict) -> tuple:
    return tuple(busca[campo] and em(busca[campo]) for campo in ("proxima_busca_em", "busca_extra_em"))


def test_a_extra_e_as_5_de_amanha_uma_vez_so(worker, relogio, escritorio):
    ana = advogado("Ana", escritorio)
    bruno = advogado("Bruno", escritorio, oab=None, papel="assistente")
    roda(worker, relogio, "2026-12-28 05:00", "2026-12-28 10:00")

    assert proximas(mudou(ana, escritorio, "23:59")) == ("2026-12-29 05:00", "2026-12-29 05:00")

    assert proximas(status(bruno, escritorio)) == (None, None)
    relogio.vai_para("2026-12-29 04:59")
    assert proximas(status(ana, escritorio)) == ("2026-12-29 05:00", "2026-12-29 05:00")
    relogio.vai_para("2026-12-29 05:00")
    assert proximas(status(ana, escritorio)) == ("2026-12-29 23:59", None)
    assert roda(worker, relogio, "2026-12-29 05:00", "2026-12-29 05:01", "2026-12-29 23:58",
                "2026-12-29 23:59", "2026-12-30 05:00", "2026-12-30 23:59") == [
        "2026-12-28 05:00", "2026-12-29 05:00", "2026-12-29 23:59", "2026-12-30 23:59"]
    assert {b.origem for b in buscas()} == {OrigemBusca.AUTOMATICA}


def test_sem_5_horas_ate_a_hora_nova_a_extra_e_na_mudanca(worker, relogio, escritorio):
    ana = advogado("Ana", escritorio, hora="07:00")
    roda(worker, relogio, "2026-12-27 07:00", "2026-12-28 06:00")

    busca = mudou(ana, escritorio, "23:59")

    assert busca["busca_em_curso"]
    assert proximas(busca) == ("2026-12-28 23:59", None)
    assert roda(worker, relogio, "2026-12-28 06:00", "2026-12-28 07:00", "2026-12-28 23:59",
                "2026-12-29 05:00", "2026-12-29 07:00", "2026-12-29 23:59") == [
        "2026-12-27 07:00", "2026-12-28 06:00", "2026-12-28 23:59", "2026-12-29 23:59"]
    assert [b.origem for b in buscas()][1] == OrigemBusca.HORA_ALTERADA


def test_mudar_de_novo_troca_a_extra_que_nao_chegou_e_conta_a_que_chegou(worker, relogio, escritorio):
    ana = advogado("Ana", escritorio)
    roda(worker, relogio, "2026-12-28 05:00", "2026-12-28 10:00")
    mudou(ana, escritorio, "23:59")
    assert proximas(mudou(ana, escritorio, "04:00")) == ("2026-12-29 04:00", None)
    assert proximas(mudou(ana, escritorio, "14:00")) == ("2026-12-29 05:00", "2026-12-29 05:00")
    roda(worker, relogio, "2026-12-29 05:00", "2026-12-29 10:00")

    # A extra foi a de hoje: a das 14:00 não vem mais, e a hora nova começa amanhã.
    assert proximas(mudou(ana, escritorio, "09:00")) == ("2026-12-30 05:00", "2026-12-30 05:00")

    assert roda(worker, relogio, "2026-12-29 14:00", "2026-12-30 05:00", "2026-12-30 09:00",
                "2026-12-31 05:00", "2026-12-31 09:00") == [
        "2026-12-28 05:00", "2026-12-29 05:00", "2026-12-30 05:00", "2026-12-30 09:00", "2026-12-31 09:00"]


def test_a_extra_e_uma_por_oab_tenta_de_novo_e_atrasa_3_horas_depois(worker, djen, relogio, escritorio):
    ana = advogado("Ana", escritorio)
    bia = advogado("Bia", escritorio)  # a mesma OAB
    roda(worker, relogio, "2026-12-28 05:00", "2026-12-28 10:00")
    for quem in (ana, bia):
        mudou(quem, escritorio, "14:00")
    relogio.vai_para("2026-12-29 05:00")
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)
    assert [b.status for b in buscas()] == [StatusBusca.CONCLUIDA, StatusBusca.FALHOU]
    relogio.vai_para("2026-12-29 07:59")
    assert not atrasada(ana, escritorio)
    relogio.vai_para("2026-12-29 08:00")
    assert atrasada(ana, escritorio)

    esvazia_fila(worker)

    assert [b.status for b in buscas()] == [StatusBusca.CONCLUIDA] * 2
    assert status(ana, escritorio)["estado"] == "em_dia"


def test_a_extra_e_a_da_hora_nova_no_prazo_nao_dao_aviso_falso_ao_mudar(worker, djen, relogio, escritorio):
    ana = advogado("Ana", escritorio, hora="03:00")
    roda(worker, relogio, "2026-12-28 03:00", "2026-12-28 10:00")
    mudou(ana, escritorio, "07:00")
    relogio.vai_para("2026-12-29 05:00")
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)
    relogio.vai_para("2026-12-29 07:30")
    assert not atrasada(ana, escritorio)

    mudou(ana, escritorio, "20:00")

    assert not atrasada(ana, escritorio)
    relogio.vai_para("2026-12-29 08:00")  # as 3 horas da extra
    assert atrasada(ana, escritorio)


@pytest.mark.parametrize("oab, chave", [("12345/CE", "false"), ("x/CE", "true")])
def test_sem_busca_a_fazer_nao_ha_extra(monkeypatch, relogio, escritorio, oab, chave):
    ana = advogado("Ana", escritorio, oab=oab, hora="06:00")
    monkeypatch.setenv("DJEN_BUSCA_LIGADA", chave)
    relogio.vai_para("2026-12-28 04:00")
    assert proximas(mudou(ana, escritorio, "14:00")) == (None, None)
    assert buscas() == []


# --- O aviso de atraso em volta da mudança ----------------------------------------------

def atrasada(user_id, escritorio_id) -> bool:
    return status(user_id, escritorio_id)["estado"] == "atrasada"


@pytest.mark.parametrize("nova", ["05:00", "10:30", "23:59"])
def test_a_mudanca_nao_tira_o_aviso_nem_cria_um_falso(relogio, escritorio, nova):
    ana = advogado("Ana", escritorio, oab="1/CE", hora="14:00")
    bia = advogado("Bia", escritorio, oab="2/CE", hora="14:00")
    busca_feita("1/CE", "2026-12-26 14:01")  # a do dia 27 não terminou
    busca_feita("2/CE", "2026-12-27 14:01")
    relogio.vai_para("2026-12-28 10:00")
    assert (atrasada(ana, escritorio), atrasada(bia, escritorio)) == (True, False)

    for quem in (ana, bia):
        mudou(quem, escritorio, nova)

    # Com 05:00 e 23:59, uma busca é pedida na mudança e tem até as 13:00.
    for agora in ("2026-12-28 10:00", "2026-12-28 13:29" if nova == "10:30" else "2026-12-28 12:59"):
        relogio.vai_para(agora)
        assert (atrasada(ana, escritorio), atrasada(bia, escritorio)) == (True, False)


def test_depois_de_a_hora_nova_comecar_o_prazo_e_o_dela(relogio, escritorio):
    ana = advogado("Ana", escritorio)
    busca_feita("12345/CE", "2026-12-28 05:01")
    relogio.vai_para("2026-12-28 10:00")
    mudou(ana, escritorio, "14:00")
    vistos = []
    for agora in ("2026-12-29 07:59", "2026-12-29 08:00"):  # as 3 horas da extra
        relogio.vai_para(agora)
        vistos.append(atrasada(ana, escritorio))
    assert vistos == [False, True]
    busca_feita("12345/CE", "2026-12-29 05:01")
    for agora in ("2026-12-29 16:59", "2026-12-29 17:00"):
        relogio.vai_para(agora)
        vistos.append(atrasada(ana, escritorio))
    assert vistos[2:] == [False, True]


def test_mudar_de_novo_em_dias_seguidos_nao_cria_aviso_falso(worker, djen, relogio, escritorio):
    ana = advogado("Ana", escritorio)
    roda(worker, relogio, "2026-12-28 05:00", "2026-12-28 10:00")
    mudou(ana, escritorio, "14:00")
    roda(worker, relogio, "2026-12-29 05:00")
    relogio.vai_para("2026-12-29 14:00")
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)
    relogio.vai_para("2026-12-29 14:20")
    assert not atrasada(ana, escritorio)

    mudou(ana, escritorio, "20:00")

    assert not atrasada(ana, escritorio)
    relogio.vai_para("2026-12-29 17:00")  # as 3 horas da das 14:00
    assert atrasada(ana, escritorio)


# Outro Escritório com a mesma OAB: a busca automática dele não pode aparecer, e as nossas,
# feitas na hora antiga, continuam contando.

@pytest.mark.parametrize("de, para, do_outro", [
    ("05:00", "14:00", "09:00"), ("05:00", "14:00", "20:00"), ("14:00", "05:00", "09:00"),
    ("14:00", "05:00", "20:00"), ("23:50", "03:00", "12:00"), ("08:00", "20:00", "05:00"),
    ("08:00", "09:00", "08:30"),
])
def test_a_oab_de_outro_escritorio_nao_muda_nada_em_volta_da_mudanca(
        worker, relogio, escritorio, de, para, do_outro):
    """Ana e Rui escolhem o mesmo, em Escritórios diferentes; só a OAB dela é de mais alguém."""
    do_rui = semeia_escritorio("Escritório do Rui")
    ana = advogado("Ana", escritorio, oab="1/CE", hora=de)
    rui = advogado("Rui", do_rui, oab="2/CE", hora=de)
    advogado("Bia", semeia_escritorio("Outro Teste"), oab="1/CE", hora=do_outro)
    roda(worker, relogio, *(f"2026-12-{dia} {hora}" for dia in (25, 26) for hora in sorted({de, do_outro})))
    mudancas = {"2026-12-27 10:00": para, "2026-12-27 10:05": "18:00", "2026-12-27 10:10": para,
                "2026-12-29 21:00": "11:00", "2026-12-30 22:00": para}
    horas = sorted({de, para, do_outro, "05:00", "10:00", "10:05", "10:10", "11:00", "14:00", "18:00", "21:00",
                    "22:00", "23:59"})
    for agora in (f"2026-12-{dia} {hora}" for dia in (27, 28, 29, 30, 31) for hora in horas):
        relogio.vai_para(agora)
        esvazia_fila(worker)
        if agora in mudancas:
            for quem, onde in ((ana, escritorio), (rui, do_rui)):
                mudou(quem, onde, mudancas[agora])
            assert status(ana, escritorio)["estado"] == status(rui, do_rui)["estado"], agora
            esvazia_fila(worker)  # a que a mudança pediu, se pediu
        dela, dele = status(ana, escritorio), status(rui, do_rui)
        assert dela["estado"] == dele["estado"] == "em_dia", agora
        assert em(dela["atualizado_em"]) == em(dele["atualizado_em"]), agora


def test_com_outro_escritorio_e_o_worker_parado_o_aviso_fica_ate_uma_busca_nossa(
        worker, relogio, escritorio):
    ana = advogado("Ana", escritorio)
    advogado("Bia", semeia_escritorio("Outro Teste"), hora="12:00")
    roda(worker, relogio, "2026-12-26 05:00", "2026-12-26 12:00")
    relogio.vai_para("2026-12-28 09:00")
    antes = status(ana, escritorio)
    assert (antes["estado"], em(antes["desde"])) == ("atrasada", "2026-12-26 05:00")

    for hora in ("20:00", "14:00", "15:00"):
        busca = mudou(ana, escritorio, hora)
        assert (busca["estado"], busca["desde"]) == ("atrasada", antes["desde"])

    roda(worker, relogio, "2026-12-28 15:00")
    assert status(ana, escritorio)["estado"] == "em_dia"


def test_a_mudanca_no_outro_escritorio_nao_aparece(worker, relogio, escritorio):
    ana = advogado("Ana", escritorio)
    outro = semeia_escritorio("Outro Teste")
    bia = advogado("Bia", outro)
    roda(worker, relogio, "2026-12-28 05:00", "2026-12-28 10:00")
    antes = status(ana, escritorio)
    mudou(bia, outro, "14:00")
    assert status(ana, escritorio) == antes
    roda(worker, relogio, "2026-12-29 05:00")
    antes = status(ana, escritorio)
    roda(worker, relogio, "2026-12-29 14:00")
    assert len(buscas()) == 3
    assert status(ana, escritorio) == antes


# --- A quem a hora aparece, quem pode mudar e o que é aceito ------------------------------

def test_a_visao_do_escritorio_nao_tem_hora_de_ninguem(relogio, escritorio):
    ana = advogado("Ana", escritorio)
    bruno = advogado("Bruno", escritorio, oab=None, papel="assistente")
    relogio.vai_para("2026-12-28 10:00")
    mudou(ana, escritorio, "14:07")

    r = entra_como(bruno, escritorio).get("/publicacoes/busca")

    assert (r.json()["busca"]["hora_busca"], r.json()["busca"]["proxima_busca_em"]) == (None, None)
    assert "14:07" not in r.text
    admin = entra_como(bruno, escritorio, role="admin")
    assert "hora_busca" not in admin.get("/users").text


@pytest.mark.parametrize("hora", ["03:00", "23:59", "18:07"])
def test_a_hora_vai_das_3_as_23h59_ao_minuto(relogio, escritorio, hora):
    relogio.vai_para("2026-12-28 02:00")
    assert mudou(advogado("Ana", escritorio), escritorio, hora)["hora_busca"] == hora


@pytest.mark.parametrize("hora", ["00:00", "01:00", "02:59"])
def test_antes_das_3_e_recusada_com_o_motivo(relogio, escritorio, hora):
    ana = advogado("Ana", escritorio)
    r = escolhe(ana, escritorio, hora)
    assert (r.status_code, r.json()["detail"]) == (422, FORA_DO_LIMITE)
    assert status(ana, escritorio)["hora_busca"] == "05:00"


@pytest.mark.parametrize("corpo", [
    {"hora": "24:00"}, {"hora": "7h"}, {"hora": ""}, {"hora": None}, {"hora": "7:00"},
    {"hora": "14:60"}, {"hora": "14:00:00"}, {"hora": "14:00\n"}, {"hora": "１４:００"}, {"hora": 14}, {},
    {"hora": "14:00", "user_id": "x"},
])
def test_o_que_nao_e_hora_ou_campo_desconhecido_e_422(relogio, escritorio, corpo):
    ana = advogado("Ana", escritorio)
    assert entra_como(ana, escritorio).put("/publicacoes/busca/hora", json=corpo).status_code == 422
    assert status(ana, escritorio)["hora_busca"] == "05:00"


@pytest.mark.parametrize("role", [Role.ADMIN, Role.ADVOGADO])
def test_so_quem_e_advogado_no_escritorio_ativo_muda(relogio, escritorio, role):
    outro = semeia_escritorio("Outro Teste")
    ana = advogado("Ana", escritorio, role=role)
    with Session(database.engine) as s:
        s.add(VinculoEscritorio(user_id=ana, escritorio_id=outro, role="assistente"))
        s.commit()

    assert escolhe(ana, escritorio, "14:00", role=role.value).status_code == 200
    r = escolhe(ana, outro, "15:00", role=role.value)
    assert (r.status_code, r.json()["detail"]) == (
        403, "apenas advogados vinculados ao escritório podem escolher a hora da busca")
    r = escolhe(ana, None, "15:00", role=role.value)
    assert (r.status_code, r.json()["detail"]) == (403, "sem vínculo com o escritório")
    assert status(ana, escritorio)["hora_busca"] == "14:00"
