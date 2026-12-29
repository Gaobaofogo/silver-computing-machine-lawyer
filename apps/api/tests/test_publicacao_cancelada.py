"""Publicação cancelada pelo tribunal (spec publicacoes-djen, ticket 08): do que o DJEN
responde ao worker ao que as rotas mostram."""
import pytest

from apps.api.tests._djen import (
    esvazia_fila, publicacoes, resultado, semeia_escritorio, semeia_processo, semeia_usuario,
)
from apps.api.tests._publicacoes import entra_como

CANCELAMENTO = {"ativo": False, "motivo_cancelamento": "Erro material",
                "data_cancelamento": "2026-12-28T15:00:00"}


@pytest.fixture
def escritorio(relogio):  # o relógio falso primeiro: Vínculo com data futura é sempre buscado de novo
    return semeia_escritorio()


@pytest.fixture
def client(escritorio):
    return entra_como(semeia_usuario(escritorio), escritorio)


@pytest.fixture
def item(client, escritorio, worker, djen):
    """Publicação já gravada pela busca de 28/12; mudar o item muda o que o DJEN responde."""
    semeia_processo(escritorio)
    item = resultado(texto="<p>Teor original.</p>")
    djen.publica("12345/CE", item)
    esvazia_fila(worker)
    return item


@pytest.fixture
def busca_no_dia(worker, relogio):
    def _busca(dia: int):
        relogio.vai_para(f"2026-12-{dia} 05:00")
        esvazia_fila(worker)
    return _busca


def _lista(client, **params) -> list[dict]:
    r = client.get("/publicacoes", params={"situacao": "todas", **params})
    assert r.status_code == 200, r.text
    return r.json()["publicacoes"]


def _abre(client, publicacao_id) -> dict:
    return client.get(f"/publicacoes/{publicacao_id}").json()["publicacao"]


def test_cancelada_depois_de_tratada_volta_a_pendente_e_nao_lida_para_todos(
        client, escritorio, item, busca_no_dia):
    [p] = _lista(client)
    url = f"/publicacoes/{p['publicacao_id']}"
    assert client.post(f"{url}/tratar", json={"nota": "Prazo anotado"}).status_code == 200
    colega = semeia_usuario(escritorio, oab=None, papel="assistente")
    _abre(entra_como(colega, escritorio), p["publicacao_id"])
    item.update(CANCELAMENTO, texto="")

    busca_no_dia(29)

    [do_colega] = _lista(entra_como(colega, escritorio), situacao="pendentes", nao_lidas="true")
    [depois] = _lista(entra_como(semeia_usuario(escritorio, oab=None), escritorio), situacao="canceladas")
    assert do_colega["publicacao_id"] == depois["publicacao_id"] == p["publicacao_id"]
    pagina = _abre(client, p["publicacao_id"])
    assert (pagina["tratada_em"], pagina["tratada_por"], pagina["nota"]) == (None, None, None)
    assert (pagina["cancelada_em"], pagina["motivo_cancelamento"]) == (
        "2026-12-28T18:00:00+00:00", "Erro material")
    assert pagina["texto"] == "Teor original."
    [linha] = publicacoes()
    assert linha.texto_original == "<p>Teor original.</p>"


def test_quem_marcou_tambem_volta_a_ter_a_cancelada_como_nao_lida(client, item, busca_no_dia):
    [p] = _lista(client)
    client.post(f"/publicacoes/{p['publicacao_id']}/tratar")
    item.update(CANCELAMENTO)

    busca_no_dia(29)

    assert len(_lista(client, situacao="pendentes", nao_lidas="true")) == 1


def test_a_movimentacao_continua_e_passa_a_dizer_cancelada(client, item, busca_no_dia):
    item.update(CANCELAMENTO)

    busca_no_dia(29)

    [m] = client.get("/movimentos").json()["movimentos"]
    assert m["publicacao_cancelada"] is True


def test_so_a_cancelada_muda_em_todos_os_processos_com_o_numero(
        client, escritorio, item, djen, busca_no_dia):
    semeia_processo(escritorio)
    outra = resultado()
    djen.publica("12345/CE", outra)
    busca_no_dia(29)
    assert len(_lista(client)) == 4
    for p in _lista(client):
        client.post(f"/publicacoes/{p['publicacao_id']}/tratar")
    item.update(CANCELAMENTO)

    busca_no_dia(30)

    assert {p.djen_id for p in publicacoes() if p.cancelada_em} == {item["id"]}
    assert len(_lista(client, situacao="canceladas")) == 2
    assert len(_lista(client, situacao="pendentes")) == 2
    assert all(p["lida"] for p in _lista(client, situacao="tratadas"))


def test_sem_data_nem_motivo_vale_a_hora_em_que_a_busca_notou(client, item, busca_no_dia):
    item.update(ativo=False)

    busca_no_dia(29)

    [p] = _lista(client)
    assert p["cancelada_em"].startswith("2026-12-29T08:00:")  # 05:00 em São Paulo
    assert _abre(client, p["publicacao_id"])["motivo_cancelamento"] is None


def test_ver_o_mesmo_cancelamento_de_novo_nao_muda_nada(client, item, busca_no_dia):
    item.update(ativo=False)
    busca_no_dia(29)
    [p] = _lista(client)
    client.post(f"/publicacoes/{p['publicacao_id']}/tratar", json={"nota": "Ciente"})
    antes = [linha.model_dump() for linha in publicacoes()]
    item.update(CANCELAMENTO, motivo_cancelamento="Outro motivo")

    busca_no_dia(30)

    assert [linha.model_dump() for linha in publicacoes()] == antes
    [depois] = _lista(client, situacao="tratadas")
    assert depois["lida"]


def test_a_que_ja_chega_cancelada_entra_tratada_e_continua_assim(
        client, escritorio, worker, djen, busca_no_dia):
    semeia_processo(escritorio)
    djen.publica("12345/CE", resultado(**CANCELAMENTO))

    esvazia_fila(worker)
    busca_no_dia(29)

    assert _lista(client, situacao="pendentes") == []
    [p] = _lista(client, situacao="canceladas")
    assert p["tratada_em"].startswith("2026-12-28T08:00:")
    pagina = _abre(client, p["publicacao_id"])
    assert (pagina["tratada_por"], pagina["nota"]) == (None, None)
    assert pagina["motivo_cancelamento"] == "Erro material"
    assert client.get("/movimentos").json()["movimentos"] == []


def test_a_que_some_do_resultado_nao_muda(client, item, djen, busca_no_dia):
    antes = [linha.model_dump() for linha in publicacoes()]
    item["data_disponibilizacao"] = "2026-01-01"  # fora do período: não vem mais

    busca_no_dia(29)

    assert len(djen.pedidos) == 2
    assert [linha.model_dump() for linha in publicacoes()] == antes
