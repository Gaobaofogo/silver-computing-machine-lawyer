"""`GET /publicacoes/busca`: o que a API diz da busca no DJEN (spec publicacoes-djen).

Seam: a rota HTTP com relógio falso. As buscas são feitas pelo worker de verdade contra
o DJEN de imitação, menos quando o worker é o que está parado.
"""
from datetime import datetime
from uuid import UUID

import httpx
import pytest
from sqlmodel import Session, delete, select

from apps.api.src.domain.calendario import FUSO
from apps.api.src.infra import database
from apps.api.src.models.audit import LogsAcesso
from apps.api.src.models.auth import OabSuplementar, Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, StatusBusca, TipoBusca
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.tests._djen import buscas, esvazia_fila, semeia_escritorio, semeia_usuario
from apps.api.tests._publicacoes import entra_como

FALHAS = [httpx.Response(500)] * 3  # as 3 tentativas de um pedido


@pytest.fixture(autouse=True)
def ligada(monkeypatch):
    monkeypatch.setenv("DJEN_BUSCA_LIGADA", "true")


@pytest.fixture
def escritorio(relogio):
    """Existe, como seus Vínculos, desde bem antes dos dias dos testes."""
    relogio.vai_para("2026-12-01 09:00")
    return semeia_escritorio()


def advogado(nome, *escritorios, **campos) -> UUID:
    user_id = semeia_usuario(*escritorios, **campos)
    with Session(database.engine) as s:
        s.get(User, user_id).nome = nome
        s.commit()
    return user_id


@pytest.fixture
def bruno(escritorio) -> UUID:
    """Assistente: vê o Escritório todo."""
    return advogado("Bruno", escritorio, oab=None, papel="assistente")


def status(user_id, escritorio_id):
    r = entra_como(user_id, escritorio_id).get("/publicacoes/busca")
    assert r.status_code == 200, r.text
    return r.json()["busca"]


def instante(quando: str) -> datetime:
    return datetime.fromisoformat(quando).replace(tzinfo=FUSO)


def em(iso: str) -> str:
    """Instante da resposta no horário de São Paulo, até o minuto."""
    return datetime.fromisoformat(iso).astimezone(FUSO).strftime("%Y-%m-%d %H:%M")


def busca_feita(alvo: str, quando: str, **campos) -> None:
    with Session(database.engine) as s:
        s.add(BuscaDjen(**{
            "tipo": TipoBusca.OAB, "alvo": alvo, "origem": OrigemBusca.AUTOMATICA,
            "status": StatusBusca.CONCLUIDA, "created_at": instante(quando),
            "iniciada_em": instante(quando), "terminada_em": instante(quando),
            "proxima_tentativa_em": instante(quando), **campos,
        }))
        s.commit()


# --- Em dia, buscando e atrasada, dos dois lados das 05:00 e das 08:00 -------------

@pytest.mark.parametrize("ultima, agora, estado", [
    ("2026-12-27 05:06", "2026-12-28 04:59", "em_dia"),
    ("2026-12-27 05:06", "2026-12-28 05:01", "em_dia"),
    ("2026-12-27 05:06", "2026-12-28 07:59", "em_dia"),
    ("2026-12-27 05:06", "2026-12-28 08:00", "atrasada"),
    ("2026-12-27 05:00", "2026-12-28 07:59", "em_dia"),
    ("2026-12-27 04:59", "2026-12-28 04:59", "atrasada"),
    ("2026-12-27 04:59", "2026-12-28 07:59", "atrasada"),
    ("2026-12-28 04:59", "2026-12-28 08:00", "atrasada"),
    ("2026-12-28 05:00", "2026-12-28 08:00", "em_dia"),
    ("2026-12-28 05:06", "2026-12-28 23:59", "em_dia"),
    ("2026-12-28 05:06", "2026-12-29 07:59", "em_dia"),
])
def test_a_ultima_busca_concluida_diz_se_esta_em_dia(relogio, escritorio, ultima, agora, estado):
    ana = advogado("Ana", escritorio)
    busca_feita("12345/CE", ultima)
    relogio.vai_para(agora)

    busca = status(ana, escritorio)

    assert busca["estado"] == estado
    if estado == "em_dia":
        assert (em(busca["atualizado_em"]), busca["desde"]) == (ultima, None)
    else:
        assert (busca["atualizado_em"], em(busca["desde"])) == (None, ultima)
    assert busca["advogados_afetados"] == []  # é a única OAB: não há o que distinguir


