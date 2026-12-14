"""Textos do Escritório (spec escritorio-logo-e-textos-de-relatorio, Seam 1).

Os nove textos livres que alimentam os relatórios: ida e volta pela API,
normalização (vazio/só espaços → null), tamanho ilimitado e PUT como
substituição completa.
"""
import pytest
from fastapi.testclient import TestClient

from apps.api.src.main import app
from apps.api.tests._auth_stub import disable_admin_override, enable_admin_override

client = TestClient(app)

TEXTOS = (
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


def _criar(**textos) -> dict:
    resp = client.post("/escritorios", json={**_BASE, **textos})
    assert resp.status_code == 201, resp.text
    return resp.json()["escritorio"]


def test_textos_criados_voltam_na_consulta():
    textos = {campo: f"Texto de {campo}.\nSegundo parágrafo." for campo in TEXTOS}
    criado = _criar(**textos)

    consultado = client.get(f"/escritorios/{criado['escritorio_id']}").json()["escritorio"]

    for campo, valor in textos.items():
        assert criado[campo] == valor
        assert consultado[campo] == valor


def test_escritorio_novo_sem_textos_comeca_com_todos_null():
    criado = _criar()

    for campo in TEXTOS:
        assert criado[campo] is None


def test_texto_vazio_ou_so_espacos_vira_null():
    criado = _criar(foro="", honorarios="   \n\t ", atividade="Texto real")

    assert criado["foro"] is None
    assert criado["honorarios"] is None
    assert criado["atividade"] == "Texto real"


def test_texto_longo_e_aceito_sem_limite():
    clausula = "a" * 50_000
    criado = _criar(duracao_e_rescisao=clausula)

    consultado = client.get(f"/escritorios/{criado['escritorio_id']}").json()["escritorio"]
    assert consultado["duracao_e_rescisao"] == clausula


def test_put_sem_os_textos_os_anula():
    criado = _criar(**{campo: "Texto" for campo in TEXTOS})

    resp = client.put(f"/escritorios/{criado['escritorio_id']}", json=_BASE)

    assert resp.status_code == 200
    for campo in TEXTOS:
        assert resp.json()["escritorio"][campo] is None


def test_put_substitui_os_textos():
    criado = _criar(foro="Foro antigo")

    resp = client.put(
        f"/escritorios/{criado['escritorio_id']}",
        json={**_BASE, "foro": "Comarca de Natal", "outorgado": "  "},
    )

    assert resp.status_code == 200
    assert resp.json()["escritorio"]["foro"] == "Comarca de Natal"
    assert resp.json()["escritorio"]["outorgado"] is None


@pytest.mark.parametrize("metodo", ["post", "put"])
def test_logo_no_corpo_json_e_rejeitado(metodo):
    criado = _criar()
    url = "/escritorios" if metodo == "post" else f"/escritorios/{criado['escritorio_id']}"

    resp = getattr(client, metodo)(url, json={**_BASE, "logo": "escritorios/x/logo"})

    assert resp.status_code == 422
