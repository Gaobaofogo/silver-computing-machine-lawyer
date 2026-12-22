"""`GET /painel`: os números do Dashboard do Escritório ativo
(spec dashboard-visao-do-escritorio, tickets 02 a 05).

Seam: o endpoint HTTP `GET /painel`, com o usuário simulado pelo override de
`current_user` e os dados semeados direto no banco.
"""
import json
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from apps.api.src.auth.dependencies import current_user
from apps.api.src.domain import calendario
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.audit import LogsAcesso
from apps.api.src.models.processo import MovimentoProcessual, Processo
from apps.api.tests.test_api_processos_filtro_nome import (
    ADVOGADO_A,
    ESCRITORIO_A,
    ESCRITORIO_B,
    _login_como,
    _seed_cliente,
    _seed_escritorio,
    _seed_reclamado,
    _seed_usuario,
)
from apps.api.tests.test_api_processos_filtro_status_e_sem_numero import _seed_processo

ZEROS_POR_STATUS = {"Cadastrado": 0, "Em Andamento": 0, "Concluido": 0, "Arquivado": 0}

HOJE = date(2026, 12, 22)


@pytest.fixture(autouse=True)
def hoje_fixo(monkeypatch):
    """"Hoje" (America/Sao_Paulo) congelado para as fronteiras serem determinísticas."""
    monkeypatch.setattr(calendario, "hoje", lambda: HOJE)


@pytest.fixture
def client():
    _seed_escritorio(ESCRITORIO_A, "Diniz Macedo Advogados")
    _seed_escritorio(ESCRITORIO_B, "Outro Escritório")
    _seed_usuario(ADVOGADO_A, ESCRITORIO_A)
    _login_como(ADVOGADO_A, ESCRITORIO_A)
    yield TestClient(app)
    app.dependency_overrides.pop(current_user, None)


@pytest.fixture
def partes():
    return _seed_cliente("Maria da Silva"), _seed_reclamado(razao="ALFA LTDA")


def _seed_movimento(processo_id, dia=date(2026, 12, 1)):
    with Session(database.engine) as s:
        s.add(MovimentoProcessual(
            processo_id=UUID(processo_id), data_movimento=dia, tipo="Despacho",
        ))
        s.commit()


def _painel(client):
    r = client.get("/painel")
    assert r.status_code == 200, r.text
    return r.json()


def test_escritorio_vazio_tem_totais_e_contagens_zerados(client):
    body = _painel(client)

    assert body["status"] == "ok"
    assert body["totais"] == {"processos": 0, "clientes": 0, "reclamados": 0, "movimentos": 0}
    assert body["por_status"] == ZEROS_POR_STATUS
    assert body["sem_numero"] == 0


def test_totais_contam_processos_partes_e_movimentos(client, partes):
    cid, rid = partes
    _seed_reclamado(razao="BETA SA")
    p1 = _seed_processo(cid, rid)
    p2 = _seed_processo(cid, rid)
    _seed_movimento(p1)
    _seed_movimento(p1)
    _seed_movimento(p2)

    assert _painel(client)["totais"] == {
        "processos": 2, "clientes": 1, "reclamados": 2, "movimentos": 3,
    }


def test_por_status_traz_as_quatro_chaves_com_zeros(client, partes):
    cid, rid = partes
    _seed_processo(cid, rid, status="Em Andamento")
    _seed_processo(cid, rid, status="Em Andamento")
    _seed_processo(cid, rid, status="Arquivado")

    assert _painel(client)["por_status"] == {
        "Cadastrado": 0, "Em Andamento": 2, "Concluido": 0, "Arquivado": 1,
    }


def test_sem_numero_conta_nulo_vazio_e_em_branco_em_todos_os_status(client, partes):
    cid, rid = partes
    _seed_processo(cid, rid, numero=None)
    _seed_processo(cid, rid, numero="", status="Concluido")
    _seed_processo(cid, rid, numero="   ", status="Arquivado")
    _seed_processo(cid, rid, numero="0000001-23.2026.5.21.0001")

    assert _painel(client)["sem_numero"] == 3


