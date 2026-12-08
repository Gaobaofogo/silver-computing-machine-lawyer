"""Contrato por Cliente (spec contrato-por-cliente).

Seam: os endpoints HTTP `GET /reports/contrato/{id_cliente}/processos` e
`GET /reports/contrato/{id_cliente}?id_processo=...`. O usuário logado é
simulado pelo override de `current_user` e semeado no banco (User +
VinculoEscritorio), porque a rota lê o papel do vínculo. Reclamados e
Processos são semeados direto no banco (CPF/CNPJ cifrados como em produção).
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.processo import Processo
from apps.api.src.models.reclamado import Reclamado
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.crypto import encrypt

ESCRITORIO_A = "00000000-0000-0000-0000-0000000000a1"
ESCRITORIO_B = "00000000-0000-0000-0000-0000000000b2"
ADVOGADO_A = "00000000-0000-0000-0000-00000000a001"
USUARIO_A2 = "00000000-0000-0000-0000-00000000a002"
ADVOGADO_B = "00000000-0000-0000-0000-00000000b001"

MSG_GATE = "apenas advogados vinculados ao escritório podem gerar o contrato"
MSG_CLIENTE_404 = "Cliente não encontrado ou não pertence ao seu escritório"

ENDERECO = {
    "logradouro": "Rua das Acácias", "numero": "123", "bairro": "Petrópolis",
    "cidade": "Natal", "uf": "RN", "cep": "59064-365",
}


# --- Semeadura ----------------------------------------------------------------


def _seed_escritorio(escritorio_id, nome_fantasia):
    with Session(database.engine) as s:
        s.add(Escritorio(
            escritorio_id=UUID(escritorio_id),
            razao_social=f"{nome_fantasia} Ltda",
            nome_fantasia=nome_fantasia,
            cnpj="11.111.111/0001-11",
            endereco="Rua do Escritório, 1 - Mossoró - RN",
            telefone="(84) 3321-4225",
            email="contato@escritorio.test",
            responsavel_id=UUID("00000000-0000-0000-0000-000000000001"),
        ))
        s.commit()


def _seed_usuario(user_id, escritorio_id, nome, *, papel="advogado", role=Role.ADVOGADO):
    with Session(database.engine) as s:
        s.add(User(
            user_id=UUID(user_id),
            login=f"user-{user_id[-4:]}@test",
            nome=nome,
            role=role,
            senha_hash="$2b$12$" + "x" * 53,
            oab_uf="RN",
            oab_numero="1.851",
        ))
        s.add(VinculoEscritorio(user_id=UUID(user_id), escritorio_id=UUID(escritorio_id), role=papel))
        s.commit()


def _login_como(user_id, escritorio_id, role="advogado"):
    app.dependency_overrides[current_user] = lambda: {
        "user_id": user_id,
        "login": f"user-{user_id[-4:]}@test",
        "nome": "Usuário Teste",
        "role": role,
        "escritorio_id": escritorio_id,
    }


def _criar_cliente(client, nome="Carlos Drumond de Andrade", cpf="123.456.789-00"):
    r = client.post("/clientes", json={
        "nome_completo": nome, "cpf": cpf, "telefone": "84999991234",
        "endereco": ENDERECO, "estado_civil": "Casado", "profissao": "Escritor",
    })
    assert r.status_code == 201, r.text
    return r.json()["cliente"]["id"]


def _seed_reclamado(escritorio_id, *, tipo="pj", nome=None, razao=None, cpf=None, cnpj=None):
    with Session(database.engine) as s:
        row = Reclamado(
            escritorio_id=UUID(escritorio_id), tipo=tipo, nome=nome, razao=razao,
            cpf=encrypt(cpf) if cpf else None, cnpj=encrypt(cnpj) if cnpj else None,
            endereco=ENDERECO,
        )
        s.add(row)
        s.commit()
        return str(row.reclamado_id)


def _seed_processo(cliente_id, reclamado_id, escritorio_id=ESCRITORIO_A, *, numero=None,
                   data_autua=None, area="Trabalhista", rito="Ordinario",
                   created_at=None, observacao="Observação sigilosa do processo"):
    with Session(database.engine) as s:
        row = Processo(
            id_cliente=UUID(cliente_id), id_escritorio=UUID(escritorio_id),
            id_reclamado=UUID(reclamado_id), numero_processo=numero, data_autua=data_autua,
            valor_causa=Decimal("5000.00"), id_area=area, id_rito=rito, observacao=observacao,
        )
        if created_at is not None:
            row.created_at = created_at
        s.add(row)
        s.commit()
        return str(row.processo_id)


def _listar(client, cliente_id):
    return client.get(f"/reports/contrato/{cliente_id}/processos")


# --- Fixtures -------------------------------------------------------------------


@pytest.fixture
def client():
    _seed_escritorio(ESCRITORIO_A, "Diniz Macedo Advogados")
    _seed_usuario(ADVOGADO_A, ESCRITORIO_A, "Joel Martins de Macedo Filho")
    _login_como(ADVOGADO_A, ESCRITORIO_A)
    return TestClient(app)


# --- Listagem dos Processos do Cliente -------------------------------------------


def test_lista_processo_do_cliente_com_rotulos_de_exibicao(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado(ESCRITORIO_A, tipo="pj", razao="Petrobras S.A.", cnpj="33000167000101")
    pid = _seed_processo(cid, rid, numero="0000123-45.2024.5.21.0001",
                         data_autua=date(2024, 3, 15), area="Trabalhista", rito="Sumario")

    r = _listar(client, cid)

    assert r.status_code == 200, r.text
    assert r.json() == {"processos": [{
        "processo_id": pid,
        "numero_processo": "0000123-45.2024.5.21.0001",
        "data_autua": "2024-03-15",
        "area": "Direito do Trabalho",
        "rito": "Sumário",
        "reclamado_nome": "Petrobras S.A.",
    }]}


def test_reclamado_pessoa_fisica_usa_o_nome(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado(ESCRITORIO_A, tipo="pf", nome="José da Silva", cpf="98765432100")
    _seed_processo(cid, rid)

    [item] = _listar(client, cid).json()["processos"]

    assert item["reclamado_nome"] == "José da Silva"


@pytest.mark.parametrize("area, rotulo", [
    ("Trabalhista", "Direito do Trabalho"),
    ("Civel", "Direito Civil"),
    ("Previdenciario", "Direito Previdenciário"),
    ("Tributario", "Direito Tributário"),
    ("Penal", "Direito Penal"),
])
def test_rotulo_da_area(client, area, rotulo):
    cid = _criar_cliente(client)
    _seed_processo(cid, _seed_reclamado(ESCRITORIO_A, razao="Empresa"), area=area)

    [item] = _listar(client, cid).json()["processos"]

    assert item["area"] == rotulo


@pytest.mark.parametrize("rito, rotulo", [
    ("Ordinario", "Ordinário"), ("Sumario", "Sumário"), ("Especial", "Especial"),
])
def test_rotulo_do_rito(client, rito, rotulo):
    cid = _criar_cliente(client)
    _seed_processo(cid, _seed_reclamado(ESCRITORIO_A, razao="Empresa"), rito=rito)

    [item] = _listar(client, cid).json()["processos"]

    assert item["rito"] == rotulo


def test_processo_sem_numero_nem_data_vem_com_null(client):
    cid = _criar_cliente(client)
    _seed_processo(cid, _seed_reclamado(ESCRITORIO_A, razao="Empresa"))

    [item] = _listar(client, cid).json()["processos"]

    assert item["numero_processo"] is None
    assert item["data_autua"] is None


def test_lista_so_os_processos_deste_cliente_neste_escritorio(client):
    cid = _criar_cliente(client)
    outro = _criar_cliente(client, nome="Outro Cliente", cpf="111.444.777-35")
    rid = _seed_reclamado(ESCRITORIO_A, razao="Empresa")
    meu = _seed_processo(cid, rid, numero="meu")
    _seed_processo(outro, rid, numero="do outro cliente")
    _seed_processo(cid, _seed_reclamado(ESCRITORIO_B, razao="Alheia"), ESCRITORIO_B,
                   numero="de outro escritório")

    processos = _listar(client, cid).json()["processos"]

    assert [p["processo_id"] for p in processos] == [meu]


def test_ordem_data_autuacao_desc_nulas_por_ultimo_depois_criacao_desc(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado(ESCRITORIO_A, razao="Empresa")
    t0 = datetime(2024, 1, 1, tzinfo=timezone.utc)
    _seed_processo(cid, rid, numero="sem data, antigo", created_at=t0)
    _seed_processo(cid, rid, numero="2023", data_autua=date(2023, 5, 1), created_at=t0)
    _seed_processo(cid, rid, numero="sem data, recente", created_at=t0 + timedelta(days=2))
    _seed_processo(cid, rid, numero="2024, antigo", data_autua=date(2024, 5, 1), created_at=t0)
    _seed_processo(cid, rid, numero="2024, recente", data_autua=date(2024, 5, 1),
                   created_at=t0 + timedelta(days=1))

    numeros = [p["numero_processo"] for p in _listar(client, cid).json()["processos"]]

    assert numeros == [
        "2024, recente", "2024, antigo", "2023", "sem data, recente", "sem data, antigo",
    ]


def test_nunca_expoe_valor_da_causa_documentos_nem_observacoes(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado(ESCRITORIO_A, tipo="pj", razao="Empresa", cnpj="33000167000101")
    _seed_processo(cid, rid, observacao="Observação sigilosa do processo")

    r = _listar(client, cid)

    [item] = r.json()["processos"]
    assert set(item) == {
        "processo_id", "numero_processo", "data_autua", "area", "rito", "reclamado_nome",
    }
    for proibido in ("5000", "33000167000101", "33.000.167", "Observação sigilosa"):
        assert proibido not in r.text


def test_cliente_sem_processos_devolve_lista_vazia(client):
    cid = _criar_cliente(client)

    r = _listar(client, cid)

    assert r.status_code == 200
    assert r.json() == {"processos": []}


# --- Gate e erros --------------------------------------------------------------------


def test_id_cliente_malformado_e_422(client):
    assert _listar(client, "nao-e-uuid").status_code == 422


def test_cliente_inexistente_e_404(client):
    r = _listar(client, "00000000-0000-0000-0000-00000000dead")
    assert r.status_code == 404
    assert r.json() == {"detail": MSG_CLIENTE_404}


def test_cliente_de_outro_escritorio_e_404(client):
    cid = _criar_cliente(client)
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza")
    _seed_usuario(ADVOGADO_B, ESCRITORIO_B, "Ana Souza")
    _login_como(ADVOGADO_B, ESCRITORIO_B)

    r = _listar(client, cid)

    assert r.status_code == 404
    assert r.json() == {"detail": MSG_CLIENTE_404}


def test_assistente_recebe_403_com_a_mensagem_do_contrato(client):
    cid = _criar_cliente(client)
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Assis Tente", papel="assistente",
                  role=Role.ASSISTENTE)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="assistente")

    r = _listar(client, cid)

    assert r.status_code == 403
    assert r.json() == {"detail": MSG_GATE}


def test_sem_vinculo_recebe_403(client):
    cid = _criar_cliente(client)
    _login_como(USUARIO_A2, None)

    r = _listar(client, cid)

    assert r.status_code == 403
    assert r.json() == {"detail": "sem vínculo com o escritório"}


def test_admin_global_auto_vinculado_como_advogado_lista(client):
    cid = _criar_cliente(client)
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Admin Advogado", role=Role.ADMIN)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="admin")

    assert _listar(client, cid).status_code == 200