def test_worker_que_nunca_rodou_aparece_como_atrasada(relogio, escritorio):
    ana = advogado("Ana", escritorio)
    relogio.vai_para("2026-12-28 08:00")

    busca = status(ana, escritorio)

    assert busca["estado"] == "atrasada"
    assert em(busca["desde"]) == "2026-12-01 09:00"  # desde que a OAB devia ser buscada


@pytest.mark.parametrize("agora, estado", [
    ("2026-12-28 05:01", "buscando"), ("2026-12-28 07:59", "buscando"), ("2026-12-28 08:00", "atrasada"),
])
def test_busca_na_fila_so_e_buscando_ate_as_8(relogio, escritorio, agora, estado):
    ana = advogado("Ana", escritorio)
    busca_feita("12345/CE", "2026-12-27 05:06")
    busca_feita("12345/CE", "2026-12-28 05:00", status=StatusBusca.EM_ANDAMENTO, terminada_em=None)
    relogio.vai_para(agora)

    assert status(ana, escritorio)["estado"] == estado


def test_busca_que_falhou_espera_a_nova_tentativa_e_nao_mostra_o_erro(worker, djen, relogio, escritorio):
    ana = advogado("Ana", escritorio)
    busca_feita("12345/CE", "2026-12-27 05:06")
    relogio.vai_para("2026-12-28 05:00")
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)

    r = entra_como(ana, escritorio).get("/publicacoes/busca")

    assert r.json()["busca"]["estado"] == "buscando"
    assert em(r.json()["busca"]["atualizado_em"]) == "2026-12-27 05:06"
    assert "500" not in r.text
    relogio.avanca(30 * 60)
    esvazia_fila(worker)
    assert status(ana, escritorio)["estado"] == "em_dia"


def test_falha_substituida_por_busca_mais_nova_nao_conta_como_espera(relogio, escritorio):
    ana = advogado("Ana", escritorio)
    busca_feita("12345/CE", "2026-12-27 05:00", status=StatusBusca.FALHOU)
    busca_feita("12345/CE", "2026-12-28 05:00")
    relogio.vai_para("2026-12-28 09:00")

    assert status(ana, escritorio)["estado"] == "em_dia"


def test_busca_por_numero_de_processo_nao_conta(relogio, escritorio):
    ana = advogado("Ana", escritorio)
    busca_feita("12345/CE", "2026-12-28 05:06")
    busca_feita("00012345620265070001", "2026-12-28 08:30", tipo=TipoBusca.PROCESSO,
                status=StatusBusca.PENDENTE, escritorio_id=escritorio)
    relogio.vai_para("2026-12-28 09:00")

    assert status(ana, escritorio)["estado"] == "em_dia"


# --- Várias OABs --------------------------------------------------------------------

def test_a_hora_mostrada_e_a_mais_antiga_das_ultimas_buscas(relogio, escritorio, bruno):
    advogado("Ana", escritorio, oab="1/CE")
    advogado("Bia", escritorio, oab="2/CE")
    busca_feita("1/CE", "2026-12-28 05:02")
    busca_feita("2/CE", "2026-12-27 05:01")
    busca_feita("2/CE", "2026-12-28 05:09")
    busca_feita("1/CE", "2026-12-28 05:40", origem=OrigemBusca.BUSCAR_AGORA, escritorio_id=escritorio)
    relogio.vai_para("2026-12-28 09:00")

    assert em(status(bruno, escritorio)["atualizado_em"]) == "2026-12-28 05:09"


def test_quando_so_algumas_atrasam_diz_de_quem_sao(relogio, escritorio, bruno):
    advogado("Ana", escritorio, oab="1/CE")
    advogado("Caio", escritorio, oab="3/CE")
    advogado("Bia", escritorio, oab="2.000/CE")
    busca_feita("1/CE", "2026-12-28 05:02")
    busca_feita("2000/CE", "2026-12-27 05:02")
    busca_feita("3/CE", "2026-12-26 05:02")
    relogio.vai_para("2026-12-28 09:00")

    busca = status(bruno, escritorio)

    assert busca["estado"] == "atrasada"
    assert em(busca["desde"]) == "2026-12-26 05:02"
    assert busca["advogados_afetados"] == [{"nome": "Bia", "oab": "2000/CE"}, {"nome": "Caio", "oab": "3/CE"}]