def test_nunca_conta_dados_de_outro_escritorio(client, partes):
    cid_b = _seed_cliente("Fulano", ESCRITORIO_B)
    rid_b = _seed_reclamado(ESCRITORIO_B, razao="BETA SA")
    pid_b = _seed_processo(cid_b, rid_b, ESCRITORIO_B, numero=None, status="Concluido")
    _seed_movimento(pid_b)

    body = _painel(client)

    assert body["totais"] == {"processos": 0, "clientes": 1, "reclamados": 1, "movimentos": 0}
    assert body["por_status"] == ZEROS_POR_STATUS
    assert body["sem_numero"] == 0


@pytest.mark.parametrize("role", ["advogado", "admin"])
def test_sem_escritorio_ativo_devolve_403(client, role):
    _login_como(ADVOGADO_A, None, role=role)

    assert client.get("/painel").status_code == 403


def test_cada_chamada_grava_uma_linha_em_logs_acesso(client):
    _painel(client)
    _painel(client)

    with Session(database.engine) as s:
        paths = [log.path for log in s.exec(select(LogsAcesso))]
    assert paths.count("/painel") == 2


def test_resposta_nao_traz_cpf_cnpj_nem_observacao(client, partes):
    cid, rid = partes
    _seed_processo(cid, rid)
    _seed_reclamado(tipo="pf", nome="João Pessoa")

    dump = json.dumps(_painel(client))

    for proibido in ("52998224725", "529.982.247-25", "83693366001273",
                     "83.693.366/0001-73", "cpf", "cnpj", "observacao"):
        assert proibido not in dump


# --- Processos parados (ticket 03) -------------------------------------------

def _dias_atras(n):
    return HOJE - timedelta(days=n)


def _seed_processo_criado_em(cliente_id, reclamado_id, dia, **kwargs):
    """Processo cadastrado (`created_at`) ao meio-dia UTC de `dia`."""
    pid = _seed_processo(cliente_id, reclamado_id, **kwargs)
    with Session(database.engine) as s:
        row = s.get(Processo, UUID(pid))
        row.created_at = datetime(dia.year, dia.month, dia.day, 12, tzinfo=timezone.utc)
        s.add(row)
        s.commit()
    return pid


def _parados(client):
    return _painel(client)["parados"]


def test_parado_a_partir_de_30_dias_desde_a_ultima_movimentacao(client, partes):
    cid, rid = partes
    p29 = _seed_processo_criado_em(cid, rid, _dias_atras(400))
    _seed_movimento(p29, _dias_atras(29))
    p30 = _seed_processo_criado_em(cid, rid, _dias_atras(400), numero=None,
                                   status="Em Andamento")
    _seed_movimento(p30, _dias_atras(100))
    _seed_movimento(p30, _dias_atras(30))

    parados = _parados(client)

    assert parados["dias"] == 30
    assert parados["total"] == 1
    assert parados["processos"] == [{
        "processo_id": p30, "numero_processo": None, "status": "Em Andamento",
        "nome_cliente": "Maria da Silva", "nome_reclamado": "ALFA LTDA",
        "ultima_movimentacao": "2026-11-22", "referencia": "2026-11-22",
        "dias_parado": 30,
    }]


def test_sem_movimentacao_conta_desde_o_cadastro(client, partes):
    cid, rid = partes
    _seed_processo_criado_em(cid, rid, _dias_atras(29))
    p30 = _seed_processo_criado_em(cid, rid, _dias_atras(30))

    parados = _parados(client)

    assert parados["total"] == 1
    [linha] = parados["processos"]
    assert linha["processo_id"] == p30
    assert linha["ultima_movimentacao"] is None
    assert linha["referencia"] == "2026-11-22"
    assert linha["dias_parado"] == 30


def test_cadastro_a_noite_conta_pelo_dia_em_sao_paulo(client, partes):
    """23:30 em São Paulo já é o dia seguinte em UTC: a referência é o dia local."""
    cid, rid = partes
    pid = _seed_processo(cid, rid)
    dia = _dias_atras(30)
    with Session(database.engine) as s:
        row = s.get(Processo, UUID(pid))
        row.created_at = datetime(
            dia.year, dia.month, dia.day, 23, 30, tzinfo=calendario.FUSO,
        ).astimezone(timezone.utc)
        s.add(row)
        s.commit()

    parados = _parados(client)

    assert parados["total"] == 1
    [linha] = parados["processos"]
    assert linha["referencia"] == dia.isoformat()
    assert linha["dias_parado"] == 30


