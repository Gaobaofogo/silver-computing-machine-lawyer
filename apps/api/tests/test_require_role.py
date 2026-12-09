"""Ticket 03 — require_role dependency + LGPD audit middleware."""
import os
import pytest
from datetime import datetime, timezone
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

from apps.api.src.main import app
from apps.api.src.infra import database
from apps.api.src.models.audit import LogsAcesso
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user
from apps.api.tests._partes import seed_partes

PW = "Admin#2026a"
LOGIN = "admin@test"

TEST_ESCRITORIO_ID = "00000000-0000-0000-0000-000000000099"


@pytest.fixture()
def client():
    test_engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    original = database.engine
    database.engine = test_engine
    database.init_db()

    def override_db():
        with Session(test_engine) as session:
            yield session

    app.dependency_overrides[database.get_db] = override_db
    with Session(test_engine) as s:
        adm = create_user(s, LOGIN, "Administrador", Role.ADMIN, PW)
        adv = create_user(s, "adv@test", "Advogado", Role.ADVOGADO, PW)
        ass = create_user(s, "ass@test", "Assistente", Role.ASSISTENTE, PW)
        # Escritório + vínculos (ADR-0008): admin opera com auto-vínculo advogado
        esc = Escritorio(
            razao_social="Escritório Teste", nome_fantasia="Teste", cnpj="11.111.111/1111-11",
            endereco="Rua de Teste, 123", telefone="(11) 11111-1111", email="a@b.com",
            responsavel_id=adm.user_id,
        )
        s.add(esc); s.flush()
        for u, papel in ((adm, "advogado"), (adv, "advogado"), (ass, "assistente")):
            s.add(VinculoEscritorio(user_id=u.user_id, escritorio_id=esc.escritorio_id, role=papel))
        s.commit()

    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        database.engine = original


def _login_as(client, login):
    r = client.post("/auth/login", json={"login": login, "password": PW})
    assert r.status_code == 200
    return r.cookies.get("access_token")


def _jogo_cpfc(client, cookie):
    return {
        **seed_partes(client, {"access_token": cookie}),
        "numero_processo": "0001234-56.2026.8.06.0001",
        "data_autua": "2026-11-09",
        "valor_causa": 15000.50,
        "id_area": "Trabalhista",
        "id_rito": "Ordinario",
        "status": "Cadastrado",
        "observacao": "Obs válida",
    }


class TestRequireRole:
    def test_advogado_cria_processo(self, client):
        cookie = _login_as(client, "adv@test")
        r = client.post("/processos", json=_jogo_cpfc(client, cookie), cookies={"access_token": cookie})
        assert r.status_code == 201

    def test_admin_cria_processo(self, client):
        cookie = _login_as(client, LOGIN)
        r = client.post("/processos", json=_jogo_cpfc(client, cookie), cookies={"access_token": cookie})
        assert r.status_code == 201

    def test_assistente_pode_criar_processo_sem_valor_novo(self, client):
        cookie = _login_as(client, "ass@test")
        payload = _jogo_cpfc(client, cookie)
        payload.pop("valor_causa")  # ADR-0007: criar sem valor_causa é liberado ao assistente
        resp = client.post("/processos", json=payload, cookies={"access_token": cookie})
        assert resp.status_code == 201

    def test_assistente_nao_pode_atualizar_valor_causa(self, client):
        cookie = _login_as(client, "adv@test")
        sess = client.post("/processos", json=_jogo_cpfc(client, cookie), cookies={"access_token": cookie})
        proc_id = sess.json()["processo"]["id"]

        cookie_ass = _login_as(client, "ass@test")
        payload = _jogo_cpfc(client, cookie)
        payload["valor_causa"] = 99999.99
        r = client.put(f"/processos/{proc_id}", json=payload, cookies={"access_token": cookie_ass})
        assert r.status_code == 403

    def test_assistente_nao_pode_deletar_processo(self, client):
        cookie = _login_as(client, "adv@test")
        proc_id = client.post("/processos", json=_jogo_cpfc(client, cookie), cookies={"access_token": cookie}).json()["processo"]["id"]
        cookie_ass = _login_as(client, "ass@test")
        r = client.delete(f"/processos/{proc_id}", cookies={"access_token": cookie_ass})
        assert r.status_code == 403

    def test_admin_deleta_processo(self, client):
        cookie = _login_as(client, "adv@test")
        proc_id = client.post("/processos", json=_jogo_cpfc(client, cookie), cookies={"access_token": cookie}).json()["processo"]["id"]
        cookie_admin = _login_as(client, LOGIN)
        r = client.delete(f"/processos/{proc_id}", cookies={"access_token": cookie_admin})
        assert r.status_code == 200

    def test_require_role_invalid_role(self, client):
        cookie = _login_as(client, "ass@test")
        proc_id = client.post("/processos", json=_jogo_cpfc(client, cookie), cookies={"access_token": _login_as(client, "adv@test")}).json()["processo"]["id"]
        r = client.delete(f"/processos/{proc_id}", cookies={"access_token": cookie})
        assert r.status_code == 403


class TestLGPDAuditMiddleware:
    def test_audit_log_escrito_em_acessados_sensiveis(self, client):
        cookie = _login_as(client, "adv@test")
        # consulta um cliente (rota que usa CPF em texto ou mascarado)
        client.get("/clientes/1", cookies={"access_token": cookie})
        with Session(database.engine) as s:
            rows = s.exec(select(LogsAcesso)).all()
            assert len(rows) >= 1
            assert all(r.path and r.role and r.op for r in rows)

class TestAdminAuditLogs:
    def test_admin_pode_consultar_logs_acesso(self, client):
        token = _login_as(client, LOGIN)
        client.cookies.set("access_token", token)
        # gerar um acesso (GET /processos/{id} inexistente — vai 404 mesmo)
        r = client.get("/processos/00000000-0000-0000-0000-000000000000")
        assert r.status_code in (200, 404)
        r = client.get("/admin/logs_acesso")
        assert r.status_code == 200
        data = r.json()
        assert "logs" in data
        # ao menos um log de /processos foi registrado
        assert any(l.get("path", "").startswith("/processos") for l in data["logs"])
        # pseudonimizacao: nenhum log expõe corpo / CPF
        for l in data["logs"]:
            assert "cpf" not in str(l).lower()
            assert l.get("ip") or l.get("user_id")
