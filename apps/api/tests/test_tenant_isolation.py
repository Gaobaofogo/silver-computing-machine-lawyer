"""Spec 01-isolamento-tenant (variante a) — isolamento cross-tenant real
(membros de escritórios distintos) + RBAC de /escritorios e /vinculos.

Todos os usuários aqui são logados de verdade (cookies), com vínculos
persistidos — o tenant vem do vínculo (ADR-0008 variante a), não do payload.
"""
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine, select

from apps.api.src.main import app
from apps.api.src.infra import database
from apps.api.src.models.auth import Role
from apps.api.src.models.audit import LogsAcesso
from apps.api.src.models.cliente import Cliente, EstadoCivil, StatusCliente
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.processo import Area, Processo, Rito
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user

PW = "Adv#2026aa"
ESCR_ID = "id"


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
        adv_a = create_user(s, "adv-a@test", "Advogado A", Role.ADVOGADO, PW)
        adv_b = create_user(s, "adv-b@test", "Advogado B", Role.ADVOGADO, PW)
        e_a = Escritorio(
            razao_social="Escritório A Ltda", nome_fantasia="Escritório A",
            cnpj="11.111.111/0001-11", endereco="Rua A, 100",
            telefone="(85) 3333-0001", email="a@a.com", responsavel_id=adm.user_id,
        )
        e_b = Escritorio(
            razao_social="Escritório B Ltda", nome_fantasia="Escritório B",
            cnpj="22.222.222/0001-22", endereco="Rua B, 200",
            telefone="(85) 3333-0002", email="b@b.com", responsavel_id=adm.user_id,
        )
        s.add_all([e_a, e_b])
        s.flush()
        for u, e, papel in ((adm, e_a, "advogado"), (adv_a, e_a, "advogado"), (adv_b, e_b, "advogado")):
            s.add(VinculoEscritorio(user_id=u.user_id, escritorio_id=e.escritorio_id, role=papel))
        s.commit()
        # cliente e processo do escritório A
        cliente_a = Cliente(
            escritorio_id=e_a.escritorio_id,
            nome_completo="Cliente do A",
            cpf="411.133.456-70",
            endereco={"logradouro": "Rua A", "numero": "1", "bairro": "Centro",
                      "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"},
            estado_civil=EstadoCivil.CASADO,
            status=StatusCliente.ATIVO,
        )
        s.add(cliente_a)
        s.flush()
        processo_a = Processo(
            id_cliente=cliente_a.cliente_id,
            id_escritorio=e_a.escritorio_id,
            id_reclamado=uuid4(),
            numero_processo="0001234-56.2026.8.06.0001",
            data_autua=date(2026, 11, 9),
            valor_causa=Decimal("15000.50"),
            id_area=Area.TRABALHISTA,
            id_rito=Rito.ORDINARIO,
        )
        s.add(processo_a)
        s.commit()
        ids = {
            "e_a": str(e_a.escritorio_id),
            "e_b": str(e_b.escritorio_id),
            "cliente_a": str(cliente_a.cliente_id),
            "processo_a": str(processo_a.processo_id),
        }

    def override_db():
        with Session(test_engine) as session:
            yield session

    app.dependency_overrides[database.get_db] = override_db
    try:
        yield TestClient(app), ids
    finally:
        app.dependency_overrides.clear()
        database.engine = original_engine


class TestIsolamentoCrossTenant:
    def test_membro_b_nao_le_cliente_de_a(self, env):
        client, ids = env
        r = client.get(f"/clientes/{ids['cliente_a']}", cookies=_login(client, "adv-b@test"))
        assert r.status_code == 404

    def test_membro_b_nao_altera_cliente_de_a(self, env):
        client, ids = env
        r = client.put(
            f"/clientes/{ids['cliente_a']}",
            json={"nome_completo": "Invadido", "cpf": "411.133.456-70",
                  "endereco": {"logradouro": "Rua X", "numero": "9", "bairro": "Centro",
                               "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"},
                  "estado_civil": "Casado"},
            cookies=_login(client, "adv-b@test"),
        )
        assert r.status_code == 404

    def test_membro_b_nao_deleta_cliente_de_a(self, env):
        client, ids = env
        r = client.delete(f"/clientes/{ids['cliente_a']}", cookies=_login(client, "adv-b@test"))
        assert r.status_code == 404

    def test_membro_b_nao_le_processo_de_a(self, env):
        client, ids = env
        r = client.get(f"/processos/{ids['processo_a']}", cookies=_login(client, "adv-b@test"))
        assert r.status_code == 404

    def test_membro_b_nao_movimenta_processo_de_a(self, env):
        client, ids = env
        r = client.post("/movimentos",
                        json={"processo_id": ids["processo_a"], "data_movimento": "2026-11-10",
                              "tipo": "Petição"},
                        cookies=_login(client, "adv-b@test"))
        assert r.status_code == 404

    def test_movimentos_de_a_nao_aparecem_para_b(self, env):
        client, ids = env
        # A cria um movimento; B lista filtrado pelo mesmo processo → vazio
        ra = client.post("/movimentos",
                         json={"processo_id": ids["processo_a"], "data_movimento": "2026-11-10",
                               "tipo": "Petição"},
                         cookies=_login(client, "adv-a@test"))
        assert ra.status_code == 201
        rb = client.get(f"/movimentos?processo_id={ids['processo_a']}",
                        cookies=_login(client, "adv-b@test"))
        assert rb.status_code == 200
        assert rb.json()["movimentos"] == []

    def test_membro_a_le_o_proprio_cliente(self, env):
        client, ids = env
        r = client.get(f"/clientes/{ids['cliente_a']}", cookies=_login(client, "adv-a@test"))
        assert r.status_code == 200