def test_cadastro_as_23h30_utc_e_do_mesmo_dia_em_sao_paulo(client, partes):
    cid, rid = partes
    pid = _seed_processo(cid, rid)
    dia = _dias_atras(30)
    with Session(database.engine) as s:
        row = s.get(Processo, UUID(pid))
        row.created_at = datetime(dia.year, dia.month, dia.day, 23, 30, tzinfo=timezone.utc)
        s.add(row)
        s.commit()

    [linha] = _parados(client)["processos"]
    assert linha["referencia"] == dia.isoformat()


def test_movimentacao_recente_tira_processo_antigo_da_lista(client, partes):
    cid, rid = partes
    pid = _seed_processo_criado_em(cid, rid, _dias_atras(400))
    _seed_movimento(pid, _dias_atras(5))

    assert _parados(client) == {"dias": 30, "total": 0, "processos": []}


@pytest.mark.parametrize("status", ["Concluido", "Arquivado"])
def test_concluidos_e_arquivados_nunca_estao_parados(client, partes, status):
    cid, rid = partes
    _seed_processo_criado_em(cid, rid, _dias_atras(400), status=status)

    assert _parados(client)["total"] == 0


def test_ordem_do_mais_parado_e_no_maximo_10_linhas_com_total_completo(client, partes):
    cid, rid = partes
    dias = [45, 300, 31, 120, 60, 90, 200, 35, 150, 40, 100, 250]
    for n in dias:
        _seed_processo_criado_em(cid, rid, _dias_atras(n))

    parados = _parados(client)

    assert parados["total"] == 12
    assert [p["dias_parado"] for p in parados["processos"]] == [
        300, 250, 200, 150, 120, 100, 90, 60, 45, 40,
    ]


def test_empate_na_referencia_desempata_por_processo_id(client, partes):
    cid, rid = partes
    ids = [_seed_processo_criado_em(cid, rid, _dias_atras(50)) for _ in range(3)]

    assert [p["processo_id"] for p in _parados(client)["processos"]] == sorted(ids)


def test_parados_ignora_processos_e_movimentacoes_de_outro_escritorio(client, partes):
    cid_b = _seed_cliente("Fulano", ESCRITORIO_B)
    rid_b = _seed_reclamado(ESCRITORIO_B, razao="BETA SA")
    _seed_processo_criado_em(cid_b, rid_b, _dias_atras(400), escritorio_id=ESCRITORIO_B)

    assert _parados(client)["total"] == 0


def test_parte_de_outro_escritorio_aparece_sem_nome(client, partes):
    cid, _ = partes
    rid_b = _seed_reclamado(ESCRITORIO_B, razao="BETA SA")
    _seed_processo_criado_em(cid, rid_b, _dias_atras(40))

    [linha] = _parados(client)["processos"]
    assert (linha["nome_cliente"], linha["nome_reclamado"]) == ("Maria da Silva", "")


# --- Últimas movimentações (ticket 04) ---------------------------------------

def _seed_movimento_completo(processo_id, dia, tipo="Despacho", criado_em=None,
                             status_anterior=None, status_novo=None):
    with Session(database.engine) as s:
        mov = MovimentoProcessual(
            processo_id=UUID(processo_id), data_movimento=dia, tipo=tipo,
            status_anterior=status_anterior, status_novo=status_novo,
        )
        if criado_em is not None:
            mov.created_at = criado_em
        s.add(mov)
        s.commit()
        return str(mov.movimento_id)


def test_ultimas_movimentacoes_vazia_sem_movimentacoes(client):
    assert _painel(client)["ultimas_movimentacoes"] == []


def test_ultima_movimentacao_traz_os_campos_do_contrato(client, partes):
    cid, rid = partes
    pid = _seed_processo(cid, rid, numero="0000001-23.2026.5.21.0001")
    mid = _seed_movimento_completo(
        pid, date(2026, 12, 20), tipo="Audiência",
        status_anterior="Cadastrado", status_novo="Em Andamento",
    )

    assert _painel(client)["ultimas_movimentacoes"] == [{
        "movimento_id": mid,
        "processo_id": pid,
        "numero_processo": "0000001-23.2026.5.21.0001",
        "data_movimento": "2026-12-20",
        "tipo": "Audiência",
        "status_anterior": "Cadastrado",
        "status_novo": "Em Andamento",
    }]


