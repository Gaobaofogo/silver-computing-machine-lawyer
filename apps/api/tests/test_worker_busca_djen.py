"""Worker de busca no DJEN (spec publicacoes-djen, tickets 01 e 02): da resposta do DJEN
às linhas gravadas, pelo DJEN de imitação de `_djen.py`."""
from datetime import date, timedelta
import logging
from uuid import uuid4

import httpx
import pytest
from sqlmodel import Session

from apps.api.src.infra import database
from apps.api.src.models.auth import OabSuplementar, Role
from apps.api.src.models.processo import StatusProcesso
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, StatusBusca, TipoBusca
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.worker import PAUSA_ENTRE_CICLOS, Worker
from apps.api.tests._djen import (
    NUMERO, OUTRO_NUMERO, buscas, esvazia_fila, publicacoes, resultado, semeia_escritorio,
    semeia_processo, semeia_usuario,
)


# --- o caminho todo -------------------------------------------------------------

def test_busca_da_manha_salva_a_publicacao_do_processo_cadastrado(worker, djen):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab="12.345/CE")
    processo = semeia_processo(escritorio)
    djen.publica("12345/CE", resultado(
        NUMERO, id=77, hash="abc", texto="<p>Vistos.</p><p>Intime-se.</p>", data="2026-12-24",
        destinatarios=[("Fulano de Teste", "A")],
        advogados=[("Ana Teste", "12.345", "CE"), ("Beto Teste", "0678A", "rn")],
    ))

    esvazia_fila(worker)

    [p] = publicacoes()
    assert p.processo_id == processo
    assert (p.djen_id, p.djen_hash, p.data_disponibilizacao) == (77, "abc", date(2026, 12, 24))
    assert (p.tribunal, p.orgao, p.tipo) == ("TRT7", "1ª Vara do Trabalho de Teste", "Intimação")
    assert (p.tipo_documento, p.classe, p.meio) == ("Despacho", "AÇÃO TRABALHISTA", "D")
    assert p.link == "https://tribunal.invalid/processo"
    assert p.texto_original == "<p>Vistos.</p><p>Intime-se.</p>"
    assert p.texto == "Vistos.\n\nIntime-se."
    assert p.destinatarios == [{"nome": "Fulano de Teste", "polo": "A"}]
    assert p.advogados == [{"nome": "Ana Teste", "numero": "12.345", "uf": "CE"},
                           {"nome": "Beto Teste", "numero": "0678A", "uf": "rn"}]
    assert p.oabs == "|12345/CE|678-A/RN|"
    assert (p.tratada_em, p.tratada_por, p.nota, p.cancelada_em, p.historico) == (
        None, None, None, None, False)


def test_a_busca_cobre_os_ultimos_30_dias_e_fica_registrada(worker, djen):
    semeia_usuario(semeia_escritorio())

    esvazia_fila(worker)

    [pedido] = djen.pedidos
    assert pedido.path == "/api/v1/comunicacao"
    assert pedido.params == {
        "numeroOab": "12345", "ufOab": "CE", "pagina": "1", "itensPorPagina": "100",
        "dataDisponibilizacaoInicio": "2026-11-28", "dataDisponibilizacaoFim": "2026-12-28",
    }
    [busca] = buscas()
    assert (busca.tipo, busca.alvo, busca.origem, busca.status, busca.tentativas, busca.erro) == (
        TipoBusca.OAB, "12345/CE", OrigemBusca.AUTOMATICA, StatusBusca.CONCLUIDA, 1, None)
    assert busca.created_at <= busca.iniciada_em < busca.terminada_em


def test_buscar_de_novo_nao_cria_nada_repetido(worker, djen, relogio):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio)
    semeia_processo(escritorio)
    repetido = resultado(NUMERO)
    djen.publica("12345/CE", repetido, repetido)

    esvazia_fila(worker)
    antes = [p.model_dump() for p in publicacoes()]
    relogio.vai_para("2026-12-29 05:00")
    esvazia_fila(worker)

    assert len(djen.pedidos) == 2
    assert len(antes) == 1
    assert [p.model_dump() for p in publicacoes()] == antes


# --- horário --------------------------------------------------------------------