class TestEscritorioAdminOuMembro:
    def test_membro_le_proprio_escritorio(self, env):
        client, ids = env
        r = client.get(f"/escritorios/{ids['e_a']}", cookies=_login(client, "adv-a@test"))
        assert r.status_code == 200
        assert r.json()["escritorio"]["escritorio_id"] == ids["e_a"]

    def test_membro_nao_le_escritorio_alheio(self, env):
        client, ids = env
        r = client.get(f"/escritorios/{ids['e_b']}", cookies=_login(client, "adv-a@test"))
        assert r.status_code == 404

    def test_admin_le_escritorio_de_que_e_responsavel(self, env):
        client, ids = env
        r = client.get(f"/escritorios/{ids['e_b']}", cookies=_login(client, "admin@test"))
        assert r.status_code == 200

    def test_membro_lista_vinculos_do_proprio_escritorio(self, env):
        client, ids = env
        r = client.get(f"/vinculos/escritorio/{ids['e_a']}", cookies=_login(client, "adv-a@test"))
        assert r.status_code == 200
        assert len(r.json()["vinculos"]) == 2  # adv-a e admin (auto-vínculo)

    def test_membro_nao_lista_vinculos_de_escritorio_alheio(self, env):
        client, ids = env
        r = client.get(f"/vinculos/escritorio/{ids['e_b']}", cookies=_login(client, "adv-a@test"))
        assert r.status_code == 404

    def test_admin_lista_vinculos_de_escritorio_que_administra(self, env):
        # admin é responsável por e_b sem ter Vínculo nele (ADR-0008 §5)
        client, ids = env
        r = client.get(f"/vinculos/escritorio/{ids['e_b']}", cookies=_login(client, "admin@test"))
        assert r.status_code == 200
        assert len(r.json()["vinculos"]) == 1  # adv-b


class TestMiddlewareLogVinculo:
    def test_log_de_rota_negocio_registra_escritorio_id(self, env):
        client, ids = env
        r = client.get(f"/clientes/{ids['cliente_a']}", cookies=_login(client, "adv-a@test"))
        assert r.status_code == 200
        with Session(database.engine) as s:
            rows = s.exec(
                select(LogsAcesso).where(LogsAcesso.path.startswith("/clientes"))
            ).all()
        assert rows, "middleware não registrou o acesso"
        assert all(row.escritorio_id == ids["e_a"] for row in rows)


class TestSchemasNaoAceitamTenant:
    """Checklist spec 01: escritorio_id/id_escritorio removidos dos schemas de criação."""

    def test_cliente_rejeita_escritorio_id(self):
        from pydantic import ValidationError
        from apps.api.src.schemas.cliente import ClienteSchema
        base = {
            "nome_completo": "João Silva",
            "cpf": "411.133.456-70",
            "endereco": {"logradouro": "Rua A", "numero": "1", "bairro": "Centro",
                         "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"},
            "estado_civil": "Casado",
        }
        with pytest.raises(ValidationError):
            ClienteSchema(**{**base, "escritorio_id": "00000000-0000-0000-0000-000000000099"})

    def test_reclamado_rejeita_escritorio_id(self):
        from pydantic import ValidationError
        from apps.api.src.schemas.reclamado import ReclamadoSchema
        base = {
            "tipo": "pf",
            "cpf": "411.133.456-70",
            "endereco": {"logradouro": "Rua A", "numero": "1", "bairro": "Centro",
                         "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"},
        }
        with pytest.raises(ValidationError):
            ReclamadoSchema(**{**base, "escritorio_id": "00000000-0000-0000-0000-000000000099"})

    def test_processo_rejeita_id_escritorio(self):
        from pydantic import ValidationError
        from apps.api.src.schemas.processo import ProcessoSchema
        base = {
            "id_cliente": str(uuid4()),
            "id_reclamado": str(uuid4()),
            "numero_processo": "0001234-56.2026.8.06.0001",
            "data_autua": "2026-11-09",
            "valor_causa": "15000.50",
            "id_area": "Trabalhista",
            "id_rito": "Ordinario",
        }
        with pytest.raises(ValidationError):
            ProcessoSchema(**{**base, "id_escritorio": str(uuid4())})


class TestMiddlewareLogAdminGlobal:
    def test_operacao_global_admin_sem_vinculo_loga_escritorio_id_nulo(self, env):
        client, _ = env
        with Session(database.engine) as s:
            admin_global = create_user(s, "admin2@test", "Admin Global", Role.ADMIN, PW)
            s.commit()
            admin_global_id = str(admin_global.user_id)
        # admin global sem vínculo tenta rota de negócio: 403, mas o LGPD middleware
        # ainda registra o acesso com escritorio_id nulo (operação global de admin)
        r = client.post("/clientes", json={"nome_completo": "X", "cpf": "411.133.456-70",
                    "endereco": {"logradouro": "Rua A", "numero": "1", "bairro": "Centro",
                                 "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"},
                    "estado_civil": "Casado"},
                    cookies=_login(client, "admin2@test"))
        assert r.status_code == 403
        with Session(database.engine) as s:
            rows = s.exec(
                select(LogsAcesso).where(LogsAcesso.path == "/clientes")
            ).all()
        assert rows, "middleware não registrou o acesso"
        assert all(row.escritorio_id is None for row in rows)
