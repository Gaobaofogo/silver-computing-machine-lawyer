"""Processos por Cliente (spec processos-por-cliente).

Seam: os endpoints HTTP
`GET /reports/processos-por-cliente/{id_cliente}/reclamados` (opções do diálogo) e
`GET /reports/processos-por-cliente/{id_cliente}?id_reclamado=` (PDF).
Semeadura e leitura do PDF reaproveitam os helpers do Processos por Reclamado.
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from apps.api.src.main import app
from apps.api.src.models.auth import Role
from apps.api.tests.test_api_processos_por_reclamado import (
    ADVOGADO_A,
    ADVOGADO_B,
    ENDERECO_DINIZ,
    ESCRITORIO_A,
    ESCRITORIO_B,
    USUARIO_A2,
    _criar_cliente,
    _login_como,
    _seed_escritorio,
    _seed_processo,
    _seed_reclamado,
    _seed_usuario,
    _paginas,
    _posicao,
    _texto,
    _trechos,
)


@pytest.fixture
def client():
    _seed_escritorio(ESCRITORIO_A, "Diniz Macedo Advogados", endereco=ENDERECO_DINIZ)
    _seed_usuario(ADVOGADO_A, ESCRITORIO_A, "Joel Martins de Macedo Filho")
    _login_como(ADVOGADO_A, ESCRITORIO_A)
    return TestClient(app)


MSG_CLIENTE_404 = "Cliente não encontrado ou não pertence ao seu escritório"
MSG_RECLAMADO_404 = "Reclamado não encontrado ou não pertence ao seu escritório"


def _como_assistente():
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Assis Tente", papel="assistente",
                  role=Role.ASSISTENTE)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="assistente")


def _opcoes(client, cliente_id):
    return client.get(f"/reports/processos-por-cliente/{cliente_id}/reclamados")


# --- Opções do diálogo ----------------------------------------------------------


def test_opcoes_um_item_por_reclamado_ordenado_por_nome_com_contagem(client):
    cid = _criar_cliente(client)
    zortea = _seed_reclamado(razao="ZORTEA CONSTRUÇÕES LTDA")
    jose = _seed_reclamado(tipo="pf", nome="José da Silva", cpf="98765432100")
    _seed_processo(cid, zortea, numero="Z1")
    _seed_processo(cid, zortea, numero="Z2")
    _seed_processo(cid, jose, numero="J1")

    r = _opcoes(client, cid)

    assert r.status_code == 200, r.text
    assert r.json() == {"reclamados": [
        {"reclamado_id": jose, "nome": "José da Silva", "quantidade_processos": 1},
        {"reclamado_id": zortea, "nome": "ZORTEA CONSTRUÇÕES LTDA", "quantidade_processos": 2},
    ]}


def test_opcoes_ignoram_processos_de_outros_clientes_e_escritorios(client):
    cid = _criar_cliente(client)
    outro_cliente = _criar_cliente(client, nome="Maria Aparecida", cpf="111.444.777-35")
    meu = _seed_reclamado(razao="MEU RECLAMADO")
    so_do_outro = _seed_reclamado(razao="SÓ DO OUTRO CLIENTE", cnpj="33000167000101")
    de_outro_escritorio = _seed_reclamado(ESCRITORIO_B, razao="DE OUTRO ESCRITÓRIO")
    _seed_processo(cid, meu)
    _seed_processo(outro_cliente, meu)
    _seed_processo(outro_cliente, so_do_outro)
    _seed_processo(cid, de_outro_escritorio, ESCRITORIO_B)

    r = _opcoes(client, cid)

    assert r.status_code == 200, r.text
    assert r.json() == {"reclamados": [
        {"reclamado_id": meu, "nome": "MEU RECLAMADO", "quantidade_processos": 1},
    ]}


def test_opcoes_de_cliente_sem_processos_e_lista_vazia(client):
    r = _opcoes(client, _criar_cliente(client))
    assert r.status_code == 200, r.text
    assert r.json() == {"reclamados": []}


def test_opcoes_nao_expoem_documentos_valores_ou_observacoes(client):
    cid = _criar_cliente(client)
    _seed_processo(cid, _seed_reclamado(), valor=Decimal("98765.43"),
                   observacao="Observação sigilosa")
    _seed_processo(cid, _seed_reclamado(tipo="pf", nome="José da Silva", cpf="98765432100"))

    corpo = _opcoes(client, cid).text

    for proibido in ("83693366001273", "83.693.366", "98765432100", "987.654.321",
                     "123.456.789", "12345678909", "98765", "sigilosa", "enc:"):
        assert proibido not in corpo, proibido


def test_opcoes_com_id_malformado_e_422(client):
    r = _opcoes(client, "nao-e-uuid")
    assert r.status_code == 422
    assert r.json() == {"detail": "id_cliente em formato inválido"}


def test_opcoes_de_cliente_inexistente_ou_de_outro_escritorio_e_404(client):
    cid = _criar_cliente(client)
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza")
    _seed_usuario(ADVOGADO_B, ESCRITORIO_B, "Ana Souza")
    _login_como(ADVOGADO_B, ESCRITORIO_B)

    for alvo in (cid, "00000000-0000-0000-0000-00000000dead"):
        r = _opcoes(client, alvo)
        assert r.status_code == 404
        assert r.json() == {"detail": MSG_CLIENTE_404}


def test_opcoes_sem_vinculo_recebem_403(client):
    cid = _criar_cliente(client)
    _login_como(USUARIO_A2, None)

    r = _opcoes(client, cid)

    assert r.status_code == 403
    assert r.json() == {"detail": "sem vínculo com o escritório"}


def test_assistente_ve_as_opcoes(client):
    cid = _criar_cliente(client)
    _seed_processo(cid, _seed_reclamado())
    _como_assistente()

    r = _opcoes(client, cid)

    assert r.status_code == 200, r.text
    assert len(r.json()["reclamados"]) == 1


# --- PDF ------------------------------------------------------------------------


def _relatorio(client, cliente_id, reclamado_id):
    return client.get(f"/reports/processos-por-cliente/{cliente_id}",
                      params={"id_reclamado": reclamado_id})


def test_contrato_do_download_e_titulo(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado()
    _seed_processo(cid, rid)

    r = _relatorio(client, cid, rid)

    assert r.status_code == 200, r.text
    assert r.headers["Content-Type"] == "application/pdf"
    assert r.headers["Content-Disposition"] == (
        f"attachment; filename=processos_por_cliente_{cid}_{rid}.pdf"
    )
    assert r.content.startswith(b"%PDF")
    texto = _texto(r.content)
    assert "Processo por Cliente" in texto
    assert "Processo por Reclamado" not in texto