def test_nada_e_buscado_antes_das_5(worker, djen, relogio):
    """Com a de ontem feita."""
    relogio.vai_para("2026-12-27 05:00")
    semeia_usuario(semeia_escritorio())
    esvazia_fila(worker)
    assert len(djen.pedidos) == 1

    relogio.vai_para("2026-12-28 04:59:59")
    assert worker.ciclo() is False
    assert (len(djen.pedidos), len(buscas())) == (1, 1)

    relogio.vai_para("2026-12-28 05:00:00")
    esvazia_fila(worker)
    assert len(djen.pedidos) == 2


def test_cada_oab_e_buscada_uma_vez_por_dia(worker, djen, relogio):
    semeia_usuario(semeia_escritorio())
    contagem = []
    for hora in ("2026-12-28 05:00", "2026-12-28 05:10", "2026-12-28 23:59",
                 "2026-12-29 00:10", "2026-12-29 04:59", "2026-12-29 05:00"):
        relogio.vai_para(hora)
        esvazia_fila(worker)
        contagem.append(len(djen.pedidos))

    assert contagem == [1, 1, 1, 1, 1, 2]


def test_worker_que_sobe_atrasado_busca_no_mesmo_dia(worker, djen, relogio):
    semeia_usuario(semeia_escritorio())
    relogio.vai_para("2026-12-28 16:40")

    esvazia_fila(worker)

    assert djen.oabs_buscadas == ["12345/CE"]


@pytest.mark.parametrize("volta", ["2026-12-28 00:10", "2026-12-28 04:59"])
def test_busca_perdida_roda_quando_o_worker_volta_e_a_do_dia_tambem(worker, djen, relogio, volta):
    relogio.vai_para("2026-12-26 05:00")
    semeia_usuario(semeia_escritorio())
    esvazia_fila(worker)  # a do dia 27 se perde, com o servidor desligado
    contagem = []
    for hora in (volta, "2026-12-28 04:59:30", "2026-12-28 05:00", "2026-12-28 23:59"):
        relogio.vai_para(hora)
        esvazia_fila(worker)
        contagem.append(len(djen.pedidos))

    assert contagem == [2, 2, 3, 3]


def test_vinculo_novo_e_buscado_logo_antes_das_5(worker, djen, relogio):
    relogio.vai_para("2026-12-27 05:00")
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab="1/CE")
    esvazia_fila(worker)

    relogio.vai_para("2026-12-28 02:00")
    semeia_usuario(escritorio, oab="2/CE")
    esvazia_fila(worker)
    esvazia_fila(worker)
    assert djen.oabs_buscadas == ["1/CE", "2/CE"]

    relogio.vai_para("2026-12-28 05:00")
    esvazia_fila(worker)
    assert djen.oabs_buscadas == ["1/CE", "2/CE", "1/CE", "2/CE"]


# --- a hora de cada um ------------------------------------------------------------

def _buscadas_em(worker, djen, relogio, *horas):
    """As OABs buscadas em cada hora, em ordem."""
    por_hora = []
    for hora in horas:
        ja = len(djen.pedidos)
        relogio.vai_para(hora)
        esvazia_fila(worker)
        por_hora.append(sorted(djen.oabs_buscadas[ja:]))
    return por_hora


def test_as_oabs_de_cada_um_sao_buscadas_na_hora_dele_uma_vez_por_dia(worker, djen, relogio):
    relogio.vai_para("2026-12-27 04:00")
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab="1/CE")
    bia = semeia_usuario(escritorio, oab="2/CE", hora="18:00")
    with Session(database.engine) as s:
        s.add(OabSuplementar(user_id=bia, numero="3", uf="RN"))
        s.commit()
    esvazia_fila(worker)  # a primeira de cada OAB nova, logo

    assert _buscadas_em(
        worker, djen, relogio,
        "2026-12-27 05:00", "2026-12-27 17:59", "2026-12-27 18:00", "2026-12-27 23:59",
        "2026-12-28 04:59", "2026-12-28 05:00", "2026-12-28 17:59", "2026-12-28 18:00",
    ) == [["1/CE"], [], ["2/CE", "3/RN"], [], [], ["1/CE"], [], ["2/CE", "3/RN"]]


