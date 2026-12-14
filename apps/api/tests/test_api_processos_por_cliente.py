"""Processos por Cliente (spec processos-por-cliente).

Seam: os endpoints HTTP
`GET /reports/processos-por-cliente/{id_cliente}/reclamados` (opções do diálogo) e
`GET /reports/processos-por-cliente/{id_cliente}?id_reclamado=` (PDF).
Semeadura e leitura do PDF reaproveitam os helpers do Processos por Reclamado.
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.auth import Role
from apps.api.src.models.cliente import Cliente
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.reclamado import Reclamado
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
    _separadores,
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


def test_so_processos_do_cliente_contra_o_reclamado(client):
    a = _criar_cliente(client, nome="JOÃO DA SILVA JÚNIOR", cpf="529.982.247-25")
    b = _criar_cliente(client, nome="Maria Aparecida", cpf="111.444.777-35")
    rid = _seed_reclamado()
    outro = _seed_reclamado(razao="OUTRA EMPRESA", cnpj="33000167000101")
    _seed_processo(a, rid, numero="A-UM")
    _seed_processo(a, rid, numero="A-DOIS")
    _seed_processo(b, rid, numero="B-UM")
    _seed_processo(a, outro, numero="A-CONTRA-OUTRO")

    texto = _texto(_relatorio(client, a, rid).content)

    assert "A-UM" in texto and "A-DOIS" in texto
    assert "B-UM" not in texto and "Maria Aparecida" not in texto
    assert "A-CONTRA-OUTRO" not in texto


def test_ordem_data_de_autuacao_desc_sem_data_por_ultimo(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado()
    t0 = datetime(2024, 1, 1, tzinfo=timezone.utc)
    _seed_processo(cid, rid, numero="SEMDATA", created_at=t0)
    _seed_processo(cid, rid, numero="D2023", data_autua=date(2023, 5, 1))
    _seed_processo(cid, rid, numero="D2025", data_autua=date(2025, 5, 1))

    trechos = _trechos(_relatorio(client, cid, rid).content)
    ordem = sorted(["SEMDATA", "D2023", "D2025"], key=lambda n: _posicao(trechos, n))

    assert ordem == ["D2025", "D2023", "SEMDATA"]


@pytest.mark.parametrize("tipo, nome, documento", [
    ("pj", "ZORTEA CONSTRUÇÕES LTDA", "83.693.366/0012-73"),
    ("pf", "José da Silva", "987.654.321-00"),
])
def test_blocos_com_reclamado_e_cliente_e_documentos_formatados(client, tipo, nome, documento):
    cid = _criar_cliente(client, nome="JOÃO DA SILVA JÚNIOR", cpf="529.982.247-25")
    rid = _seed_reclamado(tipo=tipo, nome=nome, cpf="98765432100")
    _seed_processo(cid, rid)

    texto = _texto(_relatorio(client, cid, rid).content)

    assert nome in texto and documento in texto
    assert "JOÃO DA SILVA JÚNIOR" in texto and "529.982.247-25" in texto
    assert "enc:" not in texto


def test_timbre_do_escritorio_do_usuario(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado()
    _seed_processo(cid, rid)

    texto = _texto(_relatorio(client, cid, rid).content)

    assert "Setor Jurídico - Diniz Macedo Advogados" in texto
    assert ENDERECO_DINIZ in texto


# --- Valor da causa por papel ---------------------------------------------------


def _um_processo(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado()
    _seed_processo(cid, rid, valor=Decimal("100000.00"))
    return cid, rid


def test_assistente_gera_com_rotulo_mas_sem_o_valor(client):
    cid, rid = _um_processo(client)
    _como_assistente()

    r = _relatorio(client, cid, rid)

    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    assert "Valor da causa" in texto
    assert "100.000,00" not in texto


def test_advogado_ve_o_valor(client):
    assert "100.000,00" in _texto(_relatorio(client, *_um_processo(client)).content)


def test_admin_global_auto_vinculado_como_advogado_ve_o_valor(client):
    cid, rid = _um_processo(client)
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Admin Advogado", role=Role.ADMIN)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="admin")

    r = _relatorio(client, cid, rid)

    assert r.status_code == 200, r.text
    assert "100.000,00" in _texto(r.content)


# --- Paginação ------------------------------------------------------------------


def test_varias_paginas_com_titulo_de_continuacao_sem_timbre(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado()
    numeros = [f"{i:07d}-{i:02d}.2026.5.21.0001" for i in range(1, 9)]
    for i, numero in enumerate(numeros):
        _seed_processo(cid, rid, numero=numero, data_autua=date(2026, 1, 1) + timedelta(days=i))

    paginas = _paginas(_relatorio(client, cid, rid).content)

    total = len(paginas)
    assert total >= 2
    for i, texto in enumerate(paginas, start=1):
        assert f"Página {i} de {total}" in texto
        assert "Processo por Cliente" in texto
        assert "Processo por Reclamado" not in texto
    assert "Setor Jurídico - Diniz Macedo Advogados" in paginas[0]
    for texto in paginas[1:]:
        assert "Setor Jurídico" not in texto
    sem_espacos = ["".join(t.split()) for t in paginas]
    for numero in numeros:
        assert sum(numero in t for t in sem_espacos) == 1, numero


def test_sem_regua_entre_fichas(client):
    # O separador é só do "Gerar PDF" (/reports/processos); esta réplica do Access não o tem.
    cid = _criar_cliente(client)
    rid = _seed_reclamado()
    for i in range(3):
        _seed_processo(cid, rid, numero=f"P-{i}", data_autua=date(2026, 1, 1) + timedelta(days=i))

    assert _separadores(_relatorio(client, cid, rid).content, "Processo por Cliente") == []


# --- Erros ----------------------------------------------------------------------


@pytest.mark.parametrize("cliente, reclamado, campo", [
    ("nao-e-uuid", "00000000-0000-0000-0000-00000000dead", "id_cliente"),
    ("00000000-0000-0000-0000-00000000dead", "nao-e-uuid", "id_reclamado"),
])
def test_id_malformado_e_422(client, cliente, reclamado, campo):
    r = _relatorio(client, cliente, reclamado)
    assert r.status_code == 422
    assert r.json() == {"detail": f"{campo} em formato inválido"}


def test_sem_id_reclamado_e_422(client):
    r = client.get(f"/reports/processos-por-cliente/{_criar_cliente(client)}")
    assert r.status_code == 422


def test_cliente_inexistente_ou_de_outro_escritorio_e_404(client):
    cid, rid = _um_processo(client)
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza")
    _seed_usuario(ADVOGADO_B, ESCRITORIO_B, "Ana Souza")
    _login_como(ADVOGADO_B, ESCRITORIO_B)
    rid_b = _seed_reclamado(ESCRITORIO_B)

    for alvo in (cid, "00000000-0000-0000-0000-00000000dead"):
        r = _relatorio(client, alvo, rid_b)
        assert r.status_code == 404
        assert r.json() == {"detail": MSG_CLIENTE_404}


def test_reclamado_inexistente_ou_de_outro_escritorio_e_404(client):
    cid, _ = _um_processo(client)
    rid_b = _seed_reclamado(ESCRITORIO_B)
    _seed_processo(cid, rid_b, ESCRITORIO_B)

    for alvo in (rid_b, "00000000-0000-0000-0000-00000000dead"):
        r = _relatorio(client, cid, alvo)
        assert r.status_code == 404
        assert r.json() == {"detail": MSG_RECLAMADO_404}


def test_par_sem_processos_e_404(client):
    cid, _ = _um_processo(client)
    outro = _seed_reclamado(razao="OUTRA EMPRESA", cnpj="33000167000101")
    _seed_processo(_criar_cliente(client, nome="Maria", cpf="111.444.777-35"), outro)

    r = _relatorio(client, cid, outro)

    assert r.status_code == 404
    assert r.json() == {"detail": "Nenhum processo deste cliente contra este reclamado"}


def test_sem_vinculo_recebe_403(client):
    cid, rid = _um_processo(client)
    _login_como(USUARIO_A2, None)

    r = _relatorio(client, cid, rid)

    assert r.status_code == 403
    assert r.json() == {"detail": "sem vínculo com o escritório"}


def test_escritorio_inexistente_e_404(client):
    cid, rid = _um_processo(client)
    with Session(database.engine) as s:
        s.delete(s.get(Escritorio, UUID(ESCRITORIO_A)))
        s.commit()

    r = _relatorio(client, cid, rid)

    assert r.status_code == 404
    assert r.json() == {"detail": "Escritório do usuário não encontrado"}


_CIFRADO_INVALIDO = "enc:v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"


@pytest.mark.parametrize("modelo, campo, parte", [
    (Reclamado, "cnpj", "reclamado"),
    (Cliente, "cpf", "cliente"),
])
def test_documento_que_nao_decifra_e_500(client, modelo, campo, parte):
    cid, rid = _um_processo(client)
    with Session(database.engine) as s:
        row = s.get(modelo, UUID(rid if modelo is Reclamado else cid))
        setattr(row, campo, _CIFRADO_INVALIDO)
        s.add(row)
        s.commit()

    r = _relatorio(client, cid, rid)

    assert r.status_code == 500
    assert r.json() == {"detail": f"Não foi possível decifrar os dados sensíveis do {parte}"}
