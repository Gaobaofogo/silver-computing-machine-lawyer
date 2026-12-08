"""Issue 05 — Higiene e segurança: comparação Decimal (centavos),
fail-fast de SECRET_KEY e log sensível de alteração de valor_causa."""
import os
import subprocess
import sys
from pathlib import Path

import pytest
from datetime import datetime, timezone
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine

from apps.api.src.main import app
from apps.api.src.infra import database
from apps.api.src.models.auth import Role
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user
from apps.api.tests._partes import seed_partes

PW = "Admin#2026a"
LOGIN = "admin@test"
REPO_ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture()
def client():
    test_engine = create_engine(
        "sqlite://",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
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


def _processo_payload(valor_causa):
    return {
        "id_cliente": "11111111-1111-1111-1111-111111111111",
        "id_reclamado": "22222222-2222-2222-2222-222222222222",
        "numero_processo": "0001234-56.2026.8.06.0001",
        "data_autua": "2026-11-09",
        "valor_causa": valor_causa,
        "id_area": "Trabalhista",
        "id_rito": "Ordinario",
        "status": "Cadastrado",
        "observacao": "Obs válida",
    }


def _cria_processo(client, cookie, valor_causa):
    partes = seed_partes(client, {"access_token": cookie})
    r = client.post("/processos", json={**_processo_payload(valor_causa), **partes},
                    cookies={"access_token": cookie})
    assert r.status_code == 201
    return r.json()["processo"]["id"]


class TestValorCausaDecimal:
    def test_assistente_alterando_um_centavo_recebe_403(self, client):
        cookie_adv = _login_as(client, "adv@test")
        proc_id = _cria_processo(client, cookie_adv, 15000.50)

        cookie_ass = _login_as(client, "ass@test")
        payload = _processo_payload(15000.51)  # diferença de exatamente 0.01
        r = client.put(f"/processos/{proc_id}", json=payload,
                       cookies={"access_token": cookie_ass})
        assert r.status_code == 403

    def test_assistente_mantendo_valor_identico_nao_recebe_403(self, client):
        cookie_adv = _login_as(client, "adv@test")
        proc_id = _cria_processo(client, cookie_adv, 15000.50)

        cookie_ass = _login_as(client, "ass@test")
        payload = _processo_payload(15000.50)
        r = client.put(f"/processos/{proc_id}", json=payload,
                       cookies={"access_token": cookie_ass})
        assert r.status_code == 200


class TestValorCausaLogSensivel:
    def test_alteracao_de_valor_causa_gera_log_op_detalhado(self, client):
        cookie_adv = _login_as(client, "adv@test")
        proc_id = _cria_processo(client, cookie_adv, 15000.50)

        payload = _processo_payload(15000.75)
        r = client.put(f"/processos/{proc_id}", json=payload,
                       cookies={"access_token": cookie_adv})
        assert r.status_code == 200

        cookie_adm = _login_as(client, LOGIN)
        r = client.get("/admin/logs_acesso", cookies={"access_token": cookie_adm})
        assert r.status_code == 200
        ops = [(l["op"], l["path"]) for l in r.json()["logs"]]
        assert any(op == "PUT_VALOR_CAUSA" and proc_id in path for op, path in ops)


class TestSecretKeyFailFast:
    def _import_app(self, env):
        return subprocess.run(
            [sys.executable, "-c", "import apps.api.src.main"],
            cwd=REPO_ROOT,
            env=env,
            capture_output=True,
            timeout=120,
        )

    def _base_env(self):
        env = {k: v for k, v in os.environ.items()
               if k not in ("SECRET_KEY", "DEV_MODE")}
        env["PYTHONPATH"] = str(REPO_ROOT)
        return env

    def test_api_nao_importa_sem_secret_key_e_sem_dev_mode(self):
        r = self._import_app(self._base_env())
        assert r.returncode != 0
        assert b"SECRET_KEY" in r.stderr

    def test_api_importa_com_dev_mode_explicito(self):
        env = self._base_env()
        env["DEV_MODE"] = "true"
        r = self._import_app(env)
        assert r.returncode == 0

    def test_api_importa_com_secret_key_definida(self):
        env = self._base_env()
        env["SECRET_KEY"] = "chave-de-teste-com-entropia-suficiente"
        r = self._import_app(env)
        assert r.returncode == 0