def test_oab_de_duas_contas_e_buscada_na_hora_de_cada_uma(worker, djen, relogio):
    relogio.vai_para("2026-12-27 04:00")
    semeia_usuario(semeia_escritorio("A Teste"))
    semeia_usuario(semeia_escritorio("B Teste"), hora="14:00")
    esvazia_fila(worker)

    assert _buscadas_em(
        worker, djen, relogio, "2026-12-27 05:00", "2026-12-27 13:59", "2026-12-27 14:00",
        "2026-12-27 23:00", "2026-12-28 05:00", "2026-12-28 14:00",
    ) == [["12345/CE"], [], ["12345/CE"], [], ["12345/CE"], ["12345/CE"]]


def test_uma_busca_serve_as_duas_contas_se_as_duas_horas_ja_chegaram(worker, djen, relogio):
    relogio.vai_para("2026-12-26 04:00")
    semeia_usuario(semeia_escritorio("A Teste"))
    semeia_usuario(semeia_escritorio("B Teste"), hora="14:00")
    esvazia_fila(worker)

    assert _buscadas_em(worker, djen, relogio, "2026-12-27 16:00", "2026-12-27 23:00") == [
        ["12345/CE"], []]


def test_a_das_23h50_perdida_roda_a_meia_noite_e_dez_e_a_do_dia_tambem(worker, djen, relogio):
    relogio.vai_para("2026-12-26 23:50")
    semeia_usuario(semeia_escritorio(), hora="23:50")
    esvazia_fila(worker)  # a do dia 27 se perde, com o worker parado

    assert _buscadas_em(
        worker, djen, relogio, "2026-12-28 00:10", "2026-12-28 05:00", "2026-12-28 23:49",
        "2026-12-28 23:50", "2026-12-29 00:10",
    ) == [["12345/CE"], [], [], ["12345/CE"], []]


def test_vinculo_novo_num_escritorio_que_ja_tem_a_oab_espera_a_hora_dele(worker, djen, relogio):
    """A busca do colega já olhou os Processos do Escritório."""
    relogio.vai_para("2026-12-27 23:50")
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, hora="23:50")
    esvazia_fila(worker)
    relogio.vai_para("2026-12-28 10:00")
    semeia_usuario(escritorio)  # 05:00

    assert _buscadas_em(
        worker, djen, relogio, "2026-12-28 10:01", "2026-12-28 23:50", "2026-12-29 05:00",
    ) == [[], ["12345/CE"], ["12345/CE"]]


def test_falha_ja_substituida_nao_conta_como_a_primeira_busca_do_vinculo_novo(worker, djen, relogio):
    relogio.vai_para("2026-12-27 04:00")
    semeia_usuario(semeia_escritorio("A Teste"))
    semeia_usuario(semeia_escritorio("B Teste"), hora="05:20")
    esvazia_fila(worker)
    djen.responde_com(*[httpx.Response(500)] * 3)
    _buscadas_em(worker, djen, relogio, "2026-12-27 05:00", "2026-12-27 05:20")
    relogio.vai_para("2026-12-27 10:00")
    semeia_usuario(semeia_escritorio("C Teste"))

    assert _buscadas_em(worker, djen, relogio, "2026-12-27 10:01", "2026-12-27 10:02") == [
        ["12345/CE"], []]


# --- quais OABs -----------------------------------------------------------------

def test_so_conta_usuario_ativo_com_vinculo_advogado(worker, djen):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab="1/CE")
    semeia_usuario(escritorio, oab="2/CE", role=Role.ADMIN)  # admin vinculado como advogado
    semeia_usuario(escritorio, oab="3/CE", papel="assistente")
    semeia_usuario(escritorio, oab="4/CE", ativo=False)
    semeia_usuario(oab="5/CE")
    semeia_usuario(uuid4(), oab="6/CE")  # Vínculo de Escritório excluído não conta
    semeia_usuario(escritorio, oab=None)

    esvazia_fila(worker)

    assert sorted(djen.oabs_buscadas) == ["1/CE", "2/CE"]


def test_advogado_cadastrado_depois_das_5_e_buscado_no_mesmo_dia(worker, djen, relogio):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab="1/CE")
    esvazia_fila(worker)

    relogio.vai_para("2026-12-28 10:00")
    semeia_usuario(escritorio, oab="2/CE")
    esvazia_fila(worker)
    esvazia_fila(worker)

    assert djen.oabs_buscadas == ["1/CE", "2/CE"]