def test_quando_todas_atrasam_nao_lista_ninguem(relogio, escritorio, bruno):
    advogado("Ana", escritorio, oab="1/CE")
    advogado("Bia", escritorio, oab="2/CE")
    relogio.vai_para("2026-12-28 09:00")

    assert status(bruno, escritorio)["advogados_afetados"] == []


def test_oab_ilegivel_e_apontada_sem_atrasar_as_outras(relogio, escritorio, bruno):
    advogado("Ana", escritorio)
    advogado("Rui", escritorio, oab="12x45/CE")
    busca_feita("12345/CE", "2026-12-28 05:06")
    relogio.vai_para("2026-12-28 09:00")

    busca = status(bruno, escritorio)

    assert busca["estado"] == "em_dia"
    assert busca["oabs_invalidas"] == [{"nome": "Rui", "oab": "12x45/CE"}]


# --- Quem vê o quê: a própria busca ou a do Escritório todo ----------------------------

@pytest.mark.parametrize("campos", [
    {"status": StatusBusca.CONCLUIDA, "quando": "2026-12-26 05:02"},  # atrasada
    {"status": StatusBusca.FALHOU, "quando": "2026-12-28 05:02"},
    {"status": StatusBusca.PENDENTE, "quando": "2026-12-28 05:02"},
    {"alvo": None, "oab": "x/CE"},  # inválida
])
def test_o_problema_do_colega_so_aparece_para_o_assistente(relogio, escritorio, bruno, campos):
    ana = advogado("Ana", escritorio, oab="1/CE")
    busca_feita("1/CE", "2026-12-28 05:06")
    relogio.vai_para("2026-12-28 09:00")
    antes = status(ana, escritorio)
    assert (antes["visao"], antes["estado"], em(antes["atualizado_em"])) == (
        "propria", "em_dia", "2026-12-28 05:06")
    relogio.vai_para("2026-12-01 09:00")
    advogado("Bia", escritorio, oab=campos.get("oab", "2/CE"))
    if "quando" in campos:
        busca_feita("2/CE", campos["quando"], status=campos["status"])
    relogio.vai_para("2026-12-28 09:00")

    assert status(ana, escritorio) == antes
    do_escritorio = status(bruno, escritorio)
    assert do_escritorio["visao"] == "escritorio"
    assert do_escritorio != {**antes, "visao": "escritorio"}


def test_o_advogado_ve_os_proprios_problemas_e_nao_o_nome_do_colega_com_a_mesma_oab(
        relogio, escritorio):
    ana = advogado("Ana", escritorio, oab="1/CE")
    rui = advogado("Rui", escritorio, oab="x/CE")
    advogado("Bia", escritorio, oab="1/CE")
    with Session(database.engine) as s:
        s.add(OabSuplementar(user_id=ana, numero="2", uf="RN"))
        s.add(OabSuplementar(user_id=ana, numero="y", uf="RN"))
        s.commit()
    busca_feita("1/CE", "2026-12-26 05:02")
    busca_feita("2/RN", "2026-12-28 05:02")
    relogio.vai_para("2026-12-28 09:00")

    busca = status(ana, escritorio)

    assert (busca["estado"], em(busca["desde"])) == ("atrasada", "2026-12-26 05:02")
    assert busca["advogados_afetados"] == [{"nome": "Ana", "oab": "1/CE"}]
    assert busca["oabs_invalidas"] == [{"nome": "Ana", "oab": "y/RN"}]
    busca = status(rui, escritorio)
    assert (busca["visao"], busca["estado"]) == ("propria", "sem_oab")
    assert busca["oabs_invalidas"] == [{"nome": "Rui", "oab": "x/CE"}]


def test_vinculo_novo_com_a_oab_de_um_colega_ja_esta_em_dia(relogio, escritorio):
    """A OAB já é buscada para o Escritório: o worker não faz outra busca por causa dele."""
    advogado("Bia", escritorio)
    busca_feita("12345/CE", "2026-12-28 05:06")
    relogio.vai_para("2026-12-28 10:00")
    ana = advogado("Ana", escritorio)
    relogio.vai_para("2026-12-28 13:30")

    assert status(ana, escritorio)["estado"] == "em_dia"


