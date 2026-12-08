"""Issue 03 — cifra em repouso de CPF/CNPJ (ADR-0009) via seam HTTP + SQLite cru."""
import base64
import hashlib
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine, select

from apps.api.src.main import app
from apps.api.src.infra import database
from apps.api.src.models.auth import Role
from apps.api.src.models.audit import LogsAcesso  # noqa: F401 (import garante tabelas)
from apps.api.src.models.cliente import Cliente
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.reclamado import Reclamado
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user
from apps.api.src.services.crypto import is_encrypted
from apps.api.src.infra.database import create_escritorio
from apps.api.src.schemas.escritorio import EscritorioSchema

PW = "Adv#2026aa"


def _login(client, login):
    r = client.post("/auth/login", json={"login": login, "password": PW})
    assert r.status_code == 200
    return {"access_token": r.cookies.get("access_token")}


@pytest.fixture()
def env():
    test_engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    original_engine = database.engine
    database.engine = test_engine
    database.init_db()
    with Session(test_engine) as s:
        adm = create_user(s, "admin@test", "Administrador", Role.ADMIN, PW)
        adv = create_user(s, "adv@test", "Advogado", Role.ADVOGADO, PW)
        ass = create_user(s, "ass@test", "Assistente", Role.ASSISTENTE, PW)
        e = create_escritorio(s, EscritorioSchema(
            razao_social="Escritório Cifra Ltda", nome_fantasia="Escritório Cifra",
            cnpj="33.333.333/0001-33", endereco="Rua C, 300",
            telefone="(85) 3333-0003", email="c@c.com", responsavel_id=adm.user_id,
        ))
        s.flush()
        for u, papel in ((adv, "advogado"), (ass, "assistente"), (adm, "advogado")):
            s.add(VinculoEscritorio(user_id=u.user_id, escritorio_id=e.escritorio_id, role=papel))
        s.commit()
        eid = str(e.escritorio_id)

    def override_db():
        with Session(test_engine) as session:
            yield session

    app.dependency_overrides[database.get_db] = override_db
    try:
        yield TestClient(app), test_engine, eid
    finally:
        app.dependency_overrides.clear()
        database.engine = original_engine


def _cliente_payload():
    return {
        "nome_completo": "Cliente Cifrado", "cpf": "411.133.456-70",
        "endereco": {"logradouro": "Rua C", "numero": "3", "bairro": "Centro",
                     "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"},
        "estado_civil": "Casado",
    }


class TestCpfCifradoEmRepouso:
    def test_cpf_cifrado_no_banco_e_claro_na_api(self, env):
        client, test_engine, _ = env
        cookies = _login(client, "adv@test")
        r = client.post("/clientes", json=_cliente_payload(), cookies=cookies)
        assert r.status_code == 201
        cid = r.json()["cliente"]["id"]
        assert r.json()["cliente"]["cpf"] == "411.133.456-70"
        with Session(test_engine) as s:
            raw = s.exec(select(Cliente)).first()
            assert is_encrypted(raw.cpf)
        got = client.get(f"/clientes/{cid}", cookies=cookies)
        assert got.json()["cliente"]["cpf"] == "411.133.456-70"

    def test_assistente_continua_com_mascara(self, env):
        client, _, _ = env
        cookies_adv = _login(client, "adv@test")
        r = client.post("/clientes", json=_cliente_payload(), cookies=cookies_adv)
        cid = r.json()["cliente"]["id"]
        cookies_ass = _login(client, "ass@test")
        got = client.get(f"/clientes/{cid}", cookies=cookies_ass)
        assert got.json()["cliente"]["cpf"] == "***.***.***-70"


class TestReclamadoCifradoEmRepouso:
    def test_cpf_e_cnpj_cifrados_no_banco(self, env):
        client, test_engine, _ = env
        cookies = _login(client, "adv@test")
        r = client.post("/reclamados", json={
            "tipo": "pj", "cnpj": "44.444.444/0001-44", "razao": "Empresa Y Ltda",
            "endereco": {"logradouro": "Rua D", "numero": "4", "bairro": "Centro",
                         "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"},
        }, cookies=cookies)
        assert r.status_code == 201
        with Session(test_engine) as s:
            raw = s.exec(select(Reclamado)).first()
            assert is_encrypted(raw.cnpj)
        got = client.get(f"/reclamados/{r.json()['reclamado']['id']}", cookies=cookies)
        assert got.json()["reclamado"]["cnpj"] == "44.444.444/0001-44"


class TestEscritorioCifradoEmRepouso:
    def test_cnpj_cifrado_no_banco(self, env):
        _, test_engine, _ = env
        with Session(test_engine) as s:
            raw = s.exec(select(Escritorio)).first()
            assert is_encrypted(raw.cnpj)