def test_oab_de_varios_usuarios_e_buscada_uma_vez(worker, djen):
    a, b = semeia_escritorio("A Teste"), semeia_escritorio("B Teste")
    semeia_usuario(a, oab="12345/CE")
    semeia_usuario(b, oab="012.345/ce")
    semeia_usuario(b, oab="12345/RN")  # outra seccional é outra inscrição
    processos = {semeia_processo(a), semeia_processo(b)}
    djen.publica("12345/CE", resultado(NUMERO))

    esvazia_fila(worker)

    assert sorted(djen.oabs_buscadas) == ["12345/CE", "12345/RN"]
    assert {p.processo_id for p in publicacoes()} == processos


@pytest.mark.parametrize("cadastrada", ["12345-A/CE", "12.345a/CE", "012345 - A/CE"])
def test_oab_com_letra_e_buscada_nas_duas_grafias(worker, djen, cadastrada):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab=cadastrada)
    semeia_processo(escritorio)
    djen.publica("12345-A/CE", resultado(NUMERO, id=1))
    djen.publica("12345A/CE", resultado(NUMERO, id=1), resultado(NUMERO, id=2))
    djen.publica("12345/CE", resultado(NUMERO, id=3))  # outra inscrição

    esvazia_fila(worker)

    assert djen.oabs_buscadas == ["12345-A/CE", "12345A/CE"]
    assert [b.alvo for b in buscas()] == ["12345-A/CE"]
    assert [p.djen_id for p in publicacoes()] == [1, 2]


@pytest.mark.parametrize("ilegivel", ["98765X1/CE", "ABC/CE", "000/CE", "98765/XX", "98765/"])
def test_oab_ilegivel_nao_e_buscada_e_avisa_sem_o_numero(worker, djen, caplog, ilegivel):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab=ilegivel)
    semeia_usuario(escritorio, oab="12345/CE")

    esvazia_fila(worker)
    esvazia_fila(worker)

    assert djen.oabs_buscadas == ["12345/CE"]
    [aviso] = [r.getMessage() for r in caplog.records if r.levelno == logging.WARNING]
    assert "OAB" in aviso
    assert "98765" not in aviso and "ABC" not in aviso


# --- quais Processos --------------------------------------------------------------

def test_cada_processo_com_o_numero_ganha_a_sua(worker, djen):
    a, b, alheio = (semeia_escritorio(n) for n in ("A Teste", "B Teste", "C Teste"))
    semeia_usuario(a, b)
    processos = {semeia_processo(a), semeia_processo(a), semeia_processo(b)}
    semeia_processo(alheio)
    djen.publica("12345/CE", resultado(NUMERO))

    esvazia_fila(worker)

    assert len(publicacoes()) == 3
    assert {p.processo_id for p in publicacoes()} == processos


def test_escritorio_onde_o_dono_da_oab_e_assistente_nao_recebe(worker, djen):
    advogado_em, assistente_em = semeia_escritorio("A Teste"), semeia_escritorio("B Teste")
    user = semeia_usuario(advogado_em)
    with Session(database.engine) as s:
        s.add(VinculoEscritorio(user_id=user, escritorio_id=assistente_em, role="assistente"))
        s.commit()
    processo = semeia_processo(advogado_em)
    semeia_processo(assistente_em)
    djen.publica("12345/CE", resultado(NUMERO))

    esvazia_fila(worker)

    assert [p.processo_id for p in publicacoes()] == [processo]


def test_processo_de_escritorio_excluido_nao_recebe(worker, djen):
    ativo, excluido = semeia_escritorio("A Teste"), semeia_escritorio("B Teste")
    semeia_usuario(ativo, excluido)
    processo = semeia_processo(ativo)
    semeia_processo(excluido)
    with Session(database.engine) as s:
        assert database.delete_escritorio(s, excluido)
    djen.publica("12345/CE", resultado(NUMERO))

    esvazia_fila(worker)

    assert [p.processo_id for p in publicacoes()] == [processo]


@pytest.mark.parametrize("status", list(StatusProcesso))
@pytest.mark.parametrize("numero", ["0001234-56.2026.5.07.0001", "00012345620265070001"])
def test_qualquer_status_e_numero_com_ou_sem_formato(worker, djen, status, numero):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio)
    processo = semeia_processo(escritorio, numero, status)
    djen.publica("12345/CE", resultado(NUMERO))

    esvazia_fila(worker)

    assert [p.processo_id for p in publicacoes()] == [processo]


