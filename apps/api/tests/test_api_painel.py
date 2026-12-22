"""`GET /painel`: os números do Dashboard do Escritório ativo
(spec dashboard-visao-do-escritorio, ticket 02).

Seam: o endpoint HTTP `GET /painel`, com o usuário simulado pelo override de
`current_user` e os dados semeados direto no banco.
"""
import json
from datetime import date
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.audit import LogsAcesso
from apps.api.src.models.processo import MovimentoProcessual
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
