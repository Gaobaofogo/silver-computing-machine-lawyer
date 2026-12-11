"""Filtros por nome do Cliente e do Reclamado em `GET /processos`
(spec processos-filtro-por-nome).

Seam: o endpoint HTTP `GET /processos`. O usuário logado é simulado pelo
override de `current_user` e semeado no banco (User + VinculoEscritorio).
Clientes, Reclamados e Processos são semeados direto no banco, com documentos
cifrados como em produção.
"""
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.auth import Role, User
from apps.api.src.models.cliente import Cliente
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.processo import Processo
from apps.api.src.models.reclamado import Reclamado
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.crypto import encrypt

ESCRITORIO_A = "00000000-0000-0000-0000-0000000000a1"
ESCRITORIO_B = "00000000-0000-0000-0000-0000000000b2"
ADVOGADO_A = "00000000-0000-0000-0000-00000000a001"
ASSISTENTE_A = "00000000-0000-0000-0000-00000000a002"

ENDERECO = {
    "logradouro": "Rua das Acácias", "numero": "123", "bairro": "Petrópolis",
    "cidade": "Natal", "uf": "RN", "cep": "59064-365",
}

_T0 = datetime(2026, 1, 1, tzinfo=timezone.utc)
_seq = iter(range(10_000))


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