def test_caso_nao_cadastrado_nao_deixa_rastro(worker, djen, caplog):
    caplog.set_level(logging.DEBUG)
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio)
    semeia_processo(escritorio, OUTRO_NUMERO)
    semeia_processo(escritorio, None)
    semeia_processo(escritorio, "")
    esvazia_fila(worker)
    sem_nada = ([b.model_dump(include={"status", "erro", "tentativas"}) for b in buscas()],
                [r.msg % r.args for r in caplog.records if r.name.startswith("apps.")])
    caplog.clear()
    with Session(database.engine) as s:
        s.delete(s.get(type(buscas()[0]), buscas()[0].busca_id))
        s.commit()

    djen.publica("12345/CE", *(resultado(NUMERO) for _ in range(7)),
                 resultado(NUMERO, numero_processo=None, numeroprocessocommascara=None))
    esvazia_fila(worker)

    assert publicacoes() == []
    assert ([b.model_dump(include={"status", "erro", "tentativas"}) for b in buscas()],
            [r.msg % r.args for r in caplog.records if r.name.startswith("apps.")]) == sem_nada


# --- páginas e ritmo ----------------------------------------------------------------

def test_le_paginas_ate_vir_uma_com_menos_de_100(worker, djen):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio)
    semeia_processo(escritorio)
    djen.publica("12345/CE", *(resultado(NUMERO) for _ in range(230)))  # `count` diz 100

    esvazia_fila(worker)

    assert [p.params["pagina"] for p in djen.pedidos] == ["1", "2", "3"]
    assert len(publicacoes()) == 230


def test_multiplo_exato_de_100_pede_mais_uma_pagina(worker, djen):
    semeia_usuario(semeia_escritorio())
    djen.publica("12345/CE", *(resultado(NUMERO) for _ in range(100)))

    esvazia_fila(worker)

    assert [p.params["pagina"] for p in djen.pedidos] == ["1", "2"]


@pytest.mark.parametrize("demora", [0, 0.3, 39])
def test_pelo_menos_3_segundos_entre_pedidos(worker, djen, demora):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab="12345-A/CE")
    semeia_usuario(escritorio, oab="678/RN")
    djen.publica("12345A/CE", *(resultado(NUMERO) for _ in range(150)))
    djen.demora = demora

    esvazia_fila(worker)

    horas = [p.quando for p in djen.pedidos]
    assert len(horas) == 4
    assert all(b - a >= timedelta(seconds=3) for a, b in zip(horas, horas[1:]))


# --- falhas ---------------------------------------------------------------------------

@pytest.mark.parametrize("resposta, erro", [
    (httpx.Response(500, text="NOME-DE-PARTE"), "HTTP 500"),
    (httpx.Response(429), "HTTP 429"),
    (httpx.ReadTimeout("NOME-DE-PARTE"), "tempo esgotado"),
    (httpx.ConnectError("NOME-DE-PARTE"), "erro de rede"),
    (httpx.Response(200, text="<html>NOME-DE-PARTE</html>"), "resposta ilegivel"),
    (httpx.Response(200, json={"message": "NOME-DE-PARTE"}), "resposta ilegivel"),
    (httpx.Response(200, json={"items": ["NOME-DE-PARTE"]}), "resposta ilegivel"),
    (httpx.Response(200, json={"items": [resultado(NUMERO, data="NOME-DE-PARTE")]}), "resposta ilegivel"),
])
def test_falha_fica_registrada_e_nao_para_as_outras(worker, djen, caplog, resposta, erro):
    caplog.set_level(logging.DEBUG)
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab="1/CE")
    semeia_usuario(escritorio, oab="2/CE")
    semeia_processo(escritorio)
    djen.publica("2/CE", resultado(NUMERO))
    # A OAB 1 falha em todas as tentativas.
    original = djen._responde

    def _so_a_primeira_falha(request):
        if request.url.params["numeroOab"] == "1":
            djen.responde_com(resposta)
        return original(request)

    djen._responde = _so_a_primeira_falha
    worker.djen = djen.cliente()

    esvazia_fila(worker)

    falhou, concluida = buscas()
    assert (falhou.status, falhou.erro) == (StatusBusca.FALHOU, erro)
    assert falhou.terminada_em is not None
    assert (concluida.status, concluida.erro) == (StatusBusca.CONCLUIDA, None)
    assert len(publicacoes()) == 1
    assert "NOME-DE-PARTE" not in caplog.text


