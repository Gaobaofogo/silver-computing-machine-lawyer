"""Filtro `id_cliente` e nomes das partes em `GET /processos`
(spec relatorios-processos-por-parte, ticket 01).

Seam: o endpoint HTTP `GET /processos`, com o usuário simulado pelo override de
`current_user` e as partes semeadas direto no banco (documentos cifrados).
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
from apps.api.src.models.auth import Role
from apps.api.src.models.processo import Processo
from apps.api.tests.test_api_processos_filtro_nome import (
    _T0,
    ADVOGADO_A,
    ASSISTENTE_A,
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


def _seed_processo(cliente_id, reclamado_id, escritorio_id=ESCRITORIO_A, *,
                   area="Trabalhista", rito="Ordinario", data_autua=None):
    """Processo semeado; cada novo é mais recente que o anterior."""
    with Session(database.engine) as s:
        row = Processo(
            id_cliente=UUID(cliente_id), id_escritorio=UUID(escritorio_id),
            id_reclamado=UUID(reclamado_id), numero_processo=f"C-{next(_seq)}",
            valor_causa=Decimal("1000.00"), id_area=area, id_rito=rito,
            data_autua=data_autua,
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


def test_id_cliente_lista_so_os_processos_desse_cliente(client):
    rec = _seed_reclamado(razao="ALFA LTDA")
    maria = _seed_cliente("Maria da Silva")
    jose = _seed_cliente("José Pereira")
    p1 = _seed_processo(maria, rec)
    _seed_processo(jose, rec)
    p2 = _seed_processo(maria, rec)

    r = client.get("/processos", params={"id_cliente": maria})

    assert _ids(r) == [p2, p1]
    assert r.json()["total"] == 2


def test_id_cliente_invalido_devolve_400_em_portugues(client):
    r = client.get("/processos", params={"id_cliente": "nao-e-uuid"})

    assert r.status_code == 400
    assert r.json()["detail"] == "id_cliente em formato inválido"


def test_id_cliente_soma_com_reclamado_area_rito_e_datas(client):
    maria = _seed_cliente("Maria da Silva")
    jose = _seed_cliente("José Pereira")
    alfa = _seed_reclamado(razao="ALFA LTDA")
    gama = _seed_reclamado(razao="GAMA SA")
    dia = date(2025, 6, 1)
    alvo = _seed_processo(maria, alfa, data_autua=dia)
    _seed_processo(jose, alfa, data_autua=dia)
    _seed_processo(maria, gama, data_autua=dia)
    _seed_processo(maria, alfa, area="Civel", data_autua=dia)
    _seed_processo(maria, alfa, rito="Sumario", data_autua=dia)
    _seed_processo(maria, alfa, data_autua=date(2024, 6, 1))
    _seed_processo(maria, alfa, data_autua=date(2026, 6, 1))

    r = client.get("/processos", params={
        "id_cliente": maria, "id_reclamado": alfa, "area": "Trabalhista",
        "rito": "Ordinario", "data_autuacao_de": "2025-01-01",
        "data_autuacao_ate": "2025-12-31",
    })

    assert _ids(r) == [alvo]
    assert r.json()["total"] == 1


def test_cliente_de_outro_escritorio_devolve_lista_vazia(client):
    cli_b = _seed_cliente("Maria da Silva", escritorio_id=ESCRITORIO_B)
    rec_b = _seed_reclamado(ESCRITORIO_B, razao="ALFA LTDA")
    _seed_processo(cli_b, rec_b, escritorio_id=ESCRITORIO_B)

    r = client.get("/processos", params={"id_cliente": cli_b})

    assert _ids(r) == []
    assert r.json()["total"] == 0


def test_itens_trazem_nomes_de_exibicao_das_partes(client):
    maria = _seed_cliente("Maria da Silva")
    pj = _seed_reclamado(tipo="pj", razao="CONSTRUTORA ALFA LTDA", nome="Fantasia")
    pf = _seed_reclamado(tipo="pf", nome="João Empregador")
    p_pj = _seed_processo(maria, pj)
    p_pf = _seed_processo(maria, pf)

    itens = {p["id"]: p for p in client.get("/processos").json()["processos"]}

    assert itens[p_pj]["nome_cliente"] == "Maria da Silva"
    assert itens[p_pj]["nome_reclamado"] == "CONSTRUTORA ALFA LTDA"
    assert itens[p_pf]["nome_reclamado"] == "João Empregador"
    assert "cpf" not in itens[p_pj] and "cnpj" not in itens[p_pj]


def test_assistente_ve_nomes_e_continua_sem_valor_da_causa(client):
    _seed_usuario(ASSISTENTE_A, ESCRITORIO_A, papel="assistente", role=Role.ASSISTENTE)
    _login_como(ASSISTENTE_A, ESCRITORIO_A, role="assistente")
    maria = _seed_cliente("Maria da Silva")
    _seed_processo(maria, _seed_reclamado(razao="ALFA LTDA"))

    [item] = client.get("/processos", params={"id_cliente": maria}).json()["processos"]

    assert item["nome_cliente"] == "Maria da Silva"
    assert item["nome_reclamado"] == "ALFA LTDA"
    assert "valor_causa" not in item