def _seed_usuario(user_id, escritorio_id, *, papel="advogado", role=Role.ADVOGADO):
    with Session(database.engine) as s:
        s.add(User(
            user_id=UUID(user_id),
            login=f"user-{user_id[-4:]}@test",
            nome="Usuário Teste",
            role=role,
            senha_hash="$2b$12$" + "x" * 53,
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


def _seed_cliente(nome, escritorio_id=ESCRITORIO_A):
    with Session(database.engine) as s:
        row = Cliente(
            escritorio_id=UUID(escritorio_id), nome_completo=nome,
            cpf=encrypt("52998224725"), endereco=ENDERECO, estado_civil="Casado",
        )
        s.add(row)
        s.commit()
        return str(row.cliente_id)


def _seed_reclamado(escritorio_id=ESCRITORIO_A, *, tipo="pj", nome=None, razao=None):
    with Session(database.engine) as s:
        row = Reclamado(
            escritorio_id=UUID(escritorio_id), tipo=tipo, nome=nome, razao=razao,
            cnpj=encrypt("83693366001273") if tipo == "pj" else None,
            cpf=encrypt("52998224725") if tipo == "pf" else None,
            endereco=ENDERECO,
        )
        s.add(row)
        s.commit()
        return str(row.reclamado_id)


def _seed_processo(cliente_id, reclamado_id, escritorio_id=ESCRITORIO_A, *,
                   area="Trabalhista", valor=Decimal("1000.00")):
    """Processo semeado; cada novo é mais recente que o anterior."""
    with Session(database.engine) as s:
        row = Processo(
            id_cliente=UUID(cliente_id), id_escritorio=UUID(escritorio_id),
            id_reclamado=UUID(reclamado_id), numero_processo=f"N-{next(_seq)}",
            valor_causa=valor, id_area=area, id_rito="Ordinario",
        )
        row.created_at = _T0 + timedelta(minutes=next(_seq))
        s.add(row)
        s.commit()
        return str(row.processo_id)


def _ids(resp):
    assert resp.status_code == 200, resp.text
    return [str(p["id"]) for p in resp.json()["processos"]]


# --- Fixtures -------------------------------------------------------------------


@pytest.fixture
def client():
    _seed_escritorio(ESCRITORIO_A, "Diniz Macedo Advogados")
    _seed_escritorio(ESCRITORIO_B, "Outro Escritório")
    _seed_usuario(ADVOGADO_A, ESCRITORIO_A)
    _login_como(ADVOGADO_A, ESCRITORIO_A)
    yield TestClient(app)
    app.dependency_overrides.pop(current_user, None)


# --- Filtro por Cliente ----------------------------------------------------------


def test_cliente_casa_parte_do_nome_sem_diferenciar_caixa(client):
    rec = _seed_reclamado(razao="CONSTRUTORA ALFA LTDA")
    maria = _seed_cliente("Maria da Silva")
    jose = _seed_cliente("José Pereira")
    p_maria = _seed_processo(maria, rec)
    _seed_processo(jose, rec)

    r = client.get("/processos", params={"cliente": "SILVA"})

    assert _ids(r) == [p_maria]
    assert r.json()["total"] == 1


# --- Filtro por Reclamado --------------------------------------------------------


def test_reclamado_pj_casa_pela_razao_social_e_nao_pelo_nome(client):
    cli = _seed_cliente("Maria da Silva")
    alfa = _seed_reclamado(tipo="pj", razao="CONSTRUTORA ALFA LTDA", nome="Fantasia Beta")
    outro = _seed_reclamado(tipo="pj", razao="MERCADO GAMA SA")
    p_alfa = _seed_processo(cli, alfa)
    _seed_processo(cli, outro)

    assert _ids(client.get("/processos", params={"reclamado": "constru"})) == [p_alfa]
    assert _ids(client.get("/processos", params={"reclamado": "Fantasia"})) == []


def test_reclamado_pj_sem_razao_social_casa_pelo_nome(client):
    # Mesmo nome de exibição da lista de Reclamados: PJ sem razão cai no nome.
    cli = _seed_cliente("Maria da Silva")
    sem_razao = _seed_reclamado(tipo="pj", nome="Padaria Delta")
    outro = _seed_reclamado(tipo="pj", razao="MERCADO GAMA SA")
    p_delta = _seed_processo(cli, sem_razao)
    _seed_processo(cli, outro)

    assert _ids(client.get("/processos", params={"reclamado": "delta"})) == [p_delta]


def test_reclamado_pf_casa_pelo_nome_e_nao_pela_razao(client):
    cli = _seed_cliente("Maria da Silva")
    joao = _seed_reclamado(tipo="pf", nome="João Empregador", razao="RAZAO ESQUECIDA")
    outro = _seed_reclamado(tipo="pf", nome="Pedro Patrão")
    p_joao = _seed_processo(cli, joao)
    _seed_processo(cli, outro)

    assert _ids(client.get("/processos", params={"reclamado": "EMPREGADOR"})) == [p_joao]
    assert _ids(client.get("/processos", params={"reclamado": "esquecida"})) == []


# --- Combinações e casos de borda --------------------------------------------------


def test_nome_sem_correspondencia_devolve_lista_vazia_e_total_zero(client):
    _seed_processo(_seed_cliente("Maria da Silva"), _seed_reclamado(razao="ALFA LTDA"))

    r = client.get("/processos", params={"cliente": "Inexistente"})

    assert _ids(r) == []
    assert r.json()["total"] == 0


def test_cliente_reclamado_e_area_se_somam(client):
    maria = _seed_cliente("Maria da Silva")
    jose = _seed_cliente("José Pereira")
    alfa = _seed_reclamado(razao="CONSTRUTORA ALFA LTDA")
    gama = _seed_reclamado(razao="MERCADO GAMA SA")
    alvo = _seed_processo(maria, alfa, area="Trabalhista")
    _seed_processo(maria, alfa, area="Civel")
    _seed_processo(maria, gama, area="Trabalhista")
    _seed_processo(jose, alfa, area="Trabalhista")

    r = client.get("/processos", params={
        "cliente": "silva", "reclamado": "alfa", "area": "Trabalhista",
    })

    assert _ids(r) == [alvo]
    assert r.json()["total"] == 1


@pytest.mark.parametrize("curinga", ["%", "_"])
def test_percentual_e_sublinhado_valem_como_texto(client, curinga):
    rec = _seed_reclamado(razao="ALFA LTDA")
    com = _seed_processo(_seed_cliente(f"Maria {curinga} Silva"), rec)
    _seed_processo(_seed_cliente("Maria X Silva"), rec)

    assert _ids(client.get("/processos", params={"cliente": curinga})) == [com]
    assert _ids(client.get("/processos", params={"reclamado": curinga})) == []


def test_valor_em_branco_ou_so_espacos_nao_filtra(client):
    rec = _seed_reclamado(razao="ALFA LTDA")
    p1 = _seed_processo(_seed_cliente("Maria da Silva"), rec)
    p2 = _seed_processo(_seed_cliente("José Pereira"), rec)

    r = client.get("/processos", params={"cliente": "   ", "reclamado": ""})

    assert _ids(r) == [p2, p1]
    assert r.json()["total"] == 2


def test_espacos_nas_pontas_sao_ignorados(client):
    rec = _seed_reclamado(razao="ALFA LTDA")
    maria = _seed_processo(_seed_cliente("Maria da Silva"), rec)
    _seed_processo(_seed_cliente("José Pereira"), rec)

    assert _ids(client.get("/processos", params={"cliente": "  silva  "})) == [maria]


def test_processo_sem_a_parte_sai_so_quando_se_filtra_por_ela(client):
    maria = _seed_cliente("Maria da Silva")
    alfa = _seed_reclamado(razao="ALFA LTDA")
    completo = _seed_processo(maria, alfa)
    sem_reclamado = _seed_processo(maria, str(uuid4()))
    sem_cliente = _seed_processo(str(uuid4()), alfa)

    assert set(_ids(client.get("/processos"))) == {completo, sem_reclamado, sem_cliente}
    assert set(_ids(client.get("/processos", params={"cliente": "silva"}))) == {
        completo, sem_reclamado,
    }
    assert set(_ids(client.get("/processos", params={"reclamado": "alfa"}))) == {
        completo, sem_cliente,
    }


def test_partes_de_outro_escritorio_nunca_casam(client):
    # Processo do escritório A apontando para Cliente/Reclamado homônimos do B.
    cli_b = _seed_cliente("Maria da Silva", escritorio_id=ESCRITORIO_B)
    rec_b = _seed_reclamado(ESCRITORIO_B, razao="CONSTRUTORA ALFA LTDA")
    _seed_processo(cli_b, rec_b, escritorio_id=ESCRITORIO_A)
    # Processo do escritório B com as mesmas partes.
    _seed_processo(cli_b, rec_b, escritorio_id=ESCRITORIO_B)
    # Processo legítimo do escritório A.
    cli_a = _seed_cliente("Maria da Silva")
    rec_a = _seed_reclamado(razao="CONSTRUTORA ALFA LTDA")
    p_a = _seed_processo(cli_a, rec_a)

    assert _ids(client.get("/processos", params={"cliente": "silva"})) == [p_a]
    assert _ids(client.get("/processos", params={"reclamado": "alfa"})) == [p_a]


def test_total_e_paginacao_refletem_o_conjunto_filtrado(client):
    rec = _seed_reclamado(razao="ALFA LTDA")
    maria = _seed_cliente("Maria da Silva")
    jose = _seed_cliente("José Pereira")
    da_maria = [_seed_processo(maria, rec) for _ in range(3)]
    for _ in range(2):
        _seed_processo(jose, rec)

    pag1 = client.get("/processos", params={"cliente": "silva", "limit": 2, "offset": 0})
    pag2 = client.get("/processos", params={"cliente": "silva", "limit": 2, "offset": 2})

    assert pag1.json()["total"] == 3
    assert pag2.json()["total"] == 3
    assert _ids(pag1) + _ids(pag2) == list(reversed(da_maria))


def test_assistente_filtra_e_continua_sem_valor_da_causa(client):
    _seed_usuario(ASSISTENTE_A, ESCRITORIO_A, papel="assistente", role=Role.ASSISTENTE)
    _login_como(ASSISTENTE_A, ESCRITORIO_A, role="assistente")
    rec = _seed_reclamado(razao="ALFA LTDA")
    p = _seed_processo(_seed_cliente("Maria da Silva"), rec, valor=Decimal("5000.00"))
    _seed_processo(_seed_cliente("José Pereira"), rec)

    r = client.get("/processos", params={"cliente": "silva", "reclamado": "alfa"})

    assert _ids(r) == [p]
    assert "valor_causa" not in r.json()["processos"][0]