@pytest.mark.parametrize("resposta, espera", [
    (httpx.Response(429), 60),
    (httpx.Response(500), 3),
    (httpx.ReadTimeout("x"), 3),
    (httpx.ConnectError("x"), 3),
    (httpx.Response(200, text="<html>"), 3),
    (httpx.Response(422), 3),
])
def test_falha_passageira_e_resolvida_na_mesma_busca(worker, djen, relogio, resposta, espera):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio)
    semeia_processo(escritorio)
    djen.publica("12345/CE", resultado(NUMERO))
    djen.responde_com(resposta, resposta)

    esvazia_fila(worker)

    [busca] = buscas()
    assert (busca.status, busca.tentativas, busca.erro) == (StatusBusca.CONCLUIDA, 1, None)
    assert len(publicacoes()) == 1
    assert len(djen.pedidos) == 3
    assert relogio.esperas == [3, espera, espera]


def test_429_tambem_atrasa_a_busca_seguinte(worker, djen):
    # O limite é do IP: a próxima OAB não pode chegar antes de 1 minuto.
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab="1/CE")
    semeia_usuario(escritorio, oab="2/CE")
    djen.responde_com(*[httpx.Response(429)] * 3)

    esvazia_fila(worker)

    assert djen.oabs_buscadas == ["1/CE", "1/CE", "1/CE", "2/CE"]
    assert (djen.pedidos[3].quando - djen.pedidos[2].quando).total_seconds() >= 60


def test_pedido_desiste_depois_de_90_segundos(worker, djen):
    semeia_usuario(semeia_escritorio())

    esvazia_fila(worker)

    assert set(djen.pedidos[0].timeout.values()) == {90.0}


def test_busca_que_falhou_tenta_de_novo_a_cada_30_minutos_ate_dar_certo(worker, djen, relogio):
    semeia_usuario(semeia_escritorio())
    djen.responde_com(*[httpx.Response(503)] * 6)

    esvazia_fila(worker)

    [busca] = buscas()
    assert (busca.status, busca.tentativas, busca.erro) == (StatusBusca.FALHOU, 1, "HTTP 503")
    assert busca.proxima_tentativa_em - busca.terminada_em == timedelta(minutes=30)
    assert len(djen.pedidos) == 3

    relogio.avanca(29 * 60)
    esvazia_fila(worker)
    assert len(djen.pedidos) == 3

    relogio.avanca(60)
    esvazia_fila(worker)
    [busca] = buscas()
    assert (busca.status, busca.tentativas) == (StatusBusca.FALHOU, 2)
    assert len(djen.pedidos) == 6

    relogio.avanca(30 * 60)
    esvazia_fila(worker)
    [busca] = buscas()
    assert (busca.status, busca.tentativas, busca.erro) == (StatusBusca.CONCLUIDA, 3, None)


@pytest.mark.parametrize("origem", [
    OrigemBusca.BUSCAR_AGORA, OrigemBusca.OAB_NOVA, OrigemBusca.NUMERO_NOVO, OrigemBusca.HORA_ALTERADA])
def test_busca_pedida_passa_na_frente_das_automaticas_que_esperam(worker, djen, relogio, origem):
    escritorio = semeia_escritorio()
    for oab in ("1/CE", "2/CE", "3/CE"):
        semeia_usuario(escritorio, oab=oab)
    worker.ciclo()  # cria as três automáticas e faz a primeira
    relogio.avanca(60)
    with Session(database.engine) as s:
        s.add(BuscaDjen(tipo=TipoBusca.OAB, alvo="3/CE", origem=origem, escritorio_id=escritorio))
        s.commit()

    esvazia_fila(worker)

    assert djen.oabs_buscadas == ["1/CE", "3/CE", "2/CE", "3/CE"]


