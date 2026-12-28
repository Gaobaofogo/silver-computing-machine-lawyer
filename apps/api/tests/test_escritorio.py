import pytest
from fastapi.testclient import TestClient

from apps.api.src.main import app

client = TestClient(app)

class TestEscritorioAPI:
    def test_cria_escritorio_201(self):
        from apps.api.tests._auth_stub import enable_admin_override, disable_admin_override
        enable_admin_override()
        try:
            payload = {
                "razao_social": "Nova Empresa Ltda",
                "nome_fantasia": "Nova Empresa",
                "cnpj": "98.765.432/0001-10",
                "endereco": "Av. Brasil, 200",
                "telefone": "(21) 99999-8888",
                "email": "contato@nova.com",
                "responsavel_id": "00000000-0000-0000-0000-000000000000",
            }
            resp = client.post("/escritorios", json=payload)
            assert resp.status_code == 201
            body = resp.json()
            assert body["escritorio"]["razao_social"] == payload["razao_social"]
        finally:
            disable_admin_override()

    def test_cria_escritorio_invalido(self):
        from apps.api.tests._auth_stub import enable_admin_override, disable_admin_override
        enable_admin_override()
        try:
            payload = {
                "razao_social": "",
                "nome_fantasia": "Sem razao",
                "cnpj": "12.345.678/0001-90",
                "endereco": "Rua X",
                "telefone": "(11) 99999-9999",
                "email": "email@teste.com",
                "responsavel_id": "00000000-0000-0000-0000-000000000000",
            }
            resp = client.post("/escritorios", json=payload)
            assert resp.status_code == 422
        finally:
            disable_admin_override()

    def test_obter_escritorio_nao_encontrado(self):
        from apps.api.tests._auth_stub import enable_admin_override, disable_admin_override
        enable_admin_override()
        try:
            resp = client.get("/escritorios/00000000-0000-0000-0000-000000000000")
            assert resp.status_code == 404
        finally:
            disable_admin_override()


def test_consultar_escritorio_com_schema_desatualizado_nao_responde_404():
    """Regressão: banco sem as migrações 0004/0005 fazia `get_escritorio` engolir o
    erro de coluna e responder 404 a um escritório existente e vinculado; o frontend
    então descartava o escritório e mandava toda a navegação para /welcome. Falha de
    banco precisa aparecer como erro do servidor, não como "não encontrado"."""
    from sqlalchemy import text

    from apps.api.src.infra import database
    from apps.api.tests._auth_stub import (
        TEST_ESCRITORIO_ID, disable_admin_override, enable_admin_override,
    )

    enable_admin_override()
    try:
        with database.engine.begin() as conn:
            conn.execute(text("ALTER TABLE escritorios DROP COLUMN logo"))
        resp = TestClient(app, raise_server_exceptions=False).get(f"/escritorios/{TEST_ESCRITORIO_ID}")
        assert resp.status_code == 500
    finally:
        disable_admin_override()


# Responsável ganha Vínculo no Escritório que acabou de ser criado: sem ele, o
# Escritório nunca aparece no seletor (ADR-0008 §6) e não há como vinculá-lo pela UI.
def _criar_user(oab: bool):
    """Admin que o admin do stub vê: tem Vínculo no Escritório dele."""
    from uuid import UUID, uuid4
    from sqlmodel import Session
    from apps.api.src.infra import database
    from apps.api.src.models.auth import User
    from apps.api.src.models.vinculo import VinculoEscritorio
    from apps.api.tests._auth_stub import TEST_ESCRITORIO_ID

    with Session(database.engine) as s:
        u = User(
            login=f"resp-{uuid4().hex[:8]}", nome="Responsável", senha_hash="$2b$12$" + "x" * 53, role="admin",
            oab_numero="12345" if oab else None, oab_uf="RN" if oab else None,
        )
        s.add(u)
        s.flush()
        s.add(VinculoEscritorio(user_id=u.user_id, escritorio_id=UUID(TEST_ESCRITORIO_ID), role="assistente"))
        s.commit()
        s.refresh(u)
        return str(u.user_id)


def _vinculos_de(user_id: str, escritorio_id: str):
    from uuid import UUID
    from sqlmodel import Session, select
    from apps.api.src.infra import database
    from apps.api.src.models.vinculo import VinculoEscritorio

    with Session(database.engine) as s:
        return s.exec(
            select(VinculoEscritorio)
            .where(VinculoEscritorio.user_id == UUID(user_id))
            .where(VinculoEscritorio.escritorio_id == UUID(escritorio_id))
        ).all()


def _payload(responsavel_id: str) -> dict:
    return {
        "razao_social": "Escritório Novo Ltda",
        "nome_fantasia": "Escritório Novo",
        "cnpj": "98.765.432/0001-10",
        "endereco": "Av. Brasil, 200",
        "responsavel_id": responsavel_id,
    }


@pytest.mark.parametrize("oab, papel", [(True, "advogado"), (False, "assistente")])
def test_criar_escritorio_vincula_o_responsavel(oab, papel):
    from apps.api.tests._auth_stub import enable_admin_override, disable_admin_override
    enable_admin_override()
    try:
        responsavel = _criar_user(oab=oab)
        resp = client.post("/escritorios", json=_payload(responsavel))
        assert resp.status_code == 201
        vinculos = _vinculos_de(responsavel, resp.json()["escritorio"]["id"])
        assert [v.role for v in vinculos] == [papel]
    finally:
        disable_admin_override()
