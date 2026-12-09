"""ADR-0012: GET /movimentos pagina no servidor (limit/offset) e devolve `total`.

Ordem fixa: mais recentes primeiro por `created_at`, `movimento_id` como
desempate. Sem `limit` devolve tudo (exportação); `limit=0` só o `total`.
Filtros: `processo_id`, `busca` (tipo, descrição ou número do processo),
`tipo`, `data_de`/`data_ate` (sobre `data_movimento`).
"""
from datetime import date, datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.processo import Area, MovimentoProcessual, Processo, Rito
from apps.api.tests._auth_stub import (
    TEST_ESCRITORIO_ID,
    disable_admin_override,
    enable_admin_override,
)

_BASE = datetime(2026, 11, 1, tzinfo=timezone.utc)


@pytest.fixture()
def client():
    enable_admin_override()
    yield TestClient(app)
    disable_admin_override()


def _processo(numero="0001234-56.2026.8.06.0001", escritorio_id=TEST_ESCRITORIO_ID):
    with Session(database.engine) as s:
        p = Processo(
            id_cliente=uuid4(),
            id_escritorio=UUID(escritorio_id),
            id_reclamado=uuid4(),
            numero_processo=numero,
            id_area=Area.TRABALHISTA,
            id_rito=Rito.ORDINARIO,
        )
        s.add(p)
        s.commit()
        return p.processo_id


def _movimento(processo_id, tipo, minuto, data_movimento=date(2026, 11, 10), descricao=None):
    """Cria um movimento com `created_at` = _BASE + `minuto` (controla a ordem)."""
    with Session(database.engine) as s:
        m = MovimentoProcessual(
            processo_id=processo_id,
            data_movimento=data_movimento,
            tipo=tipo,
            descricao=descricao,
            created_at=_BASE + timedelta(minutes=minuto),
        )
        s.add(m)
        s.commit()
        return str(m.movimento_id)


def _tipos(body):
    return [m["tipo"] for m in body["movimentos"]]


def test_sem_limit_devolve_todos_mais_recentes_primeiro_com_total(client):
    pid = _processo()
    _movimento(pid, "Petição", 1)
    _movimento(pid, "Sentença", 3)
    _movimento(pid, "Audiência", 2)
    body = client.get("/movimentos").json()
    assert body["status"] == "listado"
    assert _tipos(body) == ["Sentença", "Audiência", "Petição"]
    assert body["total"] == 3


def test_limit_offset_paginam_e_total_ignora_a_pagina(client):
    pid = _processo()
    for i, tipo in enumerate(["T1", "T2", "T3", "T4", "T5"]):
        _movimento(pid, tipo, i)
    p1 = client.get("/movimentos?limit=2&offset=0").json()
    p2 = client.get("/movimentos?limit=2&offset=2").json()
    p3 = client.get("/movimentos?limit=2&offset=4").json()
    assert _tipos(p1) == ["T5", "T4"]
    assert _tipos(p2) == ["T3", "T2"]
    assert _tipos(p3) == ["T1"]
    assert p1["total"] == p2["total"] == p3["total"] == 5


def test_limit_zero_devolve_so_o_total(client):
    pid = _processo()
    _movimento(pid, "Petição", 1)
    _movimento(pid, "Sentença", 2)
    body = client.get("/movimentos?limit=0").json()
    assert body["movimentos"] == []
    assert body["total"] == 2


def test_ordem_estavel_entre_paginas_com_created_at_repetido(client):
    pid = _processo()
    for _ in range(5):
        _movimento(pid, "Petição", 0)
    todos = [m["movimento_id"] for m in client.get("/movimentos").json()["movimentos"]]
    paginas = []
    for offset in (0, 2, 4):
        body = client.get(f"/movimentos?limit=2&offset={offset}").json()
        paginas += [m["movimento_id"] for m in body["movimentos"]]
    assert paginas == todos
    assert len(set(paginas)) == 5


def test_total_e_linhas_respeitam_o_tenant(client):
    _movimento(_processo(), "Nosso", 1)
    _movimento(_processo(escritorio_id=str(uuid4())), "Alheio", 2)
    body = client.get("/movimentos?limit=20&offset=0").json()
    assert _tipos(body) == ["Nosso"]
    assert body["total"] == 1


def test_filtro_por_processo_conta_so_o_processo(client):
    pa, pb = _processo(), _processo("0009999-11.2026.8.06.0001")
    _movimento(pa, "A1", 1)
    _movimento(pb, "B1", 2)
    _movimento(pa, "A2", 3)
    body = client.get(f"/movimentos?processo_id={pa}&limit=1").json()
    assert _tipos(body) == ["A2"]
    assert body["total"] == 2


def test_processo_id_invalido_nao_casa_com_nada(client):
    _movimento(_processo(), "Petição", 1)
    body = client.get("/movimentos?processo_id=nao-e-uuid").json()
    assert body["movimentos"] == []
    assert body["total"] == 0


def test_limit_e_offset_negativos_sao_rejeitados(client):
    assert client.get("/movimentos?limit=-1").status_code == 422
    assert client.get("/movimentos?offset=-1").status_code == 422


def test_linhas_trazem_o_numero_do_processo(client):
    _movimento(_processo("0005555-22.2026.8.06.0001"), "Petição", 1)
    body = client.get("/movimentos").json()
    assert body["movimentos"][0]["numero_processo"] == "0005555-22.2026.8.06.0001"


def test_busca_casa_tipo_descricao_ou_numero_do_processo_sem_caixa(client):
    pa, pb = _processo("0001111-11.2026.8.06.0001"), _processo("0002222-22.2026.8.06.0001")
    _movimento(pa, "Sentença", 1)
    _movimento(pa, "Despacho", 2, descricao="Intimação da SENTENÇA publicada")
    _movimento(pa, "Petição", 3)
    _movimento(pb, "Audiência", 4)
    assert _tipos(client.get("/movimentos?busca=SENTEN").json()) == ["Despacho", "Sentença"]
    body = client.get("/movimentos?busca=0002222&limit=20").json()
    assert _tipos(body) == ["Audiência"]
    assert body["total"] == 1


def test_filtro_tipo_e_periodo_da_data_do_movimento_se_somam(client):
    pid = _processo()
    _movimento(pid, "Petição inicial", 1, data_movimento=date(2026, 10, 31))
    _movimento(pid, "Petição", 2, data_movimento=date(2026, 11, 1))
    _movimento(pid, "Petição", 3, data_movimento=date(2026, 11, 30))
    _movimento(pid, "Sentença", 4, data_movimento=date(2026, 11, 15))
    _movimento(pid, "Petição", 5, data_movimento=date(2026, 12, 1))
    body = client.get("/movimentos?tipo=petição&data_de=2026-11-01&data_ate=2026-11-30").json()
    assert [m["data_movimento"] for m in body["movimentos"]] == ["2026-11-30", "2026-11-01"]
    assert body["total"] == 2


def test_data_invalida_e_rejeitada(client):
    assert client.get("/movimentos?data_de=ontem").status_code == 422


def test_busca_e_tipo_tratam_percent_e_sublinhado_como_texto(client):
    p = _processo()
    _movimento(p, "Acordo 100% pago", 1)
    _movimento(p, "Acordo 1000 pago", 2)
    _movimento(p, "Custas_finais", 3)
    _movimento(p, "Custas finais", 4)
    assert _tipos(client.get("/movimentos", params={"busca": "100%"}).json()) == ["Acordo 100% pago"]
    assert _tipos(client.get("/movimentos", params={"tipo": "s_f"}).json()) == ["Custas_finais"]