def test_busca_mais_nova_da_mesma_oab_substitui_a_que_falhou(worker, djen, relogio):
    semeia_usuario(semeia_escritorio(), oab="1/CE")
    relogio.vai_para("2026-12-28 23:50")
    djen.responde_com(*[httpx.Response(503)] * 3)
    esvazia_fila(worker)

    relogio.vai_para("2026-12-29 05:00")
    esvazia_fila(worker)

    # A de ontem venceu às 00:20, mas a de hoje já existe.
    ontem, de_hoje = buscas()
    assert (ontem.status, ontem.tentativas) == (StatusBusca.FALHOU, 1)
    assert de_hoje.status == StatusBusca.CONCLUIDA
    assert len(djen.pedidos) == 3 + 1


def test_busca_mais_nova_de_outra_oab_nao_substitui(worker, djen, relogio):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio, oab="1/CE")
    djen.responde_com(*[httpx.Response(503)] * 3)
    esvazia_fila(worker)
    relogio.avanca(60)
    semeia_usuario(escritorio, oab="2/CE")
    esvazia_fila(worker)

    relogio.avanca(30 * 60)
    esvazia_fila(worker)

    assert [b.status for b in buscas()] == [StatusBusca.CONCLUIDA] * 2


def test_falha_na_pagina_2_guarda_a_1_e_completa_depois_sem_repetir(worker, djen, relogio):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio)
    semeia_processo(escritorio)
    djen.publica("12345/CE", *(resultado(NUMERO) for _ in range(130)))
    djen.responde_com(None, *[httpx.Response(500)] * 3)

    esvazia_fila(worker)

    [busca] = buscas()
    assert busca.status == StatusBusca.FALHOU
    assert len(publicacoes()) == 100

    relogio.avanca(30 * 60)
    esvazia_fila(worker)

    [busca] = buscas()
    assert busca.status == StatusBusca.CONCLUIDA
    assert len({p.djen_id for p in publicacoes()}) == len(publicacoes()) == 130


@pytest.mark.parametrize("status, nivel", [(422, logging.ERROR), (503, logging.WARNING)])
def test_422_e_erro_nosso_e_sai_no_log_como_erro(worker, djen, caplog, status, nivel):
    semeia_usuario(semeia_escritorio())
    djen.responde_com(*[httpx.Response(status, text="CORPO")] * 3)

    esvazia_fila(worker)

    [busca] = buscas()
    assert (busca.status, busca.erro) == (StatusBusca.FALHOU, f"HTTP {status}")
    assert busca.proxima_tentativa_em > busca.terminada_em
    assert max(r.levelno for r in caplog.records) == nivel
    assert "CORPO" not in caplog.text and "12345" not in caplog.text


def test_erro_inesperado_ao_salvar_vira_falha_so_com_o_tipo(worker, djen, caplog, monkeypatch):
    from apps.api.src.services import publicacao as servico
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio)
    semeia_processo(escritorio)
    djen.publica("12345/CE", resultado(NUMERO, texto="TEOR-SECRETO"))

    def _quebra(texto):
        raise RuntimeError(texto)
    monkeypatch.setattr(servico, "texto_limpo", _quebra)

    esvazia_fila(worker)

    [busca] = buscas()
    assert (busca.status, busca.erro) == (StatusBusca.FALHOU, "RuntimeError")
    assert publicacoes() == []
    assert "TEOR-SECRETO" not in caplog.text


# --- privacidade ------------------------------------------------------------------------

def test_logs_so_tem_contagem_duracao_e_tipo_de_erro(worker, djen, caplog):
    caplog.set_level(logging.DEBUG)
    escritorio = semeia_escritorio("NOME-DO-ESCRITORIO")
    user_id = semeia_usuario(escritorio, oab="98765/CE", hora="04:37")
    semeia_usuario(escritorio, oab="ilegivel/CE", hora="04:37")
    semeia_processo(escritorio)
    djen.publica("98765/CE", resultado(
        NUMERO, texto="TEOR-SECRETO", advogados=[("NOME-ADV", "98765", "CE")],
        destinatarios=[("NOME-PARTE", "A")]))

    esvazia_fila(worker)

    assert len(publicacoes()) == 1
    assert "1 publicacoes novas" in caplog.text
    for segredo in ("98765", "TEOR-SECRETO", "NOME-", NUMERO, "00012345620265070001",
                    "Usuário de Teste", str(user_id), "04:37", "4:37", "time(4, 37"):
        assert segredo not in caplog.text