@pytest.mark.parametrize("papel_global", [Role.ADMIN, Role.ASSISTENTE, Role.ADVOGADO])
def test_o_vinculo_no_escritorio_ativo_decide_a_visao(relogio, escritorio, papel_global):
    outro = semeia_escritorio("Outro Teste")
    ana = advogado("Ana", escritorio, oab="1/CE", role=papel_global)
    with Session(database.engine) as s:
        s.add(VinculoEscritorio(user_id=ana, escritorio_id=outro, role="assistente"))
        s.commit()
    for onde in (escritorio, outro):
        advogado("Rui", onde, oab="x/CE")

    def ve(onde):
        r = entra_como(ana, onde, role=papel_global.value).get("/publicacoes/busca")
        return r.json()["busca"]["visao"], [o["nome"] for o in r.json()["busca"]["oabs_invalidas"]]

    assert ve(escritorio) == ("propria", [])
    assert ve(outro) == ("escritorio", ["Rui"])


# --- A hora de cada um -----------------------------------------------------------------

@pytest.mark.parametrize("hora, ultima, agora, estado", [
    ("05:00", "2026-12-27 05:06", "2026-12-28 07:59", "em_dia"),
    ("05:00", "2026-12-27 05:06", "2026-12-28 08:00", "atrasada"),
    ("18:00", "2026-12-27 18:06", "2026-12-28 08:00", "em_dia"),
    ("18:00", "2026-12-27 18:06", "2026-12-28 20:59", "em_dia"),
    ("18:00", "2026-12-27 18:06", "2026-12-28 21:00", "atrasada"),
    ("18:00", "2026-12-28 18:00", "2026-12-28 21:00", "em_dia"),
    ("23:50", "2026-12-27 23:56", "2026-12-29 02:49", "em_dia"),
    ("23:50", "2026-12-27 23:56", "2026-12-29 02:50", "atrasada"),
    ("23:50", "2026-12-29 00:10", "2026-12-29 02:50", "em_dia"),
])
def test_a_busca_tem_3_horas_a_partir_da_hora_de_quem_a_escolheu(
        relogio, escritorio, bruno, hora, ultima, agora, estado):
    ana = advogado("Ana", escritorio, hora=hora)
    busca_feita("12345/CE", ultima)
    relogio.vai_para(agora)

    assert status(ana, escritorio)["estado"] == estado
    assert status(bruno, escritorio)["estado"] == estado


@pytest.mark.parametrize("agora, atrasados", [
    ("2026-12-28 07:59", []), ("2026-12-28 08:00", ["Ana"]), ("2026-12-28 20:59", ["Ana"]),
])
def test_no_escritorio_cada_oab_e_julgada_pela_hora_do_dono(
        relogio, escritorio, bruno, agora, atrasados):
    advogado("Ana", escritorio, oab="1/CE")
    advogado("Bia", escritorio, oab="2/CE", hora="18:00")
    busca_feita("1/CE", "2026-12-27 05:06")
    busca_feita("2/CE", "2026-12-27 18:06")
    relogio.vai_para(agora)

    assert [a["nome"] for a in status(bruno, escritorio)["advogados_afetados"]] == atrasados


def test_dois_donos_da_mesma_oab_sao_julgados_cada_um_pela_sua_hora(relogio, escritorio, bruno):
    ana = advogado("Ana", escritorio)
    bia = advogado("Bia", escritorio, hora="18:00")
    busca_feita("12345/CE", "2026-12-28 05:06")
    relogio.vai_para("2026-12-28 21:00")

    assert status(ana, escritorio)["estado"] == "em_dia"
    assert status(bia, escritorio)["estado"] == "atrasada"
    assert [a["nome"] for a in status(bruno, escritorio)["advogados_afetados"]] == ["Bia"]


@pytest.mark.parametrize("ultima, estado", [
    ("2026-12-27 23:56", "em_dia"),  # o worker não faz outra por causa do Vínculo novo
    ("2026-12-26 23:56", "atrasada"),  # a do colega já estava atrasada
])
def test_vinculo_novo_com_a_oab_de_um_colega_e_julgado_pela_hora_dele(
        relogio, escritorio, ultima, estado):
    advogado("Bia", escritorio, hora="23:50")
    busca_feita("12345/CE", ultima)
    relogio.vai_para("2026-12-28 10:00")
    ana = advogado("Ana", escritorio)  # as 05:00 de hoje vieram antes do Vínculo dela
    relogio.vai_para("2026-12-28 13:30")

    assert status(ana, escritorio)["estado"] == estado


