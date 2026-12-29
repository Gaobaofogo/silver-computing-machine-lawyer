"""Os três PDFs imprimem as Seções salvas pela API (spec escritorio-secoes-dos-documentos, seam 1).

O admin grava as Seções com `PUT /escritorios/{id}/documentos/{documento}`; o
advogado do Escritório emite os PDFs, lidos com pypdf.
"""
import io
import re
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.tests._partes import seed_partes

ESCRITORIO_A = "00000000-0000-0000-0000-0000000000a1"
ESCRITORIO_B = "00000000-0000-0000-0000-0000000000b2"
ADMIN = "00000000-0000-0000-0000-000000000000"  # Responsável pelos dois Escritórios
ADVOGADO_A = "00000000-0000-0000-0000-00000000a001"

client = TestClient(app)


def _corpo(*paragrafos: str) -> dict:
    return {"type": "doc", "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": p}]} for p in paragrafos]}


def _seed_escritorio(escritorio_id: str, nome: str) -> None:
    with Session(database.engine) as s:
        s.add(Escritorio(
            escritorio_id=UUID(escritorio_id), razao_social=f"{nome} Ltda", nome_fantasia=nome,
            cnpj="11.111.111/0001-11", endereco="Rua do Escritório, 1", telefone="(84) 3321-4225",
            responsavel_id=UUID(ADMIN),
        ))
        s.commit()


def _como(role: str, escritorio_id: str | None, user_id: str = ADVOGADO_A) -> None:
    app.dependency_overrides[current_user] = lambda: {
        "user_id": user_id, "login": "u@test", "nome": "U", "role": role,
        "escritorio_id": escritorio_id,
    }


def _salva(escritorio_id: str, documento: str, secoes, contratado=None) -> None:
    _como("admin", None, ADMIN)
    body = {"secoes": secoes}
    if documento == "contrato":
        body["contratado"] = contratado
    r = client.put(f"/escritorios/{escritorio_id}/documentos/{documento}", json=body)
    assert r.status_code == 200, r.text


@pytest.fixture
def ids():
    """Escritórios A e B; advogado de A logado, com um Cliente e um Processo."""
    _seed_escritorio(ESCRITORIO_A, "Diniz Macedo")
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza")
    with Session(database.engine) as s:
        s.add(User(user_id=UUID(ADVOGADO_A), login="adv-a@test", nome="Joel Macedo",
                   role=Role.ADVOGADO, senha_hash="$2b$12$" + "x" * 53,
                   oab_uf="RN", oab_numero="1.851"))
        s.add(VinculoEscritorio(user_id=UUID(ADVOGADO_A), escritorio_id=UUID(ESCRITORIO_A),
                                role="advogado"))
        s.commit()
    _como("advogado", ESCRITORIO_A)
    partes = seed_partes(client)
    r = client.post("/processos", json={**partes, "id_area": "Trabalhista", "id_rito": "Ordinario"})
    assert r.status_code == 201, r.text
    yield partes["id_cliente"], r.json()["processo"]["id"]
    app.dependency_overrides.pop(current_user, None)


def _linhas(documento: str, cliente_id: str, processo_id: str) -> list[str]:
    _como("advogado", ESCRITORIO_A)
    url = {
        "declaracao-hipossuficiencia": f"/reports/hipossufencia/{cliente_id}",
        "procuracao": f"/reports/procuracao/{cliente_id}",
        "contrato": f"/reports/contrato/{cliente_id}?id_processo={processo_id}",
    }[documento]
    r = client.get(url)
    assert r.status_code == 200, r.text
    texto = "\n".join(p.extract_text() for p in PdfReader(io.BytesIO(r.content)).pages)
    return [re.sub(r"\s+", " ", l).strip() for l in texto.splitlines() if l.strip()]


SECOES = [
    {"titulo": "Poderes", "corpo": _corpo("Poderes da cláusula ad judicia.")},
    {"titulo": None, "corpo": _corpo("Parágrafo sem título.")},
    {"titulo": "Confidencialidade", "corpo": None},
    {"titulo": "Foro", "corpo": _corpo("Comarca de Mossoró.")},
]