def test_ultimas_movimentacoes_sem_numero_e_sem_mudanca_de_status(client, partes):
    cid, rid = partes
    pid = _seed_processo(cid, rid, numero=None)
    _seed_movimento_completo(pid, date(2026, 12, 20))

    [item] = _painel(client)["ultimas_movimentacoes"]
    assert (item["numero_processo"], item["status_anterior"], item["status_novo"]) == (
        None, None, None,
    )


def test_ultimas_movimentacoes_mais_recentes_primeiro_no_maximo_10(client, partes):
    cid, rid = partes
    pid = _seed_processo(cid, rid)
    for dia in range(1, 13):
        _seed_movimento_completo(pid, date(2026, 12, dia), tipo=f"Dia {dia}")

    tipos = [m["tipo"] for m in _painel(client)["ultimas_movimentacoes"]]
    assert tipos == [f"Dia {dia}" for dia in range(12, 2, -1)]


def test_mesma_data_desempata_pelo_cadastro_mais_recente(client, partes):
    cid, rid = partes
    pid = _seed_processo(cid, rid)
    dia = date(2026, 12, 20)
    _seed_movimento_completo(pid, dia, tipo="Primeiro",
                             criado_em=datetime(2026, 12, 20, 9, tzinfo=timezone.utc))
    _seed_movimento_completo(pid, dia, tipo="Terceiro",
                             criado_em=datetime(2026, 12, 20, 15, tzinfo=timezone.utc))
    _seed_movimento_completo(pid, dia, tipo="Segundo",
                             criado_em=datetime(2026, 12, 20, 12, tzinfo=timezone.utc))

    tipos = [m["tipo"] for m in _painel(client)["ultimas_movimentacoes"]]
    assert tipos == ["Terceiro", "Segundo", "Primeiro"]


def test_ultimas_movimentacoes_ignora_outro_escritorio(client, partes):
    cid, rid = partes
    pid = _seed_processo(cid, rid)
    _seed_movimento_completo(pid, date(2026, 12, 1), tipo="Nosso")
    cid_b = _seed_cliente("Fulano", ESCRITORIO_B)
    rid_b = _seed_reclamado(ESCRITORIO_B, razao="BETA SA")
    pid_b = _seed_processo(cid_b, rid_b, ESCRITORIO_B)
    _seed_movimento_completo(pid_b, date(2026, 12, 20), tipo="Deles")

    tipos = [m["tipo"] for m in _painel(client)["ultimas_movimentacoes"]]
    assert tipos == ["Nosso"]


# --- Valor total em causa (ticket 05) ----------------------------------------

def _seed_processo_valendo(cliente_id, reclamado_id, valor, **kwargs):
    pid = _seed_processo(cliente_id, reclamado_id, **kwargs)
    with Session(database.engine) as s:
        row = s.get(Processo, UUID(pid))
        row.valor_causa = Decimal(valor)
        s.add(row)
        s.commit()
    return pid


def test_valor_ativo_zero_sem_processos_ativos(client):
    assert _painel(client)["valor_ativo"] == "0.00"


@pytest.mark.parametrize("role", ["advogado", "admin"])
def test_valor_ativo_soma_so_os_ativos_do_escritorio(client, partes, role):
    _login_como(ADVOGADO_A, ESCRITORIO_A, role=role)
    cid, rid = partes
    _seed_processo_valendo(cid, rid, "1500.50", status="Cadastrado")
    _seed_processo_valendo(cid, rid, "2499.75", status="Em Andamento")
    _seed_processo_valendo(cid, rid, "9000.00", status="Concluido")
    _seed_processo_valendo(cid, rid, "8000.00", status="Arquivado")
    cid_b = _seed_cliente("Fulano", ESCRITORIO_B)
    rid_b = _seed_reclamado(ESCRITORIO_B, razao="BETA SA")
    _seed_processo_valendo(cid_b, rid_b, "7000.00", escritorio_id=ESCRITORIO_B)

    assert _painel(client)["valor_ativo"] == "4000.25"