# --- Sem OAB e desligada -------------------------------------------------------------

@pytest.mark.parametrize("agora", ["2026-12-28 04:59", "2026-12-28 07:59", "2026-12-28 08:00"])
def test_sem_oab_valida_de_advogado_ativo(relogio, escritorio, agora):
    bia = advogado("Bia", escritorio, oab="1/CE", papel="assistente")
    advogado("Caio", escritorio, oab="2/CE", ativo=False)
    advogado("Rui", escritorio, oab="sem número/CE")
    advogado("Zoe", escritorio, oab=None)
    relogio.vai_para(agora)

    busca = status(bia, escritorio)

    assert busca["estado"] == "sem_oab"
    assert busca["oabs_invalidas"] == [{"nome": "Rui", "oab": "sem número/CE"}]


@pytest.mark.parametrize("agora", ["2026-12-28 04:59", "2026-12-28 07:59", "2026-12-28 08:00"])
def test_desligada_nesta_instalacao(monkeypatch, relogio, escritorio, agora):
    monkeypatch.delenv("DJEN_BUSCA_LIGADA")
    ana = advogado("Ana", escritorio)
    busca_feita("12345/CE", "2026-12-28 05:06")
    relogio.vai_para(agora)

    busca = status(ana, escritorio)

    assert (busca["visao"], busca["estado"], busca["atualizado_em"]) == ("propria", "desligada", None)


# --- OAB nova: 3 horas para a primeira busca ------------------------------------------

@pytest.mark.parametrize("agora, estado", [
    ("2026-12-28 10:00", "buscando"), ("2026-12-28 12:59", "buscando"), ("2026-12-28 13:00", "atrasada"),
])
def test_vinculo_novo_tem_3_horas(relogio, escritorio, bruno, agora, estado):
    advogado("Ana", escritorio, oab="1/CE")
    busca_feita("1/CE", "2026-12-28 05:06")
    relogio.vai_para("2026-12-28 10:00")
    advogado("Bia", escritorio, oab="2/CE")
    relogio.vai_para(agora)

    busca = status(bruno, escritorio)

    assert busca["estado"] == estado
    assert [a["nome"] for a in busca["advogados_afetados"]] == (["Bia"] if estado == "atrasada" else [])


@pytest.mark.parametrize("agora, estado", [
    ("2026-12-28 01:30", "buscando"), ("2026-12-28 04:29", "buscando"), ("2026-12-28 04:30", "atrasada"),
])
def test_vinculo_da_madrugada_tambem_tem_3_horas(relogio, escritorio, agora, estado):
    relogio.vai_para("2026-12-28 01:30")
    ana = advogado("Ana", escritorio)
    relogio.vai_para(agora)

    assert status(ana, escritorio)["estado"] == estado


def test_oab_trocada_conta_as_3_horas_da_busca_pedida(relogio, escritorio):
    """`PUT /users/{id}/oabs` pede a busca em nome do Escritório; o Vínculo é antigo."""
    ana = advogado("Ana", escritorio)
    busca_feita("12345/CE", "2026-12-28 10:00", origem=OrigemBusca.OAB_NOVA, escritorio_id=escritorio,
                status=StatusBusca.PENDENTE, iniciada_em=None, terminada_em=None)

    relogio.vai_para("2026-12-28 12:59")
    assert status(ana, escritorio)["estado"] == "buscando"
    relogio.vai_para("2026-12-28 13:00")
    assert status(ana, escritorio)["estado"] == "atrasada"


# --- Isolamento -----------------------------------------------------------------------

def test_nada_do_outro_escritorio_aparece(relogio, escritorio, bruno):
    outro = semeia_escritorio("Outro Teste")
    ana = advogado("Ana", escritorio)
    advogado("Bia", outro)  # a mesma OAB
    advogado("Caio", outro, oab="9/CE")
    advogado("Rui", outro, oab="x/CE")
    busca_feita("12345/CE", "2026-12-28 05:06")
    # Pedidas pelo outro Escritório, uma pronta e uma na fila.
    pedida = {"origem": OrigemBusca.BUSCAR_AGORA, "escritorio_id": outro}
    busca_feita("12345/CE", "2026-12-28 14:32", **pedida)
    busca_feita("12345/CE", "2026-12-28 15:00", status=StatusBusca.PENDENTE, **pedida)
    relogio.vai_para("2026-12-28 15:01")

    for quem in (ana, bruno):
        busca = status(quem, escritorio)
        assert (busca["estado"], em(busca["atualizado_em"])) == ("em_dia", "2026-12-28 05:06")
        assert (busca["advogados_afetados"], busca["oabs_invalidas"]) == ([], [])
        assert busca["busca_em_curso"] is False


