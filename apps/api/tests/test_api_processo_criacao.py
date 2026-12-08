"""Cadastro de Processo em modal — Seam 1: POST /processos e GET /reclamados.

Spec: docs/specs/processo-cadastro-modal.md (Testing Decisions → Seam 1).
Clientes e Reclamados são semeados pelas próprias rotas de criação.
"""
import pytest
from fastapi.testclient import TestClient

from apps.api.src.auth.dependencies import current_user
from apps.api.src.main import app

ESC_A = "00000000-0000-0000-0000-0000000000a1"
ESC_B = "00000000-0000-0000-0000-0000000000b2"

PERSONAS = {
    "admin": {"user_id": "00000000-0000-0000-0000-000000000001", "login": "admin@test",
              "nome": "Admin", "role": "admin", "escritorio_id": ESC_A},
    "advogado": {"user_id": "00000000-0000-0000-0000-000000000002", "login": "adv@test",
                 "nome": "Advogado", "role": "advogado", "escritorio_id": ESC_A},
    "assistente": {"user_id": "00000000-0000-0000-0000-000000000003", "login": "ass@test",
                   "nome": "Assistente", "role": "assistente", "escritorio_id": ESC_A},
    "advogado_b": {"user_id": "00000000-0000-0000-0000-000000000004", "login": "advb@test",
                   "nome": "Advogado B", "role": "advogado", "escritorio_id": ESC_B},
    "sem_vinculo": {"user_id": "00000000-0000-0000-0000-000000000005", "login": "nv@test",
                    "nome": "Sem Vínculo", "role": "advogado", "escritorio_id": None},
}

ENDERECO = {"logradouro": "Rua das Flores", "numero": "45", "bairro": "Aldeota",
            "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"}


@pytest.fixture()
def client():
    yield TestClient(app)
    app.dependency_overrides.pop(current_user, None)


def _as(persona):
    app.dependency_overrides[current_user] = lambda: dict(PERSONAS[persona])


def _seed_cliente(client, persona="advogado"):
    _as(persona)
    r = client.post("/clientes", json={"nome_completo": "Maria Souza", "cpf": "411.133.456-70",
                                       "endereco": ENDERECO, "estado_civil": "Solteiro"})
    assert r.status_code == 201, r.text
    return r.json()["cliente"]["id"]


def _seed_reclamado(client, persona="advogado"):
    _as(persona)
    r = client.post("/reclamados", json={"tipo": "pf", "cpf": "529.982.247-25", "nome": "João Réu",
                                         "estado_civil": "Casado", "endereco": ENDERECO})
    assert r.status_code == 201, r.text
    return r.json()["reclamado"]["id"]


def _body(client, **over):
    body = {"id_cliente": _seed_cliente(client), "id_reclamado": _seed_reclamado(client),
            "id_area": "Trabalhista", "id_rito": "Ordinario"}
    body.update(over)
    return body


@pytest.mark.parametrize("persona", ["admin", "advogado", "assistente"])
def test_cria_processo_sem_valor_causa_para_as_tres_personas(client, persona):
    body = _body(client)
    _as(persona)
    r = client.post("/processos", json=body)
    assert r.status_code == 201, r.text
    assert r.json()["processo"]["valor_causa"] == "0.00"


def test_cliente_de_outro_escritorio_422(client):
    body = _body(client, id_cliente=_seed_cliente(client, "advogado_b"))
    _as("advogado")
    r = client.post("/processos", json=body)
    assert r.status_code == 422
    assert r.json()["detail"] == "cliente não encontrado no escritório"


def test_cliente_inexistente_422(client):
    body = _body(client, id_cliente="11111111-1111-1111-1111-111111111111")
    _as("advogado")
    r = client.post("/processos", json=body)
    assert r.status_code == 422
    assert r.json()["detail"] == "cliente não encontrado no escritório"


def test_reclamado_de_outro_escritorio_422(client):
    body = _body(client, id_reclamado=_seed_reclamado(client, "advogado_b"))
    _as("advogado")
    r = client.post("/processos", json=body)
    assert r.status_code == 422
    assert r.json()["detail"] == "reclamado não encontrado no escritório"


def test_reclamado_inexistente_422(client):
    body = _body(client, id_reclamado="22222222-2222-2222-2222-222222222222")
    _as("advogado")
    r = client.post("/processos", json=body)
    assert r.status_code == 422
    assert r.json()["detail"] == "reclamado não encontrado no escritório"


def test_get_reclamados_inclui_nome(client):
    _seed_reclamado(client)
    _as("advogado")
    r = client.get("/reclamados")
    assert r.status_code == 200
    assert [i["nome"] for i in r.json()["reclamados"]] == ["João Réu"]


@pytest.mark.parametrize("persona", ["admin", "advogado"])
def test_advogado_e_admin_informam_valor_causa(client, persona):
    body = _body(client, valor_causa="15000.50")
    _as(persona)
    r = client.post("/processos", json=body)
    assert r.status_code == 201, r.text
    assert r.json()["processo"]["valor_causa"] == "15000.50"


def test_assistente_com_valor_causa_403(client):
    body = _body(client, valor_causa="15000.50")
    _as("assistente")
    r = client.post("/processos", json=body)
    assert r.status_code == 403
    assert r.json()["detail"] == "apenas advogado ou admin pode informar valor da causa"


def test_processo_criado_fica_cadastrado(client):
    body = _body(client)
    _as("advogado")
    pid = client.post("/processos", json=body).json()["processo"]["id"]
    r = client.get(f"/processos/{pid}")
    assert r.status_code == 200
    assert r.json()["processo"]["status"] == "Cadastrado"


@pytest.mark.parametrize("campo,valor", [
    ("numero_processo", "123-invalido"),
    ("observacao", "x"),
    ("observacao", "x" * 2001),
])
def test_cnj_e_observacao_invalidos_422(client, campo, valor):
    body = _body(client, **{campo: valor})
    _as("advogado")
    r = client.post("/processos", json=body)
    assert r.status_code == 422


def test_sem_vinculo_403(client):
    body = _body(client)
    _as("sem_vinculo")
    r = client.post("/processos", json=body)
    assert r.status_code == 403
