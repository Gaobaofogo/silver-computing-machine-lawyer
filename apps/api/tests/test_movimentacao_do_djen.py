"""Movimentação do DJEN (spec publicacoes-djen, ticket 07): o que o worker grava, visto
por `GET /movimentos`, `GET /processos/{id}` e `GET /painel`."""
from datetime import date, datetime, timezone
from uuid import UUID

import pytest
from sqlmodel import Session

from apps.api.src.infra import database
from apps.api.src.models.processo import MovimentoProcessual, StatusProcesso
from apps.api.src.services import publicacao as servico
from apps.api.tests._djen import (
    NUMERO, esvazia_fila, publicacoes, resultado, semeia_escritorio, semeia_processo,
    semeia_usuario,
)
from apps.api.tests._publicacoes import entra_como, semeia_publicacao


@pytest.fixture
def escritorio(relogio):  # o relógio falso primeiro: Vínculo com data futura é sempre buscado de novo
    return semeia_escritorio()


@pytest.fixture
def client(escritorio):
    return entra_como(semeia_usuario(escritorio), escritorio)


def _movimentos(client, **params) -> list[dict]:
    r = client.get("/movimentos", params=params)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == len(body["movimentos"])
    return body["movimentos"]


def test_publicacao_nova_cria_a_movimentacao(client, escritorio, worker, djen):
    processo = semeia_processo(escritorio)
    djen.publica("12345/CE", resultado(
        data="2026-12-24", tipoComunicacao="Intimação", nomeOrgao="1ª Vara do Trabalho",
        tipoDocumento="Despacho", texto="Teor que não se copia."))

    esvazia_fila(worker)

    [m] = _movimentos(client)
    [p] = publicacoes()
    assert m["processo_id"] == str(processo)
    assert (m["data_movimento"], m["tipo"], m["descricao"]) == (
        "2026-12-24", "Intimação", "1ª Vara do Trabalho · Despacho")
    assert (m["status_anterior"], m["status_novo"]) == (None, None)
    assert (m["publicacao_id"], m["publicacao_cancelada"]) == (str(p.publicacao_id), False)


def test_uma_para_cada_publicacao_de_qualquer_tipo_e_nenhuma_ao_buscar_de_novo(
        client, escritorio, worker, djen, relogio):
    semeia_processo(escritorio)
    semeia_processo(escritorio)
    tipos = ["Intimação", "Citação", "Edital", "Pauta de julgamento", "Lista de distribuição",
             "Ata de sessão"]
    djen.publica("12345/CE", *(resultado(tipoComunicacao=t) for t in tipos))

    esvazia_fila(worker)
    antes = _movimentos(client)
    relogio.vai_para("2026-12-29 05:00")
    esvazia_fila(worker)

    assert sorted(m["tipo"] for m in antes) == sorted(tipos * 2)
    assert {m["publicacao_id"] for m in antes} == {str(p.publicacao_id) for p in publicacoes()}
    assert _movimentos(client) == antes


@pytest.mark.parametrize("campos, tipo, descricao", [
    ({"tipoComunicacao": None}, "Publicação", "1ª Vara do Trabalho de Teste · Despacho"),
    ({"tipoComunicacao": "T" * 60}, "T" * 50, "1ª Vara do Trabalho de Teste · Despacho"),
    ({"nomeOrgao": None}, "Intimação", "Despacho"),
    ({"tipoDocumento": None}, "Intimação", "1ª Vara do Trabalho de Teste"),
    ({"nomeOrgao": None, "tipoDocumento": None}, "Intimação", None),
    ({"nomeOrgao": "V" * 3000}, "Intimação", "V" * 2000),
])
def test_campos_ausentes_ou_longos_cabem_na_movimentacao(
        client, escritorio, worker, djen, campos, tipo, descricao):
    semeia_processo(escritorio)
    djen.publica("12345/CE", resultado(**campos))

    esvazia_fila(worker)

    [m] = _movimentos(client)
    assert (m["tipo"], m["descricao"]) == (tipo, descricao)


def test_publicacao_e_movimentacao_sao_gravadas_juntas_ou_nenhuma(
        client, escritorio, worker, djen, monkeypatch):
    semeia_processo(escritorio)
    djen.publica("12345/CE", resultado())

    def falha(*_a, **_k):
        raise RuntimeError("falha ao montar")

    monkeypatch.setattr(servico, "MovimentoProcessual", falha)
    esvazia_fila(worker)

    assert (publicacoes(), _movimentos(client)) == ([], [])


def test_publicacao_que_ja_chega_cancelada_nao_cria_movimentacao(client, escritorio, worker, djen):
    semeia_processo(escritorio)
    djen.publica("12345/CE", resultado(ativo=False, motivo_cancelamento="Erro material"))

    esvazia_fila(worker)

    assert len(publicacoes()) == 1
    assert _movimentos(client) == []


def test_publicacao_gravada_antes_nao_ganha_movimentacao_depois(client, escritorio, worker, djen):
    processo = semeia_processo(escritorio)
    semeia_publicacao(processo, djen_id=77)
    djen.publica("12345/CE", resultado(id=77))

    esvazia_fila(worker)

    assert len(publicacoes()) == 1
    assert _movimentos(client) == []


def test_processo_cadastrado_continua_cadastrado(client, escritorio, worker, djen):
    processo = semeia_processo(escritorio, status=StatusProcesso.CADASTRADO)
    djen.publica("12345/CE", resultado())

    esvazia_fila(worker)

    assert len(_movimentos(client, processo_id=str(processo))) == 1
    assert client.get(f"/processos/{processo}").json()["processo"]["status"] == "Cadastrado"


def test_processo_parado_que_recebe_uma_recente_deixa_de_estar_parado(
        client, escritorio, worker, djen):
    processo = semeia_processo(escritorio)
    with Session(database.engine) as s:
        s.add(MovimentoProcessual(processo_id=processo, tipo="Despacho",
                                  data_movimento=date(2026, 10, 1),
                                  created_at=datetime(2026, 10, 1, tzinfo=timezone.utc)))
        s.commit()
    assert client.get("/painel").json()["parados"]["total"] == 1
    djen.publica("12345/CE", resultado(data="2026-12-20"))

    esvazia_fila(worker)

    assert client.get("/painel").json()["parados"]["total"] == 0


def test_movimentacao_digitada_nao_tem_publicacao_nem_aceita_uma(client, escritorio):
    processo = semeia_processo(escritorio)
    corpo = {"processo_id": str(processo), "data_movimento": "2026-12-01", "tipo": "Petição",
             "descricao": "Digitada"}

    assert client.post("/movimentos", json=corpo).status_code == 201
    publicacao = semeia_publicacao(processo)
    assert client.post("/movimentos", json={**corpo, "publicacao_id": publicacao}).status_code == 422

    [m] = _movimentos(client)
    assert (m["publicacao_id"], m["publicacao_cancelada"]) == (None, False)
    assert (m["tipo"], m["descricao"], m["status_novo"]) == ("Petição", "Digitada", None)


def test_lista_diz_quando_a_publicacao_foi_cancelada(client, escritorio):
    processo = semeia_processo(escritorio)
    publicacao = semeia_publicacao(processo, cancelada_em=datetime(2026, 12, 28, tzinfo=timezone.utc))
    with Session(database.engine) as s:
        s.add(MovimentoProcessual(processo_id=processo, tipo="Intimação", publicacao_id=UUID(publicacao),
                                  data_movimento=date(2026, 12, 28)))
        s.commit()

    [m] = _movimentos(client)
    assert (m["publicacao_id"], m["publicacao_cancelada"]) == (publicacao, True)
