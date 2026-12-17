"""Seções dos Documentos do Escritório pela API (spec escritorio-secoes-dos-documentos, seam 1).

`GET`/`PUT /escritorios/{id}/documentos/{documento}`: só admin; o PUT troca a
lista inteira (e o CONTRATADO do Contrato) e devolve o estado salvo, normalizado.
"""
import pytest
from fastapi.testclient import TestClient

from apps.api.src.auth.dependencies import current_user
from apps.api.src.main import app
from apps.api.tests._auth_stub import (
    TEST_ESCRITORIO_ID,
    disable_admin_override,
    enable_admin_override,
)

client = TestClient(app)

DOCUMENTOS = ("declaracao-hipossuficiencia", "procuracao", "contrato")


def _corpo(*paragrafos: str) -> dict:
    return {"type": "doc", "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": p}]} for p in paragrafos]}


def _url(documento: str, escritorio_id: str = TEST_ESCRITORIO_ID) -> str:
    return f"/escritorios/{escritorio_id}/documentos/{documento}"


@pytest.fixture(autouse=True)
def _admin():
    enable_admin_override()
    yield
    disable_admin_override()


@pytest.mark.parametrize("documento", DOCUMENTOS)
def test_escritorio_sem_secoes_comeca_com_lista_vazia(documento):
    resp = client.get(_url(documento))

    assert resp.status_code == 200, resp.text
    esperado = {"documento": documento, "secoes": []}
    if documento == "contrato":
        esperado["contratado"] = None
    assert resp.json() == esperado


@pytest.mark.parametrize("documento", ["declaracao-hipossuficiencia", "procuracao"])
def test_put_e_get_devolvem_as_secoes_na_ordem(documento):
    secoes = [
        {"titulo": "Poderes", "corpo": _corpo("Ad judicia.", "Et extra.")},
        {"titulo": None, "corpo": _corpo("Parágrafo solto.")},
        {"titulo": "Foro", "corpo": None},
    ]

    salvo = client.put(_url(documento), json={"secoes": secoes})
    consultado = client.get(_url(documento))

    assert salvo.status_code == 200, salvo.text
    assert salvo.json() == {"documento": documento, "secoes": secoes}
    assert consultado.json() == salvo.json()


def test_contrato_guarda_secoes_e_contratado():
    corpo = {"secoes": [{"titulo": "Foro", "corpo": _corpo("Comarca de Mossoró.")}],
             "contratado": _corpo("Dra. Ana Souza, advogada.")}

    salvo = client.put(_url("contrato"), json=corpo)

    assert salvo.status_code == 200, salvo.text
    assert salvo.json() == {"documento": "contrato", **corpo}
    assert client.get(_url("contrato")).json() == salvo.json()


def test_put_substitui_a_lista_inteira():
    client.put(_url("contrato"), json={"secoes": [
        {"titulo": "A", "corpo": None}, {"titulo": "B", "corpo": None}, {"titulo": "C", "corpo": None},
    ], "contratado": _corpo("Antigo.")})

    resp = client.put(_url("contrato"), json={"secoes": [{"titulo": "C", "corpo": None}]})

    assert resp.json() == {"documento": "contrato",
                           "secoes": [{"titulo": "C", "corpo": None}], "contratado": None}
    assert client.get(_url("contrato")).json() == resp.json()


def test_documentos_sao_independentes():
    client.put(_url("procuracao"), json={"secoes": [{"titulo": "Outorgado", "corpo": None}]})

    assert client.get(_url("contrato")).json()["secoes"] == []
    assert client.get(_url("declaracao-hipossuficiencia")).json()["secoes"] == []


def test_titulo_em_branco_vira_null_e_corpo_sem_conteudo_vira_null():
    resp = client.put(_url("procuracao"), json={"secoes": [
        {"titulo": "   ", "corpo": _corpo("Texto.")},
        {"titulo": "  Foro ", "corpo": {"type": "doc", "content": [{"type": "paragraph"}]}},
    ]})

    assert resp.status_code == 200, resp.text
    assert resp.json()["secoes"] == [
        {"titulo": None, "corpo": _corpo("Texto.")},
        {"titulo": "Foro", "corpo": None},
    ]


# --- 422 ---------------------------------------------------------------------

def _detalhe(resp) -> str:
    return str(resp.json()["detail"])


def test_mais_de_50_secoes_e_422():
    resp = client.put(_url("contrato"), json={
        "secoes": [{"titulo": f"S{i}", "corpo": None} for i in range(51)]})

    assert resp.status_code == 422
    assert "50" in _detalhe(resp)


def test_50_secoes_sao_aceitas():
    resp = client.put(_url("contrato"), json={
        "secoes": [{"titulo": f"S{i}", "corpo": None} for i in range(50)]})

    assert resp.status_code == 200, resp.text


def test_titulo_acima_de_200_caracteres_e_422():
    resp = client.put(_url("procuracao"), json={"secoes": [{"titulo": "a" * 201, "corpo": None}]})

    assert resp.status_code == 422
    assert "200" in _detalhe(resp)


def test_corpo_acima_de_200_kb_e_422():
    grande = _corpo(*["x" * 1000] * 210)

    resp = client.put(_url("procuracao"), json={"secoes": [{"titulo": None, "corpo": grande}]})

    assert resp.status_code == 422
    assert "200 KB" in _detalhe(resp)


