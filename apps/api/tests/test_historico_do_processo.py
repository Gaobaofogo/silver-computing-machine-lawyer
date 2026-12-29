"""Histórico do Processo (spec publicacoes-djen, ticket 12): cadastrar ou preencher o número
pede uma busca pelo número, e o worker a executa contra o DJEN de imitação."""
from datetime import timedelta
from uuid import UUID, uuid4

import httpx
import pytest
from sqlmodel import Session

from apps.api.src.infra import database
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, StatusBusca, TipoBusca
from apps.api.src.worker import Worker
from apps.api.tests._djen import (
    NUMERO, OUTRO_NUMERO, buscas, esvazia_fila, publicacoes, resultado, semeia_escritorio,
    semeia_processo, semeia_usuario,
)
from apps.api.tests._publicacoes import entra_como

DIGITOS = "00012345620265070001"
ENDERECO = {"logradouro": "Rua de Teste", "numero": "1", "bairro": "Centro",
            "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"}


@pytest.fixture
def escritorio(relogio):  # o relógio falso primeiro: Vínculo com data futura é sempre buscado de novo
    return semeia_escritorio()


@pytest.fixture
def client(escritorio):
    """Sem OAB: só a busca pelo número vai ao DJEN."""
    return entra_como(semeia_usuario(escritorio, oab=None), escritorio)


def _corpo(numero: str | None = None, **campos) -> dict:
    return {"id_cliente": str(uuid4()), "id_reclamado": str(uuid4()), "id_area": "Trabalhista",
            "id_rito": "Ordinario", "status": "Em Andamento", "valor_causa": "0.00",
            "numero_processo": numero, **campos}


def _cria(client, numero: str | None) -> dict:
    cliente = client.post("/clientes", json={
        "nome_completo": "Fulana de Teste", "cpf": "411.133.456-70", "endereco": ENDERECO,
        "estado_civil": "Solteiro"}).json()["cliente"]["id"]
    reclamado = client.post("/reclamados", json={
        "tipo": "pf", "cpf": "529.982.247-25", "nome": "Beltrano de Teste",
        "estado_civil": "Casado", "endereco": ENDERECO}).json()["reclamado"]["id"]
    r = client.post("/processos", json=_corpo(numero, id_cliente=cliente, id_reclamado=reclamado))
    assert r.status_code == 201, r.text
    return r.json()["processo"]


def _salva(client, processo_id, numero: str | None, **campos) -> dict:
    r = client.put(f"/processos/{processo_id}", json=_corpo(numero, **campos))
    assert r.status_code == 200, r.text
    return r.json()["processo"]


def _estado(client, processo_id) -> str | None:
    r = client.get(f"/processos/{processo_id}")
    assert r.status_code == 200, r.text
    return r.json()["processo"]["busca_historico"]


# --- quando a busca é pedida --------------------------------------------------------

def test_cadastrar_com_numero_pede_uma_busca_pelo_numero(client, escritorio, djen):
    processo = _cria(client, NUMERO)

    [busca] = buscas()
    assert (busca.tipo, busca.alvo, busca.origem, busca.status) == (
        TipoBusca.PROCESSO, DIGITOS, OrigemBusca.NUMERO_NOVO, StatusBusca.PENDENTE)
    assert (str(busca.processo_id), busca.escritorio_id) == (processo["processo_id"], escritorio)
    assert djen.pedidos == []  # quem salva não espera o DJEN


@pytest.mark.parametrize("numero", [None, "", "  "])
def test_sem_numero_nao_pede_busca(client, numero):
    processo = _cria(client, numero)
    _salva(client, processo["processo_id"], numero, observacao="outra observação")

    assert buscas() == []
    assert processo["busca_historico"] is None


@pytest.mark.parametrize("antes", [None, "", "  "])
def test_preencher_o_numero_que_faltava_pede_uma_busca(client, escritorio, antes):
    processo_id = semeia_processo(escritorio, antes)

    _salva(client, processo_id, NUMERO)
    _salva(client, processo_id, NUMERO, observacao="outra observação")

    assert [(b.processo_id, b.alvo) for b in buscas()] == [(processo_id, DIGITOS)]