def test_assistente_nao_recebe_valor_ativo(client, partes):
    _login_como(ADVOGADO_A, ESCRITORIO_A, role="assistente")
    cid, rid = partes
    _seed_processo_valendo(cid, rid, "1500.50")

    body = _painel(client)

    assert "valor_ativo" not in body
    assert "1500.50" not in json.dumps(body)


# --- Processos ativos por Área (ticket 06) ------------------------------------

AREAS_EM_ORDEM = ["Trabalhista", "Civel", "Previdenciario", "Tributario", "Penal"]


def test_por_area_traz_as_cinco_areas_em_ordem_com_zeros(client):
    assert _painel(client)["por_area"] == [
        {"area": area, "total": 0} for area in AREAS_EM_ORDEM
    ]


def test_por_area_conta_so_processos_ativos_do_escritorio(client, partes):
    cid, rid = partes
    _seed_processo(cid, rid, area="Trabalhista", status="Cadastrado")
    _seed_processo(cid, rid, area="Trabalhista", status="Em Andamento")
    _seed_processo(cid, rid, area="Trabalhista", status="Concluido")
    _seed_processo(cid, rid, area="Penal", status="Em Andamento")
    _seed_processo(cid, rid, area="Civel", status="Arquivado")
    cid_b = _seed_cliente("Fulano", ESCRITORIO_B)
    rid_b = _seed_reclamado(ESCRITORIO_B, razao="BETA SA")
    _seed_processo(cid_b, rid_b, ESCRITORIO_B, area="Previdenciario")

    assert _painel(client)["por_area"] == [
        {"area": "Trabalhista", "total": 2},
        {"area": "Civel", "total": 0},
        {"area": "Previdenciario", "total": 0},
        {"area": "Tributario", "total": 0},
        {"area": "Penal", "total": 1},
    ]


MESES_ATE_DEZ_2026 = [
    "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06",
    "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12",
]


def test_novos_por_mes_traz_12_meses_terminando_no_atual_com_zeros(client):
    assert _painel(client)["novos_por_mes"] == [
        {"mes": mes, "total": 0} for mes in MESES_ATE_DEZ_2026
    ]


def test_novos_por_mes_conta_pela_data_de_autuacao_so_na_janela_e_no_escritorio(
    client, partes,
):
    cid, rid = partes
    _seed_processo(cid, rid, data_autua=date(2026, 1, 1))     # primeiro dia da janela
    _seed_processo(cid, rid, data_autua=date(2026, 3, 31))
    _seed_processo(cid, rid, data_autua=date(2026, 3, 1), status="Arquivado")
    _seed_processo(cid, rid, data_autua=date(2026, 12, 22))   # hoje
    _seed_processo(cid, rid, data_autua=date(2026, 12, 31))   # ainda no mês atual
    _seed_processo(cid, rid, data_autua=date(2025, 12, 31))   # fora da janela
    _seed_processo(cid, rid, data_autua=date(2027, 1, 1))     # fora da janela
    _seed_processo(cid, rid, data_autua=None)                 # sem data de autuação
    cid_b = _seed_cliente("Fulano", ESCRITORIO_B)
    rid_b = _seed_reclamado(ESCRITORIO_B, razao="BETA SA")
    _seed_processo(cid_b, rid_b, ESCRITORIO_B, data_autua=date(2026, 12, 1))

    totais = {m["mes"]: m["total"] for m in _painel(client)["novos_por_mes"]}

    assert list(totais) == MESES_ATE_DEZ_2026
    assert totais["2026-01"] == 1
    assert totais["2026-03"] == 2
    assert totais["2026-12"] == 2
    assert sum(totais.values()) == 5


def test_novos_por_mes_janela_atravessa_o_ano(client, partes, monkeypatch):
    monkeypatch.setattr(calendario, "hoje", lambda: date(2027, 2, 28))
    cid, rid = partes
    _seed_processo(cid, rid, data_autua=date(2026, 3, 1))
    _seed_processo(cid, rid, data_autua=date(2026, 2, 28))   # fora da janela

    meses = _painel(client)["novos_por_mes"]

    assert [m["mes"] for m in meses] == [
        "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08",
        "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02",
    ]
    assert meses[0]["total"] == 1
    assert sum(m["total"] for m in meses) == 1