def test_contratado_acima_de_200_kb_e_422():
    resp = client.put(_url("contrato"), json={"secoes": [],
                                               "contratado": _corpo(*["x" * 1000] * 210)})

    assert resp.status_code == 422
    assert "200 KB" in _detalhe(resp)


@pytest.mark.parametrize("titulo", [None, "", "   "])
def test_secao_sem_titulo_e_sem_corpo_e_422(titulo):
    resp = client.put(_url("contrato"), json={"secoes": [
        {"titulo": titulo, "corpo": {"type": "doc", "content": []}}]})

    assert resp.status_code == 422
    assert "título ou corpo" in _detalhe(resp)


@pytest.mark.parametrize("documento", ["declaracao-hipossuficiencia", "procuracao"])
def test_contratado_fora_do_contrato_e_422(documento):
    resp = client.put(_url(documento), json={"secoes": [], "contratado": None})

    assert resp.status_code == 422
    assert "contratado" in _detalhe(resp)


@pytest.mark.parametrize("campo", ["corpo", "contratado"])
def test_texto_formatado_invalido_e_422(campo):
    invalido = {"type": "doc", "content": [{"type": "image"}]}
    body = ({"secoes": [{"titulo": "Foro", "corpo": invalido}]} if campo == "corpo"
            else {"secoes": [], "contratado": invalido})

    resp = client.put(_url("contrato"), json=body)

    assert resp.status_code == 422
    assert "texto formatado inválido" in _detalhe(resp)


@pytest.mark.parametrize("cor", ["#ff0000", "blue"])
def test_cor_fora_da_paleta_e_422(cor):
    corpo = {"type": "doc", "content": [{"type": "paragraph", "content": [
        {"type": "text", "text": "Foro", "marks": [{"type": "textStyle", "attrs": {"color": cor}}]}]}]}

    resp = client.put(_url("procuracao"), json={"secoes": [{"titulo": "Foro", "corpo": corpo}]})

    assert resp.status_code == 422
    assert "atributo 'color' inválido em 'textStyle'" in _detalhe(resp)


@pytest.mark.parametrize("body", [
    {"secoes": [{"titulo": f"S{i}", "corpo": None} for i in range(51)]},
    {"secoes": [{"titulo": "a" * 201, "corpo": None}]},
    {"secoes": [{"titulo": None, "corpo": None}]},
    {"secoes": [{"titulo": "Foro", "corpo": {"type": "doc", "content": [{"type": "image"}]}}]},
    {"secoes": [], "contratado": {"type": "doc", "content": [{"type": "image"}]}},
])
def test_mensagens_de_validacao_sem_o_prefixo_do_pydantic(body):
    resp = client.put(_url("contrato"), json=body)

    assert resp.status_code == 422
    msgs = [erro["msg"] for erro in resp.json()["detail"]]
    assert msgs and not any(m.startswith("Value error") for m in msgs), msgs


def test_erro_de_uma_secao_aponta_a_posicao_no_loc():
    """A aba usa o `loc` para dizer qual Seção falhou ("Seção 2: ...")."""
    resp = client.put(_url("procuracao"), json={"secoes": [
        {"titulo": "Foro", "corpo": None}, {"titulo": None, "corpo": None}]})

    assert resp.status_code == 422
    assert [(e["loc"], e["msg"]) for e in resp.json()["detail"]] == [
        (["body", "secoes", 1], "Seção sem título ou corpo")]


def test_422_nao_altera_o_que_estava_salvo():
    client.put(_url("procuracao"), json={"secoes": [{"titulo": "Outorgado", "corpo": None}]})

    client.put(_url("procuracao"), json={"secoes": [
        {"titulo": "Novo", "corpo": None}, {"titulo": None, "corpo": None}]})

    assert client.get(_url("procuracao")).json()["secoes"] == [{"titulo": "Outorgado", "corpo": None}]


# --- 404 / 403 ---------------------------------------------------------------

@pytest.mark.parametrize("metodo", ["get", "put"])
def test_documento_desconhecido_e_404(metodo):
    resp = client.request(metodo.upper(), _url("peticao"),
                          json={"secoes": []} if metodo == "put" else None)

    assert resp.status_code == 404


@pytest.mark.parametrize("metodo", ["get", "put"])
@pytest.mark.parametrize("escritorio_id", ["00000000-0000-0000-0000-0000000000ff", "nao-e-uuid"])
def test_escritorio_inexistente_e_404(metodo, escritorio_id):
    resp = client.request(metodo.upper(), _url("procuracao", escritorio_id),
                          json={"secoes": []} if metodo == "put" else None)

    assert resp.status_code == 404
    assert resp.json()["detail"] == "escritorio nao encontrado"


@pytest.mark.parametrize("role", ["advogado", "assistente"])
@pytest.mark.parametrize("metodo", ["get", "put"])
def test_advogado_e_assistente_recebem_403(role, metodo):
    app.dependency_overrides[current_user] = lambda: {
        "user_id": "00000000-0000-0000-0000-000000000001", "login": "u@test", "nome": "U",
        "role": role, "escritorio_id": TEST_ESCRITORIO_ID,
    }

    resp = client.request(metodo.upper(), _url("procuracao"),
                          json={"secoes": []} if metodo == "put" else None)

    assert resp.status_code == 403
