"""Testes para endpoints GET /clientes e GET /reclamados (listagem)."""
import pytest
from fastapi.testclient import TestClient

from apps.api.src.main import app
from apps.api.tests._auth_stub import enable_admin_override, disable_admin_override
from apps.api.src.auth.dependencies import current_user

TEST_ESCRITORIO_ID = "00000000-0000-0000-0000-000000000099"


def _cliente_json():
    return {
        "nome_completo": "Maria Souza",
        "cpf": "411.133.456-70",
        "endereco": {
            "logradouro": "Rua das Flores",
            "numero": "45",
            "bairro": "Aldeota",
            "cidade": "Fortaleza",
            "uf": "CE",
            "cep": "60010-000",
        },
        "estado_civil": "Solteiro",
    }


def _reclamado_json():
    return {
        "tipo": "pf",
        "cpf": "411.133.456-70",
        "endereco": {
            "logradouro": "Rua das Flores",
            "numero": "45",
            "bairro": "Aldeota",
            "cidade": "Fortaleza",
            "uf": "CE",
            "cep": "60010-000",
        },
    }


class TestListagemClientes:
    @pytest.fixture(autouse=True)
    def _admin_auth(self):
        enable_admin_override()
        yield
        disable_admin_override()

    def test_get_clientes_retorna_lista_vazia_inicial(self):
        """Seam: GET /clientes sem registros retorna 200 com lista vazia."""
        client = TestClient(app)
        resp = client.get("/clientes")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "listado"
        assert body["clientes"] == []

    def test_get_clientes_retorna_registros_criados(self):
        """Seam: GET /clientes retorna clientes cadastrados no escritório."""
        client = TestClient(app)
        client.post("/clientes", json=_cliente_json())
        resp = client.get("/clientes")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["clientes"]) == 1
        assert body["clientes"][0]["nome_completo"] == "Maria Souza"
        assert body["clientes"][0]["cpf"] == "411.133.456-70"

    def test_get_clientes_filtra_por_nome_completo(self):
        """Seam: GET /clientes?nome_completo= filtra por nome (ilike)."""
        client = TestClient(app)
        client.post("/clientes", json=_cliente_json())
        resp = client.get("/clientes?nome_completo=Maria")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["clientes"]) == 1
        assert body["clientes"][0]["nome_completo"] == "Maria Souza"

    def test_get_clientes_filtra_por_cpf(self):
        """Seam: GET /clientes?cpf= filtra por CPF."""
        client = TestClient(app)
        client.post("/clientes", json=_cliente_json())
        resp = client.get("/clientes?cpf=411")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["clientes"]) == 1

    def test_get_clientes_filtra_por_estado_civil(self):
        """Seam: GET /clientes?estado_civil= filtra por estado civil."""
        client = TestClient(app)
        client.post("/clientes", json=_cliente_json())
        resp = client.get("/clientes?estado_civil=Solteiro")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["clientes"]) == 1

    def test_get_clientes_filtra_por_status(self):
        """Seam: GET /clientes?status=Ativo (usado pelo modal Novo Processo) retorna os ativos."""
        client = TestClient(app)
        client.post("/clientes", json=_cliente_json())
        resp = client.get("/clientes?status=Ativo")
        assert resp.status_code == 200
        assert len(resp.json()["clientes"]) == 1
        assert client.get("/clientes?status=Inativo").json()["clientes"] == []

    def test_get_clientes_rejeita_filtros_sem_resultado(self):
        """Seam: GET /clientes com filtros que nao correspondem retorna lista vazia."""
        client = TestClient(app)
        client.post("/clientes", json=_cliente_json())
        resp = client.get("/clientes?nome_completo=NaoExiste")
        assert resp.status_code == 200
        body = resp.json()
        assert body["clientes"] == []


class TestListagemReclamados:
    @pytest.fixture(autouse=True)
    def _admin_auth(self):
        enable_admin_override()
        yield
        disable_admin_override()

    def test_get_reclamados_retorna_lista_vazia_inicial(self):
        """Seam: GET /reclamados sem registros retorna 200 com lista vazia."""
        client = TestClient(app)
        resp = client.get("/reclamados")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "listado"
        assert body["reclamados"] == []

    def test_get_reclamados_retorna_registros_criados(self):
        """Seam: GET /reclamados retorna reclamados cadastrados."""
        client = TestClient(app)
        client.post("/reclamados", json=_reclamado_json())
        resp = client.get("/reclamados")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["reclamados"]) == 1
        assert body["reclamados"][0]["cpf"] == "411.133.456-70"

    def test_get_reclamados_filtra_por_tipo(self):
        """Seam: GET /reclamados?tipo= filtra por tipo (pf/pj)."""
        client = TestClient(app)
        client.post("/reclamados", json=_reclamado_json())
        resp = client.get("/reclamados?tipo=pf")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["reclamados"]) == 1
        assert body["reclamados"][0]["tipo"] == "pf"

    def test_get_reclamados_filtra_por_cpf(self):
        """Seam: GET /reclamados?cpf= filtra por CPF."""
        client = TestClient(app)
        client.post("/reclamados", json=_reclamado_json())
        resp = client.get("/reclamados?cpf=411")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["reclamados"]) == 1

    def test_get_reclamados_filtra_por_cnpj(self):
        """Seam: GET /reclamados?cnpj= filtra por CNPJ."""
        client = TestClient(app)
        client.post("/reclamados", json={**_reclamado_json(), "tipo": "pj", "cnpj": "12.345.678/0001-90", "razao": "Empresa XYZ Ltda"})
        resp = client.get("/reclamados?cnpj=12")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["reclamados"]) == 1

    def test_get_reclamados_rejeita_filtros_sem_resultado(self):
        """Seam: GET /reclamados com filtros que nao correspondem retorna lista vazia."""
        client = TestClient(app)
        client.post("/reclamados", json=_reclamado_json())
        resp = client.get("/reclamados?nome=NaoExiste")
        assert resp.status_code == 200
        body = resp.json()
        assert body["reclamados"] == []