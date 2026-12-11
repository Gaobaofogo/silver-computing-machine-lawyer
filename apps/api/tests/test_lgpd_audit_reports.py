"""Auditoria LGPD em /reports (declaracao-hipossuficiencia/05, procuracao-por-cliente-access/04,
contrato-por-cliente/04, processos-por-reclamado/03, processos-por-cliente/01,
relatorio-processo/01).

Um GET à Declaração de Hipossuficiência, à Procuração por Cliente, às duas rotas
do Contrato por Cliente, ao Processos por Reclamado, às duas do Processos por Cliente ou ao Relatório do Processo gera uma linha em logs_acesso com apenas metadados:
nenhum conteúdo do PDF, CPF/CNPJ ou OAB do advogado é registrado."""
import json
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine

from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.auth import Role
from apps.api.src.models.cliente import Cliente, EstadoCivil
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.processo import Processo
from apps.api.src.models.reclamado import Reclamado
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user
from apps.api.src.services.crypto import encrypt

PW = "Admin#2026a"
CPF = "123.456.789-09"
OAB_NUMERO = "7.984"
CLIENTE_ID = UUID("00000000-0000-0000-0000-0000000000c1")
PROCESSO_ID = UUID("00000000-0000-0000-0000-0000000000d1")
RECLAMADO_ID = UUID("00000000-0000-0000-0000-0000000000e1")
CNPJ_RECLAMADO = "83693366001273"


@pytest.fixture()
def client():
    test_engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    original = database.engine
    database.engine = test_engine
    database.init_db()

    def override_db():
        with Session(test_engine) as session:
            yield session

    app.dependency_overrides[database.get_db] = override_db
    with Session(test_engine) as s:
        adm = create_user(s, "admin@test", "Administrador", Role.ADMIN, PW)
        adm.oab_uf, adm.oab_numero = "RN", OAB_NUMERO
        s.add(adm)
        esc = Escritorio(
            razao_social="Escritório Teste", nome_fantasia="Teste", cnpj="11.111.111/1111-11",
            endereco="Rua de Teste, 123", telefone="(11) 11111-1111", email="a@b.com",
            responsavel_id=adm.user_id,
        )
        s.add(esc); s.flush()
        s.add(VinculoEscritorio(user_id=adm.user_id, escritorio_id=esc.escritorio_id, role="advogado"))
        s.add(Cliente(
            escritorio_id=esc.escritorio_id, cliente_id=CLIENTE_ID,
            nome_completo="João da Silva", cpf=CPF, telefone="(11) 11111-1111",
            endereco={"logradouro": "Avenida", "numero": "100", "complemento": None,
                      "bairro": "Centro", "cidade": "Mossoró", "uf": "RN", "cep": "59625-620"},
            estado_civil=EstadoCivil.CASADO, profissao="Advogado",
        ))
        reclamado = Reclamado(
            reclamado_id=RECLAMADO_ID,
            escritorio_id=esc.escritorio_id, tipo="pj", razao="Empresa Reclamada Ltda",
            cnpj=encrypt(CNPJ_RECLAMADO),
            endereco={"logradouro": "Rua B", "numero": "1", "bairro": "Centro",
                      "cidade": "Natal", "uf": "RN", "cep": "59000-000"},
        )
        s.add(reclamado); s.flush()
        s.add(Processo(
            processo_id=PROCESSO_ID, id_cliente=CLIENTE_ID, id_escritorio=esc.escritorio_id,
            id_reclamado=reclamado.reclamado_id, id_area="Trabalhista", id_rito="Ordinario",
            observacao="Observação sigilosa do processo",
        ))
        s.commit()

    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        database.engine = original


def _login(client):
    r = client.post("/auth/login", json={"login": "admin@test", "password": PW})
    assert r.status_code == 200
    return r.cookies.get("access_token")


def test_get_declaracao_hipossuficiencia_gera_log_de_acesso_sem_conteudo(client):
    cookie = _login(client)
    report_path = f"/reports/hipossufencia/{CLIENTE_ID}"

    client.get(report_path, cookies={"access_token": cookie})

    r = client.get("/admin/logs_acesso", cookies={"access_token": cookie})
    assert r.status_code == 200
    logs = [l for l in r.json()["logs"] if l["path"] == report_path]
    assert len(logs) == 1
    assert logs[0]["op"] == "GET"

    dump = json.dumps(logs[0])
    assert "123.456.789" not in dump and "12345678909" not in dump
    assert "%PDF" not in dump


def test_get_procuracao_por_cliente_gera_log_de_acesso_sem_conteudo(client):
    cookie = _login(client)
    report_path = f"/reports/procuracao/{CLIENTE_ID}"

    r = client.get(report_path, cookies={"access_token": cookie})
    assert r.status_code == 200

    r = client.get("/admin/logs_acesso", cookies={"access_token": cookie})
    assert r.status_code == 200
    logs = [l for l in r.json()["logs"] if l["path"] == report_path]
    assert len(logs) == 1
    assert logs[0]["op"] == "GET"

    dump = json.dumps(logs[0])
    assert "123.456.789" not in dump and "12345678909" not in dump
    assert "%PDF" not in dump
    assert OAB_NUMERO not in dump and "7984" not in dump


@pytest.mark.parametrize("report_path, query", [
    (f"/reports/contrato/{CLIENTE_ID}/processos", None),
    (f"/reports/contrato/{CLIENTE_ID}", {"id_processo": str(PROCESSO_ID)}),
    (f"/reports/processos-por-reclamado/{RECLAMADO_ID}", None),
    (f"/reports/processos-por-cliente/{CLIENTE_ID}/reclamados", None),
    (f"/reports/processos-por-cliente/{CLIENTE_ID}", {"id_reclamado": str(RECLAMADO_ID)}),
    (f"/reports/processo/{PROCESSO_ID}", None),
], ids=["contrato-listagem", "contrato-pdf", "processos-por-reclamado",
        "processos-por-cliente-opcoes", "processos-por-cliente-pdf", "relatorio-processo"])
def test_get_relatorio_com_documentos_gera_log_de_acesso_sem_conteudo(client, report_path, query):
    cookie = _login(client)

    r = client.get(report_path, params=query, cookies={"access_token": cookie})
    assert r.status_code == 200, r.text

    r = client.get("/admin/logs_acesso", cookies={"access_token": cookie})
    assert r.status_code == 200
    logs = [l for l in r.json()["logs"] if l["path"] == report_path]
    assert len(logs) == 1
    assert logs[0]["op"] == "GET"

    dump = json.dumps(logs[0])
    assert "123.456.789" not in dump and "12345678909" not in dump
    assert CNPJ_RECLAMADO not in dump and "83.693.366" not in dump
    assert "%PDF" not in dump and "sigilosa" not in dump
    assert OAB_NUMERO not in dump and "7984" not in dump
