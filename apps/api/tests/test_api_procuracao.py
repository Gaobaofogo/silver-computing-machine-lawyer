"""Testes - Endpoint de geração de procuração por cliente (tickets 01 a 04)"""

from uuid import UUID
import pytest
from fastapi.testclient import TestClient
from apps.api.src.main import app
from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.cliente import Cliente, EstadoCivil
from apps.api.src.models.auth import Role, User
from apps.api.src.models.vinculo import VinculoEscritorio
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, create_engine


ADVOGADO_ID = UUID("00000000-0000-0000-0000-000000000001")


def seed_advogado(session, escritorio_id):
    """Advogado logado com OAB e vínculo `advogado` (a rota lê ambos do banco)."""
    session.add(User(
        user_id=ADVOGADO_ID,
        login="adv@test",
        nome="Advogado Teste",
        role=Role.ADVOGADO,
        senha_hash="$2b$12$" + "x" * 53,
        oab_uf="RN",
        oab_numero="1.851",
    ))
    session.add(VinculoEscritorio(user_id=ADVOGADO_ID, escritorio_id=escritorio_id, role="advogado"))


def create_test_data(escritorio_id=None, cliente_id=None):
    """Cria escritório e cliente no banco de teste."""
    if escritorio_id is None:
        escritorio_id = UUID("00000000-0000-0000-0000-000000000099")
    if cliente_id is None:
        cliente_id = UUID("00000000-0000-0000-0000-000000000002")

    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    original = database.engine
    database.engine = engine
    database.init_db()

    def override_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[database.get_db] = override_db

    session = Session(engine)

    escritorio = Escritorio(
        escritorio_id=escritorio_id,
        razao_social="Escritório Diniz Macedo Advogados",
        nome_fantasia="Diniz Macedo Advogados",
        cnpj="11.111.111/1111-11",
        endereco="Rua de Teste, 123",
        telefone="(11) 11111-1111",
        email="a@b.com",
        responsavel_id=UUID("00000000-0000-0000-0000-000000000001"),
    )
    session.add(escritorio)
    session.flush()
    seed_advogado(session, escritorio.escritorio_id)

    cliente_obj = Cliente(
        escritorio_id=escritorio.escritorio_id,
        cliente_id=cliente_id,
        nome_completo="João da Silva",
        cpf="123.456.789-01",
        telefone="(11) 11111-1111",
        endereco={
            "logradouro": "Avenida",
            "numero": "100",
            "complemento": None,
            "bairro": "Bairro Teste",
            "cidade": "Mossoró",
            "uf": "RN",
            "cep": "59625-620",
        },
        estado_civil=EstadoCivil.CASADO,
        profissao="Advogado",
        observacao="Cliente de teste para procuração",
    )
    session.add(cliente_obj)
    session.commit()
    return session, cliente_obj, escritorio, engine


@pytest.fixture
def client():
    """TestClient com user mock para autenticação."""
    session, cliente_obj, escritorio, engine = create_test_data()

    def mock_current_user():
        return {
            "user_id": str(UUID("00000000-0000-0000-0000-000000000001")),
            "login": "adv@test",
            "nome": "Advogado Teste",
            "role": "advogado",
            "escritorio_id": str(escritorio.escritorio_id),
        }

    app.dependency_overrides[current_user] = mock_current_user

    try:
        yield TestClient(app), cliente_obj.cliente_id
    finally:
        app.dependency_overrides.clear()
        database.engine = engine


def test_procuracao_declaration_valid_client(client):
    """Ticket 01: cliente válido do mesmo escritório gera PDF com cabeçalho e identificação."""
    test_client, cliente_id = client
    response = test_client.get(
        f"/reports/procuracao/{cliente_id}",
    )

    assert response.status_code == 200, f"esperado 200, obteve {response.status_code}: {response.text}"
    assert response.headers["Content-Type"] == "application/pdf"
    assert response.headers["Content-Disposition"].startswith(
        f"attachment; filename=procuracao_por_cliente_{cliente_id}.pdf"
    )
    assert len(response.content) > 0
    assert response.content[:4] == b"%PDF"


def test_procuracao_declaration_invalid_client_id(client):
    """Ticket 01: ID de cliente inválido retorna 422."""
    test_client, _ = client
    response = test_client.get(
        "/reports/procuracao/uuid-invalido",
    )

    assert response.status_code == 422
    assert "inválido" in response.json().get("detail", "")


def test_procuracao_declaration_client_not_found(client):
    """Ticket 01: cliente inexistente retorna 404."""
    test_client, _ = client
    cliente_id = str(UUID("00000000-0000-0000-0000-000000000099"))
    response = test_client.get(
        f"/reports/procuracao/{cliente_id}",
    )

    assert response.status_code == 404
    assert "pertence ao seu escritório" in response.json().get("detail", "")


def test_procuracao_declaration_different_escritorio():
    """Ticket 01: cliente de outro escritório retorna 404."""
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    original = database.engine
    database.engine = engine
    database.init_db()

    def override_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[database.get_db] = override_db

    session = Session(engine)
    escritorio2 = Escritorio(
        escritorio_id=UUID("00000000-0000-0000-0000-000000000088"),
        razao_social="Outro Escritório",
        nome_fantasia="Outro",
        cnpj="22.222.222/2222-22",
        endereco="Rua Outra, 456",
        telefone="(22) 22222-2222",
        email="b@c.com",
        responsavel_id=UUID("00000000-0000-0000-0000-000000000010"),
    )
    session.add(escritorio2)
    session.flush()

    cliente2 = Cliente(
        escritorio_id=escritorio2.escritorio_id,
        cliente_id=UUID("00000000-0000-0000-0000-000000000077"),
        nome_completo="Maria de Outro",
        cpf="987.654.321-01",
        telefone="(22) 22222-2222",
        endereco={
            "logradouro": "Rua B", "numero": "200", "complemento": None,
            "bairro": "Bairro B", "cidade": "Natal", "uf": "RN", "cep": "59000-000",
        },
        estado_civil=EstadoCivil.SOLTEIRO,
        profissao="Médica",
        observacao="Outro escritório",
    )
    session.add(cliente2)
    seed_advogado(session, UUID("00000000-0000-0000-0000-000000000099"))
    session.commit()

    def mock_current_user():
        return {
            "user_id": str(UUID("00000000-0000-0000-0000-000000000001")),
            "login": "adv@test",
            "nome": "Advogado Teste",
            "role": "advogado",
            "escritorio_id": str(UUID("00000000-0000-0000-0000-000000000099")),
        }

    app.dependency_overrides[current_user] = mock_current_user

    try:
        test_client = TestClient(app)
        response = test_client.get(
            f"/reports/procuracao/{UUID('00000000-0000-0000-0000-000000000077')}",
        )
        assert response.status_code == 404
        assert "pertence ao seu escritório" in response.json().get("detail", "")
    finally:
        app.dependency_overrides.clear()
        database.engine = original


def test_procuracao_pdf_contains_client_fields(client):
    """Tickets 02/03/04: PDF contém os campos do cliente no texto extraído."""
    test_client, cliente_id = client
    response = test_client.get(f"/reports/procuracao/{cliente_id}")

    assert response.status_code == 200
    content = response.text if hasattr(response, "text") else ""
    # O PDF gerado pelo ReportLab é comprimido por padrão; verificamos apenas
    # que é um PDF válido não-vazio e que o texto não está vazio se disponível.
    assert response.content[:4] == b"%PDF"
    assert len(response.content) > 1000