@pytest.mark.parametrize("respostas_do_outro", [[], FALHAS])
def test_a_hora_escolhida_no_outro_escritorio_nao_aparece(
        worker, djen, relogio, escritorio, bruno, respostas_do_outro):
    outro = semeia_escritorio("Outro Teste")
    ana = advogado("Ana", escritorio)
    bia = advogado("Bia", outro, hora="14:00")  # a mesma OAB
    relogio.vai_para("2026-12-28 05:00")
    esvazia_fila(worker)
    antes = [status(quem, escritorio) for quem in (ana, bruno)]
    assert [busca["estado"] for busca in antes] == ["em_dia"] * 2

    relogio.vai_para("2026-12-28 14:00")
    djen.responde_com(*respostas_do_outro)
    esvazia_fila(worker)

    assert len(buscas()) == 2
    assert [status(quem, escritorio) for quem in (ana, bruno)] == antes
    assert status(bia, outro)["falhou"] is bool(respostas_do_outro)
    if not respostas_do_outro:
        assert em(status(bia, outro)["atualizado_em"]) == "2026-12-28 14:00"
    relogio.vai_para("2026-12-29 05:00")
    esvazia_fila(worker)
    assert em(status(ana, escritorio)["atualizado_em"]) == "2026-12-29 05:00"


def test_a_busca_da_hora_do_outro_escritorio_na_fila_nao_aparece(relogio, escritorio):
    ana = advogado("Ana", escritorio)
    advogado("Bia", semeia_escritorio("Outro Teste"), hora="14:00")
    busca_feita("12345/CE", "2026-12-28 05:06")
    busca_feita("12345/CE", "2026-12-28 14:00", status=StatusBusca.PENDENTE,
                iniciada_em=None, terminada_em=None)
    relogio.vai_para("2026-12-28 14:01")

    busca = status(ana, escritorio)
    assert (busca["estado"], busca["busca_em_curso"]) == ("em_dia", False)


def test_a_hora_do_outro_escritorio_nao_atrasa_nem_adianta_o_aviso(relogio, escritorio):
    ana = advogado("Ana", escritorio, hora="18:00")
    advogado("Bia", semeia_escritorio("Outro Teste"))
    busca_feita("12345/CE", "2026-12-27 18:06")
    busca_feita("12345/CE", "2026-12-28 05:06")
    relogio.vai_para("2026-12-28 20:59")
    assert em(status(ana, escritorio)["atualizado_em"]) == "2026-12-27 18:06"
    relogio.vai_para("2026-12-28 21:00")
    assert em(status(ana, escritorio)["desde"]) == "2026-12-27 18:06"


def test_dois_donos_com_horas_diferentes_nao_veem_a_do_outro_escritorio(
        worker, relogio, escritorio, bruno):
    ana = advogado("Ana", escritorio)
    bia = advogado("Bia", escritorio, hora="18:00")
    advogado("Caio", semeia_escritorio("Outro Teste"), hora="14:00")  # a mesma OAB
    vistos = []
    for hora in ("2026-12-28 05:00", "2026-12-28 14:00", "2026-12-28 18:00", "2026-12-28 21:00"):
        relogio.vai_para(hora)
        esvazia_fila(worker)
        do_momento = [status(quem, escritorio) for quem in (ana, bia, bruno)]
        assert {busca["estado"] for busca in do_momento} == {"em_dia"}
        [visto] = {em(busca["atualizado_em"]) for busca in do_momento}
        vistos.append(visto)

    assert len(buscas()) == 3
    assert vistos == ["2026-12-28 05:00", "2026-12-28 05:00", "2026-12-28 18:00", "2026-12-28 18:00"]


