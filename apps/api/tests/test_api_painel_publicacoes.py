"""Publicações em `GET /painel` (spec publicacoes-djen).

Seam: as rotas HTTP. Cada número é comparado com o total da lista que ele abre.
"""
from datetime import datetime, timezone

import pytest

from apps.api.tests._djen import OUTRO_NUMERO, semeia_escritorio, semeia_processo, semeia_usuario
from apps.api.tests._publicacoes import entra_como, semeia_publicacao

INSTANTE = datetime(2026, 12, 28, 12, tzinfo=timezone.utc)


@pytest.fixture
def escritorio():
    return semeia_escritorio()


def _numeros(client) -> dict:
    """`publicacoes` do painel; confere que é igual ao total das duas listas."""
    r = client.get("/painel")
    assert r.status_code == 200, r.text
    numeros = r.json()["publicacoes"]
    listas = {"pendentes": {}, "nao_lidas": {"nao_lidas": "true"}}
    for nome, filtro in listas.items():
        total = client.get("/publicacoes", params={**filtro, "limit": 0}).json()["total"]
        assert numeros[nome] == total, nome
    return numeros


def test_sem_publicacoes_os_dois_numeros_sao_zero(escritorio):
    client = entra_como(semeia_usuario(escritorio), escritorio)

    assert _numeros(client) == {"pendentes": 0, "nao_lidas": 0}


def test_conta_as_pendentes_do_escritorio_e_as_que_este_usuario_nao_abriu(escritorio):
    processo = semeia_processo(escritorio)
    aberta = semeia_publicacao(processo)
    semeia_publicacao(processo)
    semeia_publicacao(processo, cancelada_em=INSTANTE)
    semeia_publicacao(processo, tratada_em=INSTANTE)
    client = entra_como(semeia_usuario(escritorio), escritorio)
    client.get(f"/publicacoes/{aberta}")

    assert _numeros(client) == {"pendentes": 3, "nao_lidas": 2}
    colega = entra_como(semeia_usuario(escritorio, papel="assistente"), escritorio, role="assistente")
    assert _numeros(colega) == {"pendentes": 3, "nao_lidas": 3}


def test_tratar_e_reabrir_mudam_os_numeros(escritorio):
    publicacao = semeia_publicacao(semeia_processo(escritorio))
    client = entra_como(semeia_usuario(escritorio), escritorio)

    client.post(f"/publicacoes/{publicacao}/tratar", json={})
    assert _numeros(client) == {"pendentes": 0, "nao_lidas": 0}
    client.post(f"/publicacoes/{publicacao}/reabrir")
    # Quem marcou como tratada já leu.
    assert _numeros(client) == {"pendentes": 1, "nao_lidas": 0}


def test_cada_escritorio_do_usuario_tem_os_seus_numeros(escritorio):
    outro = semeia_escritorio("Outro")
    usuario = semeia_usuario(escritorio, outro)
    semeia_publicacao(semeia_processo(escritorio))
    do_outro = semeia_processo(outro, OUTRO_NUMERO)
    semeia_publicacao(do_outro)
    semeia_publicacao(do_outro)

    assert _numeros(entra_como(usuario, escritorio)) == {"pendentes": 1, "nao_lidas": 1}
    assert _numeros(entra_como(usuario, outro)) == {"pendentes": 2, "nao_lidas": 2}
