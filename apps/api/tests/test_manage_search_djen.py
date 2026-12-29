"""`manage.py search-djen`: a conferência manual contra o DJEN (spec publicacoes-djen,
"Manual check"), aqui com o DJEN de imitação."""
import argparse
import importlib.util
from pathlib import Path

import httpx
import pytest

from apps.api.tests._djen import (
    NUMERO, buscas, publicacoes, resultado, semeia_escritorio, semeia_processo, semeia_usuario,
)

_spec = importlib.util.spec_from_file_location(
    "manage", Path(__file__).resolve().parents[3] / "scripts" / "manage.py")
manage = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(manage)


@pytest.fixture
def roda(djen, capsys):
    def _roda(oab, uf):
        codigo = manage.cmd_search_djen(argparse.Namespace(oab=oab, uf=uf), client=djen.cliente())
        return codigo, capsys.readouterr().out
    return _roda


def test_mostra_so_contagens_e_tempos_e_nao_grava(roda, djen):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab="98765-A/CE")
    semeia_processo(escritorio)
    djen.publica("98765-A/CE", *(resultado(NUMERO, texto="TEOR-SECRETO") for _ in range(102)))
    djen.publica("98765A/CE", resultado(NUMERO))

    codigo, saida = roda("98.765a", "ce")

    assert codigo == 0
    assert "página 1: 100 resultados" in saida
    assert "página 2: 2 resultados" in saida
    assert "Total: 103 resultados" in saida
    for segredo in ("98765", "TEOR", "Teste", NUMERO):
        assert segredo not in saida
    assert (publicacoes(), buscas()) == ([], [])


def test_oab_invalida_nao_faz_pedido(roda, djen):
    codigo, saida = roda("abc", "CE")

    assert codigo == 1
    assert "OAB invalida" in saida
    assert djen.pedidos == []


def test_falha_do_djen_e_mostrada(roda, djen):
    djen.responde_com(*[httpx.Response(503, text="CORPO")] * 3)

    codigo, saida = roda("12345", "CE")

    assert codigo == 1
    assert "HTTP 503" in saida and "CORPO" not in saida
