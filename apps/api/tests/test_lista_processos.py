"""Issue 03 — GET /processos (lista com filtros) + escopo tenant.

Seams (pré-acordados): HTTP client de teste FastAPI.
"""
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine

from apps.api.src.main import app
from apps.api.src.infra import database
from apps.api.src.models.auth import Role
from apps.api.src.models.cliente import Cliente, EstadoCivil, StatusCliente
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.processo import Area, Processo, Rito
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user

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
        adv_a = create_user(s, "adv-a@test", "Advogado A", Role.ADVOGADO, PW)
        ass_a = create_user(s, "ass-a@test", "Assistente A", Role.ASSISTENTE, PW)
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
        for u, e, papel in ((adv_a, e_a, "advogado"), (ass_a, e_a, "assistente"), (adv_b, e_b, "advogado")):
            s.add(VinculoEscritorio(user_id=u.user_id, escritorio_id=e.escritorio_id, role=papel))
        s.flush()
        cliente_a = Cliente(
            escritorio_id=e_a.escritorio_id, nome_completo="Cliente A",
            cpf="411.133.456-70",
            endereco={"logradouro": "Rua A", "numero": "1", "bairro": "Centro",
                      "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"},
            estado_civil=EstadoCivil.CASADO, status=StatusCliente.ATIVO,
        )
        s.add(cliente_a)
        s.flush()
        reclamado_id = uuid4()
        p1 = Processo(
            id_cliente=cliente_a.cliente_id, id_escritorio=e_a.escritorio_id,
            id_reclamado=reclamado_id, numero_processo="0001111-11.2026.8.06.0001",
            data_autua=date(2026, 11, 1), valor_causa=Decimal("10000.00"),
            id_area=Area.CIVEL, id_rito=Rito.ORDINARIO,
        )
        p2 = Processo(
            id_cliente=cliente_a.cliente_id, id_escritorio=e_a.escritorio_id,
            id_reclamado=reclamado_id, numero_processo="0002222-22.2026.8.06.0001",
            data_autua=date(2026, 11, 10), valor_causa=Decimal("25000.00"),
            id_area=Area.TRABALHISTA, id_rito=Rito.SUMARIO,
        )
        p3 = Processo(  # outro escritório
            id_cliente=uuid4(), id_escritorio=e_b.escritorio_id,
            id_reclamado=uuid4(), numero_processo="0003333-33.2026.8.06.0001",
            data_autua=date(2026, 11, 5), valor_causa=Decimal("99999.00"),
            id_area=Area.CIVEL, id_rito=Rito.ORDINARIO,
        )
        s.add_all([p1, p2, p3])
        s.commit()
        ids = {
            "reclamado_id": str(reclamado_id),
            "p1": str(p1.processo_id), "p2": str(p2.processo_id), "p3": str(p3.processo_id),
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


class TestListarProcessos:
    def test_lista_apenas_do_tenant(self, env):
        client, ids = env
        r = client.get("/processos", cookies=_login(client, "adv-a@test"))
        assert r.status_code == 200
        numeros = {p["numero_processo"] for p in r.json()["processos"]}
        assert numeros == {"0001111-11.2026.8.06.0001", "0002222-22.2026.8.06.0001"}

    def test_filtro_area(self, env):
        client, ids = env
        r = client.get("/processos?area=Civel", cookies=_login(client, "adv-a@test"))
        assert r.status_code == 200
        ps = r.json()["processos"]
        assert [p["id_area"] for p in ps] == ["Civel"]

    def test_filtro_rito(self, env):
        client, ids = env
        r = client.get("/processos?rito=Sumario", cookies=_login(client, "adv-a@test"))
        assert r.status_code == 200
        ps = r.json()["processos"]
        assert [p["id_rito"] for p in ps] == ["Sumario"]

    def test_filtro_data_range(self, env):
        client, ids = env
        r = client.get(
            "/processos?data_autuacao_de=2026-11-05&data_autuacao_ate=2026-11-30",
            cookies=_login(client, "adv-a@test"),
        )
        assert r.status_code == 200
        numeros = [p["numero_processo"] for p in r.json()["processos"]]
        assert numeros == ["0002222-22.2026.8.06.0001"]

    def test_data_de_maior_que_ate_retorna_400(self, env):
        client, ids = env
        r = client.get(
            "/processos?data_autuacao_de=2026-12-01&data_autuacao_ate=2026-01-01",
            cookies=_login(client, "adv-a@test"),
        )
        assert r.status_code == 400

    def test_filtro_id_reclamado(self, env):
        client, ids = env
        r = client.get(
            f"/processos?id_reclamado={ids['reclamado_id']}",
            cookies=_login(client, "adv-a@test"),
        )
        assert r.status_code == 200
        assert len(r.json()["processos"]) == 2
        r2 = client.get(
            f"/processos?id_reclamado={uuid4()}",
            cookies=_login(client, "adv-a@test"),
        )
        assert r2.json()["processos"] == []

    def test_assistente_nao_recebe_valor_causa(self, env):
        client, ids = env
        r = client.get("/processos", cookies=_login(client, "ass-a@test"))
        assert r.status_code == 200
        for p in r.json()["processos"]:
            assert "valor_causa" not in p

    def test_advogado_recebe_valor_causa(self, env):
        client, ids = env
        r = client.get("/processos", cookies=_login(client, "adv-a@test"))
        assert r.status_code == 200
        assert all("valor_causa" in p for p in r.json()["processos"])