@pytest.mark.parametrize("antes", [NUMERO, DIGITOS])
def test_processo_antigo_nao_pede_busca_ao_ser_salvo_com_o_mesmo_numero(
        client, escritorio, worker, djen, antes):
    processo_id = semeia_processo(escritorio, antes)

    esvazia_fila(worker)
    salvo = _salva(client, processo_id, NUMERO, status="Arquivado")
    esvazia_fila(worker)

    assert (buscas(), djen.pedidos) == ([], [])
    assert salvo["busca_historico"] is None


# --- o que a busca traz ---------------------------------------------------------------

def test_busca_sem_datas_le_todas_as_paginas_e_nao_exige_as_oabs_do_escritorio(client, worker, djen):
    processo = _cria(client, NUMERO)
    djen.publica("99999/SP", *(
        resultado(NUMERO, data="2020-01-15", advogados=[("Outro Teste", "99999", "SP")])
        for _ in range(130)))

    esvazia_fila(worker)

    assert [p.params for p in djen.pedidos] == [
        {"numeroProcesso": DIGITOS, "pagina": pagina, "itensPorPagina": "100"} for pagina in ("1", "2")]
    assert len(publicacoes()) == 130
    assert {str(p.processo_id) for p in publicacoes()} == {processo["processo_id"]}
    assert _estado(client, processo["processo_id"]) == "concluida"


def test_30_dias_chega_pendente_e_31_como_historico(client, worker, djen, relogio):
    processo = _cria(client, NUMERO)  # hoje é 28/12/2026
    djen.publica("99999/SP", resultado(NUMERO, id=30, data="2026-11-28"),
                 resultado(NUMERO, id=31, data="2026-11-27"))

    esvazia_fila(worker)

    recente, antiga = publicacoes()
    assert (recente.historico, recente.tratada_em) == (False, None)
    assert antiga.historico
    assert antiga.tratada_em is not None
    assert (antiga.tratada_por, antiga.nota) == (None, None)
    nao_lidas = client.get("/publicacoes", params={"nao_lidas": True}).json()
    assert [p["publicacao_id"] for p in nao_lidas["publicacoes"]] == [str(recente.publicacao_id)]
    movimentos = client.get("/movimentos", params={"processo_id": processo["processo_id"]}).json()
    assert [m["publicacao_id"] for m in movimentos["movimentos"]] == [str(recente.publicacao_id)]


def test_virar_o_dia_durante_a_busca_da_manha_nao_faz_historico(escritorio, worker, djen, relogio):
    semeia_usuario(escritorio)
    semeia_processo(escritorio)
    djen.publica("12345/CE", resultado(NUMERO, data="2026-11-28"))
    relogio.vai_para("2026-12-28 23:59:50")
    djen.demora = 30

    esvazia_fila(worker)

    assert publicacoes()[0].historico is False


@pytest.mark.parametrize("historico_primeiro", [True, False])
def test_historico_e_busca_da_manha_criam_a_publicacao_uma_vez(
        escritorio, worker, djen, relogio, historico_primeiro):
    client = entra_como(semeia_usuario(escritorio), escritorio)
    djen.publica("12345/CE", resultado(NUMERO))
    if historico_primeiro:
        relogio.vai_para("2026-12-28 04:00")
        _cria(client, NUMERO)
        esvazia_fila(worker)
        assert len(publicacoes()) == 1
        relogio.vai_para("2026-12-28 05:00")
    else:
        processo_id = semeia_processo(escritorio)
        esvazia_fila(worker)
        assert len(publicacoes()) == 1
        with Session(database.engine) as s:  # o mesmo Processo pede o histórico depois
            s.add(BuscaDjen(tipo=TipoBusca.PROCESSO, alvo=DIGITOS, processo_id=processo_id,
                            origem=OrigemBusca.NUMERO_NOVO))
            s.commit()
    esvazia_fila(worker)

    assert {b.tipo for b in buscas()} == {TipoBusca.OAB, TipoBusca.PROCESSO}
    assert {b.status for b in buscas()} == {StatusBusca.CONCLUIDA}
    assert len(publicacoes()) == 1
    assert client.get("/movimentos").json()["total"] == 1


