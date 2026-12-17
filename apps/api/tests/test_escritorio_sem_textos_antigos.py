"""Cadastro do Escritório sem os textos antigos (spec escritorio-secoes-dos-documentos).

Os nove textos simples que alimentavam os relatórios saíram do cadastro: a API
não os devolve e rejeita (422) quem ainda os envia. O texto dos Documentos do
Escritório vive nas Seções (`/escritorios/{id}/documentos/...`).
"""
import pytest
from fastapi.testclient import TestClient

from apps.api.src.main import app
from apps.api.tests._auth_stub import disable_admin_override, enable_admin_override

client = TestClient(app)

# Os nove textos simples retirados pela migração 0007 (spec
# escritorio-secoes-dos-documentos): o texto dos documentos vive nas Seções.
TEXTOS_RETIRADOS = (
    "declaracao_hipossuficiencia",
    "outorgado",
    "contratado",
    "atividade",
    "das_despesas",
    "atos_processuais",
    "honorarios",
    "duracao_e_rescisao",
    "foro",
)

_BASE = {
    "razao_social": "Silva & Souza Advogados Ltda",
    "nome_fantasia": "Silva & Souza",
    "cnpj": "98.765.432/0001-10",
    "endereco": "Av. Brasil, 200",
    "telefone": "(21) 99999-8888",
    "email": "contato@silvasouza.com",
    "responsavel_id": "00000000-0000-0000-0000-000000000000",
}


@pytest.fixture(autouse=True)
def _admin():
    enable_admin_override()
    yield
    disable_admin_override()


def _criar(**campos) -> dict:
    resp = client.post("/escritorios", json={**_BASE, **campos})
    assert resp.status_code == 201, resp.text
    return resp.json()["escritorio"]


def test_consulta_nao_devolve_os_textos_antigos():
    criado = _criar()

    consultado = client.get(f"/escritorios/{criado['escritorio_id']}").json()["escritorio"]
    listados = client.get("/escritorios").json()["escritorios"]

    for escritorio in (criado, consultado, *listados):
        assert not set(TEXTOS_RETIRADOS) & set(escritorio)


@pytest.mark.parametrize("campo", TEXTOS_RETIRADOS)
@pytest.mark.parametrize("metodo", ["post", "put"])
def test_texto_antigo_no_corpo_e_rejeitado(metodo, campo):
    criado = _criar()
    url = "/escritorios" if metodo == "post" else f"/escritorios/{criado['escritorio_id']}"

    resp = getattr(client, metodo)(url, json={**_BASE, campo: "Texto"})

    assert resp.status_code == 422


@pytest.mark.parametrize("metodo", ["post", "put"])
def test_logo_no_corpo_json_e_rejeitado(metodo):
    criado = _criar()
    url = "/escritorios" if metodo == "post" else f"/escritorios/{criado['escritorio_id']}"

    resp = getattr(client, metodo)(url, json={**_BASE, "logo": "escritorios/x/logo"})

    assert resp.status_code == 422
