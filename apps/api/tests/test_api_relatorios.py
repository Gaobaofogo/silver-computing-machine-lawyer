"""Ticket 000 - Rotas de geração de relatórios PDF (ADR-0001)."""

from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from apps.api.src.main import app
from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine

from apps.api.tests._partes import seed_partes

TEST_ESCRITORIO_ID = "00000000-0000-0000-0000-000000000099"
TEST_CLIENTE_ID = str(uuid4())
TEST_RECLAMADO_ID = str(uuid4())

# Payloads para testes
PAYLOAD_PROCESSO = {
    "id_cliente": TEST_CLIENTE_ID,
    "id_reclamado": TEST_RECLAMADO_ID,
    "numero_processo": "0001234-56.2026.8.06.0001",
    "data_autua": "2026-11-09",
    "valor_causa": 15000.50,
    "id_area": "Trabalhista",
    "id_rito": "Ordinario",
    "status": "Cadastrado",
    "observacao": "Prioridade máxima",
}

MOVIMENTO_PADRAO = {
    "processo_id": "0001234-56.2026.8.06.0001",  # Processo já criado
    "data_movimento": "2026-11-10",
    "tipo": "Petição",
}

# Cria cliente e processo via API
def criar_cliente_e_processo(client):
    # Cria cliente
    cliente_resp = client.post("/clientes", json={
        "nome_completo": "João da Silva",
        "cpf": "123.456.789-01",
        "estado_civil": "Casado",
        "endereco": {
            "logradouro": "Rua A",
            "numero": "100",
            "bairro": "Centro",
            "cidade": "Fortaleza",
            "uf": "CE",
            "cep": "60000-000"
        },
        "telefone": "88991234567",
        "email": "joao@email.com"
    })
    assert cliente_resp.status_code == 201
    
    # Cria processo
    processo_resp = client.post("/processos", json={**PAYLOAD_PROCESSO, **seed_partes(client)})
    assert processo_resp.status_code == 201
    return processo_resp.json()["processo"]["id"]


@pytest.fixture()
def client():
    test_engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    original_engine = database.engine
    database.engine = test_engine
    database.init_db()
    
    def override_db():
        with Session(test_engine) as session:
            yield session
            
    app.dependency_overrides[database.get_db] = override_db
    app.dependency_overrides[current_user] = lambda: {
        "user_id": "00000000-0000-0000-0000-000000000000", 
        "login": "admin@test", 
        "nome": "Administrador", 
        "role": "admin", 
        "escritorio_id": "00000000-0000-0000-0000-000000000099"
    }
    
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        database.engine = original_engine


def test_post_report_generate_with_filters(client):
    """Testa geração de relatório com filtros via query params"""
    # Cria cliente e processo
    cliente_id = criar_cliente_e_processo(client)
    
    # Testa endpoint com filtros
    resp = client.get("/api/reports/generate?area=Trabalhista&status=Cadastrado")
    assert resp.status_code == 200
    assert resp.headers["Content-Disposition"].startswith("attachment; filename=")
    assert resp.headers["Content-Type"] == "application/pdf"
    # PDF should have some content
    assert len(resp.content) > 0

def test_post_report_generate_with_ritofilter(client):
    """Testa geração de relatório com filtro de rito"""
    # Cria cliente e processo
    cliente_id = criar_cliente_e_processo(client)
    
    # Testa endpoint com rito filter
    resp = client.get("/api/reports/generate?area=Trabalhista&rito=Ordinario")
    assert resp.status_code == 200
    assert resp.headers["Content-Disposition"].startswith("attachment; filename=")
    assert resp.headers["Content-Type"] == "application/pdf"
    assert len(resp.content) > 0

def test_post_report_generate_without_filters(client):
    """Testa geração de relatório sem filtros (todos os processos)"""
    # Cria cliente e processo
    cliente_id = criar_cliente_e_processo(client)
    
    # Testa sem filtros
    resp = client.get("/api/reports/generate")
    assert resp.status_code == 200
    assert resp.headers["Content-Disposition"].startswith("attachment; filename=")
    assert resp.headers["Content-Type"] == "application/pdf"
    assert len(resp.content) > 0

def test_post_report_generate_with_all_valid_params(client):
    """Testa relatório com todos os filtros válidos combinados"""
    # Cria cliente e processo
    cliente_id = criar_cliente_e_processo(client)
    
    # Testa com todos os filtros combinados
    resp = client.get("/api/reports/generate?area=Trabalhista&rito=Ordinario&status=Cadastrado")
    assert resp.status_code == 200
    assert resp.headers["Content-Disposition"].startswith("attachment; filename=")
    assert resp.headers["Content-Type"] == "application/pdf"
    assert len(resp.content) > 0