@pytest.mark.parametrize("documento, cabecalhos", [
    ("procuracao", ["2 - PODERES", "3 - CONFIDENCIALIDADE", "4 - FORO"]),
    ("contrato", ["3 - PODERES", "4 - CONFIDENCIALIDADE", "5 - FORO"]),
    ("declaracao-hipossuficiencia", ["PODERES", "CONFIDENCIALIDADE", "FORO"]),
])
def test_pdf_imprime_as_secoes_salvas_numeradas_pela_posicao(ids, documento, cabecalhos):
    _salva(ESCRITORIO_A, documento, SECOES)

    linhas = _linhas(documento, *ids)

    poderes, confidencialidade, foro = (linhas.index(c) for c in cabecalhos)
    assert linhas[poderes + 1] == "Poderes da cláusula ad judicia."
    assert linhas[poderes + 2] == "Parágrafo sem título."  # sem título: sem número
    assert confidencialidade == poderes + 3  # só título: só o cabeçalho
    assert foro == confidencialidade + 1
    assert linhas[foro + 1] == "Comarca de Mossoró."


def test_contratado_salvo_sai_sob_contratado(ids):
    _salva(ESCRITORIO_A, "contrato", [], contratado=_corpo("Dra. Ana Souza, advogada."))

    linhas = _linhas("contrato", *ids)

    assert linhas[linhas.index("CONTRATADO") + 1] == "Dra. Ana Souza, advogada."


@pytest.mark.parametrize("documento", ["declaracao-hipossuficiencia", "procuracao", "contrato"])
def test_secoes_de_outro_escritorio_nunca_aparecem(ids, documento):
    _salva(ESCRITORIO_B, documento, [{"titulo": "Cláusula de B", "corpo": _corpo("Texto de B.")}],
           contratado=_corpo("Contratado de B."))
    _salva(ESCRITORIO_A, documento, [{"titulo": "Cláusula de A", "corpo": _corpo("Texto de A.")}])

    texto = " ".join(_linhas(documento, *ids))

    assert "CLÁUSULA DE A" in texto and "Texto de A." in texto
    assert "Texto de B." not in texto
    assert "CLÁUSULA DE B" not in texto
    assert "Contratado de B." not in texto


@pytest.mark.parametrize("documento", ["declaracao-hipossuficiencia", "procuracao", "contrato"])
def test_lista_vazia_ainda_emite_os_blocos_fixos(ids, documento):
    _salva(ESCRITORIO_A, documento, [])

    linhas = _linhas(documento, *ids)

    assert any(l.startswith("Mossoró - RN, ") for l in linhas)
    assert linhas[-1] == "Página 1 de 1"
    fixos = {"1 - OUTORGANTE", "2 - O OBJETO DO CONTRATO"}
    assert not any(re.match(r"\d+ - ", l) and l not in fixos for l in linhas)


@pytest.mark.parametrize("documento", ["declaracao-hipossuficiencia", "procuracao", "contrato"])
def test_secao_com_marcas_inline_emite_e_o_texto_sai_no_pdf(ids, documento):
    corpo = {"type": "doc", "content": [{"type": "paragraph", "content": [
        {"type": "text", "text": "Parte em ", "marks": [{"type": "italic"}]},
        {"type": "text", "text": "negrito", "marks": [{"type": "bold"}, {"type": "underline"}]},
        {"type": "text", "text": " e realce.", "marks": [{"type": "highlight"}, {"type": "strike"}]},
    ]}]}
    _salva(ESCRITORIO_A, documento, [{"titulo": "Destaques", "corpo": corpo}])

    linhas = _linhas(documento, *ids)

    assert "Parte em negrito e realce." in linhas


@pytest.mark.parametrize("documento", ["declaracao-hipossuficiencia", "procuracao", "contrato"])
def test_secao_alinhada_com_tamanho_e_cor_emite_e_o_texto_sai_no_pdf(ids, documento):
    corpo = {"type": "doc", "content": [
        {"type": "paragraph", "attrs": {"textAlign": "center"}, "content": [
            {"type": "text", "text": "Aviso", "marks": [
                {"type": "textStyle", "attrs": {"fontSize": "titulo", "color": "#8b0000"}}]}]},
        {"type": "paragraph", "attrs": {"textAlign": "right"}, "content": [
            {"type": "text", "text": "Nota pequena.", "marks": [
                {"type": "textStyle", "attrs": {"fontSize": "pequeno", "color": "#006400"}}]}]},
    ]}
    _salva(ESCRITORIO_A, documento, [{"titulo": "Avisos", "corpo": corpo}])

    linhas = _linhas(documento, *ids)

    assert "Aviso" in linhas
    assert "Nota pequena." in linhas