def test_so_o_processo_que_pediu_recebe(client, escritorio, worker, djen):
    semeia_processo(escritorio, NUMERO)
    semeia_processo(semeia_escritorio("Outro Teste"), NUMERO)
    processo = _cria(client, NUMERO)
    djen.publica("99999/SP", resultado(NUMERO))

    esvazia_fila(worker)

    assert [str(p.processo_id) for p in publicacoes()] == [processo["processo_id"]]


def test_resultado_de_outro_numero_nao_e_salvo(client, worker, djen):
    _cria(client, NUMERO)
    djen.responde_com(httpx.Response(200, json={"items": [resultado(OUTRO_NUMERO)]}))

    esvazia_fila(worker)

    assert publicacoes() == []


# --- estado da busca e falhas -----------------------------------------------------------

def test_estado_do_historico_do_pedido_ate_dar_certo(client, worker, djen, relogio):
    processo = _cria(client, NUMERO)
    processo_id = processo["processo_id"]
    assert (processo["busca_historico"], _estado(client, processo_id)) == ("aguardando", "aguardando")

    djen.publica("99999/SP", *(resultado(NUMERO) for _ in range(101)))
    djen.responde_com(None, *[httpx.Response(500)] * 3)
    esvazia_fila(worker)
    assert _estado(client, processo_id) == "falhou"
    assert len(publicacoes()) == 100  # a página 1 ficou

    relogio.avanca(timedelta(minutes=30).total_seconds())
    esvazia_fila(worker)
    assert _estado(client, processo_id) == "concluida"
    assert len(publicacoes()) == 101
    assert _salva(client, processo_id, NUMERO)["busca_historico"] == "concluida"


def test_estado_enquanto_a_busca_roda(client, escritorio, relogio, djen):
    processo_id = semeia_processo(escritorio, None)
    assert _salva(client, processo_id, NUMERO)["busca_historico"] == "aguardando"
    djen.responde_com(SystemExit(0))
    with pytest.raises(SystemExit):
        Worker(djen.cliente(), esperar=relogio.esperar).ciclo()

    assert buscas()[0].status == StatusBusca.EM_ANDAMENTO
    assert _estado(client, processo_id) == "aguardando"


def test_numero_apagado_antes_da_busca_nao_vai_ao_djen(client, worker, djen):
    processo_id = _cria(client, NUMERO)["processo_id"]
    _salva(client, processo_id, None)

    esvazia_fila(worker)

    assert (djen.pedidos, publicacoes()) == ([], [])
    assert _estado(client, processo_id) is None


@pytest.mark.parametrize("busca_some", [False, True])
def test_processo_excluido_durante_a_busca_nao_recebe_nada_nem_para_o_worker(
        client, relogio, djen, monkeypatch, busca_some):
    processo_id = _cria(client, NUMERO)["processo_id"]
    djen.publica("99999/SP", resultado(NUMERO))
    esperar = relogio.esperar

    def exclui_e_espera(segundos):
        client.delete(f"/processos/{processo_id}")
        if busca_some:  # no Postgres a busca é excluída junto
            with Session(database.engine) as s:
                for busca in buscas():
                    s.delete(s.get(BuscaDjen, busca.busca_id))
                s.commit()
        esperar(segundos)

    monkeypatch.setattr(relogio, "esperar", exclui_e_espera)
    esvazia_fila(Worker(djen.cliente(), esperar=esperar))

    assert len(djen.pedidos) == 1
    assert publicacoes() == []
    with Session(database.engine) as s:
        assert database.get_processo(s, processo_id) is None


def test_processo_de_escritorio_excluido_nao_e_buscado(client, escritorio, worker, djen):
    processo_id = _cria(client, NUMERO)["processo_id"]
    with Session(database.engine) as s:
        assert database.delete_escritorio(s, escritorio)
        assert database.get_processo(s, processo_id).processo_id == UUID(processo_id)

    esvazia_fila(worker)

    assert djen.pedidos == []
