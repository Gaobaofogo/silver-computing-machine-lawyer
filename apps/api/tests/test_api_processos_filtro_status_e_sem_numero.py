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
