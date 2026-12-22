"""Filtros `status` e `sem_numero` em `GET /processos`
(spec dashboard-visao-do-escritorio, ticket 01).

Seam: o endpoint HTTP `GET /processos`, com o usuário simulado pelo override de
`current_user` e os Processos semeados direto no banco.
"""
from datetime import date, timedelta
from decimal import Decimal
from itertools import count
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.processo import Processo
from apps.api.tests.test_api_processos_filtro_nome import (
    _T0,
    ADVOGADO_A,
    ESCRITORIO_A,
    ESCRITORIO_B,
    _ids,
    _login_como,
    _seed_cliente,
    _seed_escritorio,
    _seed_reclamado,
    _seed_usuario,
)

_seq = count()
_SEM = object()


def _seed_processo(cliente_id, reclamado_id, escritorio_id=ESCRITORIO_A, *,
                   status="Cadastrado", numero=_SEM, area="Trabalhista", data_autua=None):
    """Processo semeado; cada novo é mais recente que o anterior."""
    with Session(database.engine) as s:
        row = Processo(
            id_cliente=UUID(cliente_id), id_escritorio=UUID(escritorio_id),
            id_reclamado=UUID(reclamado_id),
            numero_processo=f"N-{next(_seq)}" if numero is _SEM else numero,
            valor_causa=Decimal("1000.00"), id_area=area, id_rito="Ordinario",
            data_autua=data_autua, status=status,
        )
        row.created_at = _T0 + timedelta(minutes=next(_seq))
        s.add(row)
        s.commit()
        return str(row.processo_id)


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


@pytest.fixture
def um_de_cada_status(partes):
    cid, rid = partes
    return {
        status: _seed_processo(cid, rid, status=status)
        for status in ("Cadastrado", "Em Andamento", "Concluido", "Arquivado")
    }


def _lista(client, **params):
    return client.get("/processos", params=params)


@pytest.mark.parametrize("status", ["Cadastrado", "Em Andamento", "Concluido", "Arquivado"])
def test_status_lista_so_os_processos_nesse_status(client, um_de_cada_status, status):
    r = _lista(client, status=status)

    assert _ids(r) == [um_de_cada_status[status]]
    assert r.json()["total"] == 1


def test_status_ativos_lista_cadastrado_e_em_andamento(client, um_de_cada_status):
    r = _lista(client, status="ativos")

    assert _ids(r) == [um_de_cada_status["Em Andamento"], um_de_cada_status["Cadastrado"]]
    assert r.json()["total"] == 2


@pytest.mark.parametrize("status", ["Ativos", "Concluído", "em andamento", ""])
def test_status_invalido_devolve_400_em_portugues(client, status):
    r = _lista(client, status=status)

    assert r.status_code == 400
    assert r.json() == {"detail": "status invalido"}


def test_status_combina_com_area_e_respeita_o_escritorio(client, partes):
    cid, rid = partes
    trab_ativo = _seed_processo(cid, rid, status="Em Andamento", area="Trabalhista")
    _seed_processo(cid, rid, status="Em Andamento", area="Civel")
    _seed_processo(cid, rid, status="Arquivado", area="Trabalhista")
    cid_b = _seed_cliente("Fulano", ESCRITORIO_B)
    rid_b = _seed_reclamado(ESCRITORIO_B, razao="BETA SA")
    _seed_processo(cid_b, rid_b, ESCRITORIO_B, status="Em Andamento", area="Trabalhista")

    r = _lista(client, status="ativos", area="Trabalhista")

    assert _ids(r) == [trab_ativo]
    assert r.json()["total"] == 1


def test_sem_numero_lista_so_os_sem_numero_cnj_nulo_vazio_ou_em_branco(client, partes):
    cid, rid = partes
    nulo = _seed_processo(cid, rid, numero=None)
    _seed_processo(cid, rid, numero="0000123-45.2025.5.21.0001")
    vazio = _seed_processo(cid, rid, numero="")
    branco = _seed_processo(cid, rid, numero="   ")

    r = _lista(client, sem_numero="true")

    assert _ids(r) == [branco, vazio, nulo]
    assert r.json()["total"] == 3


def test_sem_numero_falso_nao_filtra(client, partes):
    cid, rid = partes
    _seed_processo(cid, rid, numero=None)
    _seed_processo(cid, rid)

    assert _lista(client, sem_numero="false").json()["total"] == 2


def test_sem_numero_combina_com_status_e_respeita_o_escritorio(client, partes):
    cid, rid = partes
    alvo = _seed_processo(cid, rid, numero=None, status="Em Andamento")
    _seed_processo(cid, rid, numero=None, status="Concluido")
    _seed_processo(cid, rid, status="Em Andamento")
    cid_b = _seed_cliente("Fulano", ESCRITORIO_B)
    rid_b = _seed_reclamado(ESCRITORIO_B, razao="BETA SA")
    _seed_processo(cid_b, rid_b, ESCRITORIO_B, numero=None, status="Em Andamento")

    r = _lista(client, sem_numero="true", status="ativos")

    assert _ids(r) == [alvo]
    assert r.json()["total"] == 1


def test_sem_numero_combina_com_periodo_e_partes(client, partes):
    cid, rid = partes
    outro_cliente = _seed_cliente("José Pereira")
    alvo = _seed_processo(cid, rid, numero=None, data_autua=date(2025, 6, 1))
    _seed_processo(cid, rid, numero=None, data_autua=date(2024, 6, 1))
    _seed_processo(outro_cliente, rid, numero=None, data_autua=date(2025, 6, 1))

    r = _lista(client, sem_numero="true", id_cliente=cid, id_reclamado=rid,
               data_autuacao_de="2025-01-01", data_autuacao_ate="2025-12-31")

    assert _ids(r) == [alvo]
    assert r.json()["total"] == 1