def test_pedidos_se_identificam_com_nome_generico(worker, djen):
    semeia_usuario(semeia_escritorio("NOME-DO-ESCRITORIO"))

    esvazia_fila(worker)

    assert djen.pedidos[0].headers["user-agent"] == "cliente-djen/1.0"


def test_nul_e_surrogate_no_teor_nao_impedem_de_salvar(worker, djen):
    """O Postgres recusa os dois; o resto do teor fica como veio."""
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio)
    semeia_processo(escritorio)
    djen.publica("12345/CE", resultado(NUMERO, texto="Inti\x00me-se\ud800 já"))

    esvazia_fila(worker)

    assert publicacoes()[0].texto_original == "Intime-se? já"


# --- processo do worker -------------------------------------------------------------------

class _Parou(Exception):
    pass


def test_worker_ligado_espera_entre_ciclos_e_busca_na_hora(djen, relogio):
    relogio.vai_para("2026-12-27 05:00")
    semeia_usuario(semeia_escritorio())
    esvazia_fila(Worker(djen.cliente(), esperar=relogio.esperar))
    djen.pedidos.clear()
    relogio.vai_para("2026-12-28 04:58")

    def esperar(segundos):
        relogio.esperar(segundos)
        if relogio.agora().strftime("%H:%M") >= "05:02":
            raise _Parou

    with pytest.raises(_Parou):
        Worker(djen.cliente(), esperar=esperar).run()

    [pedido] = djen.pedidos
    assert pedido.quando.strftime("%H:%M") == "05:00"


@pytest.mark.parametrize("paginas_antes", [0, 1])
def test_busca_interrompida_e_retomada_quando_o_worker_sobe(djen, relogio, paginas_antes):
    escritorio = semeia_escritorio()
    semeia_usuario(escritorio)
    semeia_processo(escritorio)
    djen.publica("12345/CE", *(resultado(NUMERO) for _ in range(130)))
    # O SIGTERM do `docker compose stop` vira SystemExit no meio do pedido.
    djen.responde_com(*[None] * paginas_antes, SystemExit(0))
    with pytest.raises(SystemExit):
        Worker(djen.cliente(), esperar=relogio.esperar).run()
    [busca] = buscas()
    assert busca.status == StatusBusca.EM_ANDAMENTO

    def esperar(segundos):
        relogio.esperar(segundos)
        if segundos == PAUSA_ENTRE_CICLOS:  # fila vazia
            raise _Parou
    with pytest.raises(_Parou):
        Worker(djen.cliente(), esperar=esperar).run()

    [busca] = buscas()
    assert (busca.status, busca.tentativas) == (StatusBusca.CONCLUIDA, 2)
    assert len({p.djen_id for p in publicacoes()}) == len(publicacoes()) == 130


@pytest.mark.parametrize("valor, ligada", [
    (None, False), ("", False), ("false", False), ("0", False), ("true", True), ("TRUE", True),
])
def test_chave_que_liga_a_busca(monkeypatch, valor, ligada):
    from apps.api.src.services.djen import busca_ligada
    if valor is None:
        monkeypatch.delenv("DJEN_BUSCA_LIGADA", raising=False)
    else:
        monkeypatch.setenv("DJEN_BUSCA_LIGADA", valor)

    assert busca_ligada() is ligada


def test_worker_desligado_nao_busca_nem_cria_buscas(monkeypatch, relogio, caplog):
    from apps.api.src import worker as modulo
    monkeypatch.delenv("DJEN_BUSCA_LIGADA", raising=False)
    semeia_usuario(semeia_escritorio())

    def esperar(segundos):
        raise _Parou

    with pytest.raises(_Parou):
        modulo.main(esperar=esperar)

    assert buscas() == []
    assert "desligada" in caplog.text


def test_compose_tem_o_worker_desligado_depois_da_api():
    from pathlib import Path

    import yaml
    compose = yaml.safe_load((Path(__file__).resolve().parents[3] / "docker-compose.yml").read_text())
    worker, api = compose["services"]["worker"], compose["services"]["api"]

    assert worker["build"] == api["build"]
    assert worker["depends_on"]["api"] == {"condition": "service_healthy"}
    assert worker["environment"]["DJEN_BUSCA_LIGADA"] == "${DJEN_BUSCA_LIGADA:-false}"
    assert worker["environment"]["DATABASE_URL"] == api["environment"]["DATABASE_URL"]