def test_a_busca_do_outro_escritorio_conta_quando_substitui_a_que_falhou(
        worker, djen, relogio, escritorio):
    """A que falhou não roda mais: sem contar a outra, o aviso de atraso seria falso."""
    ana = advogado("Ana", escritorio)
    advogado("Bia", semeia_escritorio("Outro Teste"), hora="05:20")
    relogio.vai_para("2026-12-28 05:00")
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)
    assert status(ana, escritorio)["falhou"] is True
    relogio.vai_para("2026-12-28 05:20")
    esvazia_fila(worker)
    relogio.vai_para("2026-12-28 09:00")

    busca = status(ana, escritorio)
    assert (busca["estado"], em(busca["atualizado_em"])) == ("em_dia", "2026-12-28 05:20")


def test_oab_ja_buscada_por_outro_escritorio_e_buscada_de_novo_para_o_vinculo_novo(
        worker, djen, relogio, escritorio):
    """A busca das 05:00 não comparou com os Processos de quem ainda não tinha a OAB."""
    advogado("Bia", semeia_escritorio("Outro Teste"))
    relogio.vai_para("2026-12-28 05:00")
    esvazia_fila(worker)
    relogio.vai_para("2026-12-28 10:00")
    ana = advogado("Ana", escritorio)

    assert status(ana, escritorio) == {
        "visao": "propria", "estado": "buscando", "atualizado_em": None, "desde": None,
        "advogados_afetados": [], "oabs_invalidas": [],
        "busca_em_curso": False, "falhou": False, "buscar_agora_em": None,
        "hora_busca": "05:00", "proxima_busca_em": "2026-12-29T05:00:00-03:00",
            "busca_extra_em": None,
    }
    esvazia_fila(worker)

    busca = status(ana, escritorio)
    assert (busca["estado"], em(busca["atualizado_em"])) == ("em_dia", "2026-12-28 10:00")
    assert djen.oabs_buscadas == ["12345/CE", "12345/CE"]


def test_pedido_de_outro_escritorio_nao_cancela_a_nova_tentativa_da_automatica(
        worker, djen, relogio, escritorio):
    outro = semeia_escritorio("Outro Teste")
    ana = advogado("Ana", escritorio)
    advogado("Bia", outro)
    relogio.vai_para("2026-12-28 05:00")
    djen.responde_com(*FALHAS)
    esvazia_fila(worker)
    busca_feita("12345/CE", "2026-12-28 05:10", origem=OrigemBusca.BUSCAR_AGORA, escritorio_id=outro)
    relogio.vai_para("2026-12-28 05:40")
    esvazia_fila(worker)

    assert [b.status for b in buscas()] == [StatusBusca.CONCLUIDA] * 2
    assert em(status(ana, escritorio)["atualizado_em"]) == "2026-12-28 05:40"


def test_vinculo_de_escritorio_excluido_nao_conta(relogio, escritorio):
    excluido = semeia_escritorio("Excluído Teste")
    ana = advogado("Ana", excluido)
    with Session(database.engine) as s:
        s.exec(delete(Escritorio).where(Escritorio.escritorio_id == excluido))
        s.commit()
    relogio.vai_para("2026-12-28 09:00")

    assert status(ana, excluido)["estado"] == "sem_oab"


# --- Acesso ---------------------------------------------------------------------------

def test_sem_vinculo_403_e_assistente_ve(relogio, escritorio):
    bia = advogado("Bia", escritorio, papel="assistente")
    r = entra_como(bia, None).get("/publicacoes/busca")
    assert (r.status_code, r.json()["detail"]) == (403, "sem vínculo com o escritório")
    assert entra_como(bia, escritorio, role="assistente").get("/publicacoes/busca").status_code == 200


def test_consulta_entra_no_log_de_acesso(relogio, escritorio):
    status(advogado("Ana", escritorio), escritorio)
    with Session(database.engine) as s:
        assert [log.path for log in s.exec(select(LogsAcesso)).all()] == ["/publicacoes/busca"]


def test_compose_passa_a_mesma_chave_para_a_api_e_o_worker():
    from pathlib import Path

    import yaml

    servicos = yaml.safe_load(
        (Path(__file__).parents[3] / "docker-compose.yml").read_text())["services"]
    chaves = {servicos[nome]["environment"].get("DJEN_BUSCA_LIGADA") for nome in ("api", "worker")}
    assert chaves == {"${DJEN_BUSCA_LIGADA:-false}"}
